"""Only serve an applied, still-public Studio revision. Never accept an object path."""

import os
from collections import defaultdict
from django.db import transaction
from django.db.models import F, Value, CharField
from django.db.models.functions import Cast, Concat
from django.http import Http404, HttpResponse, JsonResponse
from django.views.decorators.http import require_GET
from django.views.decorators.cache import never_cache
from modu_math_web.problem_bank.object_storage import (
    bucket,
    verified,
    StorageError,
    mode,
)
from modu_math_web.problem_bank.repository import digest, encode
from modu_math_web.problem_bank.studio_release import release_source_paths
from ..models import PublishedObject
from .assignment_content import freeze_images
from .assignments import student_problem
from .problem_access import public_problems, studio_provenance_condition


def eligible():
    return public_problems().filter(studio_provenance_condition())


def projections():
    return PublishedObject.objects.filter(
        active=True,
        problem__in=eligible(),
        release__student_applied_at__isnull=False,
        revision=Concat(
            Value("studio:"),
            Cast(F("problem__studio_approved_revision"), CharField()),
            Value(":"),
            F("problem__studio_approved_sha256"),
            output_field=CharField(),
        ),
    ).select_related("release")


def public_bytes(problem):
    content = freeze_images(student_problem(problem), problem)
    content.pop("owner_name", None)

    def check(node):
        if isinstance(node, dict):
            for k, v in node.items():
                if k.lower() in {
                    "answer",
                    "_answer",
                    "solution",
                    "correct_answer",
                    "correctanswer",
                    "review",
                    "_review_version",
                    "dsl",
                    "author",
                    "editor_id",
                    "explanation",
                    "solvable_data",
                    "is_correct",
                    "owner_name",
                }:
                    raise ValueError("Unexpected private field in student content")
                check(v)
        elif isinstance(node, list):
            for item in node:
                check(item)

    check(content)
    return encode(content).encode()


def entry(row):
    return dict(
        id=row.problem_id,
        version=row.revision,
        grade=row.grade,
        semester=row.semester,
        unit=row.unit,
        hash=row.sha256,
        storageKey=row.storage_key,
    )


def coordinate(value):
    text = str(value)
    return int(text) if len(text) <= 5 and text.isdecimal() and int(text) < 32768 else 0


def publish(record, manifest, store):
    if (
        not record.student_applied_at
        or record.manifest_version != manifest["version"]
        or record.build_id != manifest["build_id"]
    ):
        raise ValueError("Require the exact applied Studio release")
    items = {x["static_id"]: x for x in manifest["items"] if x["review_visible"]}
    if not items or len(items) != record.review_problem_count:
        raise ValueError("Incomplete public release")
    rows = []
    groups = defaultdict(list)
    for problem in (
        eligible()
        .filter(pk__in=items)
        .select_related("publication")
        .order_by("pk")
        .iterator(chunk_size=100)
    ):
        item = items[problem.pk]
        if (
            problem.publication.source_path
            not in release_source_paths(item["editor_id"])
            or problem.problem_id != item["problem_key"]
            or problem.language != item["language"]
            or problem.content_revision != f"studio:{item['revision']}:{item['sha256']}"
        ):
            raise ValueError("Approval mismatch")
        raw = public_bytes(problem)
        sha = digest(raw)
        key = f"problems/{problem.pk}/{item['revision']}/{sha}.json"
        verified(store, key, raw)
        row = PublishedObject(
            problem=problem,
            release=record,
            revision=problem.content_revision,
            storage_key=key,
            sha256=sha,
            size=len(raw),
            grade=problem.grade or 0,
            semester=coordinate(problem.catalog_data.get("semester")),
            unit=coordinate(problem.catalog_data.get("unit_number")),
        )
        rows.append(row)
        groups[row.grade, row.semester, row.unit].append(entry(row))
    if len(rows) != len(items):
        raise ValueError("A public problem is no longer approved")

    def index(path, **data):
        raw = encode(dict(schemaVersion=1, releaseId=record.build_id, **data)).encode()
        key = f"manifests/{record.manifest_version}/{path}.json"
        verified(store, key, raw)
        return dict(storageKey=key, hash=digest(raw))

    grades = defaultdict(list)
    for (g, s, u), entries in sorted(groups.items()):
        grades[g].append(
            dict(semester=s, unit=u, **index(f"{g}/{s}/{u}", problems=entries))
        )
    index(
        "root",
        grades=[
            dict(grade=g, **index(str(g), units=units)) for g, units in grades.items()
        ],
    )
    with transaction.atomic():
        current = dict(
            eligible()
            .select_for_update()
            .filter(pk__in=items)
            .values_list("id", "updated_at")
        )
        if any(current.get(r.problem_id) != r.problem.updated_at for r in rows):
            raise ValueError("Student data changed during publication")
        PublishedObject.objects.filter(active=True).update(active=False)
        PublishedObject.objects.bulk_create(rows, ignore_conflicts=True)
        saved = PublishedObject.objects.filter(release=record)
        if {r.problem_id: entry(r) for r in saved} != {
            r.problem_id: entry(r) for r in rows
        }:
            raise ValueError("Published release changed")
        saved.update(active=True)
    return len(rows)


@require_GET
@never_cache
def manifest_view(request):
    qs = projections()
    params = request.GET
    if "id" in params:
        qs = qs.filter(problem_id=coordinate_id(params["id"]))
    elif "grade" in params:
        qs = qs.filter(grade=coordinate(params["grade"]))
        if "unit" in params:
            qs = qs.filter(
                unit=coordinate(params["unit"]),
                semester=coordinate(params.get("semester")),
            )
    release = qs.values_list("release__build_id", flat=True).first()
    if not release:
        raise Http404
    qs = qs.filter(release__build_id=release)
    if "id" in params or ("grade" in params and "unit" in params):
        result = {"problems": [entry(r) for r in qs.order_by("problem_id")]}
    elif "grade" in params:
        result = {"units": list(qs.values("semester", "unit").distinct())}
    else:
        result = {"grades": list(qs.values_list("grade", flat=True).distinct())}
    return JsonResponse(dict(schemaVersion=1, releaseId=release, **result))


def coordinate_id(value):
    if not value.isdecimal() or len(value) > 18:
        raise Http404
    return int(value)


@require_GET
@never_cache
def problem_view(request, pk):
    if not 0 < pk < 2**63:
        raise Http404
    row = projections().filter(problem_id=pk, sha256=request.GET.get("hash")).first()
    if not row:
        raise Http404
    backend = mode()
    try:
        role = (
            "READER"
            if os.getenv("B2_READER_KEY_ID") and backend != "local"
            else "PUBLISHED"
        )
        raw = bucket(role).get(row.storage_key)
        source = "local-file" if backend == "local" else "b2"
    except (StorageError, OSError):
        if backend == "b2":
            return HttpResponse(status=503)
        problem = eligible().filter(pk=pk).first()
        if not problem or problem.content_revision != row.revision:
            raise Http404
        raw = public_bytes(problem)
        source = "database-local" if backend == "local" else "database-fallback"
    # A release or visibility change may have happened during a slow download.
    if not projections().filter(pk=row.pk).exists():
        raise Http404
    if digest(raw) != row.sha256 or len(raw) != row.size:
        return HttpResponse(status=503)
    return HttpResponse(
        raw, content_type="application/json", headers={"X-Content-Source": source}
    )
