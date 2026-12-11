"""Create and verify a new local SQLite Studio backup."""

from contextlib import closing
from pathlib import Path
import sqlite3
from tempfile import TemporaryDirectory

from django.core.management import BaseCommand, CommandError

from modu_math_web.problem_bank.studio_revisions import StudioRevisionStore
from modu_math_web.problem_bank.studio_transfer import _manifest, _verify_history


class Command(BaseCommand):
    help = "Back up a Studio SQLite file to a new verified file without changing the source."

    def add_arguments(self, parser):
        parser.add_argument("--studio-db", required=True, type=Path)
        parser.add_argument("--output", required=True, type=Path)

    def handle(self, *args, **options):
        destination = options["output"].resolve()
        if destination.exists():
            raise CommandError("The Studio backup already exists.")
        try:
            source = StudioRevisionStore(options["studio_db"])
            destination.parent.mkdir(parents=True, exist_ok=True)
            with TemporaryDirectory(prefix="studio-backup-", dir=destination.parent) as directory:
                staged = Path(directory) / "studio.sqlite"
                with source._connection() as original, closing(sqlite3.connect(staged)) as backup:
                    expected = _manifest(original)
                    original.backup(backup)
                store = StudioRevisionStore(staged)
                with store._connection() as copied:
                    if copied.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
                        raise ValueError("The Studio backup failed SQLite integrity verification.")
                    if copied.execute("PRAGMA foreign_key_check").fetchone() is not None or _manifest(copied) != expected:
                        raise ValueError("The Studio backup differs from the source.")
                    _verify_history(store, copied)
                # A hard link publishes the checked file without replacing an existing backup.
                destination.hardlink_to(staged)
        except (OSError, ValueError, sqlite3.DatabaseError) as exc:
            raise CommandError(str(exc)) from exc
        self.stdout.write(f"Verified Studio SQLite backup: {destination}")
