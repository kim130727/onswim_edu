"""Resolve one exact local PNG ID. Never scan or rebuild during a lookup."""

import argparse
import json
import sqlite3
import sys
from contextlib import closing
from pathlib import Path

from build_source_index import INDEX, ROOT


def find_source(problem_id: str, root: Path = ROOT) -> dict[str, str]:
    uri = (root / INDEX).as_uri() + "?mode=ro"
    with closing(sqlite3.connect(uri, uri=True, timeout=1)) as db:
        row = db.execute(
            "SELECT source_path FROM sources WHERE problem_id = ?", (problem_id,)
        ).fetchone()
    if row is None:
        raise LookupError("PNG ID not indexed")
    path = (root / row[0]).resolve()
    if (not path.is_relative_to((root / "ko").resolve()) or path.stem != problem_id
            or path.suffix.lower() != ".png" or not path.is_file()):
        raise LookupError("Invalid or missing indexed PNG")
    return {"id": problem_id, "source": row[0]}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("problem_id")
    try:
        result = find_source(parser.parse_args().problem_id)
    except (LookupError, OSError, sqlite3.Error, ValueError) as exc:
        sys.exit(f"{exc}. Check ID or run scripts/build_source_index.py")
    sys.stdout.buffer.write((json.dumps(result, ensure_ascii=False) + "\n").encode("utf-8"))
