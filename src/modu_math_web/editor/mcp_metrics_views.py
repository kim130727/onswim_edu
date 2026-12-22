"""Local-only MCP authoring metrics endpoint for the offline editor dashboard."""

from __future__ import annotations

from collections import Counter
from pathlib import Path

from django.conf import settings
from django.http import HttpRequest, JsonResponse
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_GET
from modu_math.pipeline.author_contracts import summarize as summarize_checks

from .services.mcp_metrics import default_metrics_path, summarize
from .services.contract_audit import audit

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
    if request.GET.get("view") == "contracts":
        root = Path(settings.PROBLEMS_ROOT)
        if not root.is_dir():
            return JsonResponse({"ok": False, "error": "문항 폴더를 찾을 수 없습니다."}, status=404)
        counts = Counter()
        rules = Counter()
        issues = []
        full = request.GET.get("quality") == "1"
        for item in audit(root, full=full):
            checks = list(item.get("checks", [item]))
            if full:
                visual = item.get("visual", {})
                score = item.get("quality", {})
                if visual.get("status") != "MATCH":
                    message = visual.get("message", "원본 비교 자료가 없습니다.")
                    if "ink_difference" in visual:
                        message = f"원본과 배치 차이 {visual['ink_difference']:.1%} · 시각 검토 필요"
                    checks.append({"id": "visual.source", "message": message,
                                   "status": "ERROR" if visual.get("status") == "ERROR" else "NOT_CHECKED"})
                if not score.get("passed") or score.get("metrics", {}).get("out_of_bounds_count"):
                    checks.append({"id": "layout.quality", "status": "FAIL" if "passed" in score else "ERROR",
                                   "message": f"품질 점수 {score.get('auto_score', '미확인')} · 배치와 계약 확인 필요"})
            counts[summarize_checks(checks, include_optional=True)["status"] if full else item["status"]] += 1
            for check in checks:
                status = check["status"]
                if status == "PASS" or (not full and not check.get("required", True)):
                    continue
                rule = check.get("id", "audit")
                rules[rule] += 1
                path = item["path"]
                editor_id = None
                if (root / (path + ".dsl.py")).is_file():
                    editor_id = path.removesuffix("/problem") if path.endswith("/problem") else path + ".dsl.py"
                issues.append({"path": path, "editor_id": editor_id, "rule": rule,
                               "status": status, "message": check.get("message", "")[:300]})
        return JsonResponse({"ok": True, "counts": counts, "rules": rules, "issues": issues, "quality": full})
    try:
        limit = max(1, min(int(request.GET.get("limit", "50")), 200))
    except ValueError:
        limit = 50
    return JsonResponse(summarize(default_metrics_path(), limit=limit))
