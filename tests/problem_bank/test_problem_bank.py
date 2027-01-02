import json
from pathlib import Path
import sqlite3
from unittest.mock import Mock

import pytest

from modu_math_web.editor.services.content_store import paths_for, read_content
from modu_math_web.learning.services.review_content import review_content_version
from modu_math_web.problem_bank.distribution import export_snapshot, install_snapshot
from modu_math_web.problem_bank.editor_core import candidate, validate
from modu_math_web.problem_bank.interchange import logical_export, logical_import
from modu_math_web.problem_bank.repository import Conflict, Repository, digest, encode

ROOT = Path(__file__).resolve().parents[2]
PROBLEM_ROOT = ROOT / "tests/fixtures/problems"


def test_postgres_editor_queues_publication_only_when_revision_changes(monkeypatch):
    from django.test import RequestFactory

    from modu_math_web.problem_bank import views

    repo = Mock()
    repo.get.return_value = {"revision": 1}
    repo.checkout_revision.side_effect = lambda editor_id, revision: {"revision": revision}
    monkeypatch.setenv("PROBLEM_BANK_DATABASE_URL", "postgresql://fixture")
    monkeypatch.setattr(views, "editor_enabled", lambda request, **kwargs: True)
    monkeypatch.setattr(views, "repository", lambda: repo)
    monkeypatch.setattr(views, "_safe_resolve_paths", lambda problem_id: (problem_id, None))
    monkeypatch.setattr(views, "editor_detail", lambda repo, saved, paths: saved)
    dispatch = Mock()
    monkeypatch.setattr(views, "request_publication", dispatch)

    for revision in (1, 2):
        request = RequestFactory().post("/", {"revision": revision}, content_type="application/json")
        response = views.editor(request, "ko/sample.dsl.py", "checkout-revision")
        assert response.status_code == 200
        assert dispatch.call_count == revision - 1


def test_publication_dispatch_failure_does_not_fail_the_editor_save(monkeypatch, caplog):
    from http.client import RemoteDisconnected

    from modu_math_web.problem_bank import publish

    def disconnected(request, *, timeout):
        assert request.get_method() == "POST"
        assert json.loads(request.data) == {"ref": "main", "inputs": {"editor_save": True}}
        raise RemoteDisconnected

    monkeypatch.setenv("PROBLEM_BANK_PUBLISH_TOKEN", "test-only-token")
    monkeypatch.setattr(publish, "urlopen", disconnected)
    publish.request_publication()
    assert "publication dispatch failed" in caplog.text
    assert "test-only-token" not in caplog.text


def test_trial_review_requests_use_read_only_transactions(monkeypatch):
    from contextlib import contextmanager
    from unittest.mock import Mock

    from django.test import RequestFactory

    from modu_math_web.editor import review_views

    db = Mock()

    @contextmanager
    def store():
        yield db

    monkeypatch.setenv("MODU_PROBLEM_BANK_REVIEW_READ_ONLY", "true")
    monkeypatch.setattr(review_views, "review_store", store)
    read = Mock(return_value="existing records")
    view = review_views.with_review_store(lambda request, *, db: read(db))
    factory = RequestFactory()
    assert view(factory.post("/")).status_code == 405
    db.execute.assert_not_called()
    assert view(factory.get("/")) == "existing records"
    db.execute.assert_called_once_with("SET TRANSACTION READ ONLY")
    read.assert_called_once_with(db)


def test_docker_trial_accepts_only_the_configured_gateway(settings, monkeypatch):
    from django.test import RequestFactory
    from modu_math_web.problem_bank.views import enabled

    settings.DEBUG = True
    settings.ALLOWED_HOSTS = ["localhost", "example.test"]
    monkeypatch.setenv("MODU_PROBLEM_BANK_DB", "/trial/pilot.sqlite")
    monkeypatch.delenv("MODU_PROBLEM_BANK_DOCKER_GATEWAY", raising=False)
    factory = RequestFactory()
    trial = factory.get("/", HTTP_HOST="localhost", REMOTE_ADDR="172.17.0.1")
    assert not enabled(trial)
    monkeypatch.setenv("MODU_PROBLEM_BANK_DOCKER_GATEWAY", "172.17.0.1")
    assert enabled(trial)
    assert not enabled(
        factory.get("/", HTTP_HOST="example.test", REMOTE_ADDR="172.17.0.1")
    )
    assert not enabled(
        factory.get(
            "/",
            HTTP_HOST="localhost",
            REMOTE_ADDR="172.17.0.2",
            HTTP_X_FORWARDED_FOR="172.17.0.1",
        )
    )


@pytest.fixture
def trial(tmp_path):
    source = next(PROBLEM_ROOT.rglob("*15621.dsl.py"))
    path = source.relative_to(PROBLEM_ROOT).as_posix()
    artifacts = read_content(paths_for(PROBLEM_ROOT, path))
    repo = Repository(tmp_path / "trial.sqlite", initialize=True)
    raw = encode(artifacts)
    original = source.read_bytes()
    source_path = f"examples/problems/{path}"
    with repo.connection(write=True) as db:
        db.execute(
            "INSERT INTO problems VALUES (?,?,?,?,?,?,?)",
            (
                path,
                source.stem.removesuffix(".dsl"),
                "ko",
                source_path,
                "fixture",
                "arithmetic",
                1,
            ),
        )
        db.execute(
            """INSERT INTO revisions(editor_id,revision,digest,artifacts,patches,actor,reason)
                      VALUES (?,1,?,?,'[]','test','fixture')""",
            (path, digest(raw.encode()), raw),
        )
        db.execute(
            "INSERT INTO source_files VALUES (?,?,?,?)",
            (source_path, digest(original), "utf-8", original),
        )
        db.execute("INSERT INTO problem_files VALUES (?,?)", (path, source_path))
    return repo, path


def edit(repo, path):
    current = repo.get(path)
    key = (path, current["revision"], current["digest"])
    patches = [
        {"op": "update", "target": "slot.instruction", "value": {"font_size": 22}}
    ]
    _, artifacts, changes, receipt = candidate(repo, *key, patches)
    assert [change["target"] for change in changes] == ["slot.instruction"]
    assert receipt != current["digest"]
    assert artifacts["semantic"] == current["artifacts"]["semantic"]
    assert artifacts["solvable"] == current["artifacts"]["solvable"]
    return key, artifacts, patches


def test_language_pairs_use_visible_bank_identity_across_different_folders(monkeypatch):
    from django.test import RequestFactory
    from types import SimpleNamespace
    from modu_math_web.problem_bank import views

    def row(key):
        return dict(editor_id=key, source_path="examples/problems/" + key,
                    language=key.split("/")[0], problem_id="shared")

    rows = [row("ko/unit/source.dsl.py"), row("uk/translated.dsl.py")]
    monkeypatch.setattr(views, "editor_enabled", lambda *a, **kw: True)
    monkeypatch.setattr(views, "repository", lambda: SimpleNamespace(editor_catalog=lambda: rows))
    request = RequestFactory().get("/")
    def pairs():
        return json.loads(views.editor_list(request).content)["problems"][0]["equivalent_problem_ids"]
    assert pairs() == {"ko": rows[0]["editor_id"], "uk": rows[1]["editor_id"]}
    rows.append(row("uk/other.dsl.py"))
    assert "uk" not in pairs()


def test_editor_list_falls_back_to_bank_language_for_colon_prefixed_offline_ids(monkeypatch):
    from django.test import RequestFactory
    from types import SimpleNamespace
    from modu_math_web.problem_bank import views

    rows = [
        dict(
            editor_id="ko:S3_초등_5_002859",
            source_path="examples/problems/drafts/offline/S3_초등_5_002859/problem.dsl.py",
            language="ko",
            problem_id="S3_초등_5_002859",
            has_dsl=1,
            has_input_png=1,
            has_semantic=1,
            has_solvable=1,
            has_layout=1,
            has_renderer=1,
            has_svg=1,
        )
    ]
    monkeypatch.setattr(views, "editor_enabled", lambda *a, **kw: True)
    monkeypatch.setattr(views, "repository", lambda: SimpleNamespace(editor_catalog=lambda: rows))
    request = RequestFactory().get("/api/editor/problem-bank/editor/", HTTP_HOST="localhost")
    response = views.editor_list(request)
    assert response.status_code == 200
    payload = json.loads(response.content)["problems"]
    assert len(payload) == 1
    assert payload[0]["problem_id"] == "ko:S3_초등_5_002859"
    assert payload[0]["language"] == "ko"
    assert payload[0]["canonical_problem_id"] == "S3_초등_5_002859"
    assert payload[0]["path"].startswith("problems/")


def test_trial_editor_list_excludes_problems_missing_from_sqlite(
    trial, settings, monkeypatch, tmp_path
):
    from django.test import RequestFactory

    from modu_math_web.problem_bank import views

    repo, path = trial
    settings.DEBUG = True
    settings.ALLOWED_HOSTS = ["localhost"]
    settings.PROBLEMS_ROOT = tmp_path / "problems"
    for editor_id in (path, "ko/file-only.dsl.py"):
        source = settings.PROBLEMS_ROOT / editor_id
        source.parent.mkdir(parents=True, exist_ok=True)
        source.touch()
    monkeypatch.delenv("PROBLEM_BANK_DATABASE_URL", raising=False)
    monkeypatch.setenv("MODU_PROBLEM_BANK_DB", str(repo.path))
    request = RequestFactory().get("/api/editor/problem-bank/editor/", HTTP_HOST="localhost")
    response = views.editor_list(request)
    assert response.status_code == 200
    assert [row["problem_id"] for row in json.loads(response.content)["problems"]] == [path]


@pytest.mark.django_db
def test_hosted_editor_requires_admin_and_previews_supabase_only_problem(
    trial, settings, monkeypatch, tmp_path, client
):
    from django.contrib.auth import get_user_model
    from django.contrib.auth.models import Group
    from rest_framework.authtoken.models import Token

    from modu_math_web.problem_bank import views

    repo, problem_id = trial
    settings.DEBUG = False
    settings.PROBLEM_BANK_WEB_EDITOR = True
    settings.PROBLEMS_ROOT = tmp_path / "no-local-problems"
    monkeypatch.setenv("PROBLEM_BANK_DATABASE_URL", "postgresql://fixture.invalid/bank")
    monkeypatch.setattr(views, "repository", lambda: repo)

    users = get_user_model()
    admin = users.objects.create_user("hosted-admin", is_staff=True)
    teacher = users.objects.create_user("hosted-teacher")
    teacher.groups.add(Group.objects.create(name="modu_teachers"))
    admin_auth = {"HTTP_AUTHORIZATION": f"Token {Token.objects.create(user=admin).key}"}
    teacher_auth = {"HTTP_AUTHORIZATION": f"Token {Token.objects.create(user=teacher).key}"}
    path = "/api/editor/problem-bank/editor/"
    assert client.get(path).status_code == 401
    assert client.get(path, **teacher_auth).status_code == 404
    assert client.get(path, **admin_auth).status_code == 200
    assert client.get("/api/editor/problem-bank/rpc/", **admin_auth).status_code == 405
    assert client.post("/api/editor/problem-bank/rpc/", **admin_auth).status_code == 404

    preview = client.get(f"{path}{problem_id}/student-preview/", **admin_auth)
    assert preview.status_code == 200
    assert preview.json()["revision"] == repo.get(problem_id)["digest"]

    key, _, patches = edit(repo, problem_id)
    saved = client.post(
        f"{path}{problem_id}/layout-patch/",
        {"expected_revision": key[1], "expected_digest": key[2], "patches": patches},
        content_type="application/json",
        **admin_auth,
    )
    assert saved.status_code == 200
    assert repo.get(problem_id)["revision"] == key[1] + 1


def test_edit_survives_reload_and_rejects_stale_hash(trial):
    repo, path = trial
    key, artifacts, patches = edit(repo, path)
    saved = repo.save(*key, artifacts, patches, "test", "font sizing")
    assert validate(artifacts)["interaction_bindings"] == "passed"
    assert saved["revision"] == 2
    assert repo.get(path, 1)["revision"] == 1
    with pytest.raises(Conflict):
        repo.save(*key, artifacts, patches, "test", "stale")
    with pytest.raises(Conflict):
        repo.save(path, 2, key[2], artifacts, patches, "test", "wrong hash")
    assert repo.get(path) == saved


def test_seed_missing_keeps_edited_revisions(trial, tmp_path):
    repo, path = trial
    seed_path = tmp_path / "seed.sqlite"
    repo.backup(seed_path)
    seed = Repository(seed_path)
    new_id = "ko/second.dsl.py"
    with seed.connection(write=True) as db:
        db.execute("""INSERT INTO problems
            SELECT ?, 'second', language, 'examples/problems/ko/second.dsl.py', title, problem_type, 1
            FROM problems WHERE editor_id=?""", (new_id, path))
        db.execute("""INSERT INTO revisions
            SELECT ?, revision,previous_revision,digest,artifacts,patches,actor,reason,created_at
            FROM revisions WHERE editor_id=?""", (new_id, path))
        db.execute("INSERT INTO problem_files SELECT ?, path FROM problem_files WHERE editor_id=?",
                   (new_id, path))
    key, artifacts, patches = edit(repo, path)
    edited = repo.save(*key, artifacts, patches, "test", "keep draft")
    assert repo.seed_missing(seed) == 1
    assert repo.seed_missing(seed) == 0
    assert repo.get(path) == edited
    assert repo.get(new_id)["revision"] == 1
    assert repo.sources(new_id) == seed.sources(new_id)
    repo.verify()


def test_failed_current_revision_update_rolls_back_insert(trial):
    repo, path = trial
    key, artifacts, patches = edit(repo, path)
    with repo.connection(write=True) as db:
        db.execute("""CREATE TRIGGER fail_update BEFORE UPDATE ON problems
                      BEGIN SELECT RAISE(ABORT,'simulated failure'); END""")
    with pytest.raises(sqlite3.IntegrityError, match="simulated failure"):
        repo.save(*key, artifacts, patches, "test", "fails")
    assert repo.get(path)["revision"] == 1
    assert len(repo.history(path)) == 1
    repo.verify()


def test_restore_backup_and_logical_roundtrip(trial, tmp_path):
    repo, path = trial
    before = repo.sources(path)[0]
    backup_path = tmp_path / "backup.sqlite"
    repo.backup(backup_path)
    backup = Repository(backup_path)
    output = tmp_path / "restored"
    backup.restore_sources(output)
    assert (output / before["path"]).read_bytes() == before["bytes"]
    archive_path = tmp_path / "bank.jsonl"
    logical_export(backup, archive_path)
    restored = logical_import(archive_path, tmp_path / "new.sqlite")
    assert restored.get(path) == repo.get(path)
    assert restored.sources(path) == repo.sources(path)


def test_rejects_unsupported_component_changes(trial):
    repo, path = trial
    current = repo.get(path)
    for value in ({"text": "different math"}, {"interaction": {}}, {"font_size": -2}):
        patch = {"op": "update", "target": "slot.instruction", "value": value}
        with pytest.raises(ValueError):
            candidate(repo, path, 1, current["digest"], [patch])
    assert repo.get(path)["revision"] == 1


def test_snapshot_excludes_private_data_and_preserves_older_release(tmp_path):
    source = tmp_path / "static"
    (source / "problems").mkdir(parents=True)
    payload = {
        "id": 1,
        "problem_id": "fixture",
        "language": "ko",
        "title": "Fixture",
        "grade": 3,
        "prompt": "2 + 2",
        "_answer": {"value": "4"},
        "dsl": "private",
        "semantic_data": {"answer": {"value": "4"}, "review_notes": "private"},
        "_review_build_id": "synthetic",
    }
    version = review_content_version(payload, payload["_answer"])
    payload["_review_version"] = version
    (source / "problems/1.json").write_text(encode(payload), encoding="utf-8")
    destination = tmp_path / "release"
    manifest = export_snapshot(
        source,
        destination,
        approvals=[
            {
                "static_id": 1,
                "problem_key": "fixture",
                "language": "ko",
                "version": version,
                "build_id": "synthetic",
                "category": "arithmetic",
            },
        ],
    )
    assert manifest["problem_count"] == 1
    snapshot = json.loads(
        (destination / "static-data/problems/1.json").read_text(encoding="utf-8")
    )
    assert snapshot["semantic_data"] == {}
    assert "dsl" not in snapshot
    assert snapshot["_answer"] == {"value": "4"}
    cache = tmp_path / "cache"
    installed = install_snapshot(destination, cache)
    expected_pointer = (cache / "current.json").read_bytes()
    (destination / "static-data/problems/1.json").write_text("{}", encoding="utf-8")
    with pytest.raises(ValueError, match="verification failed"):
        install_snapshot(destination, cache)
    assert (cache / "current.json").read_bytes() == expected_pointer
    assert (installed / "static-data/problems/1.json").exists()


def test_compile_layout_patches_unwraps_nested_add_content_and_supports_layer_group(trial):
    from modu_math_web.problem_bank.editor_core import compile_layout_patches

    repo, path = trial
    baseline = repo.get(path)["artifacts"]
    region_id = baseline["layout"]["regions"][0]["id"]
    patches = [
        {
            "op": "add",
            "target": "konva_digit_5",
            "value": {
                "kind": "text",
                "region_id": region_id,
                "content": {
                    "text": "5",
                    "x": 120,
                    "y": 180,
                    "font_size": 32,
                    "fill": "#0F172A",
                    "anchor": "middle",
                    "opacity": None,
                },
            },
        },
        {
            "op": "group",
            "target": "group_box_1",
            "value": {"slot_ids": ["konva_digit_5"]},
        },
        {
            "op": "layer",
            "target": region_id,
            "value": {"region_id": region_id, "slot_ids": ["konva_digit_5"]},
        },
    ]
    compiled, applied = compile_layout_patches(baseline, patches)
    assert len(applied) == 3
    added = next(s for s in compiled["layout"]["slots"] if s["id"] == "konva_digit_5")
    assert added["kind"] == "text"
    assert "content" not in added["content"]
    assert added["content"]["text"] == "5"
    assert added["content"]["x"] == 120
    assert any(
        el.get("source_ref") == "konva_digit_5" and el.get("text") == "5"
        for el in compiled["renderer"]["elements"]
    )
    assert any(g.get("id") == "group_box_1" for g in compiled["layout"].get("groups", []))

    compiled2, _ = compile_layout_patches(compiled, [{"op": "ungroup", "target": "group_box_1"}])
    assert not any(g.get("id") == "group_box_1" for g in compiled2["layout"].get("groups", []))


def test_compile_answer_review_preserves_canvas_select_and_recovers_scalar_solvable(trial):
    from modu_math_web.problem_bank.editor_core import compile_answer_review

    repo, path = trial
    baseline = repo.get(path)["artifacts"]
    # Simulate previously corrupted scalar solvable.answer (e.g. int 1)
    baseline["solvable"]["answer"] = 1
    review = {
        "mode": "canvas_select",
        "show_canvas": True,
        "status": "verified",
        "note": "",
        "answers": [{"value": "50 × 60 = 3000"}],
        "choices": [
            {"id": "choice.1", "label": "1", "text": "50 × 60 = 300", "correct": False, "sourceRefs": ["slot.b1"]},
            {"id": "choice.2", "label": "2", "text": "50 × 60 = 3000", "correct": True, "sourceRefs": ["slot.b2"]},
        ],
    }
    compiled = compile_answer_review(baseline, review)
    for key in ("semantic", "solvable"):
        ans = compiled[key]["answer"]
        assert isinstance(ans, dict)
        assert ans["presentation"]["mode"] == "canvas_select"


def test_compile_layout_patches_handles_composite_mixed_fraction_add_update_delete(trial):
    import pytest
    from modu_math_web.problem_bank.editor_core import compile_layout_patches

    repo, path = trial
    baseline = repo.get(path)["artifacts"]
    region_id = baseline["layout"]["regions"][0]["id"]

    # 1. Add a mixed fraction text_box -> expands into .whole, .num, .bar, .den
    added, _ = compile_layout_patches(
        baseline,
        [
            {
                "op": "add",
                "target": "slot.math.mixed_fraction",
                "value": {
                    "kind": "text_box",
                    "region_id": region_id,
                    "content": {
                        "text": "1\\frac{2}{5}",
                        "x": 200,
                        "y": 140,
                        "width": 70,
                        "height": 64,
                        "font_size": 28,
                        "fill": "#1E293B",
                    },
                },
            }
        ],
    )
    by_id = {s["id"]: s for s in added["layout"]["slots"]}
    assert {"slot.math.mixed_fraction.whole", "slot.math.mixed_fraction.num", "slot.math.mixed_fraction.bar", "slot.math.mixed_fraction.den"}.issubset(by_id)
    assert by_id["slot.math.mixed_fraction.whole"]["content"]["text"] == "1"
    assert by_id["slot.math.mixed_fraction.num"]["content"]["text"] == "2"
    assert by_id["slot.math.mixed_fraction.den"]["content"]["text"] == "5"

    # 2. Update geometry/style via composite base ID (keeping fraction value intact)
    updated, applied = compile_layout_patches(
        added,
        [
            {
                "op": "update",
                "target": "slot.math.mixed_fraction",
                "value": {
                    "text": "1\\frac{2}{5}",
                    "x": 260,
                    "y": 160,
                    "width": 72,
                    "height": 64,
                    "font_size": 30,
                    "fill": "#0F172A",
                },
            }
        ],
    )
    assert applied and applied[0]["target"] == "slot.math.mixed_fraction"
    by_id2 = {s["id"]: s for s in updated["layout"]["slots"]}
    assert by_id2["slot.math.mixed_fraction.whole"]["content"]["text"] == "1"
    assert by_id2["slot.math.mixed_fraction.num"]["content"]["text"] == "2"
    assert by_id2["slot.math.mixed_fraction.den"]["content"]["text"] == "5"
    assert by_id2["slot.math.mixed_fraction.num"]["content"]["font_size"] == 30
    assert by_id2["slot.math.mixed_fraction.bar"]["content"]["x1"] > by_id["slot.math.mixed_fraction.bar"]["content"]["x1"]

    # 3. Partial update (e.g. only x or align) must not raise Layout slot not found
    partial, _ = compile_layout_patches(
        updated,
        [{"op": "update", "target": "slot.math.mixed_fraction", "value": {"x": 300}}],
    )
    by_id3 = {s["id"]: s for s in partial["layout"]["slots"]}
    assert by_id3["slot.math.mixed_fraction.bar"]["content"]["x1"] > by_id2["slot.math.mixed_fraction.bar"]["content"]["x1"]

    # 4. Counterexample: changing fraction numeric value in layout edit is blocked by layout.edit.v1
    from modu_math.pipeline.author_contracts import ContractFailure
    with pytest.raises(ContractFailure, match="FRACTION_CHANGED"):
        compile_layout_patches(
            partial,
            [{"op": "update", "target": "slot.math.mixed_fraction", "value": {"text": "3\\frac{4}{7}"}}],
        )

    # 5. Delete via composite base ID removes all 4 sub-slots (when not locked by semantic invariants)
    no_sem = {**partial, "semantic": None}
    deleted, _ = compile_layout_patches(
        no_sem,
        [{"op": "delete", "target": "slot.math.mixed_fraction"}],
    )
    remaining_ids = {s["id"] for s in deleted["layout"]["slots"]}
    assert not any(sid.startswith("slot.math.mixed_fraction.") for sid in remaining_ids)

    # 6. Counterexample: genuinely nonexistent slot still raises ValueError
    with pytest.raises(ValueError, match="Layout slot not found: slot.math.nonexistent"):
        compile_layout_patches(deleted, [{"op": "update", "target": "slot.math.nonexistent", "value": {"x": 10}}])
        assert ans["presentation"]["review"]["mode"] == "canvas_select"
        assert len(ans["choices"]) == 2
        assert ans["choices"][1]["source_refs"] == ["slot.b2"]
        assert ans["value"] == "50 × 60 = 3000"

