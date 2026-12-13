"""Read-only input inventory. Explicit transfers target only the private Content bucket."""

import base64
import json
import sqlite3
from collections import Counter
from contextlib import closing
from pathlib import Path
from time import perf_counter

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError

from modu_math_web.problem_bank.migration import inventory, read_inventory, editor_id
from modu_math_web.problem_bank.object_storage import (
    MockStorageAdapter,
    bucket,
    mode,
    verified,
)
from modu_math_web.problem_bank.repository import digest, encode


def inspect_bank(db):
    # Round robin by type, independent of filesystem ordering.
    rows = db.execute("""SELECT p.*,r.artifacts,r.digest,
      row_number() OVER (PARTITION BY problem_type ORDER BY p.editor_id) AS rank
      FROM problems p JOIN revisions r ON p.editor_id=r.editor_id AND p.current_revision=r.revision
      ORDER BY rank,problem_type,p.editor_id""")
    for row in rows:
        raw = row["artifacts"].encode()
        art = json.loads(raw)
        eid = row["editor_id"]
        files = []
        issues = []
        if digest(raw) != row["digest"] or encode(art).encode() != raw:
            issues.append("revision-hash")
        if art["semantic"].get("problem_id") != row["problem_id"]:
            issues.append("semantic-id")
        for f in db.execute(
            "SELECT * FROM problem_files JOIN source_files USING(path) WHERE editor_id=? ORDER BY path",
            (eid,),
        ):
            data = f["bytes"]
            if digest(data) != f["digest"]:
                issues.append("source-hash")
            try:
                if f["path"].endswith(".json"):
                    encode(json.loads(data))
                else:
                    compile(data, f["path"], "exec")
            except (ValueError, SyntaxError):
                issues.append("invalid-source")
            files.append({"path": f["path"], "hash": f["digest"], "size": len(data)})
        if not any(f["path"].endswith(".dsl.py") for f in files):
            issues.append("no-linked-dsl")
        meta = dict(
            editor_id=eid,
            id=row["problem_id"],
            language=row["language"],
            type=row["problem_type"],
            revision=row["current_revision"],
            hash=digest(raw),
            size=len(raw),
            sources=files,
            issues=issues,
            key=f"problems/{digest(eid.encode())}/revisions/{digest(raw)}.json",
        )
        yield meta, raw


class Command(BaseCommand):
    help = "Inventory only by default. Transfers never mark a revision approved."

    def add_arguments(self, p):
        p.add_argument(
            "--bank",
            type=Path,
            default=settings.BASE_DIR / "data/problem-bank/master.sqlite",
        )
        p.add_argument(
            "--output",
            type=Path,
            default=settings.BASE_DIR / ".tmp/problem-bank/inventory.json",
        )
        p.add_argument("--transfer", choices=["mock", "pilot", "batch"])
        p.add_argument("--offset", type=int, default=0)
        p.add_argument("--limit", type=int, default=100)
        p.add_argument("--approved-batch", action="store_true")

    def handle(self, *args, **opt):
        start = perf_counter()
        method = opt["transfer"]
        if (
            opt["offset"] < 0
            or not 1 <= opt["limit"] <= 1000
            or (method == "pilot" and (opt["limit"] > 100 or opt["offset"]))
            or (method == "batch" and not opt["approved_batch"])
        ):
            raise CommandError(
                "Use a fixed pilot of up to 100 or an explicitly approved batch of up to 1000"
            )
        if method in ("pilot", "batch") and mode() == "local":
            raise CommandError("Set a process-only remote backend for transfer")
        root = settings.BASE_DIR
        out = opt["output"]
        out.parent.mkdir(parents=True, exist_ok=True)
        files, checks = read_inventory(root, inventory(root))
        disk = []
        for path, (sha, status, _) in checks.items():
            disk.append(
                dict(
                    path=path,
                    hash=sha,
                    status=status,
                    size=len(files[path][2]) if sha else 0,
                    editor_id=editor_id(path) if path.endswith(".dsl.py") else None,
                )
            )
        with closing(
            sqlite3.connect(opt["bank"].resolve().as_uri() + "?mode=ro", uri=True)
        ) as db:
            db.row_factory = sqlite3.Row
            db.execute("BEGIN")
            rows = list(inspect_bank(db))
            source = {f["path"]: f["hash"] for meta, _ in rows for f in meta["sources"]}
            for f in disk:
                if f["path"] in source and source[f["path"]] != f["hash"]:
                    f["status"] = "diverged"
            divergent = {f["path"] for f in disk if f["status"] == "diverged"}
            for meta, _ in rows:
                if any(f["path"] in divergent for f in meta["sources"]):
                    meta["issues"].append("disk-diverged")
            sizes = {f["hash"]: f["size"] for m, _ in rows for f in m["sources"]}
            sizes.update({f["hash"]: f["size"] for f in disk if f["hash"]})
            sizes.update({m["hash"]: m["size"] for m, _ in rows})
            valid = [(m, raw) for m, raw in rows if not m["issues"]]
            summary = dict(
                disk=len(disk),
                bank=len(rows),
                eligible=len(valid),
                unique_bytes=sum(sizes.values()),
                duplicate_links=sum(len(m["sources"]) + 1 for m, _ in rows)
                + len(disk)
                - len(sizes),
                issues=Counter(i for m, _ in rows for i in m["issues"]),
                disk_status=Counter(f["status"] for f in disk),
            )
            out.write_text(
                encode(
                    dict(summary=summary, files=disk, problems=[m for m, _ in rows])
                ),
                encoding="utf8",
            )
            self.stdout.write(encode(summary))
            if not method:
                return
            store = MockStorageAdapter() if method == "mock" else bucket("CONTENT")
            failures = []
            succeeded = []
            times = []
            for meta, raw in valid[opt["offset"] : opt["offset"] + opt["limit"]]:
                try:
                    # One archive per problem preserves exact source bytes, including BOMs.
                    sources = {
                        f["path"]: base64.b64encode(
                            db.execute(
                                "SELECT bytes FROM source_files WHERE path=?",
                                (f["path"],),
                            ).fetchone()[0]
                        ).decode()
                        for f in meta["sources"]
                    }
                    data = encode(
                        dict(metadata=meta, sources=sources, artifacts=json.loads(raw))
                    ).encode()
                    key = f"imports/{method}/{digest(data)}.json"
                    verified(store, key, data)
                    t = perf_counter()
                    copy = store.get(key)
                    times.append(round(1000 * (perf_counter() - t), 2))
                    if digest(copy) != digest(data):
                        raise ValueError("hash")
                    succeeded.append(
                        dict(
                            key=key,
                            size=len(data),
                            id=meta["editor_id"],
                            type=meta["type"],
                        )
                    )
                except Exception as e:
                    failures.append(dict(id=meta["editor_id"], error=type(e).__name__))
                    if len(failures) >= 3:
                        break
                finally:
                    out.with_suffix(".transfer.json").write_text(
                        encode(dict(success=succeeded, failed=failures, get_ms=times)),
                        encoding="utf8",
                    )
            self.stdout.write(
                encode(
                    dict(
                        success=len(succeeded),
                        failed=len(failures),
                        seconds=round(perf_counter() - start, 2),
                        bytes=sum(f["size"] for f in succeeded),
                        types=len({f["type"] for f in succeeded}),
                    )
                )
            )
            if failures:
                raise CommandError("Incomplete transfer. Retry the same range.")
