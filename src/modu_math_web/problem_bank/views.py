"""Django entry points for the problem bank editor and loopback-only MCP."""

from __future__ import annotations

import base64
from collections import defaultdict
import hmac
import json
import logging
import os
from pathlib import Path, PurePosixPath
import sqlite3

from django.conf import settings
from django.http import JsonResponse
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_GET, require_http_methods, require_POST

from modu_math_web.editor.services.problems import (
    _language_problem_metadata,
    resolve_problem_paths,
    validate_problem_id,
)
from modu_math_web.editor.views import _canvas_presentation
from modu_math_web.learning.services.authoring_access import linked_review_bank_sources
from modu_math_web.learning.services.problem_access import is_admin
from modu_math_web.learning.services.review_store import ReviewStoreUnavailable
from modu_math_web.learning.services.review_teacher_auth import reviewable_problem_keys

from . import components, reviews
from .editor_core import (
    apply_answer_review,
    apply_editor_patches,
    apply_tutor_flow,
    build_new_problem_artifacts,
    candidate,
    validate,
)
from .object_storage import StorageError
from .publish import request_publication
from .repository import Conflict, Repository, digest

logger = logging.getLogger(__name__)


def enabled(request):
    peer = request.META.get("REMOTE_ADDR")
    docker_gateway = os.environ.get("MODU_PROBLEM_BANK_DOCKER_GATEWAY")
    return (
        settings.DEBUG
        and bool(
            os.environ.get("PROBLEM_BANK_DATABASE_URL")
            or os.environ.get("MODU_PROBLEM_BANK_DB")
        )
        and (
            peer in {"127.0.0.1", "::1"}
            or bool(docker_gateway and peer == docker_gateway)
        )
        and request.get_host().split(":")[0] in {"localhost", "127.0.0.1"}
    )


def editor_enabled(request, *, allow_review_teacher=False):
    if settings.DEBUG:
        return enabled(request)
    user = getattr(request, "user", None)
    return bool(
        settings.PROBLEM_BANK_WEB_EDITOR
        and os.environ.get("PROBLEM_BANK_DATABASE_URL")
        and (is_admin(user) or (allow_review_teacher and getattr(user, "review_teacher_identity", None)))
    )


def reply(payload, status=200, *, content_source=None):
    response = JsonResponse(payload, status=status)
    response["Cache-Control"] = "no-store"
    if content_source:
        response["X-Content-Source"] = content_source
    return response


def from_request(request):
    data = json.loads(request.body)
    if not isinstance(data, dict):
        raise ValueError("Expected a JSON object")
    return data


def failure(exc):
    if isinstance(exc, Conflict):
        return reply({"error": str(exc)}, 409)
    if isinstance(exc, FileNotFoundError):
        return reply({"error": str(exc)}, 404)
    if isinstance(exc, (ReviewStoreUnavailable, StorageError)):
        return reply({"error": str(exc)}, 503)
    if isinstance(exc, (ValueError, KeyError, TypeError)):
        return reply({"error": str(exc)}, 400)
    logger.exception("Trial problem bank request failed")
    return reply({"error": "Trial problem bank request failed"}, 500)


def repository():
    pg_url = os.environ.get("PROBLEM_BANK_DATABASE_URL")
    if pg_url:
        from .pg_repository import PostgresRepository

        return PostgresRepository(pg_url)
    return Repository(Path(os.environ["MODU_PROBLEM_BANK_DB"]))


def identity(data):
    revision = bounded_int(data, "expected_revision", None, 1, 2**31 - 1)
    return data["editor_id"], revision, data["expected_digest"]


def bounded_int(data, key, default, minimum, maximum):
    value = data.get(key, default)
    if type(value) is not int or not minimum <= value <= maximum:
        raise ValueError(f"{key} must be an integer between {minimum} and {maximum}")
    return value


def trial_candidate(repo, data):
    return candidate(repo, *identity(data), data["patches"])


def original_image(repo, editor_id):
    source = Path(repo.get(editor_id)["source_path"])
    originals = (
        source.with_name(source.name.removesuffix(".dsl.py") + ".png"),
        source.with_name("input.png"),
    )
    options = {Path(asset["path"]): asset for asset in repo.assets(editor_id)}
    asset = next((options[path] for path in originals if path in options), None)
    if not asset:
        raise FileNotFoundError("Original problem image was not found in the checkout")
    root = Path(settings.BASE_DIR).resolve()
    file = (root / asset["path"]).resolve()
    if not file.is_relative_to(root / "examples" / "problems"):
        raise ValueError("Original image is outside the authored problem directory")
    if file.stat().st_size > 8 * 1024 * 1024:
        raise ValueError("Original image exceeds the response limit")
    raw = file.read_bytes()
    if digest(raw) != asset["digest"]:
        raise Conflict("Original image differs from the imported reference")
    return {
        "data": base64.b64encode(raw).decode(),
        "mimeType": asset["mime"],
        "sha256": asset["digest"],
    }


def rpc(repo, action, data):
    if action == "list_components":
        return {"components": components.list_components()}
    if action == "get_component_schema":
        return components.describe(data["kind"])
    if action == "get_component_examples":
        return {
            "examples": components.examples(
                repo, data["kind"], bounded_int(data, "limit", 5, 1, 20)
            )
        }
    if action == "search_problems":
        return {
            "problems": repo.search(
                data.get("query", ""),
                data.get("language"),
                bounded_int(data, "limit", 20, 1, 100),
                bounded_int(data, "offset", 0, 0, 2**31 - 1),
            )
        }
    if action == "list_review_issues":
        return {
            "issues": reviews.list_issues(
                bounded_int(data, "limit", 30, 1, 100),
                bounded_int(data, "offset", 0, 0, 2**31 - 1),
            )
        }
    if action == "get_review_issue":
        return reviews.issue(repo, data["problem_id"], data["language"])
    if action == "get_review_screenshot":
        return reviews.screenshot(
            data["problem_id"],
            data["language"],
            bounded_int(data, "screenshot_id", None, 1, 2**63 - 1),
        )

    editor_id = data.get("editor_id")
    if action == "get_original_image":
        return original_image(repo, editor_id)
    if action == "get_problem":
        return repo.get(editor_id)
    if action == "get_problem_revisions":
        return {"revisions": repo.history(editor_id)}
    if action == "get_problem_dsl":
        return {
            "sources": [
                {
                    **{k: row[k] for k in ("path", "digest", "encoding")},
                    "text": (
                        row["bytes"].decode(row["encoding"])
                        if row["encoding"]
                        else None
                    ),
                }
                for row in repo.sources(editor_id)
                if row["path"].endswith(".dsl.py")
            ]
        }
    if action == "request_feature":
        description = data["description"].strip()
        category = data["category"]
        if (
            not description
            or len(description) > 4000
            or category not in {"component", "mcp", "engine"}
        ):
            raise ValueError(
                "Expected a supported category and a description up to 4000 characters"
            )
        feature_id = repo.create_feature_request(editor_id, category, description)
        return {"id": feature_id}

    if action in {
        "open_document",
        "preview_changes",
        "validate_problem",
        "render_preview",
        "save_problem",
    }:
        if action == "open_document":
            current = repo.get(editor_id)
            return {**current, "artifacts": {"layout": current["artifacts"]["layout"]}}
        current, artifacts, diff, receipt = trial_candidate(repo, data)
        if action == "validate_problem":
            return validate(artifacts)
        if action == "render_preview":
            from modu_math.renderer.svg.render import render_svg

            return {
                "svg": artifacts.get("svg") or render_svg(artifacts["renderer"]),
                "revision": current["revision"],
            }
        if action == "preview_changes":
            return {"receipt": receipt, "changes": diff}
        reason = data["reason"].strip()
        if (
            not reason
            or len(reason) > 1000
            or data.get("receipt") != receipt
            or not diff
        ):
            raise ValueError(
                "Preview the changes and provide the receipt and a reason before saving"
            )
        saved = repo.save(*identity(data), artifacts, data["patches"], "mcp", reason)
        return {key: saved[key] for key in ("editor_id", "revision", "digest")}

    raise FileNotFoundError("Unsupported trial action")


@csrf_exempt
@require_POST
def mcp_rpc(request):
    if not enabled(request):
        return reply({"error": "Trial API is disabled"}, 404)
    secret = os.environ.get("MODU_PROBLEM_BANK_TOKEN", "")
    supplied = request.headers.get("Authorization", "")
    if not secret or not hmac.compare_digest(
        supplied.encode(), f"Bearer {secret}".encode()
    ):
        return reply({"error": "Trial API authentication required"}, 403)
    try:
        envelope = from_request(request)
        return reply(rpc(repository(), envelope["action"], envelope["input"]))
    except Exception as exc:
        return failure(exc)


def _offline_source_folders(problem_ids: list[str]) -> dict[str, str]:
    """Map offline-merged problem IDs to their indexed curriculum folder path."""
    if not problem_ids:
        return {}
    index_path = (
        Path(settings.BASE_DIR)
        / "examples"
        / "problems"
        / ".modu-cache"
        / "source-index.sqlite3"
    )
    if not index_path.is_file():
        return {}
    unique_ids = sorted(set(problem_ids))
    result: dict[str, str] = {}
    try:
        conn = sqlite3.connect(f"{index_path.as_uri()}?mode=ro", uri=True, timeout=1)
        try:
            for offset in range(0, len(unique_ids), 500):
                chunk = unique_ids[offset : offset + 500]
                placeholders = ",".join("?" for _ in chunk)
                rows = conn.execute(
                    f"SELECT problem_id, source_path FROM sources WHERE problem_id IN ({placeholders})",
                    chunk,
                ).fetchall()
                for pid, rel_path in rows:
                    if not rel_path:
                        continue
                    parent = PurePosixPath(str(rel_path).replace("\\", "/")).parent.as_posix()
                    if parent and parent != ".":
                        result[str(pid)] = f"problems/{parent}"
        finally:
            conn.close()
    except sqlite3.Error:
        return {}
    return result


@require_GET
def editor_list(request):
    if not editor_enabled(request, allow_review_teacher=True):
        return reply({"error": "Problem bank API is disabled"}, 404)
    try:
        user = getattr(request, "user", None)
        identity = getattr(user, "review_teacher_identity", None)
        if identity:
            sources = set() if settings.STUDIO_HOSTED_WORKFLOW else set(linked_review_bank_sources(user))
            allowed_sources = sources | {path.removesuffix("/problem.dsl.py") for path in sources}
            allowed_review_keys = reviewable_problem_keys(identity.reviewer_id)
        catalog_rows = list(repository().editor_catalog())
        offline_ids = [
            row["problem_id"]
            for row in catalog_rows
            if row.get("problem_id")
            and str(row.get("source_path") or "").startswith("examples/problems/drafts/offline/")
        ]
        offline_folders = _offline_source_folders(offline_ids)
        problems = []
        equivalents = defaultdict(lambda: defaultdict(list))
        for row in catalog_rows:
            editor_id = row["editor_id"]
            if (
                identity
                and editor_id not in allowed_sources
                and (row["problem_id"], row["language"]) not in allowed_review_keys
            ):
                continue
            language, canonical = _language_problem_metadata(editor_id)
            # The translated file can be flat while the source is nested by unit.
            # Group only the visible rows and never guess among duplicate IDs.
            language = language or row.get("language") or None
            canonical = row["problem_id"] or canonical
            if canonical and language:
                equivalents[canonical][language].append(editor_id)
            source_path = str(row["source_path"])
            display_path = (
                offline_folders.get(str(row["problem_id"]))
                if source_path.startswith("examples/problems/drafts/offline/")
                else None
            ) or PurePosixPath(source_path).parent.relative_to("examples").as_posix()
            problems.append({
                "problem_id": editor_id,
                "root": "problems",
                "path": display_path,
                "language": language,
                "canonical_problem_id": canonical,
                **{key: bool(row[key]) for key in row.keys() if key.startswith("has_")},
            })
        for problem in problems:
            candidates = equivalents[problem["canonical_problem_id"]]
            problem["equivalent_problem_ids"] = {
                lang: ids[0] for lang, ids in candidates.items() if len(ids) == 1
            } if len(candidates[problem["language"]]) == 1 else {}
        return reply({"problems": problems})
    except Exception as exc:
        return failure(exc)


def _safe_resolve_paths(problem_id: str):
    try:
        paths = resolve_problem_paths(problem_id)
        editor_id = (
            paths.dsl_path.relative_to(paths.root_dir)
            .as_posix()
            .removesuffix("/problem.dsl.py")
        )
        return editor_id, paths
    except Exception:
        cleaned = problem_id.strip().strip("/")
        return cleaned, None


def editor_detail(repo, current, paths):
    if "_editor_dsl" in current:
        raw_dsl = current["_editor_dsl"]
    else:
        raw_dsl = next(
            (
                row
                for row in repo.sources(current["editor_id"])
                if row["path"].endswith(".dsl.py") and row["encoding"]
            ),
            None,
        )
    artifacts = current["artifacts"]
    if "_editor_revisions" in current:
        revisions = current["_editor_revisions"]
    else:
        revisions = [
            {
                "revision": int(row["revision"]),
                "created_at": str(row["created_at"]),
                "reason": str(row["reason"] or ""),
            }
            for row in repo.history(current["editor_id"])
        ]
    return {
        **artifacts,
        "problem_id": current["editor_id"],
        "base_dir": str(paths.base_dir) if paths else "",
        "dsl": raw_dsl["bytes"].decode(raw_dsl["encoding"]) if raw_dsl else "",
        "bank_revision": current["revision"],
        "bank_digest": current["digest"],
        "bank_revisions": revisions,
        "canvas_presentation": _canvas_presentation(artifacts),
    }


@csrf_exempt
@require_POST
def editor_create(request):
    if not editor_enabled(request):
        return reply({"error": "Problem bank API is disabled"}, 404)
    if getattr(getattr(request, "user", None), "review_teacher_identity", None):
        return reply({"error": "Create and edit drafts through an authorized Studio workspace."}, 403)
    try:
        data = from_request(request)
        raw_id = str(data.get("problem_id") or "").strip().strip("/")
        if not raw_id:
            raise ValueError("problem_id is required")
        editor_id = raw_id if raw_id.endswith(".dsl.py") else f"{raw_id}.dsl.py"
        if not editor_id.startswith(("ko/", "uk/", "en/")):
            editor_id = f"ko/{editor_id}"
        editor_id = validate_problem_id(editor_id)
        stem = PurePosixPath(editor_id).name.removesuffix(".dsl.py")
        language, canonical = _language_problem_metadata(editor_id)
        title = str(data.get("title") or stem).strip() or stem
        source_path = f"examples/problems/{editor_id}"
        artifacts, dsl_source = build_new_problem_artifacts(canonical or stem, title)
        repo = repository()
        created = repo.create_problem(
            editor_id=editor_id,
            problem_id=canonical or stem,
            language=language or "ko",
            source_path=source_path,
            title=title,
            problem_type="authored",
            artifacts=artifacts,
            dsl_source=dsl_source,
        )
        if os.environ.get("PROBLEM_BANK_DATABASE_URL"):
            request_publication()
        return reply(
            editor_detail(repo, created, None),
            201,
            content_source=getattr(repo, "last_content_source", None),
        )
    except Exception as exc:
        return failure(exc)


@csrf_exempt
@require_http_methods(["GET", "POST"])
def editor(request, problem_id, operation="detail"):
    if not editor_enabled(request, allow_review_teacher=True):
        return reply({"error": "Problem bank API is disabled"}, 404)
    try:
        editor_id, paths = _safe_resolve_paths(problem_id)
        user = getattr(request, "user", None)
        identity = getattr(user, "review_teacher_identity", None)
        if identity and request.method != "GET" and operation != "student-preview":
            return reply({"error": "Submit edits for approval through the Studio workflow."}, 403)
        repo = repository()
        use_detail_query = (
            operation == "detail"
            and request.method == "GET"
            and hasattr(repo, "get_editor_detail")
        )
        try:
            current = repo.get_editor_detail(editor_id) if use_detail_query else repo.get(editor_id)
        except FileNotFoundError:
            if identity:
                return reply({"error": "Problem not found."}, 404)
            raise
        if identity:
            variants = [editor_id] if editor_id.endswith(".dsl.py") else [editor_id, f"{editor_id}/problem.dsl.py"]
            studio_access = not settings.STUDIO_HOSTED_WORKFLOW and linked_review_bank_sources(user).filter(source_path__in=variants).exists()
            if not studio_access and (current["problem_id"], current["language"]) not in reviewable_problem_keys(
                identity.reviewer_id,
            ):
                return reply({"error": "Problem not found."}, 404)

        def publish_if_changed(saved):
            if saved["revision"] != current["revision"] and os.environ.get("PROBLEM_BANK_DATABASE_URL"):
                request_publication()

        if operation == "detail" and request.method == "GET":
            return reply(
                editor_detail(repo, current, paths),
                content_source=getattr(repo, "last_content_source", None),
            )
        if operation == "student-preview":
            from modu_math_web.editor.services.student_preview import (
                preview_from_artifacts,
            )

            problem, content = preview_from_artifacts(
                current["source_path"], current["language"], current["artifacts"],
                current["digest"], current["problem_id"],
            )
            if request.method == "GET":
                return reply(
                    content,
                    content_source=getattr(repo, "last_content_source", None),
                )
            data = from_request(request)
            if data["revision"] != current["digest"]:
                raise Conflict("The preview revision changed")
            return reply({"correct": problem.check_answer(data["answer"])})
        if operation == "build" and request.method == "POST":
            return reply(
                {
                    **editor_detail(repo, current, paths),
                    "ok": True,
                    "artifacts": current["artifacts"],
                    "stdout": "Saved problem bank artifacts",
                    "stderr": "",
                },
                content_source=getattr(repo, "last_content_source", None),
            )
        if operation == "layout-patch" and request.method == "POST":
            data = from_request(request)
            expected_rev = data.get("expected_revision")
            expected_dig = data.get("expected_digest")
            _, artifacts, applied = apply_editor_patches(
                repo,
                editor_id,
                expected_rev,
                expected_dig,
                data.get("patches", []),
            )
            saved = repo.save(
                editor_id,
                expected_rev if expected_rev is not None else current["revision"],
                expected_dig if expected_dig is not None else current["digest"],
                artifacts,
                data.get("patches", []),
                "editor",
                "Editor layout update",
            )
            publish_if_changed(saved)
            return reply(
                {**editor_detail(repo, saved, paths), "ok": True, "applied": applied},
                content_source=getattr(repo, "last_content_source", None),
            )
        if operation == "answer-review" and request.method == "POST":
            data = from_request(request)
            saved = apply_answer_review(
                repo,
                editor_id,
                data.get("review", {}),
                expected_revision=data.get("expected_revision"),
                expected_digest=data.get("expected_digest"),
            )
            publish_if_changed(saved)
            return reply(
                {
                    **editor_detail(repo, saved, paths),
                    "ok": True,
                    "sync_results": [],
                },
                content_source=getattr(repo, "last_content_source", None),
            )
        if operation == "tutor-flow" and request.method == "POST":
            data = from_request(request)
            saved = apply_tutor_flow(
                repo,
                editor_id,
                data.get("tutor_flow", []),
                expected_revision=data.get("expected_revision"),
                expected_digest=data.get("expected_digest"),
            )
            publish_if_changed(saved)
            return reply(
                {
                    **editor_detail(repo, saved, paths),
                    "ok": True,
                    "built": True,
                    "artifacts": saved["artifacts"],
                    "tutor_flow": saved["artifacts"]["renderer"].get("tutor_flow", []),
                },
                content_source=getattr(repo, "last_content_source", None),
            )
        if operation == "checkout-revision" and request.method == "POST":
            data = from_request(request)
            target_rev = int(data["revision"])
            switched = repo.checkout_revision(editor_id, target_rev)
            publish_if_changed(switched)
            return reply(
                editor_detail(repo, switched, paths),
                content_source=getattr(repo, "last_content_source", None),
            )
        raise ValueError("Unsupported editor action")
    except Exception as exc:
        return failure(exc)
