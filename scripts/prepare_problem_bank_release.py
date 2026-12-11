"""Mark a fresh static export and compare it with each production release."""

import hashlib
import json
import os
import re
from pathlib import Path
from urllib.error import URLError
from urllib.request import Request, urlopen


def deployed_release(origin):
    request = Request(
        f"{origin}/static-data/release.json?run={os.environ['GITHUB_RUN_ID']}",
        headers={"Accept": "application/json", "Cache-Control": "no-cache"},
    )
    try:
        with urlopen(request, timeout=12) as response:
            data = json.load(response)
        return data if isinstance(data, dict) else {}
    except (URLError, TimeoutError, ValueError):
        return {}


def main():
    root = Path("apps/mobile/public/static-data")
    manifest_path = root / "review-manifest.json"
    build_id = json.loads(manifest_path.read_bytes())["build_id"]
    digest = hashlib.sha256()
    for path in sorted(root.rglob("*.json")):
        payload = json.loads(path.read_bytes())
        if path == manifest_path:
            del payload["build_id"]
        elif path.parent == root / "problems":
            del payload["_review_build_id"]
        digest.update(path.relative_to(root).as_posix().encode() + b"\0")
        digest.update(json.dumps(payload, sort_keys=True, ensure_ascii=False).encode())
    for setting in (
        "GITHUB_SHA",
        "WORKERS_REVIEW_MODE",
        "VERCEL_STATIC_MODE",
        "VERCEL_API_BASE_URL",
        "VITE_REVIEW_SUPABASE_URL",
        "VITE_REVIEW_SUPABASE_PUBLISHABLE_KEY",
    ):
        digest.update(b"\0" + os.environ.get(setting, "").encode())
    fingerprint = digest.hexdigest()
    (root / "release.json").write_text(
        json.dumps({"fingerprint": fingerprint, "build_id": build_id}), encoding="utf-8"
    )

    force = os.environ.get("FORCE") == "true"
    with Path(os.environ["GITHUB_OUTPUT"]).open("a", encoding="utf-8") as output:
        for target in ("workers", "vercel"):
            if target == "vercel" and not force and os.environ.get("VERCEL_STATIC_MODE") == "false":
                print("vercel=false", file=output)
                continue
            deployed = deployed_release(os.environ[f"{target.upper()}_URL"])
            deployed_id = deployed.get("build_id")
            valid_id = isinstance(deployed_id, str) and re.fullmatch(r"bank-[0-9]+-[0-9]+", deployed_id)
            deploy = force or deployed.get("fingerprint") != fingerprint or not valid_id
            print(f"{target}={str(deploy).lower()}", file=output)
            if target == "workers":
                print(f"workers_build_id={build_id if deploy else deployed_id}", file=output)


if __name__ == "__main__":
    main()
