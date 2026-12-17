"""Compare a Studio database with immutable objects without modifying either."""

import json
import time
from contextlib import closing
from pathlib import Path
from django.core.management.base import BaseCommand, CommandError
from django.conf import settings
from modu_math_web.problem_bank.object_storage import bucket, ledger, mode, usage
from modu_math_web.problem_bank.studio_revisions import StudioRevisionStore
from modu_math_web.problem_bank.studio_postgres import PostgresStudioRevisionStore
from modu_math_web.problem_bank.repository import digest, encode
from ...models import PublishedObject


def references(studio):
    with studio._connection() as db:
        for row in db.execute(
            """SELECT payload FROM studio_revisions UNION ALL
         SELECT payload FROM studio_drafts UNION ALL SELECT snapshot FROM studio_approvals"""
        ):
            raw = row["payload"]
            if raw.startswith("object:v1:"):
                ref = json.loads(raw[10:])
                yield ref["key"], ref["sha256"]


class Command(BaseCommand):
    help = "Verify permissions and usage. Add --studio-db or --studio-postgres to audit object references."

    def add_arguments(self, p):
        source = p.add_mutually_exclusive_group()
        source.add_argument("--studio-db", type=Path)
        source.add_argument("--studio-postgres", action="store_true")
        p.add_argument("--verify-bytes", action="store_true")

    def handle(self, *args, **opts):
        if mode() == "local":
            raise CommandError("Use a process-only hybrid or b2 backend.")
        try:
            with closing(ledger()) as db, db:
                db.execute("BEGIN IMMEDIATE")
                stats = usage(db, refresh=True)
            report = {
                k: stats[k]
                for k in ("CONTENT", "PUBLISHED", "total", "limit", "warning")
            }
            for role in ("CONTENT", "PUBLISHED"):
                caps = bucket(role).caps
                report[role + "_excess_permissions"] = sorted(
                    c
                    for c in caps
                    if c.startswith(("write", "delete")) and c != "writeFiles"
                )
            if opts["studio_db"] or opts["studio_postgres"]:
                studio = (
                    StudioRevisionStore(opts["studio_db"])
                    if opts["studio_db"]
                    else PostgresStudioRevisionStore(settings.STUDIO_POSTGRES_URL)
                )
                for role, refs in [
                    ("CONTENT", dict(references(studio))),
                    (
                        "PUBLISHED",
                        dict(
                            PublishedObject.objects.values_list("storage_key", "sha256")
                        ),
                    ),
                ]:
                    store = bucket(role)
                    keys = set(store.list_objects("problems/"))
                    report[role + "_unreferenced_candidates"] = sorted(
                        keys - refs.keys()
                    )
                    report[role + "_missing"] = sorted(refs.keys() - keys)
                    if opts["verify_bytes"]:
                        report[role + "_corrupt"] = [
                            k
                            for k in sorted(keys & refs.keys())
                            if digest(store.get(k)) != refs[k]
                        ]
                with closing(ledger()) as db, db:
                    db.execute(
                        "INSERT INTO audit VALUES (?,?)",
                        (
                            int(time.time()),
                            encode(
                                {
                                    k: len(v)
                                    for k, v in report.items()
                                    if k.endswith(
                                        ("_missing", "_corrupt", "_candidates")
                                    )
                                }
                            ),
                        ),
                    )
        except Exception:
            raise CommandError(
                "Storage audit failed. Check configuration, database and key scope."
            ) from None
        self.stdout.write(encode(report))
        if any(v for k, v in report.items() if k.endswith(("_missing", "_corrupt"))):
            raise CommandError("Missing or corrupt references")
