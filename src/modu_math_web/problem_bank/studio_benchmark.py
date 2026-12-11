"""Measure local Studio revision storage using the repository's authored fixtures."""

import argparse
import json
import sqlite3
from contextlib import closing
from copy import deepcopy
from pathlib import Path
from statistics import median
from tempfile import TemporaryDirectory
from time import perf_counter

from .repository import encode
from .studio_revisions import StudioRevisionStore


def fixtures(root):
    for path in sorted(root.rglob("*.renderer.json")):
        prefix = path.name.removesuffix(".renderer.json")
        semantic = path.with_name(f"{prefix}.semantic.json")
        layout = path.with_name(f"{prefix}.layout.json")
        svg = path.with_name(f"{prefix}.svg")
        solvable = next(iter(sorted(path.parent.glob(f"{prefix}.solvable.*.json"))), None)
        if not (semantic.is_file() and layout.is_file() and svg.is_file() and solvable):
            continue
        yield path.relative_to(root).as_posix(), {
            "renderer": json.loads(path.read_bytes()),
            "semantic": json.loads(semantic.read_bytes()),
            "layout": json.loads(layout.read_bytes()),
            "solvable": json.loads(solvable.read_bytes()),
            "svg": svg.read_bytes().decode("utf-8"),
        }


def measure(problems, count, directory):
    studio_path = directory / f"studio-{count}.sqlite3"
    snapshot_path = directory / f"snapshots-{count}.sqlite3"
    store = StudioRevisionStore(studio_path, initialize=True)
    snapshot_bytes = 0
    timings = []
    with closing(sqlite3.connect(snapshot_path)) as snapshots, snapshots:
        snapshots.execute("CREATE TABLE snapshots (editor_id TEXT, revision INTEGER, payload TEXT, PRIMARY KEY(editor_id, revision))")
        for editor_id, base in problems:
            raw = encode(base)
            snapshots.execute("INSERT INTO snapshots VALUES (?, ?, ?)", (editor_id, 0, raw))
            snapshot_bytes += len(raw.encode())
            revision = store.seed_approved(editor_id, base, actor="benchmark", reason="Fixture baseline")
            for index in range(1, count):
                changed = deepcopy(base)
                changed["renderer"]["elements"][0].setdefault("attributes", {})["font-size"] = 30 + index
                raw = encode(changed)
                snapshots.execute("INSERT INTO snapshots VALUES (?, ?, ?)", (editor_id, index, raw))
                snapshot_bytes += len(raw.encode())
                draft = store.save_draft(
                    editor_id, "editor", parent_revision=revision, expected_version=None, artifacts=changed,
                )
                revision = store.commit(editor_id, "editor", expected_version=draft, reason="Fixture font-size edit")
                start = perf_counter()
                assert encode(store.get_revision(editor_id, revision)) == raw
                timings.append((perf_counter() - start) * 1000)
    with closing(sqlite3.connect(studio_path)) as db:
        payload_bytes, delta_count = db.execute(
            "SELECT sum(length(CAST(payload AS BLOB))), sum(depth > 0) FROM studio_revisions"
        ).fetchone()
    return {
        "problems": len(problems),
        "revisions_per_problem": count,
        "deltas": delta_count,
        "full_snapshot_payload_bytes": snapshot_bytes,
        "studio_revision_payload_bytes": payload_bytes,
        "full_snapshot_sqlite_bytes": snapshot_path.stat().st_size,
        "studio_sqlite_bytes": studio_path.stat().st_size,
        "median_restore_and_verify_ms": round(median(timings), 2),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--fixtures", type=Path, default=Path("tests/fixtures/problems"))
    args = parser.parse_args()
    problems = [(key, item) for key, item in fixtures(args.fixtures) if item["renderer"].get("elements")]
    if not problems:
        parser.error("No complete problem fixtures found")
    with TemporaryDirectory() as temporary:
        for count in (5, 10, 20):
            print(json.dumps(measure(problems, count, Path(temporary))))


if __name__ == "__main__":
    main()
