"""Export published public problems as static JSON files for backend-less frontend hosting (e.g. Cloudflare Pages)."""

from __future__ import annotations

import json
from pathlib import Path

from django.contrib.auth.models import AnonymousUser
from django.core.management.base import BaseCommand

from modu_math_web.learning.models import Problem
from modu_math_web.learning.serializers import ProblemListSerializer
from modu_math_web.learning.services.assignment_content import freeze_images
from modu_math_web.learning.services.practice_catalog import (
    category_key,
    practice_catalog,
)
from modu_math_web.learning.services.problem_access import public_condition
from modu_math_web.learning.services.assignments import student_problem


class Command(BaseCommand):
    help = "Export published public problems into static JSON files for apps/mobile."

    def add_arguments(self, parser):
        parser.add_argument(
            "--output",
            type=Path,
            default=Path("apps/mobile/public/static-data"),
            help="Destination directory for static JSON files.",
        )

    def handle(self, *args, **options):
        output_dir: Path = options["output"].resolve()
        problems_dir = output_dir / "problems"
        problems_dir.mkdir(parents=True, exist_ok=True)

        base_qs = (
            Problem.objects.select_related("publication", "publication__owner")
            .filter(public_condition())
            .order_by("problem_id", "id")
        )
        languages = sorted(set(base_qs.values_list("language", flat=True)))
        if not languages:
            languages = ["ko"]

        total_exported = 0
        for lang in languages:
            lang_qs = base_qs.filter(language=lang)
            catalog = practice_catalog(lang_qs, AnonymousUser())
            (output_dir / f"catalog-{lang}.json").write_text(
                json.dumps(
                    {
                        "revision": catalog["revision"] or "static",
                        "grades": catalog["grades"],
                    },
                    ensure_ascii=False,
                    separators=(",", ":"),
                ),
                encoding="utf-8",
            )

            list_items = []
            for problem in lang_qs:
                serialized_list = ProblemListSerializer(problem).data
                cat = category_key(problem.catalog_data or {})
                list_items.append(
                    {
                        "id": problem.pk,
                        "problem_id": problem.problem_id,
                        "title": serialized_list.get("title") or problem.problem_id,
                        "owner_name": serialized_list.get("owner_name") or "",
                        "grade": problem.grade,
                        "category": cat,
                    }
                )
                student_payload = {
                    **serialized_list,
                    **freeze_images(student_problem(problem), problem),
                    "_answer": problem.answer,
                }
                (problems_dir / f"{problem.pk}.json").write_text(
                    json.dumps(
                        student_payload,
                        ensure_ascii=False,
                        separators=(",", ":"),
                    ),
                    encoding="utf-8",
                )
                total_exported += 1

            (output_dir / f"problems-{lang}.json").write_text(
                json.dumps(list_items, ensure_ascii=False, separators=(",", ":")),
                encoding="utf-8",
            )

        self.stdout.write(
            self.style.SUCCESS(
                f"Exported {total_exported} public problems across {languages} to {output_dir}"
            )
        )
