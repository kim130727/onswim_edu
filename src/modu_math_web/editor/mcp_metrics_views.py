"""Local-only MCP authoring metrics endpoint for the offline editor dashboard."""

from __future__ import annotations

from django.conf import settings
from django.http import HttpRequest, JsonResponse
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_GET

from .services.mcp_metrics import default_metrics_path, summarize

_LOOPBACK = {"127.0.0.1", "localhost", "::1", "[::1]"}


def _is_local(request: HttpRequest) -> bool:
    host = request.get_host().rsplit(":", 1)[0] if not request.get_host().startswith("[") \
        else request.get_host().split("]")[0] + "]"
    return host in _LOOPBACK and request.META.get("REMOTE_ADDR") in {"127.0.0.1", "::1"}


@require_GET
@never_cache
def mcp_metrics(request: HttpRequest) -> JsonResponse:
    if not settings.DEBUG or not _is_local(request):
        return JsonResponse({"ok": False, "error": "로컬 에디터에서만 사용할 수 있습니다."}, status=404)
    try:
        limit = max(1, min(int(request.GET.get("limit", "50")), 200))
    except ValueError:
        limit = 50
    return JsonResponse(summarize(default_metrics_path(), limit=limit))
