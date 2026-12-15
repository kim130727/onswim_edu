from __future__ import annotations

import hashlib
import os
import re
from functools import lru_cache
from pathlib import Path

from django.conf import settings
from django.contrib.staticfiles import finders
from django.http import FileResponse, HttpRequest, HttpResponse, JsonResponse
from django.shortcuts import render
from django.views.decorators.cache import never_cache
from django.views.decorators.csrf import csrf_protect
from django.views.decorators.http import require_GET, require_POST
from rest_framework.authtoken.models import Token

from modu_math_web.learning.platform_permissions import is_manager
from modu_math_web.learning.serializers import LoginSerializer

_ASSET_ROOT = (
    Path(__file__).resolve().parent / "static" / "editor_next" / "konva_assets"
)


def _student_asset_root() -> Path:
    if settings.STUDENT_STATIC_ROOT:
        return Path(settings.STUDENT_STATIC_ROOT) / "editor_next" / "student_app"
    return _ASSET_ROOT.with_name("student_app")


@lru_cache(maxsize=8)
def _fingerprint_asset(path: str, modified_ns: int, size: int) -> str:
    del modified_ns, size
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()[:12]


def _editor_bundle(entry: str, script: str, stylesheet: str) -> tuple[list[str], str]:
    prefix = "editor_next/konva_assets/"
    built_page = finders.find(prefix + entry)
    styles = (
        re.findall(
            rf'href="/static/({prefix}[\w.-]+\.css)"',
            Path(built_page).read_text(encoding="utf-8"),
        )
        if built_page
        else []
    ) or [prefix + stylesheet]
    fingerprints: list[str] = []
    for name in [prefix + script, *styles]:
        asset = Path(finders.find(name) or (_ASSET_ROOT / Path(name).name))
        stat = asset.stat()
        fingerprints.append(
            _fingerprint_asset(str(asset), stat.st_mtime_ns, stat.st_size)
        )
    return styles, hashlib.sha256(":".join(fingerprints).encode()).hexdigest()[:12]


def student_app_asset_version() -> str:
    root = _student_asset_root()
    index = root / "index.html"
    if not index.exists():
        return "missing"
    stat = index.stat()
    return _fingerprint_asset(str(index), stat.st_mtime_ns, stat.st_size)


@require_GET
def student_workspace(request: HttpRequest):
    index = _student_asset_root() / "index.html"
    if not index.is_file():
        return HttpResponse("학생 학습 화면을 준비하고 있습니다.", status=503)
    html = index.read_text(encoding="utf-8")
    if "<base " not in html.lower():
        if "<head>" in html:
            html = html.replace(
                "<head>",
                '<head>\n    <base href="/static/editor_next/student_app/" />',
                1,
            )
        else:
            html = '<base href="/static/editor_next/student_app/" />\n' + html
    response = HttpResponse(html, content_type="text/html; charset=utf-8")
    response["Cache-Control"] = "no-cache"
    return response


@require_GET
def teacher_workspace(request: HttpRequest, *, editor_login=False):
    styles, version = _editor_bundle("teacher.html", "teacher.js", "teacher.css")
    return render(
        request,
        "editor_next/teacher.html",
        {
            "editor_login": editor_login,
            "teacher_styles": styles,
            "teacher_asset_version": version,
        },
    )


@require_GET
@never_cache
@csrf_protect
def editor_konva(request: HttpRequest):
    from modu_math_web.problem_bank.views import editor_enabled

    user = getattr(request, "user", None)
    if not settings.DEBUG and settings.PROBLEM_BANK_WEB_EDITOR and not (user and user.is_authenticated):
        return teacher_workspace(request, editor_login=True)

    styles, version = _editor_bundle("index.html", "editor-konva.js", "editor-konva.css")
    bank_enabled = editor_enabled(request, allow_review_teacher=True)
    hosted_studio = settings.STUDIO_HOSTED_WORKFLOW and bank_enabled
    return render(
        request,
        "editor_next/konva.html",
        {
            "editor_styles": styles,
            "editor_asset_version": version,
            "student_app_version": student_app_asset_version(),
            "local_editor": settings.DEBUG,
            "local_editor_login": local_editor_login_enabled(request),
            "problem_bank_enabled": bank_enabled,
            "hosted_studio": hosted_studio,
            "linked_studio_editor": hosted_studio and bool(getattr(user, "review_teacher_identity", None)),
            "studio_enabled": settings.DEBUG and bool(settings.STUDIO_DB_PATH or settings.STUDIO_POSTGRES_URL),
        },
    )


@require_GET
@never_cache
@csrf_protect
def editor_v2(request: HttpRequest):
    from modu_math_web.problem_bank.views import editor_enabled

    user = getattr(request, "user", None)
    if not settings.DEBUG and settings.PROBLEM_BANK_WEB_EDITOR and not (user and user.is_authenticated):
        return teacher_workspace(request, editor_login=True)

    styles, version = _editor_bundle("editor-v2.html", "editor-v2.js", "editor-v2.css")
    bank_enabled = editor_enabled(request, allow_review_teacher=True)
    hosted_studio = settings.STUDIO_HOSTED_WORKFLOW and bank_enabled
    return render(
        request,
        "editor_next/editor_v2.html",
        {
            "editor_styles": styles,
            "editor_asset_version": version,
            "student_app_version": student_app_asset_version(),
            "local_editor": settings.DEBUG,
            "local_editor_login": local_editor_login_enabled(request),
            "problem_bank_enabled": bank_enabled,
            "hosted_studio": hosted_studio,
            "linked_studio_editor": hosted_studio and bool(getattr(user, "review_teacher_identity", None)),
            "studio_enabled": settings.DEBUG and bool(settings.STUDIO_DB_PATH or settings.STUDIO_POSTGRES_URL),
        },
    )


def local_editor_login_enabled(request: HttpRequest) -> bool:
    port = os.environ.get("MODU_WEB_PORT", "8080")
    return (
        settings.DEBUG
        and os.environ.get("MODU_LOCAL_EDITOR_LOGIN") == "true"
        and request.get_host() in {f"localhost:{port}", f"127.0.0.1:{port}"}
        and bool(os.environ.get("MODU_LOCAL_EDITOR_USERNAME"))
        and bool(os.environ.get("MODU_LOCAL_EDITOR_PASSWORD"))
    )


@require_POST
@never_cache
@csrf_protect
def local_editor_sign_in(request: HttpRequest):
    if not local_editor_login_enabled(request):
        return HttpResponse(status=404)
    if request.headers.get("Origin") != f"{request.scheme}://{request.get_host()}":
        return HttpResponse(status=403)

    serializer = LoginSerializer(
        data={
            "username": os.environ["MODU_LOCAL_EDITOR_USERNAME"],
            "password": os.environ["MODU_LOCAL_EDITOR_PASSWORD"],
        },
        context={"request": request},
    )
    if not serializer.is_valid() or not is_manager(serializer.validated_data["user"]):
        return HttpResponse(status=403)

    token, _ = Token.objects.get_or_create(user=serializer.validated_data["user"])
    return JsonResponse({"token": token.key})
