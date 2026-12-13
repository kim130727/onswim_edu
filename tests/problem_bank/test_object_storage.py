import os
from contextlib import closing
from datetime import datetime, timezone
from unittest.mock import Mock

import pytest
from django.utils import timezone as tz
from modu_math_web.learning.models import (
    Problem,
    ProblemPublication,
    StudioReleaseRecord,
)
from modu_math_web.learning.services import content_gateway as gateway
from modu_math_web.problem_bank import object_storage as st
from modu_math_web.problem_bank.repository import Conflict
from modu_math_web.problem_bank.studio_revisions import StudioRevisionStore


@pytest.fixture
def remote(tmp_path, monkeypatch):
    monkeypatch.setenv("B2_STATE_DIR", str(tmp_path))
    monkeypatch.setenv("STORAGE_BACKEND", "hybrid")
    store = st.MockStorageAdapter()
    monkeypatch.setattr(st, "remote", lambda role, window: store)
    return store


def test_adapters(tmp_path):
    for store in (st.MockStorageAdapter(), st.LocalStorageAdapter(tmp_path)):
        key = "src/file.py"
        st.verified(store, key, b"exact\r\n", "text/plain")
        assert store.exists(key) and store.list_objects("src/") == [key]
        with pytest.raises(st.StorageError):
            st.verified(store, key, b"change")
        for bad in ["../path", "a/../b", "/abc", "x\\a", "a:b"]:
            with pytest.raises(st.StorageError):
                store.put(bad, b"x")
        store.delete(key)
        assert not store.exists(key)


def test_draft_failure_delta_recovery_and_switch(tmp_path, remote, monkeypatch):
    db = StudioRevisionStore(tmp_path / "studio.sqlite", initialize=True)
    old = {"dsl": "unchanged" * 100, "position": 1}
    new = {**old, "position": 2}
    r = db.seed_approved("p", old, actor="a", reason="base")
    with monkeypatch.context() as m:
        m.setattr(remote, "put", Mock(side_effect=st.StorageError))
        with pytest.raises(st.StorageError):
            db.save_draft(
                "p", "a", parent_revision=r, expected_version=None, artifacts=new
            )
        assert db.get_draft("p", "a") is None
    v = db.save_draft("p", "a", parent_revision=r, expected_version=None, artifacts=new)
    with pytest.raises(Conflict):
        db.save_draft("p", "a", parent_revision=r, expected_version=None, artifacts=new)
    v2 = db.commit("p", "a", expected_version=v, reason="edit")
    assert db.get_revision("p", v2) == new
    assert db.storage_summary()["deltas"] == 1
    db.submit_for_review("p", v2, author="a")
    db.approve("p", v2, reviewer="b", expected_approved=r, reason="checked")
    assert db.get_approved("p") == (v2, new)
    for k in remote.data:
        remote.data[k] = b"tampered"
    with pytest.raises(st.StorageError):
        db.get_approved("p")
    remote.data.clear()
    assert db.get_revision("p", v2) == new
    monkeypatch.setenv("STORAGE_BACKEND", "b2")
    with pytest.raises(st.StorageError):
        db.get_revision("p", v2)
    monkeypatch.setenv("STORAGE_BACKEND", "local")
    assert db.get_revision("p", r) == old and db.get_approved("p") == (v2, new)


def test_version_budget(tmp_path, monkeypatch):
    monkeypatch.setenv("B2_STATE_DIR", str(tmp_path))
    monkeypatch.setenv("B2_STORAGE_LIMIT_GB", "9")
    monkeypatch.setenv("B2_STORAGE_WARNING_GB", "8")

    def fake(role):
        store = object.__new__(st.BackblazeB2StorageAdapter)
        store.role = store.bucket = role
        store.account = "same"
        store.versions = (
            lambda: [
                dict(
                    Key="same", Size=2250000000, LastModified=datetime.now(timezone.utc)
                )
            ]
            * 2
        )
        store.client = Mock()
        return store

    monkeypatch.setattr(st, "bucket", fake)
    with closing(st.ledger()) as db:
        assert st.usage(db)["warning"]
    store = fake("CONTENT")
    store.exists = Mock(return_value=False)
    with pytest.raises(st.StorageError, match="limit"):
        store.put("a", b"x")
    store.client.put_object.assert_not_called()


@pytest.mark.django_db
def test_publish_and_revoke(client, remote, monkeypatch):
    live = Problem.objects.create(
        problem_id="one",
        grade=3,
        answer={"secret": "never"},
        studio_approved_revision=1,
        studio_approved_sha256="b" * 64,
        catalog_data={"semester": 1, "unit_number": 2},
    )
    pub = ProblemPublication.objects.create(
        problem=live, source_path="ko/a.dsl.py", status="published", visibility="public"
    )
    record = StudioReleaseRecord.objects.create(
        build_id="release1",
        manifest_version="a" * 64,
        problem_count=1,
        review_problem_count=1,
        prepared_at=tz.now(),
        student_applied_at=tz.now(),
    )
    item = dict(
        static_id=live.pk,
        review_visible=True,
        editor_id=pub.source_path,
        problem_key="one",
        language="ko",
        revision=1,
        sha256="b" * 64,
    )
    manifest = dict(
        version=record.manifest_version, build_id=record.build_id, items=[item]
    )
    url = "/api/v1/content/manifest/"
    assert client.get(url).status_code == 404
    with pytest.raises(ValueError):
        gateway.publish(
            record, {**manifest, "items": [{**item, "revision": 2}]}, remote
        )
    assert gateway.publish(record, manifest, remote) == 1
    assert gateway.publish(record, manifest, remote) == 1
    assert client.get(url).json()["grades"] == [3]
    assert client.get(url + "?grade=3").json()["units"] == [{"semester": 1, "unit": 2}]
    entry = client.get(url + "?grade=3&semester=1&unit=2").json()["problems"][0]
    detail = f"/api/v1/content/problems/{live.pk}/?hash=" + entry["hash"]
    resp = client.get(detail)
    assert (
        resp.status_code == 200
        and b"never" not in resp.content
        and "owner_name" not in resp.json()
    )
    assert "no-store" in resp["Cache-Control"]
    assert resp["X-Content-Source"] == "b2"
    assert client.get(detail + "x").status_code == 404
    next_release = StudioReleaseRecord.objects.create(
        build_id="release2",
        manifest_version="e" * 64,
        problem_count=1,
        review_problem_count=1,
        prepared_at=tz.now(),
        student_applied_at=tz.now(),
    )
    with monkeypatch.context() as m:
        m.setattr(remote, "put", Mock(side_effect=st.StorageError))
        with pytest.raises(st.StorageError):
            gateway.publish(
                next_release,
                {**manifest, "version": "e" * 64, "build_id": "release2"},
                remote,
            )
    assert client.get(url).json()["releaseId"] == "release1"
    remote.data[entry["storageKey"]] = b"tampered"
    corrupt = client.get(detail)
    assert corrupt.status_code == 503 and "X-Content-Source" not in corrupt
    remote.data.clear()
    fallback = client.get(detail)
    assert fallback.content == resp.content
    assert fallback["X-Content-Source"] == "database-fallback"
    with monkeypatch.context() as m:
        m.setenv("STORAGE_BACKEND", "b2")
        assert client.get(detail).status_code == 503
    with monkeypatch.context() as m:
        m.setenv("STORAGE_BACKEND", "local")
        m.setattr(st, "remote", Mock(side_effect=AssertionError("Unexpected remote read")))
        assert client.get(url).status_code == 200
        local = client.get(detail)
        assert local.content == resp.content
        assert local["X-Content-Source"] == "database-local"
        st.bucket("PUBLISHED").put(entry["storageKey"], resp.content)
        assert client.get(detail)["X-Content-Source"] == "local-file"
    pub.visibility = "private"
    pub.save()
    assert client.get(detail).status_code == 404 and client.get(url).status_code == 404


@pytest.mark.skipif(
    os.getenv("B2_LIVE_READ_TEST") != "1", reason="Opt-in B2 read-only probe"
)
def test_live_private_buckets(monkeypatch):
    monkeypatch.setenv("STORAGE_BACKEND", "hybrid")
    with closing(st.ledger()) as db:
        stats = st.usage(db, True)
        assert stats["total"] == stats["CONTENT"] + stats["PUBLISHED"]


@pytest.mark.skipif(
    os.getenv("B2_PILOT_REPORT") is None, reason="Opt-in read-only Content pilot replay"
)
def test_pilot_roundtrip(tmp_path, monkeypatch):
    import base64
    import json
    from copy import deepcopy
    from pathlib import Path
    from modu_math_web.editor.services.student_preview import preview_from_artifacts
    from modu_math_web.problem_bank.repository import digest, encode

    monkeypatch.setenv("STORAGE_BACKEND", "hybrid")
    monkeypatch.setenv("B2_STATE_DIR", str(tmp_path))
    remote = st.bucket("CONTENT")
    pilot = json.loads(Path(os.environ["B2_PILOT_REPORT"]).read_bytes())
    assert not pilot["failed"] and 0 < len(pilot["success"]) <= 100
    shadow = st.MockStorageAdapter()
    monkeypatch.setattr(st, "remote", lambda role, window: shadow)
    store = StudioRevisionStore(tmp_path / "shadow.sqlite", initialize=True)
    for rec in pilot["success"]:
        assert rec["key"].startswith("imports/pilot/")
        data = remote.get(rec["key"])
        assert rec["key"] == "imports/pilot/" + digest(data) + ".json"
        archive = json.loads(data)
        meta = archive["metadata"]
        eid = meta["editor_id"]
        art = archive["artifacts"]
        assert digest(encode(art).encode()) == meta["hash"]
        for f in meta["sources"]:
            assert digest(base64.b64decode(archive["sources"][f["path"]])) == f["hash"]
        rev = store.seed_approved(eid, art, actor="pilot", reason="isolated test only")
        after = deepcopy(art)
        after["semantic"].setdefault("metadata", {})["title"] = "pilot"
        v = store.save_draft(
            eid, "a", parent_revision=rev, expected_version=None, artifacts=after
        )
        r = store.commit(eid, "a", expected_version=v, reason="test")
        store.submit_for_review(eid, r, author="a")
        store.approve(eid, r, reviewer="b", expected_approved=rev, reason="test")
        assert (
            store.get_approved(eid) == (r, after)
            and store.get_revision(eid, rev) == art
        )
        problem, detail = preview_from_artifacts(
            eid, meta["language"], art, "test", meta["id"]
        )
        output = json.loads(gateway.public_bytes(problem))
        for key in [
            "prompt",
            "renderer_data",
            "input_schema",
            "choices",
            "layout_data",
        ]:
            assert output[key] == detail[key]
