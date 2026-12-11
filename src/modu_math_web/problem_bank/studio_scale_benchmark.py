"""Measure 20,000 Studio catalog entries and concurrent writes on an isolated local store."""

import argparse
import json
import os
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from statistics import median, quantiles
from tempfile import TemporaryDirectory
from time import perf_counter

from .studio_postgres import PostgresStudioRevisionStore
from .studio_revisions import StudioRevisionStore


def _item(index):
    identity = f"ko/benchmark-{index:05d}.dsl.py"
    artifacts = {
        "semantic": {"problem_id": identity, "answer": {"value": "2"}},
        "renderer": {"elements": [{"id": "title", "text": "1 + 1", "attributes": {"font-size": 20}}]},
    }
    return identity, artifacts


def measure(store, count):
    if store.storage_summary()["revisions"]:
        raise ValueError("Use a fresh database for the Studio scale benchmark.")
    start = perf_counter()
    store.seed_approved_batch((_item(index) for index in range(count)), actor="benchmark", reason="Synthetic approved baseline")
    seeded = round((perf_counter() - start) * 1000, 2)

    search = []
    for index in range(30):
        start = perf_counter()
        page = store.approved_catalog(prefix="ko/benchmark-", limit=25, offset=index * 12)
        search.append((perf_counter() - start) * 1000)
        if len(page) != 25:
            raise RuntimeError("Unexpected benchmark catalog page.")

    def edit(index):
        editor_id, artifacts = _item(index)
        start = perf_counter()
        approved, _ = store.get_approved(editor_id)
        artifacts["renderer"]["elements"][0]["attributes"]["font-size"] = 22
        author = f"benchmark-{index}"
        version = store.save_draft(
            editor_id, author, parent_revision=approved, expected_version=None, artifacts=artifacts,
        )
        commit = store.commit(editor_id, author, expected_version=version, reason="Synthetic font size change")
        if store.get_revision(editor_id, commit) != artifacts:
            raise RuntimeError("Studio failed to restore a committed change.")
        return (perf_counter() - start) * 1000

    results = []
    for workers in (1, 5, 10, 20, 50):
        start = perf_counter()
        with ThreadPoolExecutor(max_workers=workers) as pool:
            durations = list(pool.map(edit, range(50)))
        results.append({
            "workers": workers,
            "operations": len(durations),
            "total_ms": round((perf_counter() - start) * 1000, 2),
            "median_ms": round(median(durations), 2),
            "p95_ms": round(quantiles(durations, n=20, method="inclusive")[18], 2),
        })
    return {
        "seed_ms": seeded,
        "search_median_ms": round(median(search), 2),
        "search_p95_ms": round(quantiles(search, n=20, method="inclusive")[18], 2),
        "storage": store.storage_summary(),
        "edits": results,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--count", type=int, default=20_000)
    parser.add_argument("--postgres", action="store_true", help="Use an empty database in MODU_STUDIO_TEST_POSTGRES_URL.")
    args = parser.parse_args()
    if args.count < 373:
        parser.error("Use at least 373 synthetic problems for the catalog pages.")
    if args.postgres:
        store = PostgresStudioRevisionStore(os.environ["MODU_STUDIO_TEST_POSTGRES_URL"], initialize=True)
        print(json.dumps(measure(store, args.count), indent=2))
    else:
        with TemporaryDirectory() as directory:
            store = StudioRevisionStore(Path(directory) / "studio.sqlite", initialize=True)
            print(json.dumps(measure(store, args.count), indent=2))


if __name__ == "__main__":
    main()
