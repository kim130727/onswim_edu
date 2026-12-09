"""Run with python -m modu_math_web.problem_bank from the checkout."""

import argparse
import json
import os
from pathlib import Path

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "modu_math_web.settings")

from .repository import Repository


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--db", type=Path, default=Path("data/problem-bank/master.sqlite")
    )
    commands = parser.add_subparsers(dest="command", required=True)
    migration = commands.add_parser("migrate")
    migration.add_argument("--dry-run", action="store_true")
    migration.add_argument("--match")
    migration.add_argument("--audit-builds", action="store_true")
    migration.add_argument("--source-backup", type=Path)
    migration.add_argument("--report", type=Path, required=True)
    commands.add_parser("verify")
    commands.add_parser("seed-missing").add_argument("source", type=Path)
    for command in ("backup", "restore-sources"):
        commands.add_parser(command).add_argument("destination", type=Path)
    commands.add_parser("export-jsonl").add_argument("destination", type=Path)
    commands.add_parser("import-jsonl").add_argument("source", type=Path)
    restore_revision = commands.add_parser("restore-revision")
    restore_revision.add_argument("editor_id")
    restore_revision.add_argument("revision", type=int)
    restore_revision.add_argument("--expected-revision", type=int, required=True)
    restore_revision.add_argument("--expected-digest", required=True)
    restore_revision.add_argument("--reason", required=True)
    snapshot = commands.add_parser("student-snapshot")
    snapshot.add_argument("destination", type=Path)
    snapshot.add_argument(
        "--static-root", type=Path, default=Path("apps/mobile/public/static-data")
    )
    snapshot.add_argument("--approved-versions", type=Path)
    install = commands.add_parser("install-student-snapshot")
    install.add_argument("source", type=Path)
    install.add_argument("cache", type=Path)
    args = parser.parse_args()
    if args.command == "import-jsonl":
        from .interchange import logical_import

        logical_import(args.source, args.db)
        return
    if args.command == "student-snapshot":
        from django.conf import settings
        from .distribution import approved_rows, export_snapshot

        approvals = []
        if args.approved_versions:
            settings.BASE_DIR  # Load the existing review connection configuration.
            keys = ("problem_key", "language", "version", "build_id")
            requested = {
                tuple(row[key] for key in keys)
                for row in json.loads(
                    args.approved_versions.read_text(encoding="utf-8")
                )
            }
            approvals = [
                row
                for row in approved_rows()
                if tuple(row[key] for key in keys) in requested
            ]
            if len(approvals) != len(requested):
                raise ValueError(
                    "Every requested version must match an approval on the active remote build"
                )
        print(export_snapshot(args.static_root, args.destination, approvals=approvals))
        return
    if args.command == "install-student-snapshot":
        from .distribution import install_snapshot

        print(install_snapshot(args.source, args.cache))
        return
    if args.command == "migrate":
        from .migration import migrate

        work_dir = args.db.resolve().parent
        work_dir.mkdir(parents=True, exist_ok=True)
        db = None if args.dry_run else Repository(args.db, initialize=True)
        report = migrate(
            db,
            Path.cwd(),
            work_dir=work_dir,
            match=args.match,
            backup=args.source_backup,
            audit=args.audit_builds,
        )
        args.report.write_text(
            json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8"
        )
        print(
            {
                key: value
                for key, value in report.items()
                if key
                in {
                    "file_count",
                    "file_bytes",
                    "file_statuses",
                    "candidates",
                    "prepared",
                    "committed",
                }
            }
        )
        return
    db = Repository(args.db)
    if args.command == "verify":
        db.verify()
        print("Integrity, foreign keys, archive and revision hashes verified")
    elif args.command == "seed-missing":
        print(f"Added {db.seed_missing(Repository(args.source))} missing problems")
    elif args.command == "backup":
        db.backup(args.destination)
    elif args.command == "restore-sources":
        db.restore_sources(args.destination)
    elif args.command == "export-jsonl":
        from .interchange import logical_export

        print(logical_export(db, args.destination))
    elif args.command == "restore-revision":
        from .editor_core import validate

        reason = args.reason.strip()
        if not 1 <= len(reason) <= 1000:
            raise ValueError("A restoration reason up to 1000 characters is required")
        historical = db.get(args.editor_id, args.revision)
        validate(historical["artifacts"])
        saved = db.save(
            args.editor_id,
            args.expected_revision,
            args.expected_digest,
            historical["artifacts"],
            [{"restore_revision": args.revision}],
            "local_operator",
            reason,
        )
        print({"revision": saved["revision"], "digest": saved["digest"]})


if __name__ == "__main__":
    main()
