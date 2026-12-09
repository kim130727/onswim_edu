"""Build and install a read-only snapshot of approved, version-matched student payloads."""

from pathlib import Path
from contextlib import closing
from collections import Counter, defaultdict
import json
import shutil
import sqlite3
import tempfile

from modu_math.dsl.problem_store import atomic_write
from modu_math_web.learning.services.review_content import review_content_version
from modu_math_web.learning.services.review_store import LATEST_BUILD, review_store

from .repository import digest, encode

STUDENT_FIELDS = frozenset("""
id problem_id language grade problem_type concepts skills title subject unit domain semester
unit_number unit_topic sub_unit topic file_prefix publication_status visibility owner_name
can_edit can_use_in_class source_credit rights_note difficulty updated_at revision
presentation prompt choices renderer_data semantic_data layout_data input_schema _answer
_review_version _review_build_id
""".split())


def approved_rows():
    with review_store() as db:
        db.execute("SET TRANSACTION READ ONLY")
        db.execute(f"""SELECT i.problem_key,i.language,i.version,i.static_id,i.build_id,
                              s.updated_at AS approved_at,i.category
                       FROM public.review_build_items i JOIN public.review_problem_states s USING(problem_key,language)
                       JOIN public.review_builds b ON b.id=i.build_id
                       WHERE i.build_id=({LATEST_BUILD}) AND s.status='approved'
                         AND s.updated_at >= b.registered_at
                       ORDER BY i.static_id""")
        return db.fetchall()


def export_snapshot(static_root, destination, *, approvals):
    destination = destination.resolve()
    destination.parent.mkdir(parents=True, exist_ok=True)
    if destination.exists():
        raise FileExistsError("Snapshot destination already exists")
    with tempfile.TemporaryDirectory(
        prefix="student-build-", dir=destination.parent
    ) as temporary:
        staged = Path(temporary) / "release"
        legacy = staged / "static-data"
        problems = legacy / "problems"
        problems.mkdir(parents=True)
        database = staged / "student.sqlite"
        catalogs = {language: [] for language in ("ko", "uk")}
        with closing(sqlite3.connect(database)) as db, db:
            db.executescript("""
                CREATE TABLE student_problems (
                    id INTEGER PRIMARY KEY,
                    problem_id TEXT NOT NULL,
                    language TEXT NOT NULL,
                    approved_version TEXT NOT NULL,
                    payload TEXT NOT NULL,
                    UNIQUE(problem_id,language)
                );
                PRAGMA user_version=1;
            """)
            for row in approvals:
                item_id = int(row["static_id"])
                raw = (static_root / "problems" / f"{item_id}.json").read_text(
                    encoding="utf-8-sig"
                )
                content = json.loads(raw)
                if (
                    content["id"],
                    content["problem_id"],
                    content["language"],
                    content["_review_version"],
                    content["_review_build_id"],
                ) != (
                    item_id,
                    row["problem_key"],
                    row["language"],
                    row["version"],
                    row["build_id"],
                ):
                    raise ValueError(f"Approved build identity mismatch for {item_id}")
                if (
                    review_content_version(content, content["_answer"])
                    != row["version"]
                ):
                    raise ValueError(
                        f"Approved rendered revision hash mismatch for {item_id}"
                    )
                sanitized = {
                    key: content[key] for key in sorted(STUDENT_FIELDS & content.keys())
                }
                sanitized["can_edit"] = False
                for key in ("semantic_data", "layout_data", "renderer_data"):
                    if key in sanitized:
                        sanitized[key] = strip_private(sanitized[key])
                raw = encode(sanitized)
                (problems / f"{item_id}.json").write_text(raw, encoding="utf-8")
                db.execute(
                    "INSERT INTO student_problems VALUES (?,?,?,?,?)",
                    (item_id, row["problem_key"], row["language"], row["version"], raw),
                )
                catalogs[row["language"]].append(
                    {
                        **{
                            key: sanitized.get(key)
                            for key in (
                                "id",
                                "problem_id",
                                "title",
                                "owner_name",
                                "grade",
                            )
                        },
                        "category": row.get("category", ""),
                    }
                )
            for language, items in catalogs.items():
                (legacy / f"problems-{language}.json").write_text(
                    encode(items), encoding="utf-8"
                )
                counts = defaultdict(Counter)
                for item in items:
                    counts[item["grade"]][item["category"]] += 1
                grades = [
                    {
                        "grade": grade,
                        "count": sum(categories.values()),
                        "categories": [
                            {"key": key, "count": count}
                            for key, count in sorted(categories.items())
                        ],
                    }
                    for grade, categories in sorted(
                        counts.items(), key=lambda item: str(item[0])
                    )
                ]
                catalog = {"revision": digest(encode(items).encode()), "grades": grades}
                (legacy / f"catalog-{language}.json").write_text(
                    encode(catalog), encoding="utf-8"
                )
        assets = {
            path.relative_to(staged).as_posix(): {
                "sha256": digest(path.read_bytes()),
                "bytes": path.stat().st_size,
            }
            for path in staged.rglob("*")
            if path.is_file()
        }
        manifest = {
            "schema_version": 1,
            "minimum_app_version": "1.0.0",
            "problem_count": len(approvals),
            "builds": sorted({row["build_id"] for row in approvals}),
            "files": assets,
            "data_version": digest(encode(assets).encode()),
        }
        (staged / "manifest.json").write_text(encode(manifest), encoding="utf-8")
        validate_snapshot(staged)
        staged.rename(destination)
    return manifest


def strip_private(value):
    excluded = {
        "answer",
        "answer_key",
        "dsl",
        "source_path",
        "revision_history",
        "reviews",
        "review_notes",
    }
    if isinstance(value, dict):
        return {
            key: strip_private(item)
            for key, item in value.items()
            if key not in excluded
        }
    if isinstance(value, list):
        return [strip_private(item) for item in value]
    return value


def validate_snapshot(directory):
    manifest = json.loads((directory / "manifest.json").read_text(encoding="utf-8"))
    if manifest["schema_version"] != 1 or manifest["data_version"] != digest(
        encode(manifest["files"]).encode()
    ):
        raise ValueError("Unsupported or invalid student snapshot manifest")
    files = {
        path.relative_to(directory).as_posix()
        for path in directory.rglob("*")
        if path.is_file()
    }
    if (
        set(manifest["files"]) != files - {"manifest.json"}
        or "student.sqlite" not in files
    ):
        raise ValueError("Snapshot contains files outside the manifest")
    for name, metadata in manifest["files"].items():
        path = (directory / name).resolve()
        if (
            not path.is_relative_to(directory.resolve())
            or path.stat().st_size != metadata["bytes"]
            or digest(path.read_bytes()) != metadata["sha256"]
        ):
            raise ValueError(f"Snapshot verification failed: {name}")
    with closing(
        sqlite3.connect(
            (directory / "student.sqlite").resolve().as_uri() + "?mode=ro&immutable=1",
            uri=True,
        )
    ) as db:
        if (
            db.execute("PRAGMA integrity_check").fetchone()[0] != "ok"
            or db.execute("PRAGMA user_version").fetchone()[0] != 1
        ):
            raise ValueError("Student SQLite integrity or schema check failed")
        if (
            db.execute("SELECT count(*) FROM student_problems").fetchone()[0]
            != manifest["problem_count"]
        ):
            raise ValueError("Snapshot manifest count mismatch")
    return manifest


def install_snapshot(incoming, cache):
    cache.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="student-install-", dir=cache) as temporary:
        staged = Path(temporary) / "release"
        shutil.copytree(incoming, staged, symlinks=True)
        manifest = validate_snapshot(staged)
        destination = cache / manifest["data_version"]
        if not destination.exists():
            staged.rename(destination)
        else:
            validate_snapshot(destination)
        atomic_write(
            cache / "current.json",
            encode({"version": manifest["data_version"]}).encode(),
        )
    return destination
