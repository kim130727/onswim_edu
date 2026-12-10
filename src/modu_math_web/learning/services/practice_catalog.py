"""Permission-filtered level cards and a student's daily practice goal."""

import re
from collections import defaultdict
from zoneinfo import ZoneInfo

from django.utils import timezone

from ..models import Attempt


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


def practice_catalog(queryset, user):
    levels = defaultdict(lambda: defaultdict(int))
    units = defaultdict(lambda: defaultdict(int))
    for grade, catalog, problem_id in queryset.values_list("grade", "catalog_data", "problem_id"):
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
    return {
        "revision": next(
            (
                value.isoformat()
                for value in queryset.order_by("-updated_at").values_list(
                    "updated_at", flat=True
                )[:1]
            ),
            None,
        ),
        "grades": grades,
        "goal": {
            "date": now.date().isoformat(),
            "target": min(5, sum(level["count"] for level in grades)),
            "completed_ids": completed,
        },
    }
