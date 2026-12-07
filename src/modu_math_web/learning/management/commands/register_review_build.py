"""Register a manifest only after it is available at the Cloudflare origin."""

import json
import os
import re
from urllib.error import URLError
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

from django.core.management.base import BaseCommand, CommandError

from modu_math_web.learning.services.review_content import BUILD_ID_PATTERN
from modu_math_web.learning.services.review_store import ReviewStoreUnavailable, review_store


class Command(BaseCommand):
    help = "Confirm and register the deployed Cloudflare review manifest."

    def add_arguments(self, parser):
        parser.add_argument("build_id")

    def handle(self, *args, **options):
        build_id = options["build_id"]
        url = os.environ.get("REVIEW_APP_URL", "").rstrip("/")
        if not BUILD_ID_PATTERN.fullmatch(build_id) or urlsplit(url).scheme != "https":
            raise CommandError("A valid build ID and HTTPS REVIEW_APP_URL are required.")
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
                keys.add(identity)
                rows.append((build_id, *identity, item["version"], item["static_id"], item["title"],
                             item.get("grade"), item.get("category")))
        except (URLError, TimeoutError, TypeError, KeyError, ValueError) as exc:
            raise CommandError("The expected Cloudflare review manifest could not be verified.") from exc

        try:
            with review_store() as db:
                db.execute("insert into public.review_builds (id) values (%s) on conflict do nothing returning id", (build_id,))
                if not db.fetchone():
                    db.execute("""select build_id, problem_key, language, version, static_id, title, grade, category
                                  from public.review_build_items where build_id = %s""", (build_id,))
                    if set(rows) != {tuple(row.values()) for row in db.fetchall()}:
                        raise CommandError("This build ID was registered with different content. Use a new build ID.")
                    self.stdout.write(f"Build {build_id} was already registered.")
                    return
                db.executemany("""insert into public.review_build_items
                    (build_id, problem_key, language, version, static_id, title, grade, category)
                    values (%s, %s, %s, %s, %s, %s, %s, %s)""", rows)
        except ReviewStoreUnavailable as exc:
            raise CommandError(str(exc)) from exc
        self.stdout.write(self.style.SUCCESS(f"Registered {build_id} with {len(rows)} review items."))
