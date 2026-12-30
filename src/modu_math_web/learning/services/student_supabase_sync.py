"""Automatic sync from Django online web editor (learning.Problem / ProblemPublication)
to Supabase student practice tables (published_problems, problem_answer_keys) and optional B2/static output.

Enabled only when STUDENT_SUPABASE_SYNC_ENABLED=true so local tests and dev runs never touch remote storage.
"""

from __future__ import annotations

import hashlib
import json
import logging
import os
import re
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any, Callable

from django.db import transaction

logger = logging.getLogger(__name__)

FORBIDDEN_PUBLIC_KEYS = frozenset({"_answer", "answer", "answer_key", "answer_spec", "expected_answer"})
GRADE_PATTERN = re.compile(r"(?:초등|중등|고등|P)_?(\d+)")


def is_sync_enabled() -> bool:
    if os.getenv("PYTEST_CURRENT_TEST"):
        return False
    return os.getenv("STUDENT_SUPABASE_SYNC_ENABLED", "").strip().lower() == "true"


def strip_forbidden_keys(obj: Any) -> Any:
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
    return [
        {k: v for k, v in ch.items() if str(k).lower() not in FORBIDDEN_PUBLIC_KEYS and k != "is_correct"}
        for ch in raw_choices
        if isinstance(ch, dict)
    ]


def _sanitize_blanks(raw_blanks: Any) -> list[dict[str, Any]]:
    if not isinstance(raw_blanks, list):
        return []
    return [
        {k: v for k, v in bl.items() if str(k).lower() not in FORBIDDEN_PUBLIC_KEYS and k != "value"}
        for bl in raw_blanks
        if isinstance(bl, dict)
    ]


def _infer_grade(problem_id: str, grade: Any) -> str | None:
    if grade not in (None, ""):
        return str(grade)
    m = GRADE_PATTERN.search(problem_id)
    return m.group(1) if m else None


def _extract_prompt(semantic: dict[str, Any], renderer: dict[str, Any]) -> str:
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
    return ""


def _extract_answer_spec(solvable: dict[str, Any], row_answer: dict[str, Any]) -> dict[str, Any]:
    raw_answer = solvable.get("answer") if isinstance(solvable.get("answer"), dict) else {}
    spec: dict[str, Any] = {}
    if "value" in raw_answer:
        spec["value"] = raw_answer["value"]
    elif "value" in row_answer:
        spec["value"] = row_answer["value"]

    for field in ("unit", "choices", "blanks", "answer_key", "accepted_values", "values", "answers", "choice_ids"):
        if field in raw_answer and raw_answer[field] is not None:
            spec[field] = raw_answer[field]
        elif field in row_answer and row_answer[field] is not None:
            spec[field] = row_answer[field]

    if isinstance(solvable.get("target"), dict):
        spec["target"] = solvable["target"]
    if isinstance(solvable.get("presentation"), dict):
        spec["presentation"] = solvable["presentation"]
    elif isinstance(row_answer.get("presentation"), dict):
        spec["presentation"] = row_answer["presentation"]
    return spec


def build_student_sync_payload(problem: Any) -> dict[str, Any]:
    """Build sanitized public_content, catalog metadata, and private answer_spec from a learning.Problem."""
    numeric_id = int(problem.pk)
    problem_id = str(problem.problem_id).strip()
    language = str(getattr(problem, "language", "ko") or "ko")
    catalog = getattr(problem, "catalog_data", None) or {}
    if not isinstance(catalog, dict):
        catalog = {}
    renderer = getattr(problem, "renderer_data", None) or {}
    if not isinstance(renderer, dict):
        renderer = {}
    layout = getattr(problem, "layout_data", None)
    semantic = getattr(problem, "semantic_data", None) or {}
    if not isinstance(semantic, dict):
        semantic = {}
    solvable = getattr(problem, "solvable_data", None) or {}
    if not isinstance(solvable, dict):
        solvable = {}
    row_answer = getattr(problem, "answer", None) or {}
    if not isinstance(row_answer, dict):
        row_answer = {}

    grade = _infer_grade(problem_id, getattr(problem, "grade", None))
    problem_type = str(getattr(problem, "problem_type", None) or solvable.get("problem_type") or "short_answer")
    category = str(catalog.get("category") or catalog.get("topic") or problem_type or "practice")
    title = str(catalog.get("title") or problem_id)
    prompt = str(catalog.get("prompt") or _extract_prompt(semantic, renderer))

    solvable_ans = solvable.get("answer") if isinstance(solvable.get("answer"), dict) else {}
    choices = _sanitize_choices(row_answer.get("choices") or solvable_ans.get("choices"))
    blanks = _sanitize_blanks(row_answer.get("blanks") or solvable_ans.get("blanks"))

    public_content: dict[str, Any] = {
        "id": numeric_id,
        "problem_id": problem_id,
        "language": language,
        "title": title,
        "prompt": prompt,
        "problem_type": problem_type,
        "grade": grade,
        "category": category,
        "renderer_data": strip_forbidden_keys(renderer),
        "choices": choices,
        "blanks": blanks,
    }
    if isinstance(layout, dict) and layout:
        public_content["layout_data"] = strip_forbidden_keys(layout)
    if semantic:
        public_content["semantic_data"] = strip_forbidden_keys(semantic)
    if isinstance(solvable.get("presentation"), dict):
        public_content["presentation"] = strip_forbidden_keys(solvable["presentation"])
    if isinstance(solvable.get("input_schema"), dict):
        public_content["input_schema"] = strip_forbidden_keys(solvable["input_schema"])

    canonical = json.dumps(public_content, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode("utf-8")
    content_sha256 = hashlib.sha256(canonical).hexdigest()
    revision = f"editor:{content_sha256[:16]}"
    public_content["revision"] = revision
    assert_no_forbidden_keys(public_content)

    answer_spec = _extract_answer_spec(solvable, row_answer)

    return {
        "numeric_id": numeric_id,
        "problem_id": problem_id,
        "language": language,
        "title": title,
        "grade": grade,
        "category": category,
        "unit_category": catalog.get("unit_category"),
        "problem_type": problem_type,
        "topic": catalog.get("topic"),
        "sub_unit": catalog.get("sub_unit"),
        "revision": revision,
        "content_path": f"problems/{numeric_id}.json",
        "content_sha256": content_sha256,
        "public_content": public_content,
        "answer_spec": answer_spec,
    }


def _supabase_headers(service_role_key: str, extra: dict[str, str] | None = None) -> dict[str, str]:
    headers = {"Content-Type": "application/json", "apikey": service_role_key}
    if not service_role_key.startswith("sb_secret_"):
        headers["Authorization"] = f"Bearer {service_role_key}"
    if extra:
        headers.update(extra)
    return headers


def _default_supabase_request(method: str, path_and_query: str, body: Any, extra_headers: dict[str, str] | None = None) -> None:
    supabase_url = os.getenv("SUPABASE_URL", "").strip().rstrip("/")
    service_role_key = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    if not supabase_url or not service_role_key:
        raise RuntimeError("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required for student Supabase sync.")
    endpoint = f"{supabase_url}/rest/v1/{path_and_query.lstrip('/')}"
    req = urllib.request.Request(
        endpoint,
        data=json.dumps(body, ensure_ascii=False).encode("utf-8"),
        method=method,
        headers=_supabase_headers(service_role_key, extra_headers),
    )
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            if resp.status not in (200, 201, 204):
                raise RuntimeError(f"Supabase {method} {path_and_query} failed: HTTP {resp.status}")
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"Supabase {method} {path_and_query} failed: HTTP {exc.code} {detail}") from exc


def _resolve_b2_storage():
    want_b2 = os.getenv("STUDENT_PUBLIC_SYNC_B2", "").strip().lower() == "true" or os.getenv(
        "STORAGE_BACKEND", "local"
    ).strip().lower() in {"b2", "hybrid"}
    if not want_b2:
        return None
    from modu_math_web.problem_bank.object_storage import BackblazeB2StorageAdapter

    return BackblazeB2StorageAdapter("content")


def sync_problem_to_student_supabase(
    problem: Any,
    *,
    is_public: bool,
    storage: Any = None,
    request_fn: Callable[[str, str, Any, dict[str, str] | None], None] | None = None,
    static_dir: Path | None = None,
    b2_prefix: str | None = None,
) -> dict[str, Any]:
    """Sync a single learning.Problem to Supabase student tables and optional B2/static output."""
    req = request_fn or _default_supabase_request
    numeric_id = int(problem.pk)

    if not is_public:
        req(
            "PATCH",
            f"published_problems?numeric_id=eq.{numeric_id}",
            {"is_active": False},
            {"Prefer": "return=minimal"},
        )
        return {"action": "deactivated", "numeric_id": numeric_id}

    entry = build_student_sync_payload(problem)
    if not entry["answer_spec"]:
        raise ValueError(f"Problem {numeric_id} has no answer_spec; skipping public student sync.")

    public_bytes = json.dumps(entry["public_content"], ensure_ascii=False, separators=(",", ":")).encode("utf-8")

    # 1. Write public JSON to static dir and/or B2 BEFORE activating in DB.
    target_static = static_dir
    if target_static is None:
        env_dir = os.getenv("STUDENT_PUBLIC_SYNC_DIR", "").strip()
        if env_dir:
            target_static = Path(env_dir)
    if target_static is not None:
        out_path = target_static / entry["content_path"]
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_bytes(public_bytes)

    target_storage = storage if storage is not None else _resolve_b2_storage()
    b2_key = None
    if target_storage is not None:
        prefix = (b2_prefix if b2_prefix is not None else os.getenv("STUDENT_PUBLIC_B2_PREFIX", "student-public")).strip("/")
        b2_key = f"{prefix}/{entry['content_path']}" if prefix else entry["content_path"]
        target_storage.put(b2_key, public_bytes, mime="application/json")

    # 2. Upsert metadata and private answer key to Supabase.
    published_row = {
        "numeric_id": entry["numeric_id"],
        "problem_id": entry["problem_id"],
        "language": entry["language"],
        "title": entry["title"],
        "grade": entry["grade"],
        "category": entry["category"],
        "unit_category": entry["unit_category"],
        "problem_type": entry["problem_type"],
        "topic": entry["topic"],
        "sub_unit": entry["sub_unit"],
        "revision": entry["revision"],
        "content_path": entry["content_path"],
        "content_sha256": entry["content_sha256"],
        "is_active": True,
    }
    key_row = {
        "problem_numeric_id": entry["numeric_id"],
        "revision": entry["revision"],
        "answer_spec": entry["answer_spec"],
    }
    upsert_headers = {"Prefer": "resolution=merge-duplicates,return=minimal"}
    req("POST", "published_problems?on_conflict=numeric_id", [published_row], upsert_headers)
    req("POST", "problem_answer_keys?on_conflict=problem_numeric_id", [key_row], upsert_headers)

    return {
        "action": "synced",
        "numeric_id": numeric_id,
        "revision": entry["revision"],
        "b2_key": b2_key,
    }


def schedule_student_supabase_sync(problem_id: int) -> None:
    """Schedule best-effort post-commit sync when STUDENT_SUPABASE_SYNC_ENABLED=true."""
    if not is_sync_enabled():
        return

    def _run() -> None:
        try:
            from modu_math_web.learning.models import Problem, ProblemPublication

            problem = Problem.objects.filter(pk=problem_id).first()
            if problem is None:
                return
            pub = ProblemPublication.objects.filter(problem_id=problem_id).first()
            is_public = bool(pub and pub.visibility == "public" and pub.status == "published")
            result = sync_problem_to_student_supabase(problem, is_public=is_public)
            logger.info("Student Supabase sync completed: %s", result)
        except Exception as exc:
            logger.warning("Student Supabase sync failed for problem_id=%s: %s", problem_id, exc)

    transaction.on_commit(_run)
