from __future__ import annotations

import logging

from django.conf import settings
from django.db import DatabaseError
from django.http import HttpResponse, HttpResponseRedirect, JsonResponse
from rest_framework.exceptions import AuthenticationFailed

from .authentication import EditorTokenAuthentication
from .platform_permissions import is_manager

logger = logging.getLogger(__name__)

class EditorAccessMiddleware:
    """Local authoring stays available; production authoring APIs and assets require teacher role.

    DEBUG=True is a trusted local development mode, never a student deployment.
    In production (DEBUG=False):
    - Editor APIs (/api/editor/), web views (/editor/, /editor-konva/),
      and legacy Flutter editor static assets (/static/editor_next/flutter_editor/)
      require an authenticated manager (teacher or admin).
    - Session cookie (modu_editor_session) is strictly scoped to GET/HEAD requests
      for assets (/api/editor/assets/ and /static/editor_next/flutter_editor/).
      Authoring API JSON queries and mutations must provide a direct Token header.
    - Students and unauthenticated users are strictly forbidden from accessing
      raw problem DSLs, authoring assets, and answer bundles.
    """

    PROTECTED_PREFIXES = (
        "/api/editor/",
        "/editor-konva/",
    )

    COOKIE_ALLOWED_PREFIXES = (
        "/editor-konva/",
        "/api/editor/assets/",
    )

    FORBIDDEN_FILE_PATTERNS = (
        ".dsl.py",
        ".semantic.json",
        ".solvable.json",
        "generated/examples/",
    )

    def __init__(self, get_response):
        self.get_response = get_response

    def _is_protected_path(self, path: str) -> bool:
        if path.startswith(self.PROTECTED_PREFIXES):
            return True
        path_lower = path.lower()
        if any(pat in path_lower for pat in self.FORBIDDEN_FILE_PATTERNS):
            return True
        return False

    def __call__(self, request):
        if (
            settings.DEBUG
            and request.path.startswith("/api/editor/")
            and request.headers.get("Authorization")
        ):
            try:
                credentials = EditorTokenAuthentication().authenticate(request)
                if credentials:
                    request.user = credentials[0]
                    if not is_manager(request.user):
                        return JsonResponse(
                            {"detail": "Teacher permission required"}, status=403
                        )
            except AuthenticationFailed:
                return JsonResponse({"detail": "Authentication required"}, status=401)
        if not settings.DEBUG and self._is_protected_path(request.path):
            user = None
            if getattr(request, "user", None) and request.user.is_authenticated:
                user = request.user
            else:
                try:
                    credentials = EditorTokenAuthentication().authenticate(request)
                    if credentials:
                        user = credentials[0]
                except AuthenticationFailed:
                    pass

                # Allow signed cookie only for static/asset GET/HEAD requests
                if (
                    user is None
                    and not request.headers.get("Authorization")
                    and request.method in {"GET", "HEAD"}
                    and request.path.startswith(self.COOKIE_ALLOWED_PREFIXES)
                ):
                    key = request.get_signed_cookie(
                        "modu_editor_session",
                        default="",
                        salt="modu.editor.session.v1",
                        max_age=3600,
                    )
                    if key:
                        try:
                            user, _ = EditorTokenAuthentication().authenticate_credentials(key)
                        except AuthenticationFailed:
                            pass

            if user is None:
                if request.path == "/editor-konva/":
                    if settings.PROBLEM_BANK_WEB_EDITOR and request.method == "GET":
                        return self.get_response(request)
                    return HttpResponseRedirect("/teacher/")
                if request.path.startswith("/api/"):
                    return JsonResponse(
                        {"detail": "Authentication required"}, status=401
                    )
                return HttpResponse("Authentication required", status=401)

            request.user = user
            if not is_manager(user):
                if request.path.startswith("/api/"):
                    return JsonResponse(
                        {"detail": "Teacher permission required"}, status=403
                    )
                return HttpResponse("Teacher permission required", status=403)

        return self.process_response(request, self.get_response(request))

    def process_view(self, request, view_func, view_args, view_kwargs):
        problem_id = view_kwargs.get("problem_id")
        if not problem_id or not request.path.startswith("/api/editor/"):
            return None
        if getattr(request.resolver_match, "url_name", None) in {
            "editor-problem-reviews", "editor-problem-review-screenshot",
        }:
            # The view checks the registered publication and its owner. Bank
            # publications can exist without a file on the editor server.
            return None
        user = getattr(request, "user", None)
        if settings.DEBUG and not (user and user.is_authenticated):
            return None
        from modu_math_web.problem_bank.views import editor_enabled

        bank_route = request.path.startswith("/api/editor/problem-bank/editor/")
        asset_route = request.path.startswith("/api/editor/assets/")
        if not settings.DEBUG and (bank_route or request.path.endswith("/publication/")) and editor_enabled(
            request, allow_review_teacher=bank_route,
        ):
            return None
        from modu_math_web.editor.services.problems import resolve_problem_paths
        from .services.authoring_access import may_author

        try:
            paths = resolve_problem_paths(problem_id)
        except (ValueError, FileNotFoundError):
            if asset_route and editor_enabled(request, allow_review_teacher=True):
                return None
            return JsonResponse({"detail": "문제를 찾을 수 없습니다."}, status=404)
        if not user or not user.is_authenticated or not may_author(user, paths):
            if asset_route and editor_enabled(request, allow_review_teacher=True):
                return None
            return JsonResponse({"detail": "문제를 찾을 수 없습니다."}, status=404)
        return None

    def process_response(self, request, response):
        # Successful editor builds update the same owned DB record; publishing is explicit.
        if (
            request.method == "POST"
            and request.path.startswith("/api/editor/problems/")
            and response.status_code == 200
            and (
                settings.DEBUG
                or getattr(getattr(request, "user", None), "is_authenticated", False)
            )
        ):
            import json
            from modu_math_web.editor.services.problems import resolve_problem_paths
            from .services.authoring_access import sync_authored_artifacts

            try:
                payload = json.loads(response.content)
            except (ValueError, AttributeError):
                return response
            if (
                payload.get("ok")
                and payload.get("artifacts")
                and payload.get("problem_id")
            ):
                try:
                    sync_authored_artifacts(
                        resolve_problem_paths(payload["problem_id"]), payload["artifacts"]
                    )
                except DatabaseError:
                    logger.exception("Editor database sync failed for %s", payload["problem_id"])
                    response = JsonResponse({
                        "ok": False,
                        "problem_id": payload["problem_id"],
                        "stage": "database_sync",
                        "error": (
                            "Build completed, but database synchronization failed. "
                            "Your source changes are saved. Please retry the build."
                        ),
                        "artifacts": {},
                    }, status=503)
        if (
            request.path.startswith(
                ("/api/editor/", "/api/v1/problems/", "/api/v1/student/")
            )
            and not (
                request.path.startswith("/api/editor/studio/sources/blobs/")
                and "immutable" in response.get("Cache-Control", "")
            )
        ):
            response["Cache-Control"] = "private, no-store"
        return response
