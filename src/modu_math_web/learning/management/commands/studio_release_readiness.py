"""Report which existing student rows would be hidden in approved-only mode."""

import json
from pathlib import Path

from django.conf import settings
from django.core.management import BaseCommand, CommandError
from django.db.models import Count

from modu_math_web.learning.models import Problem
from modu_math_web.learning.services.problem_access import studio_provenance_condition, studio_release_baseline
from modu_math_web.problem_bank.studio_release import release_source_paths, validate_release


class Command(BaseCommand):
    help = "Read-only check for the Studio approved-release baseline."

    def add_arguments(self, parser):
        parser.add_argument("--check", action="store_true", help="Exit unsuccessfully until the complete baseline is ready.")
        parser.add_argument("--release", type=Path, help="Verify a local release against the complete student baseline.")

    def handle(self, *args, **options):
        eligible = Problem.objects.filter(studio_release_baseline())
        if options["release"]:
            try:
                totals = self._compare_release(eligible, validate_release(options["release"]))
            except (OSError, ValueError, TypeError, KeyError) as exc:
                raise CommandError(f"Invalid Studio release: {exc}") from exc
        else:
            totals = eligible.aggregate(eligible=Count("pk"), approved=Count("pk", filter=studio_provenance_condition()))
        totals["pending"] = totals["eligible"] - totals["approved"]
        totals["ready"] = totals["eligible"] > 0 and totals["pending"] == 0 and totals.get("release_match", True)
        totals["mode_enabled"] = settings.STUDIO_APPROVED_RELEASE_ONLY
        self.stdout.write(json.dumps(totals, sort_keys=True))
        if options["check"] and not totals["ready"]:
            raise CommandError("The complete approved student baseline is not yet ready.")

    @staticmethod
    def _compare_release(eligible, manifest):
        items = {
            item["static_id"]: (item, release_source_paths(item["editor_id"]))
            for item in manifest["items"]
        }
        rows = {
            row["pk"]: row
            for row in eligible.annotate(approved=studio_provenance_condition()).values(
                "pk", "problem_id", "language", "publication__source_path", "publication__visibility",
                "studio_approved_revision", "studio_approved_sha256", "approved",
            )
        }
        mismatched = 0
        for pk in rows.keys() & items.keys():
            row = rows[pk]
            item, source_paths = items[pk]
            if (
                not row["approved"]
                or row["publication__source_path"] not in source_paths
                or (row["publication__visibility"] == "public") != item.get("review_visible", True)
                or (row["problem_id"], row["language"], row["studio_approved_revision"], row["studio_approved_sha256"])
                != (item["problem_key"], item["language"], item["revision"], item["sha256"])
            ):
                mismatched += 1
        missing = len(rows.keys() - items.keys())
        extra = len(items.keys() - rows.keys())
        return {
            "eligible": len(rows),
            "approved": sum(bool(row["approved"]) for row in rows.values()),
            "release_missing": missing,
            "release_extra": extra,
            "release_mismatched": mismatched,
            "release_match": missing == extra == mismatched == 0,
        }
