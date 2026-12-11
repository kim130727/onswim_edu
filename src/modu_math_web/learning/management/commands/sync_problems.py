from __future__ import annotations

import json
import logging
import os
import time
from datetime import datetime, timezone
from hashlib import sha256
from pathlib import Path, PurePosixPath
from typing import Any

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import DatabaseError, close_old_connections, transaction
from django.db.models import Q
from psycopg import Error as PostgreSQLError

from modu_math_web.learning.models import Problem, ProblemPublication

logger = logging.getLogger(__name__)


def _read_json(path: Path | None) -> dict[str, Any]:
    if path is None or not path.exists():
        return {}
    try:
        data = json.loads(path.read_text(encoding="utf-8-sig"))
    except (OSError, json.JSONDecodeError) as exc:
        raise CommandError(f"Cannot read {path}: {exc}") from exc
    if not isinstance(data, dict):
        raise CommandError(f"Expected a JSON object in {path}")
    return data


def _unique_strings(values: list[Any]) -> list[str]:
    return list(
        dict.fromkeys(str(value).strip() for value in values if str(value).strip())
    )


def _bank_sync_signature(revision, manifest_entry, updated_at):
    # Include the local update time so edits made outside this command are rechecked.
    payload = [1, revision, manifest_entry, updated_at.isoformat()]
    return sha256(json.dumps(payload, sort_keys=True).encode()).hexdigest()


class Command(BaseCommand):
    help = (
        "Synchronize existing examples/problems JSON artifacts into the Problem table."
    )

    def add_arguments(self, parser):
        parser.add_argument("--root", type=Path, default=settings.PROBLEMS_ROOT)
        parser.add_argument(
            "--problem-bank",
            type=Path,
            default=None,
            help="SQLite problem bank DB (defaults to MODU_PROBLEM_BANK_DB or data/problem-bank/master.sqlite if present).",
        )
        parser.add_argument(
            "--no-problem-bank",
            action="store_true",
            help="Ignore SQLite problem bank and sync only from filesystem files.",
        )
        parser.add_argument("--dry-run", action="store_true")
        parser.add_argument(
            "--supabase-only",
            action="store_true",
            help="Sync only the configured Supabase bank and hide missing bank sources.",
        )
        parser.add_argument(
            "--watch", type=int, metavar="SECONDS", help="Repeat the Supabase sync at this interval."
        )
        parser.add_argument(
            "--new-visibility",
            choices=("private", "public"),
            default="private",
            help="Visibility of new imports; existing ownership and visibility are preserved.",
        )
        parser.add_argument(
            "--new-status",
            choices=("draft", "review", "published", "archived"),
            default="draft",
            help="State of new imports; existing review states are preserved.",
        )

    def handle(self, *args, **options):
        if settings.STUDIO_APPROVED_RELEASE_ONLY:
            raise CommandError("Legacy synchronization is disabled in Studio approved-release mode.")
        bank_only = options["supabase_only"]
        if bank_only and (
            not os.environ.get("PROBLEM_BANK_DATABASE_URL")
            or options["no_problem_bank"]
            or options["problem_bank"] is not None
        ):
            raise CommandError("--supabase-only requires PROBLEM_BANK_DATABASE_URL.")
        interval = options["watch"]
        if interval is None:
            return self.sync(options)
        if interval < 1 or not bank_only or options["dry_run"]:
            raise CommandError("--watch requires a positive interval and a live --supabase-only sync.")
        while True:
            close_old_connections()
            try:
                self.sync(options)
            except (CommandError, DatabaseError, PostgreSQLError, ValueError):
                logger.exception("Problem bank sync failed. Retrying in %s seconds.", interval)
            time.sleep(interval)

    def sync(self, options):
        bank_only = options["supabase_only"]
        root = options["root"].resolve()
        if not root.is_dir():
            raise CommandError(f"Problems root does not exist: {root}")

        manifest = _read_json(root / "manifest.json")
        manifest_by_id = {
            str(item.get("id")): item
            for item in manifest.get("problems", [])
            if isinstance(item, dict) and item.get("id")
        }
        created = updated = unchanged = 0

        from modu_math_web.editor.services.content_store import (
            list_content,
            read_content,
            source_files,
        )

        bank_items: dict[str, dict[str, Any]] = {}
        postgres_bank = None
        if not options.get("no_problem_bank"):
            pg_url = os.environ.get("PROBLEM_BANK_DATABASE_URL")
            bank_path = options.get("problem_bank")
            if pg_url and bank_path is None:
                from modu_math_web.problem_bank.pg_repository import PostgresRepository

                postgres_bank = PostgresRepository(pg_url)
                items = (
                    postgres_bank.sync_catalog() if bank_only
                    else postgres_bank.all_current_for_sync()
                )
                for item in items:
                    bank_items[item["editor_id"]] = item
            else:
                if bank_path is None:
                    env_bank = os.environ.get("MODU_PROBLEM_BANK_DB")
                    if env_bank:
                        bank_path = Path(env_bank)
                    else:
                        default_master = Path("data/problem-bank/master.sqlite")
                        if default_master.is_file():
                            bank_path = default_master
                if bank_path is not None and bank_path.is_file():
                    from modu_math_web.problem_bank.repository import Repository

                    repo = Repository(bank_path)
                    with repo.connection() as db:
                        rows = db.execute(
                            """SELECT p.editor_id, p.problem_id, p.language, p.source_path, p.title,
                                      p.problem_type, r.artifacts, r.created_at
                               FROM problems p
                               JOIN revisions r ON r.editor_id = p.editor_id AND r.revision = p.current_revision
                               ORDER BY p.editor_id"""
                        ).fetchall()
                    for row in rows:
                        bank_items[row["editor_id"]] = {
                            "editor_id": row["editor_id"],
                            "problem_id": row["problem_id"],
                            "language": row["language"],
                            "source_path": row["source_path"],
                            "title": row["title"],
                            "problem_type": row["problem_type"],
                            "artifacts": json.loads(row["artifacts"]),
                            "created_at": row["created_at"],
                        }

        entries: list[dict[str, Any]] = []
        seen_editor_ids: set[str] = set()

        for paths in ([] if bank_only else list_content(root)):
            language = paths.dsl_path.relative_to(root).parts[0]
            if language not in {"ko", "uk", "en", "ja", "zh", "km"}:
                language = "ko"
            prefix = paths.artifact_base
            source_path = paths.dsl_path.relative_to(root).as_posix()
            editor_id = source_path.removesuffix("/problem.dsl.py")
            seen_editor_ids.add(editor_id)
            bank_entry = bank_items.get(editor_id) or bank_items.get(source_path)
            entry = {
                "language": language,
                "prefix": prefix,
                "source_path": source_path,
                "parent_rel": paths.dsl_path.parent.relative_to(root).as_posix(),
                "paths": paths,
            }
            if bank_entry is not None:
                entry["bundle"] = bank_entry["artifacts"]
                entry["updated_at"] = datetime.fromisoformat(
                    str(bank_entry["created_at"]).replace("Z", "+00:00")
                )
            entries.append(entry)

        for editor_id, bank_entry in bank_items.items():
            if editor_id in seen_editor_ids:
                continue
            rel_source = str(bank_entry["source_path"]).removeprefix("examples/problems/").lstrip("/")
            if rel_source in seen_editor_ids or rel_source.removesuffix("/problem.dsl.py") in seen_editor_ids:
                continue
            lang = bank_entry["language"] if bank_entry["language"] in {"ko", "uk", "en", "ja", "zh", "km"} else "ko"
            pure = PurePosixPath(rel_source)
            prefix = (
                pure.name.removesuffix(".dsl.py")
                if pure.name.endswith(".dsl.py") and pure.name != "problem.dsl.py"
                else bank_entry["problem_id"]
            )
            entry = {
                "language": lang,
                "prefix": prefix,
                "source_path": rel_source,
                "parent_rel": pure.parent.as_posix() if str(pure.parent) != "." else lang,
                "updated_at": datetime.fromisoformat(
                    str(bank_entry["created_at"]).replace("Z", "+00:00")
                ),
            }
            if bank_only:
                entry["bank_revision"] = bank_entry
            else:
                entry["bundle"] = bank_entry["artifacts"]
            entries.append(entry)

        existing_by_key = {}
        publications_by_path = {}
        source_paths = [entry["source_path"] for entry in entries]
        if bank_only:
            prefixes = {entry["prefix"] for entry in entries}
            existing = Problem.objects.select_related("publication").only(
                "problem_id", "language", "updated_at", "bank_sync_signature", "studio_approved_revision",
                "publication__source_path", "publication__bank_source_present",
            ).filter(
                Q(problem_id__in=prefixes) | Q(publication__source_path__in=source_paths)
            )
            for problem in existing:
                existing_by_key[problem.problem_id, problem.language] = problem
                publication = getattr(problem, "publication", None)
                if publication and publication.source_path:
                    publications_by_path[publication.source_path] = publication

            pending = []
            seen_keys = set()
            for entry in entries:
                source_path = entry["source_path"]
                publication = publications_by_path.get(source_path)
                key = (
                    (publication.problem.problem_id, publication.problem.language)
                    if publication else (entry["prefix"], entry["language"])
                )
                if key in seen_keys:
                    raise CommandError(f"Duplicate problem id {key[0]} ({key[1]}) in Supabase.")
                seen_keys.add(key)
                entry["key"] = key
                previous = existing_by_key.get(key)
                if previous and previous.studio_approved_revision is not None:
                    unchanged += 1
                    continue
                previous_publication = getattr(previous, "publication", None)
                if (
                    not options["dry_run"] and previous
                    and (
                        not previous_publication or not previous_publication.source_path
                        or (
                            previous_publication.source_path == source_path
                            and previous_publication.bank_source_present is True
                        )
                    )
                    and previous.bank_sync_signature == _bank_sync_signature(
                        entry["bank_revision"], manifest_by_id.get(key[0]), previous.updated_at
                    )
                ):
                    unchanged += 1
                else:
                    pending.append(entry)

            bundles = (
                postgres_bank.sync_artifacts([entry["bank_revision"] for entry in pending])
                if pending else {}
            )
            for entry in pending:
                entry["bundle"] = bundles[entry["bank_revision"]["editor_id"]]
            entries = pending
            self.stdout.write(f"Problem bank artifacts fetched: {len(bundles)}")

        for entry in entries:
            language = entry["language"]
            prefix = entry["prefix"]
            if "bundle" in entry:
                bundle = entry["bundle"]
                updated_at = entry["updated_at"]
            else:
                paths = entry["paths"]
                bundle = read_content(paths)
                updated_at = datetime.fromtimestamp(
                    max(path.stat().st_mtime for path in source_files(paths) if path.exists()),
                    tz=timezone.utc,
                )
            semantic = dict(bundle.get("semantic") or {})
            problem_id = prefix
            source_path = entry["source_path"]
            if bank_only:
                problem_id, language = entry["key"]
            else:
                existing_publication = (
                    ProblemPublication.objects.filter(source_path=source_path)
                    .select_related("problem")
                    .first()
                )
                if existing_publication:
                    problem_id = existing_publication.problem.problem_id
                    language = existing_publication.problem.language
            key = (problem_id, language)
            semantic["problem_id"] = problem_id
            metadata = (
                semantic.get("metadata")
                if isinstance(semantic.get("metadata"), dict)
                else {}
            )
            catalog = dict(manifest_by_id.get(problem_id, {}))
            if not catalog:
                text = (
                    str(metadata.get("title", ""))
                    + " "
                    + str(metadata.get("question", ""))
                    + " "
                    + str(metadata.get("instruction", ""))
                    + " "
                    + str(semantic.get("problem_type", ""))
                )
                if any(
                    k in text
                    for k in ["원", "circle", "지름", "반지름", "중심", "컴퍼스"]
                ):
                    default_grade, default_sem, default_unit_num, default_topic = (
                        3,
                        "2학기",
                        3,
                        "원",
                    )
                elif any(k in text for k in ["들이", "무게", "capacity", "weight"]):
                    default_grade, default_sem, default_unit_num, default_topic = (
                        3,
                        "2학기",
                        5,
                        "들이와 무게",
                    )
                elif any(k in text for k in ["분수", "소수", "fraction"]):
                    default_grade, default_sem, default_unit_num, default_topic = (
                        3,
                        "1학기",
                        6,
                        "분수와 소수",
                    )
                elif any(k in text for k in ["곱셈", "multiplication"]):
                    default_grade, default_sem, default_unit_num, default_topic = (
                        3,
                        "1학기",
                        4,
                        "곱셈",
                    )
                elif any(k in text for k in ["나눗셈", "division"]):
                    default_grade, default_sem, default_unit_num, default_topic = (
                        3,
                        "1학기",
                        3,
                        "나눗셈",
                    )
                elif any(
                    k in text for k in ["평면도형", "직각", "선분", "반직선", "직선"]
                ):
                    default_grade, default_sem, default_unit_num, default_topic = (
                        3,
                        "1학기",
                        2,
                        "평면도형",
                    )
                else:
                    default_grade, default_sem, default_unit_num, default_topic = (
                        3,
                        "1학기",
                        1,
                        "덧셈과 뺄셈",
                    )

                unit_topic = str(
                    metadata.get("unitTopic") or metadata.get("unit") or default_topic
                )
                sub_unit = str(
                    metadata.get("subUnit")
                    or metadata.get("subTopic")
                    or metadata.get("topic")
                    or "기본 학습"
                )
                catalog = {
                    "id": problem_id,
                    "grade": metadata.get("grade") or default_grade,
                    "subject": "math",
                    "unit": unit_topic,
                    "unitTopic": unit_topic,
                    "subUnit": sub_unit,
                    "topic": sub_unit,
                    "semester": str(metadata.get("semester") or default_sem),
                    "unitNumber": int(metadata.get("unitNumber") or default_unit_num),
                    "filePrefix": problem_id,
                }

            catalog["path"] = "examples/problems/" + entry["parent_rel"]
            catalog["filePrefix"] = prefix
            solvable = bundle.get("solvable") or {}

            concepts = _unique_strings(
                list(metadata.get("concepts", []))
                + list(metadata.get("tags", []))
                + [
                    catalog.get("domain", ""),
                    catalog.get("unit", ""),
                    catalog.get("topic", ""),
                ]
            )
            skills = _unique_strings(
                list(metadata.get("skills", []))
                + list(solvable.get("skills", []))
                + [solvable.get("method", "")]
            )
            grade = catalog.get("grade")
            if grade is None:
                grade = metadata.get("grade")

            defaults = {
                "grade": int(grade) if grade not in (None, "") else None,
                "problem_type": str(
                    semantic.get("problem_type") or catalog.get("problemType") or ""
                ),
                "concepts": concepts,
                "skills": skills,
                "catalog_data": catalog,
                "answer": (
                    semantic.get("answer")
                    if isinstance(semantic.get("answer"), dict)
                    else {}
                ),
                "semantic_data": semantic,
                "solvable_data": solvable,
                "layout_data": bundle.get("layout") or {},
                "renderer_data": bundle.get("renderer") or {},
                "source_updated_at": updated_at,
            }
            if options["dry_run"]:
                exists = Problem.objects.filter(
                    problem_id=problem_id, language=language
                ).exists()
                updated += int(exists)
                created += int(not exists)
                continue
            # Commit each problem before reading/rendering the next one. A
            # catalog-wide transaction holds row locks for the entire import
            # and blocks editor builds until their HTTP workers time out.
            with transaction.atomic():
                previous = Problem.objects.select_for_update().filter(
                    problem_id=problem_id, language=language
                ).first()
                if previous and previous.studio_approved_revision is not None:
                    unchanged += 1
                    continue
                previous_publication = getattr(previous, "publication", None) if previous else None
                if (
                    previous_publication
                    and previous_publication.source_path
                    and previous_publication.source_path != source_path
                ):
                    raise CommandError(
                        f"Problem id collision: {problem_id} ({source_path}). Existing source is {previous_publication.source_path}."
                    )
                original = existing_by_key.get(key)
                if bank_only and previous and (
                    original is None or previous.updated_at != original.updated_at
                    or previous.bank_sync_signature != original.bank_sync_signature
                ):
                    raise CommandError(f"Problem {problem_id} changed during sync. Run the sync again.")

                unchanged_content = bank_only and previous is not None and all(
                    getattr(previous, field) == value for field, value in defaults.items()
                )
                if unchanged_content:
                    problem, was_created = previous, False
                    unchanged += 1
                else:
                    problem, was_created = Problem.objects.update_or_create(
                        problem_id=problem_id, language=language, defaults=defaults
                    )
                    updated += int(not was_created)
                if was_created:
                    previous_publication = ProblemPublication.objects.create(
                        problem=problem,
                        status=options["new_status"],
                        source_path=source_path,
                        visibility=options["new_visibility"],
                        bank_source_present=True if bank_only else None,
                    )
                elif bank_only and previous_publication and previous_publication.source_path == source_path:
                    ProblemPublication.objects.filter(pk=previous_publication.pk).exclude(
                        bank_source_present=True
                    ).update(bank_source_present=True)
                if bank_only:
                    signature = _bank_sync_signature(
                        entry["bank_revision"], manifest_by_id.get(problem_id), problem.updated_at
                    )
                    Problem.objects.filter(pk=problem.pk).update(bank_sync_signature=signature)
            created += int(was_created)

        if bank_only and not options["dry_run"]:
            ProblemPublication.objects.filter(bank_source_present=True, problem__studio_approved_revision__isnull=True).exclude(
                source_path__in=source_paths
            ).update(bank_source_present=False)

        self.stdout.write(
            self.style.SUCCESS(
                f"Problems synchronized: created={created}, updated={updated}, unchanged={unchanged}, total={created + updated + unchanged}"
                + (" (dry run)" if options["dry_run"] else "")
            )
        )
