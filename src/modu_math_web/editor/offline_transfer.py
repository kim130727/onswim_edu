"""One-way offline handoff. Only trusted local DSL is ever executed."""
from base64 import b64decode, b64encode
from contextlib import closing
from hashlib import sha256
import json
import os
from pathlib import Path, PurePosixPath
import re
import sqlite3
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

from modu_math.dsl.exporter import export_layout_to_dsl_source
from modu_math.renderer.compiler import compile_renderer_json
from modu_math_web.learning.models import StudioSourceProblem
from modu_math_web.learning.platform_permissions import IsTeacherOrAdmin
from modu_math_web.learning.services.problem_access import is_admin
from modu_math_web.problem_bank.editor_core import validate, verify_compiled_artifacts
from modu_math_web.problem_bank.repository import Conflict, encode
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


def package(root, pid):
    if not ID.fullmatch(pid):
        raise ValueError("잘못된 문항 ID")
    base = root / "drafts/offline" / pid
    drafts = [p for p in base.glob("*/problem.dsl.py") if re.fullmatch("[0-9a-f]{16}", p.parent.name)]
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
    return {"version": 1, "problem_id": pid, "source": png.relative_to(root).as_posix(),
            "png": b64encode(png.read_bytes()).decode(), "artifacts": artifacts, "score": score}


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


def existing(repo, pid, editor_id):
    offset = 0
    while True:
        rows = repo.search(pid, language="ko", limit=100, offset=offset)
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
    if current:
        return {"status": "existing", "editor_id": current}
    artifacts = item["artifacts"]
    score = checked(pid, artifacts)
    raw = b64decode(item["png"], validate=True)
    if not raw.startswith(b"\x89PNG\r\n\x1a\n"):
        raise ValueError("PNG 파일이 필요합니다.")
    image = convert_source_image(raw)
    source = export_layout_to_dsl_source(artifacts["layout"], semantic=artifacts["semantic"])
    source += f"\nSEMANTIC_OVERRIDE = {artifacts['semantic']!r}\nSOLVABLE = {artifacts['solvable']!r}\n"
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
            return {"status": "ready", "editor_id": editor_id, "score": score}
        record = record or new_source(image, path)
        record.editor_id = editor_id
        record.authoring_status = "unreviewed"
        record.work_state = "in_progress"
        record.save(update_fields=["editor_id", "authoring_status", "work_state", "updated_at"])
        repo.create_problem(
            editor_id=editor_id, problem_id=pid, language="ko", source_path="examples/problems/" + editor_id,
            title=str(artifacts["semantic"]["metadata"].get("title") or pid)[:255],
            problem_type=artifacts["semantic"]["problem_type"], artifacts=artifacts, dsl_source=source,
            actor=user.get_username(), reason="Offline import", new_identity_only=True,
        )
    return {"status": "created", "editor_id": editor_id}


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
