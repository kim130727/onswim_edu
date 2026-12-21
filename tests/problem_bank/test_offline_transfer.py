from pathlib import Path

import pytest
from django.contrib.auth import get_user_model
from PIL import Image
from rest_framework.test import APIClient

from modu_math_web.learning.models import StudioSourceProblem
from modu_math_web.problem_bank.repository import Repository

URL = "/api/editor/studio/offline-import/"
EXPORT = "/api/editor/offline/export/"
pytestmark = pytest.mark.django_db


@pytest.fixture
def handoff(tmp_path, monkeypatch, settings):
    monkeypatch.syspath_prepend(str(Path(__file__).resolve().parents[2] / "scripts"))
    from build_source_index import build_index
    from offline_author import process

    root = tmp_path / "problems"
    settings.PROBLEMS_ROOT = root
    settings.ALLOWED_HOSTS = ["testserver"]
    settings.DEBUG = True
    monkeypatch.setenv("STORAGE_BACKEND", "local")
    monkeypatch.setenv("MODU_LOCAL_OFFLINE", "1")
    monkeypatch.setenv("B2_STATE_DIR", str(tmp_path / "blobs"))
    monkeypatch.delenv("PROBLEM_BANK_DATABASE_URL", raising=False)
    repo = Repository(tmp_path / "bank.sqlite", initialize=True)
    monkeypatch.setenv("MODU_PROBLEM_BANK_DB", str(repo.path))
    png = root / "ko/단원/수학_123.png"
    png.parent.mkdir(parents=True)
    Image.new("RGB", (120, 80), "white").save(png)
    build_index(root)
    result = process("author", {"problem_id": png.stem, "test_answer": "5",
                                "spec": {"prompt": "2+3은?", "answer": {"value": "5"}}}, root)
    # A manual edit after authoring must survive, even when author.json is stale.
    dsl = root / result["editor_id"] / "problem.dsl.py"
    dsl.write_text(dsl.read_text(encoding="utf8").replace("2+3은?", "3+2는?"), encoding="utf8")
    client = APIClient()
    assert client.post(EXPORT, {}, format="json").json()["ids"] == [png.stem]
    item = client.post(EXPORT, {"problem_id": png.stem}, format="json").json()["item"]
    assert "3+2는?" in str(item["artifacts"])
    client.force_authenticate(get_user_model().objects.create_user("admin", is_staff=True))
    return client, repo, item


def test_preview_create_replay_preserves_online_edits(handoff):
    client, repo, item = handoff
    check = client.post(URL, {"item": item, "mode": "check"}, format="json").json()
    assert check["status"] == "ready"
    assert not repo.search() and not StudioSourceProblem.objects.exists()
    payload = {"item": item, "mode": "create", "digest": check["digest"]}
    created = client.post(URL, payload, format="json").json()
    assert created["status"] == "created"
    key = created["editor_id"]
    assert StudioSourceProblem.objects.get(editor_id=key).authoring_status == "unreviewed"
    current = repo.get(key)
    assert current["artifacts"] == item["artifacts"]
    assert "3+2는?" in repo.sources(key)[0]["bytes"].decode()
    current["artifacts"]["semantic"]["metadata"]["title"] = "온라인 교정"
    latest = repo.save(key, 1, current["digest"], current["artifacts"], [], "teacher", "edit")
    assert client.post(URL, payload, format="json").json()["status"] == "existing"
    item["source"] = "ko/다른폴더/수학_123.png"
    assert client.post(URL, {"item": item, "mode": "check"}, format="json").json()["status"] == "existing"
    assert repo.get(key)["digest"] == latest["digest"]
    assert len(repo.history(key)) == 2


def test_conflict_and_invalid_bundle(handoff):
    client, repo, item = handoff
    check = {"item": item, "mode": "check"}
    before = client.post(URL, check, format="json").json()
    StudioSourceProblem.objects.create(source_reference=item["source"], image_hash="a"*64, work_state="claimed")
    payload = {**check, "mode": "create", "digest": before["digest"]}
    assert client.post(URL, payload, format="json").json()["status"] == "conflict"
    item["artifacts"]["layout"]["problem_id"] = "other"
    assert client.post(URL, payload, format="json").json()["status"] == "failed"
    assert client.post(URL, check, format="json").json()["status"] == "failed"
    assert not repo.search()


def test_permissions(handoff, settings):
    client, _, item = handoff
    client.force_authenticate(get_user_model().objects.create_user("student"))
    assert client.post(URL, {"mode": "check", "item": item}, format="json").status_code == 403
    assert client.post(EXPORT, {}, format="json", REMOTE_ADDR="192.0.2.1").status_code == 404
    settings.DEBUG = False
    assert client.post(EXPORT, {}, format="json").status_code in {401, 404}
