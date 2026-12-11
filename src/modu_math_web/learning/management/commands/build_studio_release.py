"""Stage a Studio release or apply its approved content to a local student database."""

from pathlib import Path
from shutil import copyfile
from tempfile import TemporaryDirectory

from django.conf import settings
from django.core.management import BaseCommand, CommandError, call_command
from django.db import connection, transaction
from psycopg import Error as PostgresError

from modu_math_web.learning.models import Problem, ProblemPublication
from modu_math_web.learning.services.authoring_access import project_studio_approval
from modu_math_web.learning.services.problem_access import studio_release_baseline
from modu_math_web.learning.services.review_content import BUILD_ID_PATTERN
from modu_math_web.learning.services.studio_release_history import record_prepared_release, record_release_milestone
from modu_math_web.problem_bank.repository import encode
from modu_math_web.problem_bank.studio_release import (
    STUDENT_CHANGES_DIR, release_source_paths, student_change_path, validate_release, write_manifest,
    write_public_student_snapshot,
)
from modu_math_web.problem_bank.studio_assets import StudioAssetStore
from modu_math_web.problem_bank.studio_revisions import StudioRevisionStore
from modu_math_web.problem_bank.studio_postgres import PostgresStudioRevisionStore, is_local_studio_database


class Command(BaseCommand):
    help = "Build an approved review release and optionally apply it to a local student database."

    def add_arguments(self, parser):
        source = parser.add_mutually_exclusive_group(required=True)
        source.add_argument("--studio-db", type=Path)
        source.add_argument("--studio-postgres", action="store_true", help="Use MODU_STUDIO_POSTGRES_URL.")
        parser.add_argument("--output", type=Path, required=True)
        parser.add_argument("--build-id", required=True)
        parser.add_argument("--cache-dir", type=Path, help="Reuse unchanged public problem details in applied builds.")
        selection = parser.add_mutually_exclusive_group()
        selection.add_argument("--editor-id", action="append", default=[])
        selection.add_argument("--from-release", type=Path, help="Rebuild with the same approved revisions, including rollback.")
        parser.add_argument("--apply-to-local-db", action="store_true")
        parser.add_argument(
            "--package-student-changes", action="store_true",
            help="Stage a private patch for a separate local student DB with the same baseline.",
        )
        parser.add_argument(
            "--require-complete", action="store_true",
            help="Require a release covering every published public and class student problem.",
        )

    def handle(self, *args, **options):
        if not is_local_studio_database(connection):
            raise CommandError("Use an isolated local student database for a Studio release.")
        if options["package_student_changes"] and (not options["require_complete"] or options["apply_to_local_db"]):
            raise CommandError("Package student changes with --require-complete and a staged build.")
        build_id = options["build_id"]
        if not BUILD_ID_PATTERN.fullmatch(build_id):
            raise CommandError("Invalid Studio release build ID.")
        destination = options["output"].resolve()
        if destination.exists():
            raise CommandError("The Studio release output directory already exists.")

        try:
            source = (
                PostgresStudioRevisionStore(settings.STUDIO_POSTGRES_URL)
                if options["studio_postgres"]
                else StudioRevisionStore(options["studio_db"])
            )
            previous = validate_release(options["from_release"].resolve()) if options["from_release"] else None
            if previous and previous["build_id"] == build_id:
                raise ValueError("Use a new build ID when rebuilding a Studio release")
            headers = source.release_approval_headers(
                editor_ids=options["editor_id"], pinned=previous["items"] if previous else None,
            )
            previous_items = {item["editor_id"]: item for item in previous["items"]} if previous else {}
            self._build(
                destination, build_id, source, headers, previous_items,
                apply=options["apply_to_local_db"], cache_dir=options["cache_dir"],
                require_complete=options["require_complete"],
                package_student_changes=options["package_student_changes"],
                restores_build_id=previous["build_id"] if previous else None,
            )
        except (OSError, ValueError, TypeError, KeyError, PostgresError) as exc:
            raise CommandError(str(exc)) from exc

    def _build(
        self, destination, build_id, source, headers, previous_items, *,
        apply, cache_dir, require_complete, package_student_changes, restores_build_id,
    ):
        destination.parent.mkdir(parents=True, exist_ok=True)
        with TemporaryDirectory(prefix="studio-release-", dir=destination.parent) as temporary:
            staged = Path(temporary) / "release"
            installed = False
            try:
                with transaction.atomic():
                    with transaction.atomic():
                        items, public_assets, student_changes = self._project(
                            source, headers, previous_items, require_complete=require_complete,
                            package_root=staged if package_student_changes else None,
                        )
                        call_command(
                            "export_static_app_data",
                            output=staged / "static-data",
                            review_build=build_id,
                            problem_pk=[item["static_id"] for item in items if item["review_visible"]],
                            cache_dir=cache_dir if apply else None,
                            stdout=self.stdout,
                        )
                        assets = self._export_assets(staged / "static-data" / "assets", public_assets)
                        if require_complete:
                            write_public_student_snapshot(staged, build_id)
                        manifest = write_manifest(
                            staged, build_id, items, public_assets=assets, student_changes=student_changes,
                            restores_build_id=restores_build_id,
                        )
                        if not apply:
                            transaction.set_rollback(True)
                    if require_complete:
                        record = record_prepared_release(manifest)
                        if apply:
                            record_release_milestone(record, "student_applied_at")
                    staged.rename(destination)
                    installed = True
            except Exception:
                if installed:
                    destination.rename(staged)
                raise
        self.stdout.write(self.style.SUCCESS(
            f"Prepared Studio release {manifest['build_id']} with {len(items)} approved problems."
            + (" Updated local student data." if apply else " Student database changes were rolled back.")
        ))
        if require_complete:
            self.stdout.write(f"Studio release version: {manifest['version']}")

    @staticmethod
    def _export_assets(destination, public_assets):
        recorded = {}
        for asset in public_assets:
            if asset.get("visibility") != "student":
                continue
            existing = recorded.setdefault(asset["sha256"], asset)
            if existing != asset:
                raise ValueError("Conflicting metadata for an approved Studio asset.")
        if not recorded:
            return {}
        if not settings.STUDIO_ASSET_ROOT:
            raise ValueError("Configure local Studio asset storage before building this release.")
        assets = StudioAssetStore(settings.STUDIO_ASSET_ROOT)
        destination.mkdir()
        for checksum, asset in recorded.items():
            copyfile(assets.verify(asset), destination / checksum)
        return {
            checksum: {"bytes": asset["bytes"], "content_type": asset["content_type"]}
            for checksum, asset in recorded.items()
        }

    def _project(self, source, headers, previous_items, *, require_complete, package_root):
        candidates = {item["editor_id"]: release_source_paths(item["editor_id"]) for item in headers}
        publications = ProblemPublication.objects.select_for_update().select_related("problem").only(
            "source_path", "visibility", "status", "bank_source_present",
            "problem__problem_id", "problem__language", "problem__grade", "problem__catalog_data",
            "problem__studio_approved_revision", "problem__studio_approved_sha256", "problem__studio_approved_assets",
        ).in_bulk({path for paths in candidates.values() for path in paths}, field_name="source_path")
        baseline_ids = None
        if require_complete:
            baseline_ids = set(Problem.objects.filter(studio_release_baseline()).values_list("pk", flat=True))
        projected = []
        for item in sorted(headers, key=lambda entry: entry["editor_id"]):
            matches = [publications[path] for path in candidates[item["editor_id"]] if path in publications]
            if baseline_ids is not None and not previous_items and not any(row.problem_id in baseline_ids for row in matches):
                continue
            projected.append(self._projection_item(item, previous_items.get(item["editor_id"]), matches))
        projected_ids = {problem.pk for _, problem in projected}
        if len(projected_ids) != len(projected):
            raise ValueError("Multiple Studio editor IDs map to the same student record.")
        if baseline_ids is not None and (not baseline_ids or baseline_ids != projected_ids):
            missing = len(baseline_ids - projected_ids)
            raise ValueError(f"The complete approved student baseline is not ready ({missing} missing student records).")
        changed = [
            item for item, problem in projected
            if (
                (problem.studio_approved_revision, problem.studio_approved_sha256) != (item["revision"], item["sha256"])
                or problem.studio_approved_assets is None
            )
        ]
        snapshots = {
            record["editor_id"]: record["artifacts"] for record in source.release_approvals(pinned=changed)
        } if changed else {}
        self.stdout.write(f"Studio approval snapshots fetched: {len(snapshots)}")

        public_assets = []
        student_changes = {} if package_root is not None else None
        if package_root is not None and snapshots:
            (package_root / STUDENT_CHANGES_DIR).mkdir(parents=True)
        for item, problem in projected:
            if item["editor_id"] in snapshots:
                artifacts = snapshots[item["editor_id"]]
                if student_changes is not None:
                    student_changes[str(problem.pk)] = {
                        "revision": problem.studio_approved_revision, "sha256": problem.studio_approved_sha256,
                    }
                    (package_root / student_change_path(problem.pk)).write_bytes(encode(artifacts).encode())
                project_studio_approval(problem, item, artifacts)
            if item["review_visible"]:
                public_assets.extend(problem.studio_approved_assets.values())
        return [item for item, _ in projected], public_assets, student_changes

    @staticmethod
    def _projection_item(item, previous, matches):
        editor_id = item["editor_id"]
        if len(matches) != 1:
            raise ValueError(f"Studio release needs an unambiguous student source mapping: {editor_id}")
        publication = matches[0]
        if publication.visibility not in {"public", "class"} or publication.status != "published" or publication.bank_source_present is False:
            raise ValueError(f"Studio release source is not student-visible: {editor_id}")

        problem = publication.problem
        if previous and (previous["static_id"], previous["problem_key"], previous["language"]) != (
            problem.pk, problem.problem_id, problem.language,
        ):
            raise ValueError(f"Student source identity changed since the previous release: {editor_id}")
        return {
            **item,
            "static_id": problem.pk,
            "problem_key": problem.problem_id,
            "language": problem.language,
            "subject": problem.catalog_data.get("subject") or "math",
            "review_visible": publication.visibility == "public",
        }, problem
