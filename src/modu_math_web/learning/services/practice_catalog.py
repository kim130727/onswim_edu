"""Permission-filtered level cards and a student's daily practice goal."""

import logging
import re
from collections import defaultdict
from time import perf_counter
from zoneinfo import ZoneInfo

from django.conf import settings
from django.core.cache import cache
from django.utils import timezone

from ..models import Attempt

logger = logging.getLogger(__name__)


def category_key(catalog):
    return str(
        catalog.get("unit_topic")
        or catalog.get("unitTopic")
        or catalog.get("unit")
        or catalog.get("topic")
        or ""
    ).strip()


def unit_category(catalog, problem_id):
    code = re.match(r"^P\d+_([12])_(\d{2})_", problem_id or "")
    semester = str(catalog.get("semester") or (code[1] if code else "")).strip()[:1]
    number = str(catalog.get("unitNumber") or catalog.get("unit_number") or (code[2] if code else ""))
    topic = category_key(catalog)
    if semester in {"1", "2"} and number.isdecimal() and topic:
        return f"unit:{semester}:{int(number):02d}:{topic}"
    return f"unit:other:{topic}"


def _catalog_summary(queryset):
    levels = defaultdict(lambda: defaultdict(int))
    units = defaultdict(lambda: defaultdict(int))
    for grade, catalog, problem_id in queryset.values_list(
        "grade", "catalog_data", "problem_id"
    ).iterator():
        levels[grade][category_key(catalog)] += 1
        units[grade][unit_category(catalog, problem_id)] += 1
    grades = [
        {
            "grade": grade,
            "count": sum(categories.values()),
            **(
                {"units": [
                    {"key": key, "count": count}
                    for key, count in sorted(units[grade].items())
                ]}
                if any(not key.startswith("unit:other:") for key in units[grade])
                else {}
            ),
            "categories": [
                {"key": key, "count": count}
                for key, count in sorted(categories.items())
            ],
        }
        for grade, categories in sorted(
            levels.items(), key=lambda pair: (pair[0] is None, pair[0] or 0)
        )
    ]
    revision = queryset.order_by("-updated_at").values_list("updated_at", flat=True).first()
    return {"revision": revision.isoformat() if revision else None, "grades": grades}


def practice_catalog(queryset, user, *, public_language=None):
    started = perf_counter()
    if public_language is None:
        summary = _catalog_summary(queryset)
    else:
        namespace = "approved:v1" if settings.STUDIO_APPROVED_RELEASE_ONLY else "v1"
        summary = cache.get_or_set(
            f"practice-catalog:public:{namespace}:{public_language}",
            lambda: _catalog_summary(queryset),
            timeout=60,
        )
    summary_ms = (perf_counter() - started) * 1000

    now = timezone.now().astimezone(ZoneInfo("Asia/Seoul"))
    start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    completed = []
    if user.is_authenticated and user.is_active:
        completed = list(
            Attempt.objects.filter(
                user=user,
                problem__in=queryset,
                is_correct=True,
                assignment_item__isnull=True,
                created_at__gte=start,
                created_at__lte=now,
            )
            .order_by("problem_id")
            .values_list("problem_id", flat=True)
            .distinct()
        )
    goal_ms = (perf_counter() - started) * 1000 - summary_ms
    if summary_ms + goal_ms >= 1000:
        logger.warning(
            "Slow problem catalog summary_ms=%.0f goal_ms=%.0f",
            summary_ms,
            goal_ms,
        )
    return {
        **summary,
        "goal": {
            "date": now.date().isoformat(),
            "target": min(5, sum(level["count"] for level in summary["grades"])),
            "completed_ids": completed,
        },
    }
