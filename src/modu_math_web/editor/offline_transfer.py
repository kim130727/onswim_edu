"""One-way offline handoff. Only trusted local DSL is ever executed."""
from base64 import b64decode, b64encode
from contextlib import closing
from hashlib import sha256
import json
import os
from pathlib import Path, PurePosixPath
import re
import sqlite3
from types import SimpleNamespace
from tempfile import TemporaryDirectory

from django.conf import settings
from django.core import signing
from django.db import transaction
from django.db.models import Q
from django.http import Http404, JsonResponse
from django.views.decorators.http import require_POST
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response

from modu_math.dsl.exporter import export_layout_to_dsl_source, problem_template_from_layout
from modu_math.dsl.localization import PROTECTED_TOKENS, apply_translations
from modu_math.dsl.problem_store import locale_path, repository_root
from modu_math.renderer.compiler import compile_renderer_json
from modu_math_web.learning.models import StudioSourceProblem
from modu_math_web.learning.platform_permissions import IsTeacherOrAdmin
from modu_math_web.learning.services.problem_access import is_admin
from modu_math_web.problem_bank.editor_core import validate, verify_compiled_artifacts
from modu_math_web.problem_bank.repository import Conflict, Repository, digest, encode
from modu_math_web.problem_bank.studio_locales import attach_uk, check_uk_source
from modu_math_web.problem_bank.scoring import score_artifacts
from modu_math_web.problem_bank.source_images import convert_source_image, put_source_blob
from modu_math_web.problem_bank.views import repository
from .services.build import compile_problem_artifacts
from .services.problems import ProblemPaths, validate_problem_id

KEYS = ("semantic", "layout", "renderer", "solvable")
ID = re.compile(r"[\w-]{1,120}")


def checked(pid, artifacts):
    if set(artifacts) != set(KEYS) or any(artifacts[k].get("problem_id") != pid for k in KEYS):
        raise ValueError("문항 ID 또는 산출물 불일치")
    validate(artifacts)
    verify_compiled_artifacts(artifacts, require_answer_sync=True)
    if compile_renderer_json(artifacts["layout"]) != artifacts["renderer"]:
        raise ValueError("배치와 렌더링이 다릅니다. 별도 렌더링 보정은 확인이 필요합니다.")
    if any(s["kind"] == "image" for s in artifacts["layout"]["slots"]):
        raise ValueError("별도 이미지 파일이 필요한 문항은 이관할 수 없습니다.")
    score = score_artifacts(artifacts)
    if not score["passed"] or score["metrics"]["out_of_bounds_count"]:
        raise ValueError(str(score["deductions"][:3]))
    return score["auto_score"]


def canonical_source(artifacts):
    source = export_layout_to_dsl_source(artifacts["layout"], semantic=artifacts["semantic"])
    return source + f"\nSEMANTIC_OVERRIDE = {artifacts['semantic']!r}\nSOLVABLE = {artifacts['solvable']!r}\n"


def translated(pid, artifacts, doc):
    from tools.extract_dsl_localization import extract_localization

    if not isinstance(doc, dict) or any(doc.get(k) != v for k, v in {
        "version": 1, "problem_id": pid, "source_language": "ko", "target_language": "uk",
    }.items()):
        raise ValueError("우크라이나어 번역 파일의 문항 ID나 언어가 다릅니다.")
    template = problem_template_from_layout(artifacts["layout"], semantic=artifacts["semantic"])
    module = SimpleNamespace(PROBLEM_TEMPLATE=template, SEMANTIC_OVERRIDE=artifacts["semantic"],
                             SOLVABLE=artifacts["solvable"])
    expected = {k: row["source"] for k, row in extract_localization(module).items()
                if re.search("[가-힣]", row["source"])}
    strings = doc.get("strings")
    if not expected or not isinstance(strings, dict) or strings.keys() != expected.keys():
        raise ValueError("번역 항목이 현재 한국어 문항과 다릅니다. 원문과 번역을 대조하세요.")
    for key, source in expected.items():
        row = strings[key]
        if (not isinstance(row, dict) or row.keys() != {"source", "translation"}
                or row["source"] != source):
            raise ValueError(f"번역 원문 변경 또는 미확인 상태: {key}")
        text = row["translation"]
        if (not isinstance(text, str) or len(text) > 4000 or "\x00" in text
                or not re.search("[А-Яа-яІіЇїЄєҐґ]", text) or re.search("[가-힣]", text)
                or PROTECTED_TOKENS.findall(source) != PROTECTED_TOKENS.findall(text)):
            raise ValueError(f"번역 문장·수식·기호 확인 필요: {key}")
    # Apply text only. Preserve all coordinates, answer payloads and interaction bindings.
    uk = {k: apply_translations(artifacts[k], strings, [k], locale="uk") for k in ("semantic", "solvable")}
    for k in uk:
        uk[k]["answer"] = artifacts[k]["answer"]
    layout = {**artifacts["layout"], "slots": []}
    for slot in artifacts["layout"]["slots"]:
        prefix = ["template", "slots", slot["id"]]
        updated = apply_translations(slot, strings, prefix, locale="uk")
        updated["content"] = apply_translations(slot["content"], strings, prefix, locale="uk")
        layout["slots"].append(updated)
    uk.update(layout=layout, renderer=compile_renderer_json(layout))
    checked(pid, uk)
    return uk


def package(root, pid, *, include_uk=True):
    if not ID.fullmatch(pid):
        raise ValueError("잘못된 문항 ID")
    base = root / "drafts/offline" / pid
    flat = [base / "problem.dsl.py"] if (base / "problem.dsl.py").is_file() else []
    legacy = [p for p in base.glob("*/problem.dsl.py") if re.fullmatch("[0-9a-f]{16}", p.parent.name)]
    drafts = flat + legacy
    if len(drafts) != 1 or drafts[0].resolve() != drafts[0]:
        raise ValueError("문항당 오프라인 초안이 하나여야 합니다.")
    index = root / ".modu-cache/source-index.sqlite3"
    with closing(sqlite3.connect(index.as_uri() + "?mode=ro", uri=True)) as db:
        row = db.execute("SELECT source_path FROM sources WHERE problem_id=?", (pid,)).fetchone()
    if not row:
        raise ValueError("PNG 원본을 찾을 수 없습니다.")
    png = (root / row[0]).resolve()
    if not png.is_relative_to(root / "ko") or png.stem != pid or png.suffix.lower() != ".png":
        raise ValueError("잘못된 PNG 경로")
    # Build on a copy because compilation may prune stale layout overrides.
    with TemporaryDirectory() as temp:
        folder = Path(temp)
        dsl = folder / "problem.dsl.py"
        dsl.write_bytes(drafts[0].read_bytes())
        override = drafts[0].with_name("problem.editor_overrides.json")
        if override.exists():
            if override.is_symlink() or json.loads(override.read_bytes()).get("layout_source"):
                raise ValueError("외부 배치 참조를 먼저 확인하세요.")
            (folder / override.name).write_bytes(override.read_bytes())
        paths = ProblemPaths(pid, "", folder, folder, dsl, "problem")
        built = compile_problem_artifacts(paths, include_svg=False)
    artifacts = {k: built[k] for k in KEYS}
    score = checked(pid, artifacts)
    item = {"version": 1, "problem_id": pid, "source": png.relative_to(root).as_posix(),
            "png": b64encode(png.read_bytes()).decode(), "artifacts": artifacts, "score": score}
    if include_uk:
        review = repository_root(root) / ".tmp/uk-review/examples/problems"
        for base in (review, root):
            catalog = locale_path(base / png.relative_to(root).with_suffix(".dsl.py"), "uk")
            if catalog.is_file():
                doc = json.loads(catalog.read_bytes())
                translated(pid, artifacts, doc)
                item["uk"] = doc
                break
    return item


@require_POST
def export_offline(request):
    if not (settings.DEBUG and os.environ.get("MODU_LOCAL_OFFLINE") == "1"
            and request.META.get("REMOTE_ADDR") in {"127.0.0.1", "::1"}):
        raise Http404
    root = settings.PROBLEMS_ROOT.resolve()
    pid = json.loads(request.body).get("problem_id")
    if pid is None:
        return JsonResponse({"ids": sorted(p.name for p in (root / "drafts/offline").glob("*")
                                           if p.is_dir() and ID.fullmatch(p.name))})
    try:
        return JsonResponse({"item": package(root, pid)})
    except Exception as exc:
        return JsonResponse({"error": str(exc)[:350]})


def existing(repo, pid, editor_id, language="ko"):
    offset = 0
    while True:
        rows = repo.search(pid, language=language, limit=100, offset=offset)
        for row in rows:
            if row["problem_id"] == pid or row["editor_id"] == editor_id:
                return row["editor_id"]
        if len(rows) < 100:
            return None
        offset += len(rows)


def new_source(image, path):
    put_source_blob(image.image_key, image.image_bytes, mime="image/webp")
    put_source_blob(image.thumbnail_key, image.thumbnail_bytes, mime="image/webp")
    return StudioSourceProblem.objects.create(
        title=path.stem, language="ko", source_reference=str(path), image_key=image.image_key,
        thumbnail_key=image.thumbnail_key, image_hash=image.image_hash, thumbnail_hash=image.thumbnail_hash,
        original_hash=image.original_hash, compression_mode=image.compression_mode,
        image_width=image.width, image_height=image.height, image_size=image.image_size,
        thumbnail_size=image.thumbnail_size, license_status="unverified",
    )


def transfer(repo, item, user, *, commit=False):
    pid = item["problem_id"]
    path = PurePosixPath(validate_problem_id(item["source"]))
    if (item["version"] != 1 or not ID.fullmatch(pid) or path.parts[0] != "ko"
            or str(path) != item["source"] or len(str(path)) > 480
            or path.stem != pid or path.suffix.lower() != ".png"):
        raise ValueError("문항 ID와 한국어 원본 경로를 확인하세요.")
    editor_id = str(path.with_suffix(".dsl.py"))
    current = existing(repo, pid, editor_id)
    if current and "uk" not in item:
        return {"status": "existing", "editor_id": current}
    artifacts = item["artifacts"]
    score = checked(pid, artifacts)
    source = canonical_source(artifacts)
    uk_draft = None
    extra = {}
    if "uk" in item:
        target = f"uk/{pid}.dsl.py"
        found = existing(repo, pid, target, "uk")
        if found:
            if current:
                return {"status": "existing", "editor_id": current, "uk_editor_id": found}
            raise Conflict("우크라이나어 문항이 먼저 등록되어 있습니다. 연결을 확인하세요.")
        localized = translated(pid, artifacts, item["uk"])
        uk_draft = dict(editor_id=target, source_id=editor_id, author=user.get_username(),
                        catalog=item["uk"], artifacts=localized, source_digest=digest(encode(artifacts).encode()),
                        dsl_digest=digest(source.encode()))
        extra = {"uk_editor_id": target, "uk_only": bool(current)}
        if not isinstance(repo, Repository):
            with repo.connection() as db:
                if not db.execute("SELECT to_regclass('onswim_studio.locale_drafts') AS catalog").fetchone()["catalog"]:
                    raise Conflict("Studio 번역 초안 저장소를 먼저 준비하세요.")
                check_uk_source(db, uk_draft)
        if current:
            if current != editor_id or repo.get(current)["digest"] != uk_draft["source_digest"]:
                raise Conflict("온라인 한국어 문항이 다릅니다. 최신 원문으로 다시 번역하세요.")
            dsls = [x for x in repo.sources(current) if x["path"].endswith(".dsl.py")]
            if len(dsls) != 1 or dsls[0]["digest"] != uk_draft["dsl_digest"]:
                raise Conflict("온라인 한국어 DSL이 다릅니다.")
            if commit:
                with repo.connection(write=True) as db:
                    attach_uk(db, uk_draft, postgres=not isinstance(repo, Repository))
            return {"status": "created" if commit else "ready", "editor_id": current, **extra}
    raw = b64decode(item["png"], validate=True)
    if not raw.startswith(b"\x89PNG\r\n\x1a\n"):
        raise ValueError("PNG 파일이 필요합니다.")
    image = convert_source_image(raw)
    with transaction.atomic():
        query = StudioSourceProblem.objects.filter(
            Q(original_hash=image.original_hash) | Q(image_hash=image.image_hash)
            | Q(editor_id=editor_id) | Q(source_reference=str(path)) | Q(source_reference=path.name)
        )
        if commit:
            query = query.select_for_update()
        matches = list(query[:2])
        if len(matches) > 1:
            raise Conflict("원본이 여러 건과 일치합니다.")
        record = matches[0] if matches else None
        if record and (record.original_hash != image.original_hash or record.language != "ko"
                       or record.editor_id or record.authoring_status != "unwritten"
                       or record.work_state != "idle" or record.claimed_by_id
                       or record.assigned_to_id not in (None, user.pk)):
            raise Conflict("다른 원본 또는 이미 연결·배정·작업 중인 원본입니다.")
        if not commit:
            return {"status": "ready", "editor_id": editor_id, "score": score, **extra}
        record = record or new_source(image, path)
        record.editor_id = editor_id
        record.authoring_status = "unreviewed"
        record.work_state = "in_progress"
        record.save(update_fields=["editor_id", "authoring_status", "work_state", "updated_at"])
        repo.create_problem(
            editor_id=editor_id, problem_id=pid, language="ko", source_path="examples/problems/" + editor_id,
            title=str(artifacts["semantic"]["metadata"].get("title") or pid)[:255],
            problem_type=artifacts["semantic"]["problem_type"], artifacts=artifacts, dsl_source=source,
            actor=user.get_username(), reason="Offline import", new_identity_only=True, uk_draft=uk_draft,
        )
    return {"status": "created", "editor_id": editor_id, **extra}


@api_view(["POST"])
@permission_classes([IsTeacherOrAdmin])
def import_offline(request):
    if not is_admin(request.user):
        raise PermissionDenied()
    if not (os.environ.get("PROBLEM_BANK_DATABASE_URL") or os.environ.get("MODU_PROBLEM_BANK_DB")):
        return Response({"detail": "문제은행 연결이 필요합니다."}, status=503)
    try:
        item = request.data["item"]
        commit = request.data["mode"] == "create"
        token = [request.user.pk, sha256(encode(item).encode()).hexdigest()]
        salt = "studio.offline-import.v1"
        if request.data["mode"] not in ("check", "create") or (commit and signing.loads(
                request.data.get("digest") or "", salt=salt, max_age=3600) != token):
            raise ValueError("등록 전 파일을 다시 검사하세요.")
        result = transfer(repository(), item, request.user, commit=commit)
        if result["status"] == "ready":
            result["digest"] = signing.dumps(token, salt=salt)
        return Response(result)
    except signing.BadSignature:
        return Response({"status": "failed", "detail": "등록 전 파일을 다시 검사하세요."})
    except Conflict as exc:
        return Response({"status": "conflict", "detail": str(exc)})
    except (ValueError, TypeError, KeyError, AttributeError, IndexError) as exc:
        return Response({"status": "failed", "detail": str(exc)[:300]})
