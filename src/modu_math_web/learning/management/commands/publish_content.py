from pathlib import Path
from django.core.management.base import BaseCommand, CommandError
from modu_math_web.problem_bank.object_storage import bucket, StorageError
from modu_math_web.problem_bank.studio_release import validate_release
from ...models import StudioReleaseRecord
from ...services.content_gateway import publish


class Command(BaseCommand):
    help = "Publish a verified, already applied public Studio release."

    def add_arguments(self, p):
        p.add_argument("directory", type=Path)
        p.add_argument("--expected-version", required=True)
        p.add_argument("--approved-batch", action="store_true")

    def handle(self, *args, **opts):
        try:
            manifest = validate_release(opts["directory"].resolve())
            record = StudioReleaseRecord.objects.get(
                build_id=manifest["build_id"],
                manifest_version=opts["expected_version"],
                student_applied_at__isnull=False,
            )
            if record.review_problem_count > 100 and not opts["approved_batch"]:
                raise CommandError("Explicit approval required for a large release")
            count = publish(record, manifest, bucket("PUBLISHED"))
        except (
            ValueError,
            OSError,
            StorageError,
            StudioReleaseRecord.DoesNotExist,
        ) as exc:
            raise CommandError(
                "Publication failed. Check applied release, storage and permissions."
            ) from exc
        self.stdout.write(f"Verified and activated {count} public problems")
