"""Inventory, dry-run and archive authored problem files without changing them."""

from collections import Counter, defaultdict
import ast
import json
import mimetypes
from pathlib import Path
import shutil
import subprocess
import tempfile
from urllib.parse import unquote, urlsplit
from zipfile import ZipFile, ZIP_DEFLATED

from modu_math.dsl.problem_store import consolidated, location
from modu_math_web.editor.services.build import compile_problem_artifacts
from modu_math_web.editor.services.content_store import (
    paths_for,
    read_content,
    source_files,
)

from .repository import digest, encode

ROOT = "examples/problems"
ASSETS = {".png", ".jpg", ".jpeg", ".webp", ".jfif", ".gif", ".svg"}


def editor_id(path):
    return path.removeprefix(ROOT + "/").removesuffix("/problem.dsl.py")


def inventory(root):
    result = subprocess.check_output(
        [
            "git",
            "ls-files",
            "-z",
            "--cached",
            "--others",
            "--exclude-standard",
            "--",
            ROOT,
            "locales",
            "overrides",
            "examples/storage",
            "examples/template",
            "examples/golden",
        ],
        cwd=root,
    ).decode("utf-8")
    return sorted(
        {
            path
            for path in result.split("\0")
            if path.endswith((".dsl.py", ".json")) and "/.modu-cache/" not in path
        }
    )


def read_inventory(root, filenames):
    files, report = {}, {}
    for name in filenames:
        try:
            target = (root / name).resolve()
            if not target.is_relative_to(root):
                raise ValueError("Path leaves the source worktree")
            raw = target.read_bytes()
        except (OSError, ValueError) as exc:
            report[name] = (None, "failed", str(exc))
            continue
        encoding, error = None, ""
        try:
            source = raw.decode("utf-8-sig")
            encoding = "utf-8-sig" if raw.startswith(b"\xef\xbb\xbf") else "utf-8"
            if name.endswith(".json"):
                value = json.loads(source)
                encode(value)
            else:
                compile(source, name, "exec")
        except (ValueError, SyntaxError) as exc:
            error = str(exc)
        files[name] = (digest(raw), encoding, raw)
        report[name] = (files[name][0], "invalid" if error else "archived", error)
    return files, report


def candidates(filenames, root):
    result = set()
    for name in filenames:
        if not name.startswith((ROOT + "/ko/", ROOT + "/uk/")):
            continue
        if name.endswith(".dsl.py"):
            result.add(name)
        for suffix in (
            ".renderer.json",
            ".semantic.json",
            ".layout.json",
            ".locale-delta.json",
        ):
            if name.endswith(suffix):
                result.add(name.removesuffix(suffix) + ".dsl.py")
    from modu_math.dsl.problem_store import virtual_paths

    result.update(
        path.relative_to(root).as_posix() for path in virtual_paths(root / ROOT)
    )
    return sorted(result)


def nonlive_reason(name):
    if name.startswith("examples/storage/"):
        return "legacy storage outside the active editor catalog"
    if name.startswith("examples/template/"):
        return "shared template"
    if name.startswith("examples/golden/"):
        return "golden fixture"
    if name.startswith(ROOT + "/drafts/"):
        return "authored draft"
    return "manifest, unpaired data or auxiliary document"


def prepare_candidate(original, stage, name, files, by_folder):
    path = stage / name
    relative = path.relative_to(stage / ROOT)
    paths = paths_for(stage / ROOT, relative.as_posix())
    associated = {
        p
        for p in by_folder[Path(name).parent]
        if p == name or Path(p).name.startswith(paths.artifact_base + ".")
    }
    managed = consolidated(paths.dsl_path)
    if managed:
        canonical, _, _ = location(paths.dsl_path)
        associated.add(canonical.relative_to(stage).as_posix())
        associated.update(p.relative_to(stage).as_posix() for p in source_files(paths))
        artifacts = compile_problem_artifacts(paths)
    else:
        if not paths.dsl_path.is_file():
            raise ValueError("Missing DSL or supported localization source")
        artifacts = read_content(paths)
        if not all(
            artifacts.get(kind)
            for kind in ("layout", "renderer", "semantic", "solvable")
        ):
            artifacts = compile_problem_artifacts(paths)
    semantic = artifacts["semantic"]
    stem = paths.artifact_base
    problem_id = semantic.get("problem_id") if stem == "problem" else stem
    if not isinstance(problem_id, str) or not problem_id:
        raise ValueError("Missing legacy problem ID")
    metadata = semantic.get("metadata") or {}
    assets = []
    unavailable = []
    folder = (original / name).parent
    originals = (folder / (stem + ".png"), folder / "input.png")
    for asset in originals:
        if asset.is_file() and asset.resolve().is_relative_to(original):
            assets.append(
                (
                    asset.relative_to(original).as_posix(),
                    digest(asset.read_bytes()),
                    "image/png",
                )
            )
    for element in artifacts["renderer"].get("elements", []):
        attributes = element.get("attributes") or {}
        href = attributes.get("href") or attributes.get("xlink:href")
        if not isinstance(href, str) or not href or href.startswith("#"):
            continue
        url = urlsplit(href)
        if url.scheme or href.startswith(("/", "\\")):
            continue
        asset = (folder / unquote(url.path)).resolve()
        if not asset.is_relative_to(original / ROOT) or not asset.is_file():
            unavailable.append(href)
        elif asset not in originals:
            assets.append(
                (
                    asset.relative_to(original).as_posix(),
                    digest(asset.read_bytes()),
                    mimetypes.guess_type(asset)[0] or "application/octet-stream",
                )
            )
    return (
        (
            editor_id(name),
            problem_id,
            relative.parts[0],
            name,
            str(
                metadata.get("title") or artifacts["layout"].get("title") or problem_id
            ),
            str(semantic.get("problem_type") or ""),
        ),
        associated & files.keys(),
        artifacts,
        list(dict.fromkeys(assets)),
        unavailable,
    )


def migrate(repository, root, *, work_dir, match=None, backup=None, audit=False):
    root = root.resolve()
    names = inventory(root)
    files, report = read_inventory(root, names)
    if backup:
        with ZipFile(backup, "x", compression=ZIP_DEFLATED) as archive:
            for name, (_, _, raw) in files.items():
                archive.writestr(name, raw)
        with ZipFile(backup) as archive:
            for name, (expected, _, _) in files.items():
                if digest(archive.read(name)) != expected:
                    raise ValueError(f"Backup hash mismatch: {name}")

    selected = [name for name in candidates(names, root) if not match or match in name]
    by_folder = defaultdict(list)
    for name in files:
        by_folder[Path(name).parent].append(name)
    imported, linked, duplicates, missing = [], set(), defaultdict(list), {}
    build_errors, changes, validation_errors, asset_errors = {}, {}, {}, {}
    imports = Counter()
    if audit:
        from .editor_core import validate

        for name, (_, encoding, raw) in files.items():
            if name.endswith(".dsl.py") and encoding and report[name][1] != "invalid":
                for node in ast.walk(ast.parse(raw.decode(encoding))):
                    if isinstance(node, ast.Import):
                        imports.update(alias.name for alias in node.names)
                    elif isinstance(node, ast.ImportFrom):
                        imports.update(["." * node.level + (node.module or "")])
    with tempfile.TemporaryDirectory(prefix="migration-", dir=work_dir) as directory:
        stage = Path(directory)
        (stage / "pyproject.toml").touch()
        for name, (_, _, raw) in files.items():
            if name.startswith("examples/storage/"):
                continue
            target = stage / name
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(raw)
        for folder in {Path(name).parent for name in selected}:
            source_dir = root / folder
            if source_dir.is_dir():
                for asset in source_dir.iterdir():
                    if (
                        asset.suffix.lower() in ASSETS
                        and asset.is_file()
                        and asset.resolve().is_relative_to(root)
                    ):
                        target = stage / folder / asset.name
                        target.parent.mkdir(parents=True, exist_ok=True)
                        shutil.copyfile(asset, target)
        for name in selected:
            try:
                problem, related, artifacts, assets, unavailable = prepare_candidate(
                    root, stage, name, files, by_folder
                )
                duplicates[problem[1:3]].append(name)
                if unavailable:
                    asset_errors[name] = unavailable
                if audit:
                    try:
                        validate(artifacts)
                    except ValueError as exc:
                        validation_errors[name] = str(exc)
                    try:
                        compiled = compile_problem_artifacts(
                            paths_for(stage / ROOT, name.removeprefix(ROOT + "/"))
                        )
                        changed = [
                            key
                            for key in ("semantic", "solvable", "layout", "renderer")
                            if artifacts[key] != compiled[key]
                        ]
                        if changed:
                            changes[name] = changed
                    except Exception as exc:
                        build_errors[name] = f"{type(exc).__name__}: {exc}".replace(
                            str(stage), "<isolated copy>"
                        )
                imported.append((problem, related, artifacts, assets))
                linked.update(related)
            except Exception as exc:
                missing[name] = f"{type(exc).__name__}: {exc}".replace(
                    str(stage), "<isolated copy>"
                )

    for name, (sha, status, detail) in report.items():
        if status == "archived":
            report[name] = (
                sha,
                "linked" if name in linked else "excluded",
                "" if name in linked else nonlive_reason(name),
            )
    for name, error in missing.items():
        report[name] = (files[name][0] if name in files else None, "failed", error)

    conflicts = []
    if repository is not None:
        with repository.connection(write=True) as db:
            imported_paths = set(files) if not match else linked
            for name in sorted(imported_paths):
                sha, encoding, raw = files[name]
                existing = db.execute(
                    "SELECT digest FROM source_files WHERE path=?", (name,)
                ).fetchone()
                if existing and existing["digest"] != sha:
                    conflicts.append(name)
                    report[name] = (sha, "conflict", "Existing source bytes differ")
                    continue
                db.execute(
                    "INSERT OR IGNORE INTO source_files VALUES (?,?,?,?)",
                    (name, sha, encoding, raw),
                )
            for problem, related, artifacts, assets in imported:
                if any(name in conflicts for name in related):
                    continue
                key = problem[0]
                raw = encode(artifacts)
                requested_digest = digest(raw.encode())
                current = db.execute(
                    "SELECT digest FROM revisions WHERE editor_id=? AND revision=1",
                    (key,),
                ).fetchone()
                if current and current["digest"] != requested_digest:
                    conflicts.append(problem[3])
                    report[problem[3]] = (
                        files.get(problem[3], (None,))[0],
                        "conflict",
                        "Existing baseline revision differs",
                    )
                    continue
                if current is None:
                    db.execute("INSERT INTO problems VALUES (?,?,?,?,?,?,1)", problem)
                    db.execute(
                        """INSERT INTO revisions (editor_id,revision,digest,artifacts,patches,actor,reason)
                                  VALUES (?,1,?,?,'[]','migration','Authored file baseline')""",
                        (key, requested_digest, raw),
                    )
                db.executemany(
                    "INSERT OR IGNORE INTO problem_files VALUES (?,?)",
                    ((key, name) for name in sorted(related)),
                )
                db.executemany(
                    "INSERT OR IGNORE INTO assets VALUES (?,?,?,?)",
                    ((key, *asset) for asset in assets),
                )
            run = db.execute(
                "INSERT INTO migration_runs(mode) VALUES (?)",
                ("representative" if match else "full",),
            ).lastrowid
            db.executemany(
                "INSERT INTO migration_items VALUES (?,?,?,?,?)",
                (
                    (run, name, *item)
                    for name, item in report.items()
                    if not match or name in linked or name in missing
                ),
            )

    return {
        "file_count": len(files),
        "file_bytes": sum(len(f[2]) for f in files.values()),
        "file_statuses": dict(Counter(item[1] for item in report.values())),
        "file_inventory": {
            name: dict(
                digest=sha,
                status=status,
                detail=detail,
                bytes=len(files[name][2]) if name in files else None,
            )
            for name, (sha, status, detail) in report.items()
        },
        "candidates": len(selected),
        "prepared": len(imported),
        "committed": (
            None
            if repository is None
            else sum(
                problem[3] not in conflicts and not (related & set(conflicts))
                for problem, related, _, _ in imported
            )
        ),
        "duplicates": [paths for paths in duplicates.values() if len(paths) > 1],
        "missing": missing,
        "compile_failures": build_errors,
        "compile_differences": changes,
        "conflicts": conflicts,
        "baseline_validation_errors": validation_errors,
        "missing_renderer_assets": asset_errors,
        "dsl_imports": dict(imports),
    }
