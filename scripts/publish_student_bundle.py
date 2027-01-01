#!/usr/bin/env python3
"""Build sanitized student public bundles from offline drafts and/or legacy learning_problem DB,
and optionally push public objects to Backblaze B2 and metadata + private answer keys to Supabase.

Usage:
    # Build sanitized local bundle from offline drafts only (safe default, no remote writes):
    python scripts/publish_student_bundle.py --source-dir examples/problems/drafts/offline --output-dir apps/mobile/public/static-data

    # Combine offline drafts + legacy published learning_problem rows and push to Supabase:
    python scripts/publish_student_bundle.py --source-dir examples/problems/drafts/offline --include-learning-db --output-dir apps/mobile/public/static-data --push-supabase
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

FORBIDDEN_PUBLIC_KEYS = frozenset({"_answer", "answer", "answer_key", "answer_spec", "expected_answer"})
GRADE_PATTERN = re.compile(r"(?:초등|중등|고등|P)_?(\d+)")


def stable_numeric_id(problem_id: str) -> int:
    """Deterministic positive 32-bit integer ID compatible with ProblemListItem.id."""
    digest = hashlib.sha256(problem_id.encode("utf-8")).digest()
    val = int.from_bytes(digest[:4], "big") & 0x7FFFFFFF
    return val if val > 0 else 1


def infer_grade(problem_id: str, meta: dict[str, Any]) -> str | None:
    if meta.get("grade") not in (None, ""):
        return str(meta["grade"])
    m = GRADE_PATTERN.search(problem_id)
    return m.group(1) if m else None


def strip_forbidden_keys(obj: Any) -> Any:
    """Return a deep copy with all forbidden answer keys removed."""
    if isinstance(obj, dict):
        return {
            k: strip_forbidden_keys(v)
            for k, v in obj.items()
            if str(k).lower() not in FORBIDDEN_PUBLIC_KEYS
        }
    if isinstance(obj, list):
        return [strip_forbidden_keys(item) for item in obj]
    return obj


def assert_no_forbidden_keys(obj: Any, path: str = "$") -> None:
    """Recursively verify that no answer/secret keys leaked into a student public payload."""
    if isinstance(obj, dict):
        for k, v in obj.items():
            if str(k).lower() in FORBIDDEN_PUBLIC_KEYS:
                raise ValueError(f"Forbidden key '{k}' leaked into public payload at {path}.{k}")
            assert_no_forbidden_keys(v, f"{path}.{k}")
    elif isinstance(obj, list):
        for idx, item in enumerate(obj):
            assert_no_forbidden_keys(item, f"{path}[{idx}]")


def _sanitize_choices(raw_choices: Any) -> list[dict[str, Any]]:
    if not isinstance(raw_choices, list):
        return []
    out = []
    for ch in raw_choices:
        if isinstance(ch, dict):
            out.append(
                {k: v for k, v in ch.items() if str(k).lower() not in FORBIDDEN_PUBLIC_KEYS and k != "is_correct"}
            )
    return out


def _sanitize_blanks(raw_blanks: Any) -> list[dict[str, Any]]:
    if not isinstance(raw_blanks, list):
        return []
    out = []
    for bl in raw_blanks:
        if isinstance(bl, dict):
            out.append(
                {k: v for k, v in bl.items() if str(k).lower() not in FORBIDDEN_PUBLIC_KEYS and k != "value"}
            )
    return out


def _extract_prompt_from_data(semantic: dict[str, Any], renderer: dict[str, Any], fallback: str = "") -> str:
    for key in ("prompt", "question", "stem"):
        val = semantic.get(key)
        if isinstance(val, str) and val.strip():
            return val.strip()
    problem_block = semantic.get("problem")
    if isinstance(problem_block, dict):
        for key in ("prompt", "question", "text"):
            val = problem_block.get(key)
            if isinstance(val, str) and val.strip():
                return val.strip()
    elements = renderer.get("elements")
    if isinstance(elements, list):
        for el in elements:
            if isinstance(el, dict) and el.get("semantic_role") == "question":
                text = el.get("text") or (el.get("attributes") or {}).get("text")
                if isinstance(text, str) and text.strip():
                    return text.strip()
    return fallback


def extract_answer_spec(solvable: dict[str, Any], fallback_answer: dict[str, Any] | None = None) -> dict[str, Any]:
    """Build private grading spec matching gradeAnswerSpec() in supabase/functions/_shared/grading.ts."""
    raw_answer = solvable.get("answer") if isinstance(solvable.get("answer"), dict) else {}
    fb = fallback_answer if isinstance(fallback_answer, dict) else {}

    spec: dict[str, Any] = {}
    if "value" in raw_answer:
        spec["value"] = raw_answer["value"]
    elif "value" in fb:
        spec["value"] = fb["value"]

    for field in ("unit", "choices", "blanks", "answer_key", "accepted_values", "values", "answers", "choice_ids"):
        if field in raw_answer and raw_answer[field] is not None:
            spec[field] = raw_answer[field]
        elif field in fb and fb[field] is not None:
            spec[field] = fb[field]

    if isinstance(solvable.get("target"), dict):
        spec["target"] = solvable["target"]
    if isinstance(solvable.get("presentation"), dict):
        spec["presentation"] = solvable["presentation"]
    elif isinstance(fb.get("presentation"), dict):
        spec["presentation"] = fb["presentation"]

    if not spec:
        raise ValueError("Cannot publish problem without a valid answer specification.")
    return spec


def _finalize_entry(
    *,
    numeric_id: int,
    problem_id: str,
    language: str,
    title: str,
    prompt: str,
    problem_type: str,
    grade: str | None,
    category: str,
    unit_category: str | None,
    topic: str | None,
    sub_unit: str | None,
    renderer_data: dict[str, Any],
    layout_data: dict[str, Any] | None,
    semantic_data: dict[str, Any] | None,
    presentation: dict[str, Any] | None,
    input_schema: dict[str, Any] | None,
    choices: list[dict[str, Any]],
    blanks: list[dict[str, Any]],
    answer_spec: dict[str, Any],
    revision_prefix: str = "offline",
) -> dict[str, Any]:
    public_content: dict[str, Any] = {
        "id": numeric_id,
        "problem_id": problem_id,
        "language": language,
        "title": title,
        "prompt": prompt,
        "problem_type": problem_type,
        "grade": grade,
        "category": category,
        "renderer_data": strip_forbidden_keys(renderer_data),
        "choices": choices,
        "blanks": blanks,
    }
    if layout_data:
        public_content["layout_data"] = strip_forbidden_keys(layout_data)
    if semantic_data:
        public_content["semantic_data"] = strip_forbidden_keys(semantic_data)
    if presentation:
        public_content["presentation"] = strip_forbidden_keys(presentation)
    if input_schema:
        public_content["input_schema"] = strip_forbidden_keys(input_schema)

    canonical_bytes = json.dumps(public_content, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode(
        "utf-8"
    )
    content_sha256 = hashlib.sha256(canonical_bytes).hexdigest()
    revision = f"{revision_prefix}:{content_sha256[:16]}"
    public_content["revision"] = revision

    assert_no_forbidden_keys(public_content)

    return {
        "numeric_id": numeric_id,
        "problem_id": problem_id,
        "language": language,
        "title": title,
        "grade": grade,
        "category": category,
        "unit_category": unit_category,
        "problem_type": problem_type,
        "topic": topic,
        "sub_unit": sub_unit,
        "revision": revision,
        "content_path": f"problems/{numeric_id}.json",
        "content_sha256": content_sha256,
        "public_content": public_content,
        "answer_spec": answer_spec,
    }


def build_public_problem_entry(problem_dir: Path, language: str = "ko") -> dict[str, Any]:
    """Load one authored problem directory and split into public content, catalog metadata, and private answer spec."""
    renderer_path = problem_dir / "problem.renderer.json"
    solvable_path = problem_dir / "problem.solvable.v1.2.json"
    author_path = problem_dir / "author.json"

    for required in (renderer_path, solvable_path, author_path):
        if not required.exists():
            raise FileNotFoundError(f"Missing required artifact: {required}")

    renderer = json.loads(renderer_path.read_text(encoding="utf-8"))
    solvable = json.loads(solvable_path.read_text(encoding="utf-8"))
    author = json.loads(author_path.read_text(encoding="utf-8"))
    layout_path = problem_dir / "problem.layout.json"
    semantic_path = problem_dir / "problem.semantic.json"
    layout_data = json.loads(layout_path.read_text(encoding="utf-8")) if layout_path.exists() else None
    semantic_data = json.loads(semantic_path.read_text(encoding="utf-8")) if semantic_path.exists() else None

    problem_id = str(solvable.get("problem_id") or author.get("title") or problem_dir.name).strip()
    numeric_id = stable_numeric_id(problem_id)
    grade = infer_grade(problem_id, author)
    problem_type = str(solvable.get("problem_type") or author.get("problem_type") or "short_answer")
    category = str(author.get("category") or problem_type or "practice")
    title = str(author.get("title") or problem_id)
    prompt = str(author.get("prompt") or _extract_prompt_from_data(semantic_data or {}, renderer, ""))

    raw_answer = solvable.get("answer") if isinstance(solvable.get("answer"), dict) else {}
    choices = _sanitize_choices(raw_answer.get("choices"))
    blanks = _sanitize_blanks(raw_answer.get("blanks"))
    presentation = solvable.get("presentation") if isinstance(solvable.get("presentation"), dict) else None
    author_answer = author.get("answer") if isinstance(author.get("answer"), dict) else None
    answer_spec = extract_answer_spec(solvable, author_answer)

    return _finalize_entry(
        numeric_id=numeric_id,
        problem_id=problem_id,
        language=language,
        title=title,
        prompt=prompt,
        problem_type=problem_type,
        grade=grade,
        category=category,
        unit_category=author.get("unit_category"),
        topic=author.get("topic"),
        sub_unit=author.get("sub_unit"),
        renderer_data=renderer,
        layout_data=layout_data,
        semantic_data=semantic_data,
        presentation=presentation,
        input_schema=None,
        choices=choices,
        blanks=blanks,
        answer_spec=answer_spec,
        revision_prefix="offline",
    )


def build_entry_from_learning_row(row: dict[str, Any]) -> dict[str, Any]:
    """Convert a legacy public.learning_problem row into a sanitized student bundle entry."""
    numeric_id = int(row["id"])
    problem_id = str(row["problem_id"]).strip()
    language = str(row.get("language") or "ko")
    catalog = row.get("catalog_data") if isinstance(row.get("catalog_data"), dict) else {}
    renderer = row.get("renderer_data") if isinstance(row.get("renderer_data"), dict) else {}
    layout = row.get("layout_data") if isinstance(row.get("layout_data"), dict) else None
    semantic = row.get("semantic_data") if isinstance(row.get("semantic_data"), dict) else {}
    solvable = row.get("solvable_data") if isinstance(row.get("solvable_data"), dict) else {}
    row_answer = row.get("answer") if isinstance(row.get("answer"), dict) else {}

    grade = infer_grade(problem_id, {"grade": row.get("grade")})
    problem_type = str(row.get("problem_type") or solvable.get("problem_type") or "short_answer")
    category = str(catalog.get("category") or catalog.get("topic") or problem_type or "practice")
    title = str(catalog.get("title") or problem_id)
    prompt = str(catalog.get("prompt") or _extract_prompt_from_data(semantic, renderer, ""))

    choices = _sanitize_choices(row_answer.get("choices") or (solvable.get("answer") or {}).get("choices"))
    blanks = _sanitize_blanks(row_answer.get("blanks") or (solvable.get("answer") or {}).get("blanks"))
    presentation = solvable.get("presentation") if isinstance(solvable.get("presentation"), dict) else None
    input_schema = solvable.get("input_schema") if isinstance(solvable.get("input_schema"), dict) else None

    answer_spec = extract_answer_spec(solvable, row_answer)

    return _finalize_entry(
        numeric_id=numeric_id,
        problem_id=problem_id,
        language=language,
        title=title,
        prompt=prompt,
        problem_type=problem_type,
        grade=grade,
        category=category,
        unit_category=catalog.get("unit_category"),
        topic=catalog.get("topic"),
        sub_unit=catalog.get("sub_unit"),
        renderer_data=renderer,
        layout_data=layout,
        semantic_data=semantic or None,
        presentation=presentation,
        input_schema=input_schema,
        choices=choices,
        blanks=blanks,
        answer_spec=answer_spec,
        revision_prefix="legacy",
    )


def _supabase_headers(service_role_key: str, extra: dict[str, str] | None = None) -> dict[str, str]:
    headers = {
        "Content-Type": "application/json",
        "apikey": service_role_key,
    }
    if not service_role_key.startswith("sb_secret_"):
        headers["Authorization"] = f"Bearer {service_role_key}"
    if extra:
        headers.update(extra)
    return headers


def _supabase_get_json(url: str, service_role_key: str, path_and_query: str) -> Any:
    endpoint = f"{url.rstrip('/')}/rest/v1/{path_and_query.lstrip('/')}"
    req = urllib.request.Request(
        endpoint,
        method="GET",
        headers=_supabase_headers(service_role_key, {"Accept": "application/json"}),
    )
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"Supabase GET failed for {path_and_query}: HTTP {exc.code} {body}") from exc


def fetch_published_learning_entries(
    supabase_url: str,
    service_role_key: str,
    language: str = "ko",
    page_size: int = 100,
) -> list[dict[str, Any]]:
    """Fetch public & published rows from legacy learning_problem and convert them to bundle entries."""
    pubs = _supabase_get_json(
        supabase_url,
        service_role_key,
        "learning_problempublication?select=problem_id&status=eq.published&visibility=eq.public&limit=5000",
    )
    public_ids = sorted({int(r["problem_id"]) for r in pubs if r.get("problem_id") is not None})
    if not public_ids:
        return []

    select_cols = (
        "id,problem_id,language,grade,problem_type,answer,semantic_data,solvable_data,"
        "layout_data,renderer_data,catalog_data,studio_approved_revision,studio_approved_sha256"
    )
    entries: list[dict[str, Any]] = []
    for i in range(0, len(public_ids), page_size):
        chunk = public_ids[i : i + page_size]
        id_filter = ",".join(str(x) for x in chunk)
        query = (
            f"learning_problem?select={select_cols}"
            f"&language=eq.{urllib.parse.quote(language)}"
            f"&id=in.({id_filter})&order=id.asc"
        )
        rows = _supabase_get_json(supabase_url, service_role_key, query)
        for row in rows:
            entries.append(build_entry_from_learning_row(row))
    return entries


def write_bundle(entries: list[dict[str, Any]], output_dir: Path, language: str = "ko") -> dict[str, Any]:
    """Write sanitized public problem JSONs, catalog, and list files to output_dir."""
    problems_dir = output_dir / "problems"
    problems_dir.mkdir(parents=True, exist_ok=True)

    list_items: list[dict[str, Any]] = []
    by_grade: dict[str, dict[str, Any]] = {}

    for entry in entries:
        public_content = entry["public_content"]
        assert_no_forbidden_keys(public_content)
        out_path = problems_dir / f"{entry['numeric_id']}.json"
        out_path.write_text(json.dumps(public_content, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

        list_items.append(
            {
                "id": entry["numeric_id"],
                "problem_id": entry["problem_id"],
                "title": entry["title"],
                "grade": entry["grade"],
                "category": entry["category"],
                "unit_category": entry["unit_category"],
                "problem_type": entry["problem_type"],
                "topic": entry["topic"],
                "sub_unit": entry["sub_unit"],
            }
        )

        gkey = str(entry["grade"]) if entry["grade"] is not None else "__null__"
        bucket = by_grade.setdefault(gkey, {"grade": entry["grade"], "count": 0, "categories": {}})
        bucket["count"] += 1
        cat = entry["category"] or ""
        bucket["categories"][cat] = bucket["categories"].get(cat, 0) + 1

    grades_out = []
    for bucket in sorted(by_grade.values(), key=lambda b: str(b["grade"] or "999")):
        grades_out.append(
            {
                "grade": bucket["grade"],
                "count": bucket["count"],
                "categories": [{"key": k, "count": v} for k, v in sorted(bucket["categories"].items())],
            }
        )

    catalog = {
        "revision": entries[0]["revision"] if entries else "empty",
        "grades": grades_out,
    }
    (output_dir / f"catalog-{language}.json").write_text(
        json.dumps(catalog, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    (output_dir / f"problems-{language}.json").write_text(
        json.dumps(list_items, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    manifest = {
        "language": language,
        "count": len(entries),
        "problems": [
            {
                "numeric_id": e["numeric_id"],
                "problem_id": e["problem_id"],
                "revision": e["revision"],
                "content_path": e["content_path"],
                "content_sha256": e["content_sha256"],
            }
            for e in entries
        ],
    }
    (output_dir / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    return manifest


def _supabase_upsert(url: str, service_role_key: str, table: str, rows: list[dict[str, Any]], on_conflict: str) -> None:
    endpoint = f"{url.rstrip('/')}/rest/v1/{table}?on_conflict={on_conflict}"
    headers = _supabase_headers(service_role_key, {"Prefer": "resolution=merge-duplicates,return=minimal"})
    req = urllib.request.Request(
        endpoint,
        data=json.dumps(rows, ensure_ascii=False).encode("utf-8"),
        method="POST",
        headers=headers,
    )
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            if resp.status not in (200, 201, 204):
                raise RuntimeError(f"Supabase upsert failed for {table}: HTTP {resp.status}")
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"Supabase upsert failed for {table}: HTTP {exc.code} {body}") from exc


def push_bundle_to_b2(
    output_dir: Path,
    entries: list[dict[str, Any]],
    language: str = "ko",
    storage: Any = None,
    prefix: str = "student-public",
) -> list[str]:
    """Upload sanitized public JSON bundle to Backblaze B2 using existing object_storage adapter."""
    if storage is None:
        src_dir = str(Path(__file__).resolve().parents[1] / "src")
        if src_dir not in sys.path:
            sys.path.insert(0, src_dir)
        from modu_math_web.problem_bank.object_storage import BackblazeB2StorageAdapter

        storage = BackblazeB2StorageAdapter("content")

    clean_prefix = prefix.strip("/")
    uploaded_keys: list[str] = []

    for entry in entries:
        assert_no_forbidden_keys(entry["public_content"])
        rel = entry["content_path"].lstrip("/")
        local_path = output_dir / rel
        data = local_path.read_bytes()
        key = f"{clean_prefix}/{rel}" if clean_prefix else rel
        storage.put(key, data, mime="application/json")
        uploaded_keys.append(key)

    for fname in (f"catalog-{language}.json", f"problems-{language}.json", "manifest.json"):
        local_path = output_dir / fname
        if local_path.exists():
            key = f"{clean_prefix}/{fname}" if clean_prefix else fname
            storage.put(key, local_path.read_bytes(), mime="application/json")
            uploaded_keys.append(key)

    return uploaded_keys


def push_entries_to_supabase(
    entries: list[dict[str, Any]],
    supabase_url: str,
    service_role_key: str,
    batch_size: int = 100,
) -> None:
    """Upsert public metadata to published_problems and private keys to problem_answer_keys in batches."""
    if not entries:
        return
    for i in range(0, len(entries), batch_size):
        chunk = entries[i : i + batch_size]
        published_rows = [
            {
                "numeric_id": e["numeric_id"],
                "problem_id": e["problem_id"],
                "language": e["language"],
                "title": e["title"],
                "grade": e["grade"],
                "category": e["category"],
                "unit_category": e["unit_category"],
                "problem_type": e["problem_type"],
                "topic": e["topic"],
                "sub_unit": e["sub_unit"],
                "revision": e["revision"],
                "content_path": e["content_path"],
                "content_sha256": e["content_sha256"],
                "public_content": e["public_content"],
                "is_active": True,
            }
            for e in chunk
        ]
        key_rows = [
            {
                "problem_numeric_id": e["numeric_id"],
                "revision": e["revision"],
                "answer_spec": e["answer_spec"],
            }
            for e in chunk
        ]
        _supabase_upsert(supabase_url, service_role_key, "published_problems", published_rows, "numeric_id")
        _supabase_upsert(supabase_url, service_role_key, "problem_answer_keys", key_rows, "problem_numeric_id")


def discover_problem_dirs(source_dir: Path, problem_ids: list[str] | None = None) -> list[Path]:
    if problem_ids:
        return [source_dir / pid for pid in problem_ids]
    return sorted(
        p for p in source_dir.iterdir() if p.is_dir() and (p / "problem.renderer.json").exists()
    )


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Publish sanitized student problem bundle for Cloudflare + Supabase.")
    parser.add_argument("--source-dir", type=Path, help="Directory containing authored problem folders.")
    parser.add_argument(
        "--include-learning-db",
        action="store_true",
        help="Also migrate public/published rows from legacy Supabase public.learning_problem.",
    )
    parser.add_argument("--output-dir", type=Path, required=True, help="Output directory for public static JSON bundle.")
    parser.add_argument("--language", default="ko", choices=("ko", "uk"))
    parser.add_argument("--problem-id", action="append", dest="problem_ids", help="Specific problem_id(s) to publish.")
    parser.add_argument("--push-b2", action="store_true", help="Upload public JSON bundle to Backblaze B2.")
    parser.add_argument("--b2-prefix", default="student-public", help="B2 key prefix for public student bundle.")
    parser.add_argument("--push-supabase", action="store_true", help="Upsert metadata & private answer keys to Supabase.")
    args = parser.parse_args(argv)

    if not args.source_dir and not args.include_learning_db:
        print("ERROR: Specify at least one of --source-dir or --include-learning-db.", file=sys.stderr)
        return 2

    supabase_url = os.environ.get("SUPABASE_URL", "").strip()
    service_role_key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "").strip()

    merged_by_pid: dict[str, dict[str, Any]] = {}

    if args.include_learning_db:
        if not supabase_url or not service_role_key:
            print(
                "ERROR: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required for --include-learning-db.",
                file=sys.stderr,
            )
            return 2
        for entry in fetch_published_learning_entries(supabase_url, service_role_key, language=args.language):
            merged_by_pid[entry["problem_id"]] = entry

    if args.source_dir:
        dirs = discover_problem_dirs(args.source_dir, args.problem_ids)
        for d in dirs:
            entry = build_public_problem_entry(d, language=args.language)
            merged_by_pid[entry["problem_id"]] = entry

    entries = list(merged_by_pid.values())
    manifest = write_bundle(entries, args.output_dir, language=args.language)

    b2_uploaded = 0
    if args.push_b2:
        uploaded_keys = push_bundle_to_b2(args.output_dir, entries, language=args.language, prefix=args.b2_prefix)
        b2_uploaded = len(uploaded_keys)

    if args.push_supabase:
        if not supabase_url or not service_role_key:
            print("ERROR: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required for --push-supabase.", file=sys.stderr)
            return 2
        push_entries_to_supabase(entries, supabase_url, service_role_key)

    print(
        json.dumps(
            {
                "published_count": manifest["count"],
                "output_dir": str(args.output_dir),
                "b2_uploaded": b2_uploaded,
            },
            ensure_ascii=False,
        )
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
