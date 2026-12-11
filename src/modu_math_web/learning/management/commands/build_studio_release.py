"""Stage a Studio release or apply its approved content to a local student database."""

from pathlib import Path, PurePosixPath
from shutil import copyfile
from tempfile import TemporaryDirectory

from django.conf import settings
from django.core.management import BaseCommand, CommandError, call_command
from django.db import connection, transaction
from psycopg import Error as PostgresError

from modu_math_web.learning.models import ProblemPublication
from modu_math_web.learning.services.authoring_access import apply_authored_content
from modu_math_web.learning.services.review_content import BUILD_ID_PATTERN
from modu_math_web.problem_bank.studio_release import validate_release, write_manifest
from modu_math_web.problem_bank.studio_assets import StudioAssetStore
from modu_math_web.problem_bank.studio_revisions import StudioRevisionStore
from modu_math_web.problem_bank.studio_postgres import PostgresStudioRevisionStore


class Command(BaseCommand):
    help = "Build an approved review release and optionally apply it to a local SQLite student database."

    def add_arguments(self, parser):
        source = parser.add_mutually_exclusive_group(required=True)
        source.add_argument("--studio-db", type=Path)
        source.add_argument("--studio-postgres", action="store_true", help="Use MODU_STUDIO_POSTGRES_URL.")
        parser.add_argument("--output", type=Path, required=True)
        parser.add_argument("--build-id", required=True)
        selection = parser.add_mutually_exclusive_group()
        selection.add_argument("--editor-id", action="append", default=[])
        selection.add_argument("--from-release", type=Path, help="Rebuild with the same approved revisions, including rollback.")
        parser.add_argument("--apply-to-local-db", action="store_true")

    def handle(self, *args, **options):
        if connection.vendor != "sqlite":
            raise CommandError("Use an isolated local SQLite student database for a Studio release.")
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
            approvals = source.release_approvals(
                editor_ids=options["editor_id"], pinned=previous["items"] if previous else None,
            )
            previous_items = {item["editor_id"]: item for item in previous["items"]} if previous else {}
            self._build(destination, build_id, approvals, previous_items, options["apply_to_local_db"])
        except (OSError, ValueError, TypeError, KeyError, PostgresError) as exc:
            raise CommandError(str(exc)) from exc

    def _build(self, destination, build_id, approvals, previous_items, apply):
        destination.parent.mkdir(parents=True, exist_ok=True)
        with TemporaryDirectory(prefix="studio-release-", dir=destination.parent) as temporary:
            staged = Path(temporary) / "release"
            installed = False
            try:
                with transaction.atomic():
                    items = [self._project(item, previous_items.get(item["editor_id"])) for item in approvals]
                    call_command(
                        "export_static_app_data",
                        output=staged / "static-data",
                        review_build=build_id,
                        problem_pk=[item["static_id"] for item in items],
                        stdout=self.stdout,
                    )
                    self._export_assets(staged / "static-data" / "assets", approvals)
                    manifest = write_manifest(staged, build_id, items)
                    if apply:
                        staged.rename(destination)
                        installed = True
                    else:
                        transaction.set_rollback(True)
            except Exception:
                if installed:
                    destination.rename(staged)
                raise
            if not apply:
                staged.rename(destination)
        self.stdout.write(self.style.SUCCESS(
            f"Prepared Studio release {manifest['build_id']} with {len(items)} approved problems."
            + (" Updated local student data." if apply else " Student database changes were rolled back.")
        ))

    @staticmethod
    def _export_assets(destination, approvals):
        recorded = {}
        for item in approvals:
            for asset in item["artifacts"].get("assets", {}).values():
                if asset.get("visibility") != "student":
                    continue
                existing = recorded.setdefault(asset["sha256"], asset)
                if existing != asset:
                    raise ValueError("Conflicting metadata for an approved Studio asset.")
        if not recorded:
            return
        if not settings.STUDIO_ASSET_ROOT:
            raise ValueError("Configure local Studio asset storage before building this release.")
        assets = StudioAssetStore(settings.STUDIO_ASSET_ROOT)
        destination.mkdir()
        for checksum, asset in recorded.items():
            copyfile(assets.verify(asset), destination / checksum)

    @staticmethod
    def _project(item, previous):
        editor_id = item["editor_id"]
        path = PurePosixPath(editor_id)
        if path.is_absolute() or ".." in path.parts or "\\" in editor_id:
            raise ValueError(f"Invalid editor ID in Studio release: {editor_id}")
        source_paths = [editor_id]
        if not editor_id.endswith(".dsl.py"):
            source_paths.append(f"{editor_id}/problem.dsl.py")
        matches = list(ProblemPublication.objects.select_for_update().select_related("problem").filter(
            source_path__in=source_paths,
        )[:2])
        if len(matches) != 1:
            raise ValueError(f"Studio release needs an unambiguous student source mapping: {editor_id}")
        publication = matches[0]
        if publication.visibility != "public" or publication.status != "published" or publication.bank_source_present is False:
            raise ValueError(f"Studio release source is not student-public: {editor_id}")

        artifacts = item["artifacts"]
        if not all(isinstance(artifacts.get(key), dict) and artifacts[key] for key in ("semantic", "renderer")):
            raise ValueError(f"Studio release revision has incomplete artifacts: {editor_id}")
        problem = publication.problem
        if previous and (previous["static_id"], previous["problem_key"], previous["language"]) != (
            problem.pk, problem.problem_id, problem.language,
        ):
            raise ValueError(f"Student source identity changed since the previous release: {editor_id}")
        apply_authored_content(problem, artifacts)
        problem.save()
        return {
            "editor_id": editor_id,
            "revision": item["revision"],
            "sha256": item["sha256"],
            "static_id": problem.pk,
            "problem_key": problem.problem_id,
            "language": problem.language,
        }
