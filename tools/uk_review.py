"""Local navigation for the existing Django editor and student app."""
from pathlib import Path

from django.core.management import call_command
from django.http import HttpResponse
from django.middleware.csrf import get_token
from django.template import engines
from django.urls import path
from django.views.decorators.http import require_GET

from modu_math.dsl.problem_store import virtual_paths


def serve(folder):
    from modu_math_web.urls import urlpatterns
    root = folder / "examples/problems"

    @require_GET
    def index(request):
        rows = {p.name.removesuffix(".dsl.py"): p.relative_to(root).as_posix()
                for p in virtual_paths(root)}
        pid = request.GET.get("id")
        if pid and pid not in rows:
            return HttpResponse("Unknown draft", status=404)
        template = Path(__file__).with_suffix(".html").read_text(encoding="utf-8")
        data = {"rows": sorted(rows.items()), "selected": rows.get(pid), "token": get_token(request)}
        return HttpResponse(engines["django"].from_string(template).render(data))

    urlpatterns.insert(0, path("uk-review/", index))
    print("http://127.0.0.1:8097/uk-review/", flush=True)
    call_command("runserver", "127.0.0.1:8097", use_reloader=False)
