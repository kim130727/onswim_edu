"""Verify and apply a staged Studio student patch to an isolated database."""

import json
from pathlib import Path

from django.core.management import BaseCommand, CommandError
from django.db import connection, transaction
from django.db.models import Q

from modu_math_web.learning.models import Problem
from modu_math_web.learning.services.authoring_access import project_studio_approval
from modu_math_web.learning.services.problem_access import studio_release_baseline
from modu_math_web.learning.services.studio_release_history import record_prepared_release, record_release_milestone
from modu_math_web.problem_bank.repository import digest
from modu_math_web.problem_bank.studio_postgres import is_local_studio_database
from modu_math_web.problem_bank.studio_release import release_source_paths, student_change_path, validate_release


class Command(BaseCommand):
    help = "Verify a complete private Studio package and optionally apply its changed student content."

    def add_arguments(self, parser):
        parser.add_argument("release", type=Path)
        parser.add_argument("--expected-version", required=True, help="Manifest version recorded by the trusted build.")
        parser.add_argument("--apply-to-local-db", action="store_true")

    def handle(self, *args, **options):
        if not is_local_studio_database(connection):
            raise CommandError("Use an isolated local student database for a Studio release.")
        directory = options["release"].resolve()
        apply = options["apply_to_local_db"]
        try:
            manifest = validate_release(directory)
            if manifest["version"] != options["expected_version"]:
                raise ValueError("The Studio release version does not match the trusted build.")
            if "student_changes" not in manifest:
                raise ValueError("The Studio release has no student changes package.")
            with transaction.atomic():
                changed = self._plan(manifest, lock=apply)
                problems = Problem.objects.only("grade", "catalog_data").in_bulk(changed) if apply else {}
                for pk, item in changed.items():
                    raw = (directory / student_change_path(pk)).read_bytes()
                    if digest(raw) != item["sha256"]:
                        raise ValueError(f"The approved snapshot hash does not match for problem {pk}.")
                    artifacts = json.loads(raw)
                    if apply:
                        project_studio_approval(problems[pk], item, artifacts)
                if apply:
                    record_release_milestone(record_prepared_release(manifest), "student_applied_at")
        except (OSError, ValueError, TypeError, KeyError) as exc:
            raise CommandError(str(exc)) from exc
        self.stdout.write(
            f"{manifest['build_id']}: {len(changed)} student changes "
            f"{'applied' if apply else 'ready to apply'} out of {len(manifest['items'])} approved problems."
        )

    @staticmethod
    def _plan(manifest, *, lock):
        items = {item["static_id"]: item for item in manifest["items"]}
        rows = Problem.objects.filter(studio_release_baseline()).select_related("publication").only(
            "problem_id", "language", "studio_approved_revision", "studio_approved_sha256",
            "publication__source_path", "publication__visibility",
        ).annotate(studio_assets_projected=Q(studio_approved_assets__isnull=False)).order_by("pk")
        if lock:
            rows = rows.select_for_update()
        problems = {problem.pk: problem for problem in rows}
        if problems.keys() != items.keys():
            raise ValueError("The Studio package does not match the complete student database baseline.")
        changed = {}
        for pk, problem in problems.items():
            item = items[pk]
            publication = problem.publication
            if (
                (problem.problem_id, problem.language) != (item["problem_key"], item["language"])
                or publication.source_path not in release_source_paths(item["editor_id"])
                or (publication.visibility == "public") != item.get("review_visible", True)
            ):
                raise ValueError(f"The Studio package does not match the student identity or visibility for problem {pk}.")
            current = (problem.studio_approved_revision, problem.studio_approved_sha256)
            if current == (item["revision"], item["sha256"]) and problem.studio_assets_projected:
                continue
            previous = manifest["student_changes"].get(str(pk))
            if not previous or current != (previous["revision"], previous["sha256"]):
                raise ValueError(f"The student baseline has changed for problem {pk}.")
            changed[pk] = item
        return changed
