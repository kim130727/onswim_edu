"""Check the student host's approved release marker without reading question details."""

from pathlib import Path
from urllib.error import URLError
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

from django.core.management import BaseCommand, CommandError
from django.db import connection

from modu_math_web.learning.services.studio_release_history import record_prepared_release, record_student_web_verification
from modu_math_web.problem_bank.repository import digest
from modu_math_web.problem_bank.studio_postgres import is_local_studio_database
from modu_math_web.problem_bank.studio_release import STUDENT_RELEASE_MARKER, validate_release


class Command(BaseCommand):
    help = "Verify the deployed student release marker against a complete pinned Studio release."

    def add_arguments(self, parser):
        parser.add_argument("release", type=Path)
        parser.add_argument("--expected-version", required=True)
        parser.add_argument("--student-app-url", required=True)
        parser.add_argument("--record-studio-status", action="store_true")

    def handle(self, *args, **options):
        origin = options["student_app_url"].rstrip("/")
        try:
            parsed = urlsplit(origin)
            parsed.port
        except ValueError as exc:
            raise CommandError("Invalid student app URL.") from exc
        if (
            parsed.scheme != "https" or not parsed.hostname or parsed.username or parsed.password
            or parsed.query or parsed.fragment or len(origin) > 200
        ):
            raise CommandError("Provide a student app HTTPS URL without credentials, query, or fragment.")
        track = options["record_studio_status"]
        if track and not is_local_studio_database(connection):
            raise CommandError("Record student web verification in an isolated local Studio database.")
        try:
            manifest = validate_release(options["release"])
            if manifest["version"] != options["expected_version"] or STUDENT_RELEASE_MARKER not in manifest["files"]:
                raise ValueError("The trusted release version or student release marker is missing.")
            expected = manifest["files"][STUDENT_RELEASE_MARKER]
            url = f"{origin}/{STUDENT_RELEASE_MARKER}?build={manifest['build_id']}"
            request = Request(url, headers={"Accept": "application/json", "Cache-Control": "no-cache"})
            with urlopen(request, timeout=12) as response:
                raw = response.read(expected["bytes"] + 1)
                if response.geturl() != url or len(raw) != expected["bytes"] or digest(raw) != expected["sha256"]:
                    raise ValueError("The served student marker differs from the approved release.")
            if track:
                record_student_web_verification(record_prepared_release(manifest), origin)
        except (OSError, URLError, ValueError, TypeError, KeyError) as exc:
            raise CommandError(f"The student release marker could not be verified: {exc}") from exc
        self.stdout.write(f"Verified the student release marker for {manifest['build_id']}.")
