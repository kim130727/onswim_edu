from __future__ import annotations

import json
import mimetypes
import os
from typing import Any

from django.db import transaction
from django.http import FileResponse, HttpResponse
from django.http import HttpRequest, JsonResponse
from django.views.decorators.http import require_GET, require_POST
from django.views.decorators.http import require_http_methods
from rest_framework.decorators import api_view, permission_classes
from rest_framework.response import Response
from modu_math_web.learning.platform_permissions import IsTeacherOrAdmin
from modu_math_web.problem_bank.publish import request_publication

from .services.build import build_with_artifacts
from .services.dsl_patch import DslPatchError, apply_layout_patches, save_tutor_renderer_flow
from .services.problems import (
    create_blank_problem,
    format_problem_dsl,
    list_problem_directories,
    read_problem_detail,
    resolve_problem_asset_location,
    resolve_problem_paths,
    save_problem_dsl,
)
from .services.tutor_preview import (
    mock_tutor_response,
    openai_tutor_response,
    openai_tutor_speech,
    rule_tutor_response,
    tutor_env_status,
    tutor_speech_locale,
    validate_tutor_payload,
)


def _json_body(request: HttpRequest) -> dict[str, Any]:
    try:
        raw = request.body.decode("utf-8") if request.body else "{}"
        data = json.loads(raw)
    except Exception as exc:
        raise ValueError(f"invalid JSON body: {exc}") from exc
    if not isinstance(data, dict):
        raise ValueError("JSON body must be an object")
    return data


def _error(message: str, status: int = 400) -> JsonResponse:
    return JsonResponse({"ok": False, "error": message}, status=status)


@api_view(["GET", "PATCH"])
@permission_classes([IsTeacherOrAdmin])
def problem_publication(request, problem_id):
    from modu_math_web.learning.services.authoring_access import source_publication
    from modu_math_web.learning.platform_serializers import PublicationSerializer
    from rest_framework.exceptions import NotFound, PermissionDenied

    from modu_math_web.problem_bank.views import _safe_resolve_paths, editor_enabled, repository

    bank_editor = bool(os.environ.get("PROBLEM_BANK_DATABASE_URL")) and editor_enabled(request)
    if bank_editor:
        from modu_math_web.learning.models import ProblemPublication
        from modu_math_web.learning.services.problem_access import can_edit

        editor_id, _ = _safe_resolve_paths(problem_id)
        try:
            bank_problem = repository().get(editor_id)
        except FileNotFoundError:
            raise NotFound("문제은행에서 문제를 찾을 수 없습니다.") from None
        publication = ProblemPublication.objects.filter(
            source_path=bank_problem["source_path"].removeprefix("examples/problems/"),
            bank_source_present=True,
        ).select_related("problem").first()
        if publication is not None and not can_edit(request.user, publication.problem):
            raise PermissionDenied()
    else:
        publication = source_publication(resolve_problem_paths(problem_id))
    if publication is None:
        raise NotFound("이 문제는 관리자에게 문제은행 등록을 요청해 주세요.")
    if request.method == "PATCH":
        serializer = PublicationSerializer(publication, data=request.data, partial=True, context={"request": request})
        serializer.is_valid(raise_exception=True)
        serializer.save(updated_by=request.user)
        if bank_editor:
            transaction.on_commit(request_publication)
    return Response({"id": publication.problem_id, **PublicationSerializer(publication).data})


@require_GET
def problems_list(request: HttpRequest) -> JsonResponse:
    include_artifacts = request.GET.get("artifacts") in {"1", "true", "yes"}
    rows = list_problem_directories(include_artifacts=include_artifacts)
    if getattr(request, "user", None) and request.user.is_authenticated:
        from modu_math_web.learning.services.authoring_access import filter_authoring_rows
        rows = filter_authoring_rows(request.user, rows)
    return JsonResponse({"problems": rows})


@require_POST
def create_problem(request: HttpRequest) -> JsonResponse:
    try:
        data = _json_body(request)
        problem_id = data.get("problem_id")
        title = data.get("title")
        if not isinstance(problem_id, str):
            return _error("'problem_id' must be a string", status=400)
        if title is not None and not isinstance(title, str):
            return _error("'title' must be a string", status=400)
        if getattr(request, "user", None) and request.user.is_authenticated:
            from pathlib import PurePosixPath
            from uuid import uuid4
            from .services.problems import validate_problem_id
            safe_id = validate_problem_id(problem_id)
            language = safe_id.split("/")[0] if safe_id.split("/")[0] in {"ko", "uk", "en", "ja", "zh", "km"} else "ko"
            name = PurePosixPath(safe_id).name.removesuffix(".dsl.py")
            problem_id = f"{language}/authors/user_{request.user.pk}/{uuid4().hex}/{name}.dsl.py"
        detail = create_blank_problem(problem_id, title=title)
        detail["canvas_presentation"] = _canvas_presentation(detail)
        if getattr(request, "user", None) and request.user.is_authenticated:
            from modu_math_web.learning.services.authoring_access import register_source
            publication = register_source(request.user, resolve_problem_paths(detail["problem_id"]), title)
            detail["learning_problem_id"] = publication.problem_id
    except ValueError as exc:
        return _error(str(exc), status=400)
    except FileExistsError as exc:
        return _error(str(exc), status=409)
    except Exception as exc:
        return _error(str(exc), status=500)
    return JsonResponse({"ok": True, **detail})


@require_GET
def tutor_preview_status(_: HttpRequest) -> JsonResponse:
    return JsonResponse({"ok": True, **tutor_env_status()})


@require_POST
def tutor_preview(request: HttpRequest) -> JsonResponse:
    try:
        data = _json_body(request)
        message = data.get("message")
        mode = data.get("mode", "mock")
        payload = data.get("payload")
        history = data.get("history", [])
        if not isinstance(message, str):
            return _error("'message' must be a string", status=400)
        if mode not in {"rule", "mock", "openai"}:
            return _error("'mode' must be 'rule', 'mock', or 'openai'", status=400)
        if not isinstance(payload, dict):
            return _error("'payload' must be an object", status=400)
        if not isinstance(history, list):
            return _error("'history' must be a list", status=400)
        clean_history = [
            {"role": str(item.get("role", "")), "content": str(item.get("content", ""))}
            for item in history
            if isinstance(item, dict)
        ]
        validations = validate_tutor_payload(payload)
        choices: list[str] = []
        current_step_id: str | None = None
        if mode == "openai":
            reply = openai_tutor_response(payload, message, clean_history)
        elif mode == "rule":
            rule_response = rule_tutor_response(payload, message, clean_history)
            if isinstance(rule_response, dict):
                reply = str(rule_response.get("reply", ""))
                raw_choices = rule_response.get("choices", [])
                choices = [str(choice) for choice in raw_choices] if isinstance(raw_choices, list) else []
                raw_step_id = rule_response.get("current_step_id")
                current_step_id = raw_step_id if isinstance(raw_step_id, str) else None
            else:
                reply = rule_response
        else:
            reply = mock_tutor_response(payload, message)
    except EnvironmentError as exc:
        return _error(str(exc), status=400)
    except ImportError as exc:
        return _error(str(exc), status=500)
    except Exception as exc:
        return _error(str(exc), status=500)
    return JsonResponse(
        {
            "ok": True,
            "reply": reply,
            "choices": choices,
            "current_step_id": current_step_id,
            "checks": [check.__dict__ for check in validations],
            **tutor_env_status(),
        }
    )


@require_POST
def tutor_preview_speech(request: HttpRequest) -> HttpResponse | JsonResponse:
    try:
        data = _json_body(request)
        text = data.get("text")
        locale = data.get("locale", "ko-KR")
        payload = data.get("payload")
        if not isinstance(text, str):
            return _error("'text' must be a string", status=400)
        if not isinstance(locale, str):
            return _error("'locale' must be a string", status=400)
        if payload is not None and not isinstance(payload, dict):
            return _error("'payload' must be an object", status=400)
        locale = tutor_speech_locale(payload, fallback=locale)
        audio, content_type = openai_tutor_speech(text, locale)
    except EnvironmentError as exc:
        return _error(str(exc), status=400)
    except ImportError as exc:
        return _error(str(exc), status=500)
    except ValueError as exc:
        return _error(str(exc), status=400)
    except Exception as exc:
        return _error(str(exc), status=500)
    response = HttpResponse(audio, content_type=content_type)
    response["Cache-Control"] = "no-store"
    return response


def _canvas_presentation(artifacts):
    from types import SimpleNamespace
    from modu_math_web.learning.services.assignment_content import input_schema
    from modu_math_web.learning.services.canvas_presentation import project_canvas
    from modu_math_web.learning.services.student_presentation import presentation_contract, student_prompt

    layout = artifacts.get("layout")
    renderer = artifacts.get("renderer")
    semantic = artifacts.get("semantic")
    if not all(isinstance(value, dict) for value in (layout, renderer, semantic)):
        return None
    problem = SimpleNamespace(
        answer=semantic.get("answer") or {}, semantic_data=semantic,
        layout_data=layout, renderer_data=renderer,
    )
    schema = input_schema(problem)
    _, canvas = project_canvas(
        renderer.get("elements", []), layout, renderer.get("view_box"),
        presentation_contract(problem, schema), schema, student_prompt(problem),
    )
    return canvas


@require_GET
def problem_detail(_: HttpRequest, problem_id: str) -> JsonResponse:
    try:
        detail = read_problem_detail(problem_id)
        detail["canvas_presentation"] = _canvas_presentation(detail)
    except ValueError as exc:
        return _error(str(exc), status=400)
    except FileNotFoundError as exc:
        return _error(str(exc), status=404)
    except Exception as exc:
        return _error(str(exc), status=500)
    return JsonResponse(detail)


@require_http_methods(["GET", "POST"])
def student_preview(request: HttpRequest, problem_id: str) -> JsonResponse:
    from .services.student_preview import preview_content, saved_student_preview
    try:
        if request.method == "GET":
            payload = preview_content(problem_id)
        else:
            data = _json_body(request)
            problem, _, revision = saved_student_preview(problem_id)
            if data.get("revision") != revision:
                return _error("문제가 변경되었습니다. 미리보기를 닫고 다시 열어주세요.", status=409)
            if "answer" not in data:
                raise ValueError("답안을 입력해주세요.")
            payload = {"correct": problem.check_answer(data["answer"])}
    except (ValueError, TypeError) as exc:
        return _error(str(exc), status=400)
    except FileNotFoundError as exc:
        return _error(str(exc), status=404)
    response = JsonResponse(payload)
    response["Cache-Control"] = "no-store"
    return response


_BANK_ASSET_IMAGE_EXTENSIONS = (".png", ".jpg", ".jpeg", ".webp", ".svg")


def _find_studio_source_blob_response(problem_id: str, artifact_base: str) -> HttpResponse | None:
    try:
        from django.db.models import Q
        from modu_math_web.learning.models import StudioSourceProblem
        from modu_math_web.problem_bank.source_images import read_source_blob

        normalized = problem_id.strip().strip("/")
        item = StudioSourceProblem.objects.filter(editor_id=normalized).first()
        if item is None and artifact_base and artifact_base != "problem":
            png_name = f"{artifact_base}.png"
            candidates = list(
                StudioSourceProblem.objects.filter(
                    Q(source_reference__iendswith=f"/{png_name}")
                    | Q(source_reference__iexact=png_name)
                    | Q(title=artifact_base)
                )[:5]
            )
            if len(candidates) == 1:
                item = candidates[0]
            elif len(candidates) > 1:
                expected_rel = normalized.removesuffix(".dsl.py") + ".png"
                expected_no_lang = expected_rel.split("/", 1)[1] if "/" in expected_rel else expected_rel
                item = next(
                    (
                        c
                        for c in candidates
                        if c.source_reference in {expected_rel, expected_no_lang}
                        or expected_rel.endswith("/" + c.source_reference.lstrip("/"))
                    ),
                    candidates[0],
                )
        if item is None or not item.image_hash:
            return None
        data = read_source_blob("source", item.image_hash)
        response = HttpResponse(data, content_type="image/webp")
        response["X-Content-Type-Options"] = "nosniff"
        return response
    except Exception:
        return None


@require_GET
def problem_asset(_: HttpRequest, problem_id: str, filename: str) -> FileResponse | HttpResponse | JsonResponse:
    try:
        if not filename or "/" in filename or "\\" in filename or filename in {".", ".."}:
            return _error("invalid asset filename", status=400)
        paths = None
        try:
            paths = resolve_problem_paths(problem_id)
            base_dir = paths.base_dir.resolve()
            artifact_base = paths.artifact_base
        except FileNotFoundError:
            if filename != "input.png" and not filename.lower().endswith(_BANK_ASSET_IMAGE_EXTENSIONS):
                return _error("asset not found", status=404)
            base_dir, artifact_base = resolve_problem_asset_location(problem_id)

        asset_path = (base_dir / filename).resolve()
        if paths is not None:
            from modu_math.dsl.problem_store import consolidated
            from .services.artifact_cache import artifact_key, get_artifacts
            key = artifact_key(filename, paths.artifact_base)
            if key and consolidated(paths.dsl_path):
                value = get_artifacts(paths).get(key)
                if value is None:
                    return _error("asset not found", status=404)
                if key == "svg":
                    return HttpResponse(value, content_type="image/svg+xml")
                if key == "solvable" and ".solvable.v" in filename:
                    version = filename.split(".solvable.", 1)[1].removesuffix(".json")
                    if value.get("schema") != "modu.solvable." + version:
                        return _error("asset not found", status=404)
                return JsonResponse(value)
        if asset_path.parent != base_dir:
            return _error("invalid asset path", status=400)
        if (not asset_path.exists() or not asset_path.is_file()) and filename == "input.png" and artifact_base:
            stem_candidate = (base_dir / f"{artifact_base}.png").resolve()
            if stem_candidate.parent == base_dir and stem_candidate.exists() and stem_candidate.is_file():
                asset_path = stem_candidate
        if not asset_path.exists() or not asset_path.is_file():
            if filename == "input.png":
                b2_response = _find_studio_source_blob_response(problem_id, artifact_base)
                if b2_response is not None:
                    return b2_response
            return _error("asset not found", status=404)
    except ValueError as exc:
        return _error(str(exc), status=400)
    except FileNotFoundError as exc:
        return _error(str(exc), status=404)
    except Exception as exc:
        return _error(str(exc), status=500)

    content_type = mimetypes.guess_type(asset_path.name)[0] or "application/octet-stream"
    return FileResponse(asset_path.open("rb"), content_type=content_type)


@require_POST
def save_dsl(request: HttpRequest, problem_id: str) -> JsonResponse:
    try:
        data = _json_body(request)
        dsl = data.get("dsl")
        if not isinstance(dsl, str):
            return _error("'dsl' must be a string", status=400)
        if not dsl.strip():
            return _error("'dsl' must not be empty", status=400)
        _, dsl = save_problem_dsl(problem_id, dsl)
    except ValueError as exc:
        return _error(str(exc), status=400)
    except FileNotFoundError as exc:
        return _error(str(exc), status=404)
    except Exception as exc:
        return _error(str(exc), status=500)
    return JsonResponse({"ok": True, "problem_id": problem_id, "dsl": dsl})


@require_POST
def format_dsl(request: HttpRequest, problem_id: str) -> JsonResponse:
    try:
        _, dsl = format_problem_dsl(problem_id)
    except ValueError as exc:
        return _error(str(exc), status=400)
    except FileNotFoundError as exc:
        return _error(str(exc), status=404)
    except Exception as exc:
        return _error(str(exc), status=500)
    return JsonResponse({"ok": True, "problem_id": problem_id, "dsl": dsl})


@require_POST
def build_problem(_: HttpRequest, problem_id: str) -> JsonResponse:
    try:
        result, artifacts = build_with_artifacts(problem_id)
        canvas = _canvas_presentation(artifacts) if result.ok else None
    except ValueError as exc:
        return _error(str(exc), status=400)
    except FileNotFoundError as exc:
        return _error(str(exc), status=404)
    except Exception as exc:
        return _error(str(exc), status=500)

    payload: dict[str, Any] = {
        "ok": result.ok,
        "problem_id": problem_id,
        "stdout": result.stdout,
        "stderr": result.stderr,
        # Stale artifacts can be very large (SVGs may contain embedded fonts)
        # and are not useful to a client when this build failed.
        "artifacts": artifacts if result.ok else {},
        "canvas_presentation": canvas,
    }
    if not result.ok:
        payload["error"] = result.error or "build failed"
        return JsonResponse(payload, status=500)
    return JsonResponse(payload)


@require_POST
def layout_patch(request: HttpRequest, problem_id: str) -> JsonResponse:
    try:
        data = _json_body(request)
        patches = data.get("patches")
        if not isinstance(patches, list):
            return _error("'patches' must be a list", status=400)
        format_source = data.get("format", True)
        if not isinstance(format_source, bool):
            return _error("'format' must be a boolean", status=400)
        fast_overrides = data.get("fast", False)
        if not isinstance(fast_overrides, bool):
            return _error("'fast' must be a boolean", status=400)
        dsl_text, applied = apply_layout_patches(
            problem_id,
            patches,
            format_source=format_source,
            fast_overrides=fast_overrides,
        )
    except DslPatchError as exc:
        return _error(str(exc), status=400)
    except ValueError as exc:
        return _error(str(exc), status=400)
    except FileNotFoundError as exc:
        return _error(str(exc), status=404)
    except Exception as exc:
        return _error(str(exc), status=500)

    return JsonResponse(
        {
            "ok": True,
            "problem_id": problem_id,
            "applied": [a.__dict__ for a in applied],
            "dsl": dsl_text,
        }
    )


@require_POST
def tutor_flow(request: HttpRequest, problem_id: str) -> JsonResponse:
    try:
        data = _json_body(request)
        flow = data.get("tutor_flow")
        format_source = data.get("format", False)
        if not isinstance(format_source, bool):
            return _error("'format' must be a boolean", status=400)
        build_requested = data.get("build", True)
        if not isinstance(build_requested, bool):
            return _error("'build' must be a boolean", status=400)
        dsl_text, normalized = save_tutor_renderer_flow(problem_id, flow, format_source=format_source)
    except DslPatchError as exc:
        return _error(str(exc), status=400)
    except ValueError as exc:
        return _error(str(exc), status=400)
    except FileNotFoundError as exc:
        return _error(str(exc), status=404)
    except Exception as exc:
        return _error(str(exc), status=500)

    payload: dict[str, Any] = {
        "ok": True,
        "problem_id": problem_id,
        "tutor_flow": normalized,
        "dsl": dsl_text,
        "built": False,
        "artifacts": {},
    }
    if not build_requested:
        return JsonResponse(payload)

    result, artifacts = build_with_artifacts(problem_id)
    payload.update(
        {
            "ok": result.ok,
            "built": result.ok,
            "stdout": result.stdout,
            "stderr": result.stderr,
            "artifacts": artifacts if result.ok else {},
        }
    )
    if not result.ok:
        payload["error"] = result.error or "hint build failed"
        return JsonResponse(payload, status=500)
    return JsonResponse(payload)


@require_POST
def answer_review(request: HttpRequest, problem_id: str) -> JsonResponse:
    from .services.answer_review import save_answer_review
    try:
        body = _json_body(request)
        review = save_answer_review(problem_id, body.get("review"))
        sync_results = []
        if body.get("propagate") is True:
            from .services.answer_review_sync import (
                all_translation_languages,
                sync_answer_reviews,
            )

            languages = all_translation_languages(problem_id)
            if languages:
                sync_results = sync_answer_reviews(
                    problem_id, {"languages": languages}
                )
        return JsonResponse(
            {"ok": True, "review": review, "sync_results": sync_results}
        )
    except ValueError as exc:
        return _error(str(exc), status=400)
    except FileNotFoundError as exc:
        return _error(str(exc), status=404)


@require_POST
def placement_sync(request: HttpRequest, problem_id: str) -> JsonResponse:
    from .services.placement_sync import sync_text_placements
    try:
        return JsonResponse({"results": sync_text_placements(problem_id, _json_body(request))})
    except ValueError as exc:
        return _error(str(exc), status=400)
    except FileNotFoundError as exc:
        return _error(str(exc), status=404)


@require_POST
def answer_review_sync(request: HttpRequest, problem_id: str) -> JsonResponse:
    from .services.answer_review_sync import sync_answer_reviews
    try:
        return JsonResponse({"results": sync_answer_reviews(problem_id, _json_body(request))})
    except ValueError as exc:
        return _error(str(exc), status=400)
    except FileNotFoundError as exc:
        return _error(str(exc), status=404)


@require_POST
def choice_groups(request: HttpRequest, problem_id: str) -> JsonResponse:
    from .services.choice_groups import save_choice_groups
    try:
        groups = save_choice_groups(problem_id, _json_body(request).get('choice_groups'))
        return JsonResponse({'ok': True, 'choice_groups': groups})
    except ValueError as exc:
        return _error(str(exc), status=400)
    except FileNotFoundError as exc:
        return _error(str(exc), status=404)


@require_POST
def layout_patch_and_build(request: HttpRequest, problem_id: str) -> JsonResponse:
    patch_response = layout_patch(request, problem_id)
    if patch_response.status_code != 200:
        return patch_response

    try:
        result, artifacts = build_with_artifacts(problem_id)
    except Exception as exc:
        return _error(str(exc), status=500)

    payload: dict[str, Any] = json.loads(patch_response.content.decode("utf-8"))
    payload.update(
        {
            "build": {
                "ok": result.ok,
                "stdout": result.stdout,
                "stderr": result.stderr,
            },
            "artifacts": artifacts if result.ok else {},
        }
    )
    if not result.ok:
        payload["ok"] = False
        payload["build"]["error"] = result.error or "build failed"
        return JsonResponse(payload, status=500)
    return JsonResponse(payload)
