"""Initialize or upgrade an isolated Studio store and optionally seed explicit baselines."""

from pathlib import Path
from sqlite3 import DatabaseError

from django.conf import settings
from django.core.management import BaseCommand, CommandError
from psycopg import Error as PostgresError

from modu_math_web.problem_bank.repository import Repository
from modu_math_web.problem_bank.studio_postgres import PostgresStudioRevisionStore
from modu_math_web.problem_bank.studio_revisions import StudioRevisionStore


class Command(BaseCommand):
    help = "Prepare a local Studio SQLite file, with optional approved seeds from a local bank."

    def add_arguments(self, parser):
        destination = parser.add_mutually_exclusive_group(required=True)
        destination.add_argument("--studio-db", type=Path)
        destination.add_argument("--studio-postgres", action="store_true", help="Use MODU_STUDIO_POSTGRES_URL.")
        parser.add_argument("--problem-bank", type=Path)
        parser.add_argument("--editor-id", action="append", default=[])
        parser.add_argument("--actor")
        parser.add_argument("--reason")

    def handle(self, *args, **options):
        ids = options["editor_id"]
        source = options["problem_bank"]
        actor = options["actor"]
        reason = options["reason"]
        if ids and not (source and actor and reason and reason.strip()):
            raise CommandError("Seeding requires --problem-bank, --actor, and --reason.")
        if source and options["studio_db"] and source.resolve() == options["studio_db"].resolve():
            raise CommandError("The Studio and problem bank databases must be separate files.")
        try:
            bank = Repository(source) if ids else None
            seeds = [(editor_id, bank.get(editor_id)["artifacts"]) for editor_id in dict.fromkeys(ids)]
            store = (
                PostgresStudioRevisionStore(settings.STUDIO_POSTGRES_URL, initialize=True)
                if options["studio_postgres"]
                else StudioRevisionStore(options["studio_db"], initialize=True)
            )
            if seeds:
                store.seed_approved_batch(seeds, actor=actor, reason=reason)
        except (OSError, ValueError, DatabaseError, PostgresError) as exc:
            raise CommandError(str(exc)) from exc
        self.stdout.write(self.style.SUCCESS(f"Local Studio schema is ready. Approved baselines seeded: {len(seeds)}."))
