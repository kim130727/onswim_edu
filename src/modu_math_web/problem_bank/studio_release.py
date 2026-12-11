"""Build and verify the approved content shared by a local Studio release."""

import json
from pathlib import Path

from modu_math_web.learning.services.review_content import BUILD_ID_PATTERN, review_content_version

from .repository import digest, encode


def _files(directory):
    files = {}
    for path in directory.rglob("*"):
        if path.is_symlink():
            raise ValueError(f"Studio release contains a symbolic link: {path.name}")
        if path.is_file() and path != directory / "manifest.json":
            name = path.relative_to(directory).as_posix()
            if not name.startswith("static-data/"):
                raise ValueError(f"Unexpected Studio release file: {name}")
            raw = path.read_bytes()
            files[name] = {"sha256": digest(raw), "bytes": len(raw)}
    return files


def _release_version(manifest):
    return digest(encode({key: value for key, value in manifest.items() if key != "version"}).encode())


def write_manifest(directory, build_id, items):
    manifest = {
        "schema_version": 1,
        "build_id": build_id,
        "items": items,
        "files": _files(directory),
    }
    manifest["version"] = _release_version(manifest)
    (directory / "manifest.json").write_text(encode(manifest), encoding="utf-8")
    return validate_release(directory)


def validate_release(directory: Path):
    manifest = json.loads((directory / "manifest.json").read_bytes())
    if (
        manifest["schema_version"] != 1 or not BUILD_ID_PATTERN.fullmatch(manifest["build_id"])
        or manifest["version"] != _release_version(manifest) or manifest["files"] != _files(directory)
    ):
        raise ValueError("Studio release manifest or file hash does not match")

    items = manifest["items"]
    ids = {item["static_id"] for item in items}
    if not items or len(ids) != len(items) or any(type(pk) is not int or pk < 1 for pk in ids):
        raise ValueError("Studio release has invalid or duplicate problem IDs")
    expected_files = {f"static-data/problems/{pk}.json" for pk in ids}
    if expected_files != {name for name in manifest["files"] if name.startswith("static-data/problems/")}:
        raise ValueError("Studio release includes unexpected problem details")

    review = json.loads((directory / "static-data/review-manifest.json").read_bytes())
    review_items = {item["static_id"]: item for item in review["items"]}
    if (
        review["build_id"] != manifest["build_id"]
        or len(review_items) != len(review["items"]) or review_items.keys() != ids
    ):
        raise ValueError("Review build does not match the approved release")
    for row in items:
        pk = row["static_id"]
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
    return manifest
