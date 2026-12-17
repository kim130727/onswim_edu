"""CLI batch importer for source problem images with WebP conversion and benchmark metrics."""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor, as_completed
from hashlib import sha256
from pathlib import Path
import re
import time

from django.core.management.base import BaseCommand, CommandError

from modu_math_web.learning.models import StudioSourceProblem
from modu_math_web.problem_bank.source_images import (
    DEFAULT_MAX_DIMENSION,
    convert_source_image,
    put_source_blob,
)

_IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp"}
_GRADE_RE = re.compile(r"(초등학교|중학교|고등학교|초등|중등|고등|초|중|고)?\s*[1-6]\s*학년|G[1-9]|M[1-3]|H[1-3]", re.IGNORECASE)
_SEMESTER_RE = re.compile(r"[12]\s*학기|S[12]", re.IGNORECASE)
_UNIT_RE = re.compile(r"(\d+\s*단원[^/\\]*)$")


def infer_metadata_from_path(root: Path, file_path: Path) -> dict[str, str]:
    rel_parts = list(file_path.relative_to(root).parts[:-1])
    if not rel_parts:
        # When importing a single unit/grade directory directly, inspect up to 2 parent folders too.
        rel_parts = [p for p in [root.parent.name, root.name] if p]
    title = file_path.stem
    subject = ""
    grade = ""
    semester = ""
    unit = ""

    remaining: list[str] = []
    for part in rel_parts:
        cleaned = part.strip()
        if not cleaned:
            continue
        grade_match = _GRADE_RE.search(cleaned)
        sem_match = _SEMESTER_RE.search(cleaned)
        unit_match = _UNIT_RE.search(cleaned)

        matched_any = False
        if not grade and grade_match:
            grade = grade_match.group(0).strip()
            matched_any = True
        if not semester and sem_match:
            semester = sem_match.group(0).strip()
            matched_any = True
        if not unit and unit_match:
            unit = unit_match.group(1).strip()
            matched_any = True
        if not matched_any:
            remaining.append(cleaned)

    if len(remaining) >= 2:
        subject = remaining[0]
        if not unit:
            unit = remaining[-1]
    elif len(remaining) == 1:
        if not unit and (grade or semester):
            unit = remaining[0]
        elif not subject:
            subject = remaining[0]

    return {
        "title": title,
        "subject": subject or "수학",
        "grade": grade,
        "semester": semester,
        "unit": unit,
    }


class Command(BaseCommand):
    help = "Batch-convert source problem images to WebP + thumbnail, upload to storage, and register in Studio."

    def add_arguments(self, parser):
        parser.add_argument("source_dir", type=str, help="Directory containing source problem images.")
        parser.add_argument("--subject", type=str, default="", help="Override subject metadata.")
        parser.add_argument("--grade", type=str, default="", help="Override grade metadata.")
        parser.add_argument("--semester", type=str, default="", help="Override semester metadata.")
        parser.add_argument("--unit", type=str, default="", help="Override unit metadata.")
        parser.add_argument("--language", type=str, default="ko", help="Language code (default: ko).")
        parser.add_argument(
            "--license-status",
            type=str,
            default="unverified",
            choices=["unverified", "internal", "licensed", "public", "restricted"],
        )
        parser.add_argument(
            "--policy",
            type=str,
            default="auto",
            choices=["auto", "lossless", "lossy"],
            help="WebP compression policy (default: auto).",
        )
        parser.add_argument("--max-dimension", type=int, default=DEFAULT_MAX_DIMENSION)
        parser.add_argument("--workers", type=int, default=4, help="Parallel worker threads (default: 4).")
        parser.add_argument("--limit", type=int, default=0, help="Process at most N files (0 = all).")
        parser.add_argument(
            "--dry-run",
            action="store_true",
            help="Convert and measure sizes/speed without uploading to storage or writing to DB.",
        )

    def handle(self, *args, **options):
        root = Path(options["source_dir"]).resolve()
        if not root.is_dir():
            raise CommandError(f"Source directory not found: {root}")

        files = sorted(
            p for p in root.rglob("*")
            if p.is_file() and p.suffix.lower() in _IMAGE_EXTENSIONS
        )
        if options["limit"] and options["limit"] > 0:
            files = files[: options["limit"]]
        if not files:
            self.stdout.write(self.style.WARNING("No supported image files found."))
            return

        existing_original_hashes: set[str] = set()
        existing_image_hashes: set[str] = set()
        if not options["dry_run"]:
            existing_original_hashes = set(
                StudioSourceProblem.objects.exclude(original_hash="").values_list("original_hash", flat=True)
            )
            existing_image_hashes = set(
                StudioSourceProblem.objects.values_list("image_hash", flat=True)
            )

        t0 = time.perf_counter()
        policy = options["policy"]
        max_dim = max(320, int(options["max_dimension"]))
        dry_run = bool(options["dry_run"])

        def process_one(path: Path):
            raw = path.read_bytes()
            orig_hash = sha256(raw).hexdigest()
            if not dry_run and orig_hash in existing_original_hashes:
                return ("duplicate", path, len(raw), None, 0, None)
            converted = convert_source_image(raw, policy=policy, max_dimension=max_dim)
            if not dry_run and converted.image_hash in existing_image_hashes:
                return ("duplicate", path, len(raw), converted, 0, None)
            b2_calls = 0
            if not dry_run:
                b2_calls += put_source_blob(converted.image_key, converted.image_bytes, mime="image/webp")
                b2_calls += put_source_blob(converted.thumbnail_key, converted.thumbnail_bytes, mime="image/webp")
            return ("ok", path, len(raw), converted, b2_calls, None)

        succeeded = 0
        duplicates = 0
        failed = 0
        total_raw_bytes = 0
        total_source_bytes = 0
        total_thumb_bytes = 0
        total_b2_calls = 0
        lossless_count = 0
        lossy_count = 0
        to_create: list[StudioSourceProblem] = []
        seen_hashes: set[str] = set(existing_image_hashes)

        workers = max(1, min(16, int(options["workers"])))
        with ThreadPoolExecutor(max_workers=workers) as pool:
            futures = {pool.submit(process_one, path): path for path in files}
            for future in as_completed(futures):
                path = futures[future]
                try:
                    status, _, raw_size, converted, b2_calls, _ = future.result()
                except Exception as exc:
                    failed += 1
                    self.stderr.write(f"[FAIL] {path}: {exc}")
                    continue

                if status == "duplicate":
                    duplicates += 1
                    continue

                assert converted is not None
                if converted.image_hash in seen_hashes:
                    duplicates += 1
                    continue
                seen_hashes.add(converted.image_hash)

                succeeded += 1
                total_raw_bytes += raw_size
                total_source_bytes += converted.image_size
                total_thumb_bytes += converted.thumbnail_size
                total_b2_calls += b2_calls
                if converted.compression_mode == "lossless":
                    lossless_count += 1
                else:
                    lossy_count += 1

                if not dry_run:
                    inferred = infer_metadata_from_path(root, path)
                    to_create.append(
                        StudioSourceProblem(
                            title=inferred["title"],
                            subject=options["subject"] or inferred["subject"],
                            grade=options["grade"] or inferred["grade"],
                            semester=options["semester"] or inferred["semester"],
                            unit=options["unit"] or inferred["unit"],
                            language=options["language"],
                            image_key=converted.image_key,
                            thumbnail_key=converted.thumbnail_key,
                            image_hash=converted.image_hash,
                            thumbnail_hash=converted.thumbnail_hash,
                            original_hash=converted.original_hash,
                            compression_mode=converted.compression_mode,
                            image_width=converted.width,
                            image_height=converted.height,
                            image_size=converted.image_size,
                            thumbnail_size=converted.thumbnail_size,
                            source_reference=path.relative_to(root).as_posix(),
                            license_status=options["license_status"],
                            authoring_status="unwritten",
                            work_state="idle",
                        )
                    )
                    if len(to_create) >= 200:
                        StudioSourceProblem.objects.bulk_create(to_create, ignore_conflicts=True)
                        to_create.clear()

        if to_create and not dry_run:
            StudioSourceProblem.objects.bulk_create(to_create, ignore_conflicts=True)

        elapsed = time.perf_counter() - t0
        avg_source_kb = (total_source_bytes / succeeded / 1024) if succeeded else 0.0
        avg_thumb_kb = (total_thumb_bytes / succeeded / 1024) if succeeded else 0.0
        projected_20k_gb = ((avg_source_kb + avg_thumb_kb) * 20_000) / (1024 * 1024)

        mode_label = "DRY-RUN" if dry_run else "IMPORT"
        self.stdout.write(
            f"[{mode_label}] scanned={len(files)} ok={succeeded} dup={duplicates} fail={failed} "
            f"elapsed={elapsed:.2f}s ({(len(files) / elapsed) if elapsed > 0 else 0:.1f} files/s)\n"
            f"  raw={total_raw_bytes / 1024:.1f}KB -> source_webp={total_source_bytes / 1024:.1f}KB "
            f"(avg {avg_source_kb:.1f}KB), thumb_webp={total_thumb_bytes / 1024:.1f}KB (avg {avg_thumb_kb:.1f}KB)\n"
            f"  compression: lossless={lossless_count}, lossy={lossy_count} | b2_put_calls={total_b2_calls}\n"
            f"  projected_20k_total={projected_20k_gb:.2f}GB"
        )
