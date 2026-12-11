"""Prepare verified student and review web artifacts without publishing them."""

import base64
import json
import os
import shutil
import subprocess
from contextlib import nullcontext
from pathlib import Path
from tempfile import TemporaryDirectory

from django.conf import settings
from django.core.management import BaseCommand, CommandError
from django.db import connection, transaction

from modu_math_web.learning.services.studio_release_history import record_prepared_release, record_release_milestone
from modu_math_web.problem_bank.repository import digest, encode
from modu_math_web.problem_bank.studio_postgres import is_local_studio_database
from modu_math_web.problem_bank.studio_release import STUDENT_CHANGES_DIR, STUDENT_PUBLIC_DIR, validate_release

_REVIEW_PUBLIC_DIR = "static-data"
_REVIEW_CLIENT_SETTINGS = ("VITE_REVIEW_SUPABASE_URL", "VITE_REVIEW_SUPABASE_PUBLISHABLE_KEY")


def _review_client_settings():
    url, key = (os.environ.get(name, "").strip() for name in _REVIEW_CLIENT_SETTINGS)
    if not url and not key:
        return {}
    if not url or not key or not _public_review_key(key):
        raise ValueError("Studio review builds require a URL and a Supabase publishable or anon key.")
    return dict(zip(_REVIEW_CLIENT_SETTINGS, (url, key)))


def _public_review_key(key):
    if key.startswith("sb_publishable_"):
        return True
    try:
        _, payload, _ = key.split(".")
        claims = json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))
        return isinstance(claims, dict) and claims.get("role") == "anon"
    except (ValueError, TypeError, UnicodeError):
        return False


class Command(BaseCommand):
    help = "Prepare local student and review web builds from the same complete Studio release."

    def add_arguments(self, parser):
        parser.add_argument("release", type=Path)
        parser.add_argument("--expected-version", required=True)
        parser.add_argument("--output", type=Path, required=True)
        parser.add_argument("--student-api-base-url", default="same-origin")
        parser.add_argument("--record-studio-status", action="store_true")

    def handle(self, *args, **options):
        source = options["release"].resolve()
        output = options["output"].resolve()
        if output.exists() or output.is_relative_to(source):
            raise CommandError("Choose a new output directory outside the Studio release.")
        record_status = options["record_studio_status"]
        if record_status and not is_local_studio_database(connection):
            raise CommandError("Record web build status in an isolated local Studio database.")
        try:
            manifest = validate_release(source)
            if manifest["version"] != options["expected_version"]:
                raise ValueError("The Studio release version does not match the trusted build.")
            if not manifest.get("public_student_snapshot"):
                raise ValueError("Prepare web builds from a complete Studio release.")
            review_settings = _review_client_settings()
            repository = Path(settings.BASE_DIR)
            mobile = repository / "apps" / "mobile"
            node = shutil.which("node")
            vite = mobile / "node_modules" / "vite" / "bin" / "vite.js"
            if not node or not vite.is_file():
                raise ValueError("Install the mobile app dependencies and Node.js before preparing the web builds.")

            output.parent.mkdir(parents=True, exist_ok=True)
            with TemporaryDirectory(prefix="studio-web-", dir=output.parent) as directory:
                work = Path(directory)
                staged = work / "release"
                staged.mkdir()
                targets = {"student": STUDENT_PUBLIC_DIR, "review": _REVIEW_PUBLIC_DIR}
                for target, public_dir in targets.items():
                    data = work / target
                    files = self._copy_public_data(source, data, manifest["files"], prefix=public_dir)
                    build = staged / target
                    self._build(
                        node, vite, mobile, data, build, target,
                        options["student_api_base_url"], review_settings=review_settings,
                    )
                    self._verify_web_build(build, files, prefix=public_dir)
                self._prepare_review_worker(repository, staged, review_settings)
                (staged / "release.json").write_bytes(encode({
                    "build_id": manifest["build_id"], "version": manifest["version"], "targets": targets,
                }).encode())
                installed = False
                try:
                    with transaction.atomic() if record_status else nullcontext():
                        if record_status:
                            record_release_milestone(record_prepared_release(manifest), "web_prepared_at")
                        staged.rename(output)
                        installed = True
                except Exception:
                    if installed:
                        output.rename(staged)
                    raise
        except subprocess.CalledProcessError as exc:
            raise CommandError(f"The web build failed with exit status {exc.returncode}.") from exc
        except (OSError, ValueError, TypeError, KeyError) as exc:
            raise CommandError(str(exc)) from exc
        self.stdout.write(f"Prepared student and review web builds for {manifest['build_id']}.")
        if not review_settings:
            self.stdout.write("Review login configuration was empty in this build.")

    @staticmethod
    def _copy_public_data(source, destination, files, *, prefix):
        selected = {name: entry for name, entry in files.items() if name.startswith(f"{prefix}/")}
        if not selected:
            raise ValueError(f"The Studio release has no {prefix} web files.")
        for name, entry in selected.items():
            path = source / name
            if path.is_symlink():
                raise ValueError(f"Unexpected link in the Studio release: {name}")
            raw = path.read_bytes()
            if {"sha256": digest(raw), "bytes": len(raw)} != entry:
                raise ValueError(f"The Studio release file changed during preparation: {name}")
            public_file = destination / name
            public_file.parent.mkdir(parents=True, exist_ok=True)
            public_file.write_bytes(raw)
        return selected

    @staticmethod
    def _prepare_review_worker(repository, staged, review_settings):
        config = json.loads((repository / "wrangler.review.jsonc").read_bytes())
        config["main"] = "./review-worker.mjs"
        config["assets"]["directory"] = "./review"
        config["vars"] = {
            "REVIEW_SUPABASE_URL": review_settings.get("VITE_REVIEW_SUPABASE_URL", ""),
            "REVIEW_SUPABASE_PUBLISHABLE_KEY": review_settings.get("VITE_REVIEW_SUPABASE_PUBLISHABLE_KEY", ""),
        }
        shutil.copyfile(repository / "docker" / "review-worker.mjs", staged / "review-worker.mjs")
        (staged / "wrangler.review.jsonc").write_bytes(encode(config).encode())

    @staticmethod
    def _build(node, vite, mobile, public_dir, destination, target, student_api_base_url, *, review_settings):
        review = target == "review"
        build_env = {
            **os.environ,
            "MODU_STUDIO_WEB_PUBLIC_DIR": str(public_dir),
            "VITE_BASE_PATH": "/",
            "VITE_STATIC_MODE": "true" if review else "false",
            "VITE_TEST_REVIEW_MODE": "true" if review else "false",
            "VITE_REVIEW_PROTECTED_DETAILS": "true" if review else "false",
            "VITE_STUDIO_PUBLIC_SNAPSHOT": "false" if review else "true",
            "VITE_API_BASE_URL": "same-origin" if review else student_api_base_url,
            **{name: review_settings.get(name, "") if review else "" for name in _REVIEW_CLIENT_SETTINGS},
        }
        subprocess.run([node, str(vite), "build", "--outDir", str(destination)], cwd=mobile, env=build_env, check=True)

    @staticmethod
    def _verify_web_build(build, files, *, prefix):
        if not (build / "index.html").is_file():
            raise ValueError("Web build is missing index.html.")
        excluded = {STUDENT_PUBLIC_DIR, _REVIEW_PUBLIC_DIR, STUDENT_CHANGES_DIR, "manifest.json"} - {prefix}
        if any((build / name).exists() or (build / name).is_symlink() for name in excluded):
            raise ValueError("The web build contains data intended for a different audience.")
        actual = {}
        for path in (build / prefix).rglob("*"):
            if path.is_symlink():
                raise ValueError("The web build contains a link in its published data.")
            if path.is_file():
                raw = path.read_bytes()
                actual[path.relative_to(build).as_posix()] = {"sha256": digest(raw), "bytes": len(raw)}
        if actual != files:
            raise ValueError("The web build files do not match the approved release.")
