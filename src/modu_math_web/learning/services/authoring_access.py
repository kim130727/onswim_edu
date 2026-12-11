"""Map file-backed editor sources to durable problem ownership."""

from uuid import uuid4

from django.conf import settings
from django.db import connection, transaction
from django.db.models import Q

from ..models import Problem, ProblemPublication
from .problem_access import is_admin


def source_key(paths):
    relative = paths.dsl_path.relative_to(paths.root_dir).as_posix()
    return f"{paths.root_alias}/{relative}" if paths.root_alias else relative


def source_publication(paths):
    key = source_key(paths)
    publication = ProblemPublication.objects.filter(source_path=key).first()
    if publication:
        return publication
    # Legacy entries may only have catalog directory + file prefix.
    for problem in Problem.objects.filter(
        problem_id=paths.artifact_base
    ).select_related("publication"):
        directory = str(
            problem.catalog_data.get("path") or f"examples/problems/{problem.language}"
        ).removeprefix("examples/problems/")
        if (
            paths.root_dir
            / directory
            / f"{problem.catalog_data.get('filePrefix') or problem.problem_id}.dsl.py"
        ).resolve() == paths.dsl_path.resolve():
            return getattr(problem, "publication", None)
    return None


def may_author(user, paths):
    if is_admin(user):
        return True
    publication = source_publication(paths)
    return bool(publication and publication.owner_id == user.pk)


def filter_authoring_rows(user, rows):
    if is_admin(user):
        return rows
    allowed = set()
    for publication in ProblemPublication.objects.filter(owner=user).select_related(
        "problem"
    ):
        key = publication.source_path
        if not key:
            problem = publication.problem
            directory = (
                str(
                    problem.catalog_data.get("path")
                    or f"examples/problems/{problem.language}"
                )
                .removeprefix("examples/problems/")
                .rstrip("/")
            )
            key = f"{directory}/{problem.catalog_data.get('filePrefix') or problem.problem_id}.dsl.py"
        allowed.add(key)
        if key.endswith("/problem.dsl.py"):
            allowed.add(key.removesuffix("/problem.dsl.py"))
    return [row for row in rows if row["problem_id"] in allowed]


def linked_review_bank_sources(user):
    return ProblemPublication.objects.filter(
        Q(owner=user) | Q(studio_assignments__user=user, studio_assignments__active=True),
    ).exclude(source_path__isnull=True).exclude(source_path="").values_list("source_path", flat=True).distinct()


@transaction.atomic
def register_source(user, paths, title=""):
    language = paths.dsl_path.relative_to(paths.root_dir).parts[0]
    if language not in {"ko", "uk", "en", "ja", "zh", "km"}:
        language = "ko"
    # Stable database id independent of teacher-entered folder/file names.
    problem = Problem.objects.create(
        problem_id=f"authored_{uuid4().hex}",
        language=language,
        answer={},
        catalog_data={
            "title": title or paths.artifact_base,
            "path": "examples/problems/"
            + paths.dsl_path.parent.relative_to(paths.root_dir).as_posix(),
            "filePrefix": paths.artifact_base,
        },
    )
    return ProblemPublication.objects.create(
        problem=problem, owner=user, source_path=source_key(paths)
    )


@transaction.atomic
def sync_authored_artifacts(paths, artifacts):
    if settings.STUDIO_APPROVED_RELEASE_ONLY:
        return
    # Fail before the HTTP worker deadline if an importer or another editor
    # owns the row. LOCAL settings are restored when this transaction ends.
    if connection.vendor == "postgresql":
        with connection.cursor() as cursor:
            cursor.execute("SET LOCAL lock_timeout = '3s'")
            cursor.execute("SET LOCAL statement_timeout = '10s'")
    publication = source_publication(paths)
    if (
        not publication
        or not artifacts.get("semantic")
        or not artifacts.get("renderer")
    ):
        return
    problem = Problem.objects.select_for_update().get(pk=publication.problem_id)
    if problem.studio_approved_revision is not None:
        return
    if not publication.source_path:
        publication.source_path = source_key(paths)
        publication.save(update_fields=["source_path"])
    apply_authored_content(problem, artifacts)
    problem.save()
    return problem


def apply_authored_content(problem, artifacts):
    """Populate a problem from authored artifacts without changing its public identity."""
    semantic = artifacts["semantic"]
    metadata = semantic.get("metadata") or {}
    problem.semantic_data = semantic
    problem.answer = semantic.get("answer") or {}
    problem.solvable_data = artifacts.get("solvable") or {}
    problem.layout_data = artifacts.get("layout") or {}
    problem.renderer_data = artifacts["renderer"]
    problem.problem_type = semantic.get("problem_type") or ""
    problem.grade = metadata.get("grade") or problem.grade
    problem.concepts = metadata.get("concepts") or []
    problem.skills = metadata.get("skills") or []
    problem.catalog_data = {
        **problem.catalog_data,
        "title": metadata.get("title")
        or problem.catalog_data.get("title", problem.problem_id),
    }


def project_studio_approval(problem, item, artifacts):
    if not all(isinstance(artifacts.get(key), dict) and artifacts[key] for key in ("semantic", "renderer")):
        raise ValueError(f"Studio release revision has incomplete artifacts: {item['editor_id']}")
    apply_authored_content(problem, artifacts)
    problem.studio_approved_revision = item["revision"]
    problem.studio_approved_sha256 = item["sha256"]
    problem.studio_approved_assets = artifacts.get("assets") or {}
    problem.save(update_fields=(
        "semantic_data", "answer", "layout_data", "renderer_data", "solvable_data", "problem_type",
        "grade", "concepts", "skills", "catalog_data", "studio_approved_revision", "studio_approved_sha256",
        "studio_approved_assets", "updated_at",
    ))
