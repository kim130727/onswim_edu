"""Dry-run or copy SQLite Studio data into an empty local PostgreSQL Studio schema."""

import json
from pathlib import Path
from sqlite3 import DatabaseError

from django.conf import settings
from django.core.management import BaseCommand, CommandError
from psycopg import Error as PostgresError

from modu_math_web.problem_bank.studio_postgres import PostgresStudioRevisionStore
from modu_math_web.problem_bank.studio_revisions import StudioRevisionStore
from modu_math_web.problem_bank.studio_transfer import transfer_studio_store


class Command(BaseCommand):
    help = "Dry-run a Studio store transfer, or apply it to an empty loopback PostgreSQL store."

    def add_arguments(self, parser):
        parser.add_argument("--from-sqlite", type=Path, required=True)
        parser.add_argument("--apply", action="store_true")

    def handle(self, *args, **options):
        try:
            source = StudioRevisionStore(options["from_sqlite"])
            target = PostgresStudioRevisionStore(settings.STUDIO_POSTGRES_URL)
            result = transfer_studio_store(source, target, apply=options["apply"])
        except (OSError, ValueError, DatabaseError, PostgresError) as exc:
            raise CommandError(str(exc)) from exc
        self.stdout.write(json.dumps({"applied": options["apply"], "tables": result}, sort_keys=True))
