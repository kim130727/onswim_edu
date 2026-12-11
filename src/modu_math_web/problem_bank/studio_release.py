"""Build and verify the approved content shared by a local Studio release."""

import json
import re
from datetime import datetime, timezone
from pathlib import Path, PurePosixPath
from shutil import copyfile

from modu_math_web.learning.services.review_content import BUILD_ID_PATTERN, review_content_version

from .repository import digest, encode

STUDENT_CHANGES_DIR = "student-changes"
STUDENT_PUBLIC_DIR = "student-public"
STUDENT_RELEASE_MARKER = f"{STUDENT_PUBLIC_DIR}/release.json"
_HEX_DIGEST = re.compile(r"[0-9a-f]{64}")
_APP_CONTRACTS = {"student": "django-v1", "review": "static-review-v1"}
_CATALOG_FILE = re.compile(r"(?:catalog|problems)-[a-z][a-z0-9-]{0,15}\.json")


def write_public_student_snapshot(directory, build_id):
    review_dir = directory / "static-data"
    student_dir = directory / STUDENT_PUBLIC_DIR
    (student_dir / "problems").mkdir(parents=True)
    for path in review_dir.iterdir():
        if _CATALOG_FILE.fullmatch(path.name):
            copyfile(path, student_dir / path.name)
    for path in (review_dir / "problems").glob("*.json"):
        content = json.loads(path.read_bytes())
        (student_dir / "problems" / path.name).write_bytes(encode(_student_payload(content)).encode())
    marker = student_release_marker(build_id, digest((review_dir / "review-manifest.json").read_bytes()))
    (directory / STUDENT_RELEASE_MARKER).write_bytes(marker)


def student_release_marker(build_id, review_manifest_hash):
    return encode({"build_id": build_id, "review_manifest_sha256": review_manifest_hash}).encode()


def _student_payload(content):
    return {key: value for key, value in content.items() if key not in {"_answer", "_review_version", "_review_build_id"}}


def student_change_path(problem_pk):
    return f"{STUDENT_CHANGES_DIR}/{problem_pk}.json"


def release_source_paths(editor_id):
    path = PurePosixPath(editor_id)
    if path.is_absolute() or ".." in path.parts or "\\" in editor_id:
        raise ValueError(f"Invalid editor ID in Studio release: {editor_id}")
    return (editor_id,) if editor_id.endswith(".dsl.py") else (editor_id, f"{editor_id}/problem.dsl.py")


def _files(directory):
    files = {}
    for path in directory.rglob("*"):
        if path.is_symlink():
            raise ValueError(f"Studio release contains a symbolic link: {path.name}")
        if path.is_file() and path != directory / "manifest.json":
            name = path.relative_to(directory).as_posix()
            if not name.startswith(("static-data/", f"{STUDENT_CHANGES_DIR}/", f"{STUDENT_PUBLIC_DIR}/")):
                raise ValueError(f"Unexpected Studio release file: {name}")
            raw = path.read_bytes()
            files[name] = {"sha256": digest(raw), "bytes": len(raw)}
    return files


def _release_version(manifest):
    return digest(encode({key: value for key, value in manifest.items() if key != "version"}).encode())


def write_manifest(directory, build_id, items, *, public_assets, student_changes=None, restores_build_id=None):
    manifest = {
        "schema_version": 2,
        "build_id": build_id,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "app_contracts": _APP_CONTRACTS,
        "items": items,
        "public_assets": public_assets,
        "files": _files(directory),
    }
    if student_changes is not None:
        manifest["student_changes"] = student_changes
    if restores_build_id is not None:
        manifest["restores_build_id"] = restores_build_id
    if (directory / STUDENT_PUBLIC_DIR).is_dir():
        manifest["public_student_snapshot"] = True
    manifest["version"] = _release_version(manifest)
    (directory / "manifest.json").write_text(encode(manifest), encoding="utf-8")
    return validate_release(directory)


def validate_release(directory: Path):
    manifest_path = directory / "manifest.json"
    if manifest_path.is_symlink():
        raise ValueError("Studio release manifest cannot be a symbolic link")
    manifest = json.loads(manifest_path.read_bytes())
    if (
        manifest["schema_version"] not in (1, 2) or not BUILD_ID_PATTERN.fullmatch(manifest["build_id"])
        or manifest["version"] != _release_version(manifest) or manifest["files"] != _files(directory)
    ):
        raise ValueError("Studio release manifest or file hash does not match")

    items = manifest["items"]
    ids = {item["static_id"] for item in items}
    if not items or len(ids) != len(items) or any(type(pk) is not int or pk < 1 for pk in ids):
        raise ValueError("Studio release has invalid or duplicate problem IDs")
    editor_ids = {item["editor_id"] for item in items}
    if len(editor_ids) != len(items) or any(
        type(item["revision"]) is not int or item["revision"] < 1 or not _HEX_DIGEST.fullmatch(item["sha256"])
        for item in items
    ):
        raise ValueError("Studio release contains invalid approval references")
    _validate_student_changes(manifest)
    if manifest["schema_version"] == 2:
        _validate_metadata(manifest)
    review_ids = {item["static_id"] for item in items if item.get("review_visible", True)}
    expected_files = {f"static-data/problems/{pk}.json" for pk in review_ids}
    if expected_files != {name for name in manifest["files"] if name.startswith("static-data/problems/")}:
        raise ValueError("Studio release includes unexpected problem details")
    _validate_public_student_files(manifest, expected_files)

    review = json.loads((directory / "static-data/review-manifest.json").read_bytes())
    review_items = {item["static_id"]: item for item in review["items"]}
    if (
        review["build_id"] != manifest["build_id"]
        or len(review_items) != len(review["items"]) or review_items.keys() != review_ids
    ):
        raise ValueError("Review build does not match the approved release")
    for row in items:
        pk = row["static_id"]
        if pk not in review_ids:
            continue
        item = review_items[pk]
        content = json.loads((directory / f"static-data/problems/{pk}.json").read_bytes())
        if (
            (item["problem_key"], item["language"]) != (row["problem_key"], row["language"])
            or content["id"] != pk or content["_review_build_id"] != manifest["build_id"]
            or (content["problem_id"], content["language"]) != (row["problem_key"], row["language"])
            or content["_review_version"] != item["version"]
            or review_content_version(content, content["_answer"]) != item["version"]
        ):
            raise ValueError(f"Review content identity mismatch for problem {pk}")
        if manifest.get("public_student_snapshot"):
            student = json.loads((directory / STUDENT_PUBLIC_DIR / f"problems/{pk}.json").read_bytes())
            if student != _student_payload(content) or student["revision"] != f"studio:{row['revision']}:{row['sha256']}":
                raise ValueError(f"Student snapshot content mismatch for problem {pk}")
    return manifest


def _validate_public_student_files(manifest, expected_details):
    files = manifest["files"]
    actual = {name for name in files if name.startswith(f"{STUDENT_PUBLIC_DIR}/")}
    if not manifest.get("public_student_snapshot"):
        if actual:
            raise ValueError("Unexpected public student snapshot files")
        return
    catalog_names = {
        name.removeprefix("static-data/") for name in files
        if name.startswith("static-data/") and _CATALOG_FILE.fullmatch(name.removeprefix("static-data/"))
    }
    expected = {f"{STUDENT_PUBLIC_DIR}/{name}" for name in catalog_names} | {
        name.replace("static-data/", f"{STUDENT_PUBLIC_DIR}/", 1) for name in expected_details
    }
    if STUDENT_RELEASE_MARKER in files:
        expected.add(STUDENT_RELEASE_MARKER)
        marker = student_release_marker(manifest["build_id"], files["static-data/review-manifest.json"]["sha256"])
        if files[STUDENT_RELEASE_MARKER] != {"sha256": digest(marker), "bytes": len(marker)}:
            raise ValueError("The student snapshot marker does not match the approved release")
    if actual != expected or any(
        files[f"{STUDENT_PUBLIC_DIR}/{name}"] != files[f"static-data/{name}"] for name in catalog_names
    ):
        raise ValueError("Public student snapshot files do not match the release catalog")


def _validate_student_changes(manifest):
    changed = manifest.get("student_changes", {})
    if not isinstance(changed, dict):
        raise ValueError("Studio release student changes must be keyed by problem ID")
    items = {str(item["static_id"]): item for item in manifest["items"]}
    paths = {student_change_path(pk) for pk in changed}
    if not changed.keys() <= items.keys() or paths != {
        name for name in manifest["files"] if name.startswith(f"{STUDENT_CHANGES_DIR}/")
    }:
        raise ValueError("Studio release includes unexpected student change files")
    for pk, previous in changed.items():
        revision, sha256 = previous["revision"], previous["sha256"]
        valid = (revision is None and sha256 == "") or (
            type(revision) is int and revision > 0 and _HEX_DIGEST.fullmatch(sha256)
        )
        if not valid or manifest["files"][student_change_path(pk)]["sha256"] != items[pk]["sha256"]:
            raise ValueError(f"Invalid release change for student problem {pk}")


def _validate_metadata(manifest):
    if (
        manifest["app_contracts"] != _APP_CONTRACTS
        or datetime.fromisoformat(manifest["created_at"]).utcoffset() is None
        or any(
            not isinstance(item["subject"], str) or not item["subject"]
            or not isinstance(item["language"], str) or not item["language"]
            or type(item["review_visible"]) is not bool
            for item in manifest["items"]
        )
    ):
        raise ValueError("Studio release metadata or app contracts are invalid")
    previous_build = manifest.get("restores_build_id")
    if previous_build is not None and (
        not BUILD_ID_PATTERN.fullmatch(previous_build) or previous_build == manifest["build_id"]
    ):
        raise ValueError("Studio release rollback source is invalid")
    assets = {}
    for checksum, asset in manifest["public_assets"].items():
        if (
            not _HEX_DIGEST.fullmatch(checksum) or type(asset["bytes"]) is not int or asset["bytes"] < 1
            or not asset["content_type"].startswith(("image/", "audio/"))
        ):
            raise ValueError("The Studio release includes an invalid public asset")
        assets[f"static-data/assets/{checksum}"] = {"sha256": checksum, "bytes": asset["bytes"]}
    if assets != {name: entry for name, entry in manifest["files"].items() if name.startswith("static-data/assets/")}:
        raise ValueError("The Studio release public asset manifest does not match its files")
