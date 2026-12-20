"""AST-based import boundary tests aligned with the OnSwim Edu layered architecture.

Layer direction:
    04. Core Engines (modu_math, modu_semantic)
        <- 06. Infrastructure: problem_bank
            <- 06. Infrastructure: learning / editor

Rules enforced here:
1. Core Engines must never import Django or modu_math_web (strictly 0 violations).
2. problem_bank must not add new dependencies on editor or learning (frozen allowlist).
3. learning must not add new dependencies on editor (frozen allowlist).
"""

from __future__ import annotations

import ast
from pathlib import Path

SRC_ROOT = Path(__file__).resolve().parents[2] / "src"

# Existing reverse imports frozen at Phase 1. Remove each entry once decoupled.
LEGACY_PROBLEM_BANK_TO_WEB_APPS = frozenset({
    ("modu_math_web/problem_bank/distribution.py", "modu_math_web.learning.services.review_content"),
    ("modu_math_web/problem_bank/distribution.py", "modu_math_web.learning.services.review_store"),
    ("modu_math_web/problem_bank/editor_core.py", "modu_math_web.editor.services.answer_review"),
    ("modu_math_web/problem_bank/editor_core.py", "modu_math_web.editor.services.build"),
    ("modu_math_web/problem_bank/migration.py", "modu_math_web.editor.services.build"),
    ("modu_math_web/problem_bank/migration.py", "modu_math_web.editor.services.content_store"),
    ("modu_math_web/problem_bank/reviews.py", "modu_math_web.editor.review_views"),
    ("modu_math_web/problem_bank/reviews.py", "modu_math_web.learning.services.review_store"),
    ("modu_math_web/problem_bank/studio_release.py", "modu_math_web.learning.services.review_content"),
    ("modu_math_web/problem_bank/views.py", "modu_math_web.editor.services.problems"),
    ("modu_math_web/problem_bank/views.py", "modu_math_web.editor.services.student_preview"),
    ("modu_math_web/problem_bank/views.py", "modu_math_web.editor.views"),
    ("modu_math_web/problem_bank/views.py", "modu_math_web.learning.services.authoring_access"),
    ("modu_math_web/problem_bank/views.py", "modu_math_web.learning.services.problem_access"),
    ("modu_math_web/problem_bank/views.py", "modu_math_web.learning.services.review_store"),
    ("modu_math_web/problem_bank/views.py", "modu_math_web.learning.services.review_teacher_auth"),
})

LEGACY_LEARNING_TO_EDITOR = frozenset({
    ("modu_math_web/learning/management/commands/sync_problems.py", "modu_math_web.editor.services.content_store"),
    ("modu_math_web/learning/middleware.py", "modu_math_web.editor.services.problems"),
})


def _package_parts(py_file: Path) -> list[str]:
    rel = py_file.relative_to(SRC_ROOT)
    parts = list(rel.with_suffix("").parts)
    if parts and parts[-1] == "__init__":
        parts.pop()
    else:
        parts.pop()
    return parts


def _resolve_import_from(py_file: Path, node: ast.ImportFrom) -> str:
    if node.level == 0:
        return node.module or ""
    pkg = _package_parts(py_file)
    up = node.level - 1
    base = pkg[: len(pkg) - up] if up else pkg
    if node.module:
        return ".".join([*base, node.module])
    return ".".join(base)


def _iter_imported_modules(py_file: Path) -> set[str]:
    tree = ast.parse(py_file.read_bytes(), filename=str(py_file))
    modules: set[str] = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                modules.add(alias.name)
        elif isinstance(node, ast.ImportFrom):
            resolved = _resolve_import_from(py_file, node)
            if resolved:
                modules.add(resolved)
                if node.module is None:
                    for alias in node.names:
                        if alias.name != "*":
                            modules.add(f"{resolved}.{alias.name}")
    return modules


def _matches_prefix(module: str, prefixes: tuple[str, ...]) -> bool:
    return any(module == prefix or module.startswith(f"{prefix}.") for prefix in prefixes)


def _collect_edges(package_dir: Path, forbidden_prefixes: tuple[str, ...]) -> set[tuple[str, str]]:
    edges: set[tuple[str, str]] = set()
    for py_file in sorted(package_dir.rglob("*.py")):
        rel_path = py_file.relative_to(SRC_ROOT).as_posix()
        for module in _iter_imported_modules(py_file):
            if _matches_prefix(module, forbidden_prefixes):
                edges.add((rel_path, module))
    return edges


def test_core_engines_never_import_web_or_django():
    violations = (
        _collect_edges(SRC_ROOT / "modu_math", ("modu_math_web", "django"))
        | _collect_edges(SRC_ROOT / "modu_semantic", ("modu_math_web", "django"))
    )
    assert sorted(violations) == []


def test_problem_bank_does_not_add_new_imports_from_web_apps():
    actual = _collect_edges(
        SRC_ROOT / "modu_math_web" / "problem_bank",
        ("modu_math_web.editor", "modu_math_web.learning"),
    )
    unexpected = sorted(actual - LEGACY_PROBLEM_BANK_TO_WEB_APPS)
    stale = sorted(LEGACY_PROBLEM_BANK_TO_WEB_APPS - actual)
    assert unexpected == [], f"New reverse imports from problem_bank to web apps: {unexpected}"
    assert stale == [], f"Remove decoupled entries from LEGACY_PROBLEM_BANK_TO_WEB_APPS: {stale}"


def test_learning_does_not_add_new_imports_from_editor():
    actual = _collect_edges(
        SRC_ROOT / "modu_math_web" / "learning",
        ("modu_math_web.editor",),
    )
    unexpected = sorted(actual - LEGACY_LEARNING_TO_EDITOR)
    stale = sorted(LEGACY_LEARNING_TO_EDITOR - actual)
    assert unexpected == [], f"New reverse imports from learning to editor: {unexpected}"
    assert stale == [], f"Remove decoupled entries from LEGACY_LEARNING_TO_EDITOR: {stale}"
