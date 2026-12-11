"""Record verified release milestones without copying the manifest or question bodies."""

from datetime import datetime

from django.utils import timezone

from modu_math_web.learning.models import StudioReleaseRecord


def record_prepared_release(manifest):
    if not manifest.get("public_student_snapshot"):
        raise ValueError("Record release history from a complete Studio release.")
    identity = {
        "manifest_version": manifest["version"],
        "restores_build_id": manifest.get("restores_build_id", ""),
        "problem_count": len(manifest["items"]),
        "review_problem_count": sum(bool(item["review_visible"]) for item in manifest["items"]),
    }
    record, _ = StudioReleaseRecord.objects.get_or_create(
        build_id=manifest["build_id"], defaults={**identity, "prepared_at": datetime.fromisoformat(manifest["created_at"])},
    )
    if any(getattr(record, field) != value for field, value in identity.items()):
        raise ValueError("This Studio build ID already belongs to a different release. Use a new build ID.")
    return record


def record_release_milestone(record, field):
    if field not in {"web_prepared_at", "student_applied_at", "review_registered_at"}:
        raise ValueError("Unknown Studio release milestone.")
    StudioReleaseRecord.objects.filter(pk=record.pk, **{f"{field}__isnull": True}).update(**{field: timezone.now()})


def record_student_web_verification(record, url):
    StudioReleaseRecord.objects.filter(pk=record.pk, student_web_verified_at__isnull=True).update(
        student_web_verified_at=timezone.now(), student_web_url=url,
    )
    if not StudioReleaseRecord.objects.filter(pk=record.pk, student_web_url=url).exists():
        raise ValueError("This release already has an observed student-host URL in this database.")
