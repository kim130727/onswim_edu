"""Build the disposable offline PNG index without loading Django or .env."""

import os
import re
import sqlite3
import tempfile
from contextlib import closing
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / "examples" / "problems"
INDEX = Path(".modu-cache/source-index.sqlite3")


def source_rows(root: Path):
    for directory, _, names in os.walk(root / "ko", onerror=raise_walk_error):
        folder = Path(directory)
        for name in names:
            if not name.lower().endswith(".png"):
                continue
            path = folder / name
            relative = path.relative_to(root)
            grade = re.search(r"((?:초|중|고)등학교 \d+학년)_\d+\.(.+)$", relative.parts[1])
            unit = re.fullmatch(r"(\d+)학기_\d+단원_(.+)", folder.name)
            yield (
                path.stem, relative.as_posix(), path.stat().st_mtime_ns,
                grade[1] if grade else None, grade[2] if grade else None,
                int(unit[1]) if unit else None, unit[2] if unit else None,
            )


def raise_walk_error(error: OSError):
    raise error


def build_index(root: Path = ROOT) -> int:
    target = root / INDEX
    target.parent.mkdir(exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=target.parent, delete=False) as file:
        temp = Path(file.name)
    try:
        with closing(sqlite3.connect(temp)) as db, db:
            db.execute("""CREATE TABLE sources (
                problem_id TEXT PRIMARY KEY, source_path TEXT NOT NULL, modified_ns INTEGER,
                grade TEXT, problem_type TEXT, semester INTEGER, unit TEXT
            ) WITHOUT ROWID""")
            for row in source_rows(root):
                try:
                    db.execute("INSERT INTO sources VALUES (?, ?, ?, ?, ?, ?, ?)", row)
                except sqlite3.IntegrityError as exc:
                    raise ValueError(f"Duplicate PNG ID: {row[0]} ({row[1]})") from exc
            count = db.execute("SELECT count(*) FROM sources").fetchone()[0]
            if not count:
                raise ValueError("No PNG sources found under ko/")
        os.replace(temp, target)
        return count
    finally:
        temp.unlink(missing_ok=True)


if __name__ == "__main__":
    print(f"Indexed {build_index()} PNGs in {INDEX.as_posix()}")
