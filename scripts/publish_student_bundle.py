#!/usr/bin/env python3
"""Build sanitized student public bundles and optionally upsert metadata + private answer keys to Supabase.

Usage:
    # Build sanitized local bundle only (safe default, no remote writes):
    python scripts/publish_student_bundle.py --source-dir examples/problems/drafts/offline --output-dir build/student-bundle

    # Push metadata + private answer keys to Supabase (requires explicit flag + env vars):
    python scripts/publish_student_bundle.py --source-dir examples/problems/drafts/offline --output-dir build/student-bundle --push-supabase
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import sys
import urllib.error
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


def infer_grade(problem_id: str, author: dict[str, Any]) -> str | None:
    if author.get("grade") not in (None, ""):
        return str(author["grade"])
    m = GRADE_PATTERN.search(problem_id)
    return m.group(1) if m else None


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


def extract_answer_spec(solvable: dict[str, Any], author: dict[str, Any]) -> dict[str, Any]:
    """Build private grading spec matching gradeAnswerSpec() in supabase/functions/_shared/grading.ts."""
    raw_answer = solvable.get("answer") if isinstance(solvable.get("answer"), dict) else {}
    author_answer = author.get("answer") if isinstance(author.get("answer"), dict) else {}

    spec: dict[str, Any] = {}
    if "value" in raw_answer:
        spec["value"] = raw_answer["value"]
    elif "value" in author_answer:
        spec["value"] = author_answer["value"]

    for field in ("unit", "choices", "blanks", "answer_key", "accepted_values"):
        if field in raw_answer and raw_answer[field] is not None:
            spec[field] = raw_answer[field]
        elif field in author_answer and author_answer[field] is not None:
            spec[field] = author_answer[field]

    if isinstance(solvable.get("target"), dict):
        spec["target"] = solvable["target"]
    if isinstance(solvable.get("presentation"), dict):
        spec["presentation"] = solvable["presentation"]

    if not spec:
        raise ValueError("Cannot publish problem without a valid answer specification.")
    return spec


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

    problem_id = str(solvable.get("problem_id") or author.get("title") or problem_dir.name).strip()
    numeric_id = stable_numeric_id(problem_id)
    grade = infer_grade(problem_id, author)
    category = str(author.get("category") or author.get("problem_type") or solvable.get("problem_type") or "practice")
    title = str(author.get("title") or problem_id)
    prompt = str(author.get("prompt") or "")

    raw_answer = solvable.get("answer") if isinstance(solvable.get("answer"), dict) else {}
    choices = raw_answer.get("choices") if isinstance(raw_answer.get("choices"), list) else []
    sanitized_choices = []
    for ch in choices:
        if isinstance(ch, dict):
            sanitized_choices.append(
                {k: v for k, v in ch.items() if str(k).lower() not in FORBIDDEN_PUBLIC_KEYS and k != "is_correct"}
            )

    blanks = raw_answer.get("blanks") if isinstance(raw_answer.get("blanks"), list) else []
    sanitized_blanks = []
    for bl in blanks:
        if isinstance(bl, dict):
            sanitized_blanks.append(
                {k: v for k, v in bl.items() if str(k).lower() not in FORBIDDEN_PUBLIC_KEYS and k != "value"}
            )

    public_content: dict[str, Any] = {
        "id": numeric_id,
        "problem_id": problem_id,
        "language": language,
        "title": title,
        "prompt": prompt,
        "problem_type": str(solvable.get("problem_type") or author.get("problem_type") or "short_answer"),
        "grade": grade,
        "category": category,
        "renderer": renderer,
        "choices": sanitized_choices,
        "blanks": sanitized_blanks,
    }
    if isinstance(solvable.get("presentation"), dict):
        public_content["presentation"] = solvable["presentation"]

    # Deterministic content hash and revision (computed before adding revision itself)
    canonical_bytes = json.dumps(public_content, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode(
        "utf-8"
    )
    content_sha256 = hashlib.sha256(canonical_bytes).hexdigest()
    revision = f"offline:{content_sha256[:16]}"
    public_content["revision"] = revision

    assert_no_forbidden_keys(public_content)
    answer_spec = extract_answer_spec(solvable, author)

    return {
        "numeric_id": numeric_id,
        "problem_id": problem_id,
        "language": language,
        "title": title,
        "grade": grade,
        "category": category,
        "unit_category": author.get("unit_category"),
        "problem_type": public_content["problem_type"],
        "topic": author.get("topic"),
        "sub_unit": author.get("sub_unit"),
        "revision": revision,
        "content_path": f"problems/{numeric_id}.json",
        "content_sha256": content_sha256,
        "public_content": public_content,
        "answer_spec": answer_spec,
    }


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
    req = urllib.request.Request(
        endpoint,
        data=json.dumps(rows, ensure_ascii=False).encode("utf-8"),
        method="POST",
        headers={
            "Content-Type": "application/json",
            "apikey": service_role_key,
            "Authorization": f"Bearer {service_role_key}",
            "Prefer": "resolution=merge-duplicates,return=minimal",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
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


def push_entries_to_supabase(entries: list[dict[str, Any]], supabase_url: str, service_role_key: str) -> None:
    """Upsert public metadata to published_problems and private keys to problem_answer_keys."""
    if not entries:
        return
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
            "is_active": True,
        }
        for e in entries
    ]
    key_rows = [
        {
            "problem_numeric_id": e["numeric_id"],
            "revision": e["revision"],
            "answer_spec": e["answer_spec"],
        }
        for e in entries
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
    parser.add_argument("--source-dir", type=Path, required=True, help="Directory containing authored problem folders.")
    parser.add_argument("--output-dir", type=Path, required=True, help="Output directory for public static JSON bundle.")
    parser.add_argument("--language", default="ko", choices=("ko", "uk"))
    parser.add_argument("--problem-id", action="append", dest="problem_ids", help="Specific problem_id(s) to publish.")
    parser.add_argument("--push-b2", action="store_true", help="Upload public JSON bundle to Backblaze B2.")
    parser.add_argument("--b2-prefix", default="student-public", help="B2 key prefix for public student bundle.")
    parser.add_argument("--push-supabase", action="store_true", help="Upsert metadata & private answer keys to Supabase.")
    args = parser.parse_args(argv)

    dirs = discover_problem_dirs(args.source_dir, args.problem_ids)
    entries = [build_public_problem_entry(d, language=args.language) for d in dirs]
    manifest = write_bundle(entries, args.output_dir, language=args.language)

    b2_uploaded = 0
    if args.push_b2:
        uploaded_keys = push_bundle_to_b2(args.output_dir, entries, language=args.language, prefix=args.b2_prefix)
        b2_uploaded = len(uploaded_keys)

    if args.push_supabase:
        supabase_url = os.environ.get("SUPABASE_URL", "").strip()
        service_role_key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "").strip()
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
