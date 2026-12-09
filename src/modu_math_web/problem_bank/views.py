"""Django entry points for the explicitly enabled, loopback-only trial."""

from __future__ import annotations

import base64
import hmac
import json
import logging
import os
from pathlib import Path

from django.conf import settings
from django.http import JsonResponse
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_http_methods, require_POST

from modu_math_web.editor.services.problems import resolve_problem_paths
from modu_math_web.editor.views import _canvas_presentation
from modu_math_web.learning.services.review_store import ReviewStoreUnavailable

from . import components, reviews
from .editor_core import candidate, validate
from .repository import Conflict, Repository, digest

logger = logging.getLogger(__name__)


def enabled(request):
    return (
        settings.DEBUG
        and os.environ.get("MODU_PROBLEM_BANK_DB")
        and request.META.get("REMOTE_ADDR") in {"127.0.0.1", "::1"}
        and request.get_host().split(":")[0] in {"localhost", "127.0.0.1"}
    )


def reply(payload, status=200):
    response = JsonResponse(payload, status=status)
    response["Cache-Control"] = "no-store"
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
    if isinstance(exc, ReviewStoreUnavailable):
        return reply({"error": str(exc)}, 503)
    if isinstance(exc, (ValueError, KeyError, TypeError)):
        return reply({"error": str(exc)}, 400)
    logger.exception("Trial problem bank request failed")
    return reply({"error": "Trial problem bank request failed"}, 500)


def repository():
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
        with repo.connection(write=True) as db:
            feature_id = db.execute(
                "INSERT INTO feature_requests(editor_id,category,description) VALUES (?,?,?)",
                (editor_id, category, description),
            ).lastrowid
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


def editor_detail(repo, current, paths):
    raw_dsl = next(
        (
            row
            for row in repo.sources(current["editor_id"])
            if row["path"].endswith(".dsl.py") and row["encoding"]
        ),
        None,
    )
    artifacts = current["artifacts"]
    return {
        **artifacts,
        "problem_id": current["editor_id"],
        "base_dir": str(paths.base_dir),
        "dsl": raw_dsl["bytes"].decode(raw_dsl["encoding"]) if raw_dsl else "",
        "bank_revision": current["revision"],
        "bank_digest": current["digest"],
        "canvas_presentation": _canvas_presentation(artifacts),
    }


@require_http_methods(["GET", "POST"])
def editor(request, problem_id, operation="detail"):
    if not enabled(request):
        return reply({"error": "Trial API is disabled"}, 404)
    try:
        repo = repository()
        paths = resolve_problem_paths(problem_id)
        editor_id = (
            paths.dsl_path.relative_to(paths.root_dir)
            .as_posix()
            .removesuffix("/problem.dsl.py")
        )
        current = repo.get(editor_id)
        if operation == "detail" and request.method == "GET":
            return reply(editor_detail(repo, current, paths))
        if operation == "student-preview":
            from modu_math_web.editor.services.student_preview import (
                preview_from_artifacts,
            )

            problem, content = preview_from_artifacts(
                paths, current["artifacts"], current["digest"], current["problem_id"]
            )
            if request.method == "GET":
                return reply(content)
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
                    "stdout": "Saved SQLite trial artifacts",
                    "stderr": "",
                }
            )
        if operation == "layout-patch" and request.method == "POST":
            data = {**from_request(request), "editor_id": editor_id}
            _, artifacts, changes, _ = trial_candidate(repo, data)
            saved = repo.save(
                *identity(data),
                artifacts,
                data["patches"],
                "editor",
                "Trial layout edit",
            )
            applied = [
                {
                    "target": change["target"],
                    "op": "update",
                    "fields": sorted(
                        key
                        for key, value in change["after"]["content"].items()
                        if change["before"]["content"].get(key) != value
                    ),
                }
                for change in changes
            ]
            return reply(
                {**editor_detail(repo, saved, paths), "ok": True, "applied": applied}
            )
        raise ValueError("This action is outside the trial editor scope")
    except Exception as exc:
        return failure(exc)
