"""Read the current review build through the existing authorized connection."""

import base64
from urllib.error import URLError

from modu_math_web.editor.review_views import (
    download_supabase_screenshot,
    fetch_review_screenshots,
)
from modu_math_web.learning.services.review_store import LATEST_BUILD, review_store

from .repository import digest, encode

YELLOW = """
WITH yellow AS (
    SELECT i.problem_key,i.language,i.version,i.static_id,i.title,i.grade,i.category
    FROM public.review_build_items i
    LEFT JOIN public.review_problem_states s USING(problem_key,language)
    WHERE i.build_id=({latest})
      AND coalesce(s.status,'open')='open'
      AND EXISTS (SELECT 1 FROM public.review_assignments a
        WHERE (a.problem_key,a.language,a.version)=(i.problem_key,i.language,i.version) AND a.verdict='improve')
      AND NOT EXISTS (SELECT 1 FROM public.review_assignments a
        WHERE (a.problem_key,a.language,a.version)=(i.problem_key,i.language,i.version) AND a.verdict='fail')
)
""".format(latest=LATEST_BUILD)


def list_issues(limit=30, offset=0):
    with review_store() as db:
        db.execute("SET TRANSACTION READ ONLY")
        db.execute(
            YELLOW + """SELECT *,count(*) OVER () AS total FROM yellow
                               ORDER BY problem_key,language LIMIT %s OFFSET %s""",
            (limit, offset),
        )
        return db.fetchall()


def issue(repository, problem_id, language):
    with review_store() as db:
        db.execute("SET TRANSACTION READ ONLY")
        db.execute(
            YELLOW + """
            SELECT a.id,a.problem_key,a.language,a.version,a.tested_build_id,a.verdict,a.note,a.submitted_at
            FROM yellow y JOIN public.review_assignments a USING(problem_key,language,version)
            WHERE a.problem_key=%s AND a.language=%s AND a.submitted_at IS NOT NULL
            ORDER BY a.submitted_at,a.id""",
            (problem_id, language),
        )
        reviews = db.fetchall()
        screenshots = fetch_review_screenshots(db, [row["id"] for row in reviews])
    if not reviews:
        raise FileNotFoundError("Current yellow review issue not found")
    for row in reviews:
        row["submitted_at"] = row["submitted_at"].isoformat()
        row["screenshots"] = [
            {
                **{key: value for key, value in item.items() if key != "storage_path"},
                "created_at": item["created_at"].isoformat(),
            }
            for item in screenshots.get(row["id"], [])
        ]
    with repository.connection(write=True) as db:
        for row in reviews:
            snapshot = encode(row)
            db.execute(
                "INSERT OR IGNORE INTO reviews VALUES (?,?,?,?,?)",
                (row["id"], digest(snapshot.encode()), problem_id, language, snapshot),
            )
    return {
        "reviews": reviews,
        "local_candidates": [
            item
            for item in repository.search(problem_id, language, 100)
            if item["problem_id"] == problem_id
        ],
    }


def screenshot(problem_id, language, screenshot_id):
    with review_store() as db:
        db.execute("SET TRANSACTION READ ONLY")
        db.execute(
            YELLOW + """
            SELECT s.storage_path,s.content_type FROM public.review_screenshots s
            JOIN public.review_assignments a ON a.id=s.review_id
            JOIN yellow y ON (y.problem_key,y.language,y.version)=(a.problem_key,a.language,a.version)
            WHERE a.problem_key=%s AND a.language=%s AND s.id=%s""",
            (problem_id, language, screenshot_id),
        )
        row = db.fetchone()
    if not row:
        raise FileNotFoundError("No matching screenshot on the active review")
    if row["content_type"] not in {"image/png", "image/jpeg", "image/webp"}:
        raise ValueError("Unsupported review image type")
    try:
        raw = download_supabase_screenshot(row["storage_path"])
    except (OSError, RuntimeError, URLError) as exc:
        raise ValueError("Review screenshot storage is unavailable") from exc
    if len(raw) > 8 * 1024 * 1024:
        raise ValueError("Review screenshot exceeds the response limit")
    return {
        "data": base64.b64encode(raw).decode(),
        "mimeType": row["content_type"],
        "sha256": digest(raw),
    }
