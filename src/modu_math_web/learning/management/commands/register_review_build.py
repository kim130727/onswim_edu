"""Register a manifest only after it is available at the Cloudflare origin."""

import json
import os
import re
from pathlib import Path
from urllib.error import URLError
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

from django.core.management.base import BaseCommand, CommandError
from django.db import connection

from modu_math_web.learning.services.review_content import BUILD_ID_PATTERN
from modu_math_web.learning.services.review_store import ReviewStoreUnavailable, review_store
from modu_math_web.learning.services.studio_release_history import record_prepared_release, record_release_milestone
from modu_math_web.problem_bank.repository import digest
from modu_math_web.problem_bank.studio_postgres import is_local_studio_database
from modu_math_web.problem_bank.studio_release import validate_release


class Command(BaseCommand):
    help = "Confirm and register the deployed Cloudflare review manifest."

    def add_arguments(self, parser):
        parser.add_argument("build_id")
        parser.add_argument("--studio-release", type=Path)
        parser.add_argument("--expected-version", help="Manifest version recorded by the trusted Studio build.")
        parser.add_argument("--record-studio-status", action="store_true")

    def handle(self, *args, **options):
        build_id = options["build_id"]
        url = os.environ.get("REVIEW_APP_URL", "").rstrip("/")
        if not BUILD_ID_PATTERN.fullmatch(build_id) or urlsplit(url).scheme != "https":
            raise CommandError("A valid build ID and HTTPS REVIEW_APP_URL are required.")
        studio_release = options["studio_release"]
        expected_version = options["expected_version"]
        record_status = options["record_studio_status"]
        if bool(studio_release) != bool(expected_version):
            raise CommandError("Provide both the Studio release directory and its trusted version.")
        if record_status and (not studio_release or not is_local_studio_database(connection)):
            raise CommandError("Provide a pinned Studio release and an isolated local database to record status.")
        expected_manifest = None
        record = None
        if studio_release:
            try:
                release = validate_release(studio_release)
                if (release["build_id"], release["version"]) != (build_id, expected_version):
                    raise ValueError("The Studio release does not match the requested build and version.")
                expected_manifest = release["files"]["static-data/review-manifest.json"]
                if record_status:
                    record = record_prepared_release(release)
            except (OSError, ValueError, TypeError, KeyError) as exc:
                raise CommandError(f"The local Studio review release could not be verified: {exc}") from exc
        request = Request(
            f"{url}/static-data/review-manifest.json?build={build_id}",
            headers={
                "Accept": "application/json",
                "Cache-Control": "no-cache",
                "User-Agent": "OnswimEdu-ReviewBuildVerifier/1.0",
            },
        )
        try:
            with urlopen(request, timeout=12) as response:
                if expected_manifest:
                    raw = response.read(expected_manifest["bytes"] + 1)
                    if len(raw) != expected_manifest["bytes"] or digest(raw) != expected_manifest["sha256"]:
                        raise ValueError("The served review manifest differs from the approved Studio build.")
                    manifest = json.loads(raw)
                else:
                    manifest = json.load(response)
            if manifest["build_id"] != build_id or not isinstance(manifest["items"], list):
                raise ValueError
            entries = manifest["items"]
            rows = []
            keys = set()
            for item in entries:
                identity = (item["problem_key"], item["language"])
                if (identity in keys or not all(isinstance(value, str) and value for value in identity)
                        or not re.fullmatch(r"[0-9a-f]{64}", item["version"])
                        or type(item["static_id"]) is not int or item["static_id"] < 1):
                    raise ValueError
                studio_revision_id = item.get("studio_revision_id")
                if studio_revision_id is not None and (type(studio_revision_id) is not int or studio_revision_id < 1):
                    raise ValueError
                keys.add(identity)
                rows.append((build_id, *identity, item["version"], item["static_id"], item["title"],
                             item.get("grade"), item.get("category"), studio_revision_id))
        except (URLError, TimeoutError, TypeError, KeyError, ValueError) as exc:
            raise CommandError("The expected Cloudflare review manifest could not be verified.") from exc

        try:
            with review_store() as db:
                db.execute("insert into public.review_builds (id) values (%s) on conflict do nothing returning id", (build_id,))
                registered = bool(db.fetchone())
                if not registered:
                    db.execute("""select build_id, problem_key, language, version, static_id, title, grade, category,
                                         studio_revision_id
                                  from public.review_build_items where build_id = %s""", (build_id,))
                    if set(rows) != {tuple(row.values()) for row in db.fetchall()}:
                        raise CommandError("This build ID was registered with different content. Use a new build ID.")
                else:
                    db.executemany("""insert into public.review_build_items
                        (build_id, problem_key, language, version, static_id, title, grade, category, studio_revision_id)
                        values (%s, %s, %s, %s, %s, %s, %s, %s, %s)""", rows)
        except ReviewStoreUnavailable as exc:
            raise CommandError(str(exc)) from exc
        if record is not None:
            record_release_milestone(record, "review_registered_at")
        message = f"Registered {build_id} with {len(rows)} review items." if registered else f"Build {build_id} was already registered."
        self.stdout.write(self.style.SUCCESS(message))
