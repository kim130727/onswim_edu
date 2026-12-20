"""Export published public problems as static JSON files for backend-less frontend hosting (e.g. Cloudflare Pages)."""

from __future__ import annotations

import json
from hashlib import sha256
from pathlib import Path

from django.contrib.auth.models import AnonymousUser
from django.core.management.base import BaseCommand, CommandError

from modu_math.dsl.problem_store import atomic_write
from modu_math_web.learning.models import Problem
from modu_math_web.learning.serializers import ProblemListSerializer
from modu_math_web.learning.services.assignment_content import freeze_images
from modu_math_web.learning.services.practice_catalog import (
    category_key,
    practice_catalog,
    unit_category,
)
from modu_math_web.learning.services.problem_access import public_condition
from modu_math_web.learning.services.assignments import student_problem
from modu_math_web.learning.services.review_content import BUILD_ID_PATTERN, review_content_version


def read_export_cache(path, *, expected_hash=None):
    try:
        raw = path.read_bytes()
        if expected_hash is not None and sha256(raw).hexdigest() != expected_hash:
            return {}
        data = json.loads(raw)
    except (OSError, ValueError):
        return {}
    return data if isinstance(data, dict) else {}


def export_key(updated_at, publication_updated_at, owner, approved_revision, approved_hash):
    return [
        updated_at.isoformat(),
        publication_updated_at.isoformat() if publication_updated_at else None,
        owner,
        approved_revision,
        approved_hash,
    ]


class Command(BaseCommand):
    help = "Export published public problems into static JSON files for apps/mobile."

    def add_arguments(self, parser):
        parser.add_argument("--review-build", help="Include a manifest for this Cloudflare build ID.")
        parser.add_argument("--cache-dir", type=Path, help="Reuse unchanged public problem exports.")
        parser.add_argument("--problem-pk", action="append", type=int, help="Limit export to specific public database IDs.")
        parser.add_argument(
            "--output",
            type=Path,
            default=Path("apps/mobile/public/static-data"),
            help="Destination directory for static JSON files.",
        )

    def handle(self, *args, **options):
        build_id = options.get("review_build")
        if build_id is not None and not BUILD_ID_PATTERN.fullmatch(build_id):
            raise CommandError("Invalid Cloudflare review build ID.")
        output_dir: Path = options["output"].resolve()
        cache_dir = options["cache_dir"]
        versions = {}
        if cache_dir:
            cache_dir.mkdir(parents=True, exist_ok=True)
            versions = read_export_cache(cache_dir / "versions.json")
        next_versions = {}
        manifest_items = []
        problems_dir = output_dir / "problems"
        problems_dir.mkdir(parents=True, exist_ok=True)

        base_qs = (
            Problem.objects.select_related("publication", "publication__owner")
            .filter(public_condition())
            .order_by("problem_id", "id")
        )
        if options["problem_pk"] is not None:
            base_qs = base_qs.filter(pk__in=options["problem_pk"])
        languages = sorted(set(base_qs.values_list("language", flat=True)))
        if not languages:
            languages = ["ko"]

        total_exported = 0
        rendered = 0
        for lang in languages:
            lang_qs = base_qs.filter(language=lang)
            catalog = practice_catalog(lang_qs, AnonymousUser())
            (output_dir / f"catalog-{lang}.json").write_text(
                json.dumps(
                    {
                        "revision": catalog["revision"] or "static",
                        "grades": catalog["grades"],
                    },
                    ensure_ascii=False,
                    separators=(",", ":"),
                ),
                encoding="utf-8",
            )

            list_items = []
            if cache_dir:
                summaries = list(lang_qs.values_list(
                    "pk", "updated_at", "publication__updated_at", "publication__owner__username", "catalog_data",
                    "studio_approved_revision", "studio_approved_sha256",
                ))
                cached = {}
                for pk, updated_at, publication_updated_at, owner, _, approved_revision, approved_hash in summaries:
                    record = versions.get(str(pk))
                    key = export_key(updated_at, publication_updated_at, owner, approved_revision, approved_hash)
                    if isinstance(record, dict) and record.get("key") == key and isinstance(record.get("sha256"), str):
                        payload = read_export_cache(cache_dir / f"{pk}.json", expected_hash=record["sha256"])
                        if payload.get("id") == pk and "_answer" in payload:
                            cached[pk] = payload
                changed = lang_qs.in_bulk(pk for pk, *_ in summaries if pk not in cached)
            else:
                changed = {problem.pk: problem for problem in lang_qs}
                summaries = [
                    (pk, None, None, None, problem.catalog_data, problem.studio_approved_revision, None)
                    for pk, problem in changed.items()
                ]
                cached = {}

            for pk, _, _, _, catalog_data, approved_revision, _ in summaries:
                student_payload = cached.get(pk)
                if student_payload is not None:
                    next_versions[str(pk)] = versions[str(pk)]
                else:
                    problem = changed.get(pk)
                    if problem is None:
                        continue
                    student_payload = {
                        **ProblemListSerializer(problem).data,
                        **freeze_images(student_problem(problem), problem),
                        "_answer": problem.answer,
                    }
                    rendered += 1
                    if cache_dir:
                        publication = problem.publication
                        raw = json.dumps(student_payload, ensure_ascii=False, separators=(",", ":")).encode()
                        next_versions[str(pk)] = {
                            "key": export_key(
                                problem.updated_at, publication.updated_at,
                                publication.owner.username if publication.owner_id else None,
                                problem.studio_approved_revision, problem.studio_approved_sha256,
                            ),
                            "sha256": sha256(raw).hexdigest(),
                        }
                        atomic_write(cache_dir / f"{pk}.json", raw)

                cat = category_key(catalog_data or {})
                problem_id = student_payload["problem_id"]
                list_items.append(
                    {
                        "id": pk,
                        "problem_id": problem_id,
                        "title": student_payload.get("title") or problem_id,
                        "owner_name": student_payload.get("owner_name") or "",
                        "grade": student_payload["grade"],
                        "category": cat,
                        "unit_category": unit_category(catalog_data or {}, problem_id),
                        "problem_type": student_payload["problem_type"],
                        "topic": student_payload["topic"],
                        "sub_unit": student_payload["sub_unit"],
                    }
                )
                if build_id:
                    version = review_content_version(student_payload, student_payload["_answer"])
                    student_payload["_review_version"] = version
                    student_payload["_review_build_id"] = build_id
                    manifest_items.append({
                        "problem_key": problem_id,
                        "language": lang,
                        "version": version,
                        "static_id": pk,
                        "title": student_payload.get("title") or problem_id,
                        "grade": str(student_payload["grade"]) if student_payload["grade"] is not None else None,
                        "category": cat,
                        "studio_revision_id": approved_revision,
                    })
                (problems_dir / f"{pk}.json").write_text(
                    json.dumps(
                        student_payload,
                        ensure_ascii=False,
                        separators=(",", ":"),
                    ),
                    encoding="utf-8",
                )
                total_exported += 1

            (output_dir / f"problems-{lang}.json").write_text(
                json.dumps(list_items, ensure_ascii=False, separators=(",", ":")),
                encoding="utf-8",
            )

        manifest_path = output_dir / "review-manifest.json"
        if build_id:
            manifest_path.write_text(
                json.dumps({"build_id": build_id, "items": manifest_items}, ensure_ascii=False),
                encoding="utf-8",
            )
        elif manifest_path.exists():
            manifest_path.unlink()

        if cache_dir:
            for path in cache_dir.glob("*.json"):
                if path.stem.isdecimal() and path.stem not in next_versions:
                    path.unlink()
            atomic_write(cache_dir / "versions.json", json.dumps(next_versions).encode())

        self.stdout.write(
            self.style.SUCCESS(
                f"Exported {total_exported} public problems across {languages} to {output_dir}"
                f" ({rendered} rendered from the database)"
            )
        )
