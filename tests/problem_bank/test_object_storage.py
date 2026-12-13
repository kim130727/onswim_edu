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
from modu_math_web.problem_bank import bank_objects, object_storage as st
from modu_math_web.problem_bank.pg_repository import PostgresRepository
from modu_math_web.problem_bank.repository import Conflict, digest, encode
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


def test_bank_objects_and_pg_repository(remote, monkeypatch):
    from contextlib import contextmanager

    artifacts = {"semantic": {"problem_id": "p1"}, "layout": {"slots": []}}
    raw = encode(artifacts)
    art_hash = digest(raw.encode())
    dsl_bytes = b"problem = 'hello'\n"
    dsl_hash = digest(dsl_bytes)

    bank_objects.write(raw, dsl_bytes)
    assert bank_objects.read(art_hash, dsl_hash) == (artifacts, dsl_bytes)

    key = bank_objects.key(art_hash, dsl_hash)
    remote.data[key] = b'{"artifacts":"tampered","dsl":""}'
    with pytest.raises(st.StorageError, match="Corrupt"):
        bank_objects.read(art_hash, dsl_hash)

    remote.data.clear()
    assert bank_objects.read(art_hash, dsl_hash) is None
    monkeypatch.setenv("STORAGE_BACKEND", "b2")
    with pytest.raises(st.StorageError, match="unavailable"):
        bank_objects.read(art_hash, dsl_hash)

    # Restore valid object and verify PostgresRepository reads from B2 without querying r.artifacts/f.bytes
    monkeypatch.setenv("STORAGE_BACKEND", "hybrid")
    bank_objects.write(raw, dsl_bytes)

    executed_sql = []

    class FakeCursor:
        def __init__(self, responses):
            self._responses = list(responses)
            self._current = None

        def execute(self, sql, params=None):
            executed_sql.append(sql)
            self._current = self._responses.pop(0) if self._responses else None

        def fetchone(self):
            return self._current

        def fetchall(self):
            return self._current or []

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

    repo = PostgresRepository("postgresql://fake/db")

    @contextmanager
    def fake_conn(responses):
        class Conn:
            def cursor(self):
                return FakeCursor(responses)

        yield Conn()

    meta_row = {
        "editor_id": "ko/p1",
        "problem_id": "p1",
        "language": "ko",
        "source_path": "examples/problems/ko/p1/problem.dsl.py",
        "title": "Test",
        "problem_type": "authored",
        "current_revision": 1,
        "revision": 1,
        "digest": art_hash,
        "patches": "[]",
        "created_at": datetime(2026, 12, 13, tzinfo=timezone.utc),
        "dsl_digest": dsl_hash,
    }

    monkeypatch.setattr(repo, "connection", lambda write=False: fake_conn([meta_row]))
    loaded = repo.get("ko/p1")
    assert loaded["artifacts"] == artifacts
    assert repo.last_content_source == "b2"
    assert not any("SELECT artifacts" in sql for sql in executed_sql)

    # sources() should use the cached DSL bytes from B2 without querying source_files.bytes
    executed_sql.clear()
    src_rows = [
        {
            "path": "examples/problems/ko/p1/problem.dsl.py",
            "digest": dsl_hash,
            "encoding": "utf-8",
            "rev_digest": art_hash,
        }
    ]
    monkeypatch.setattr(repo, "connection", lambda write=False: fake_conn([src_rows]))
    sources = repo.sources("ko/p1")
    assert len(sources) == 1 and sources[0]["bytes"] == dsl_bytes
    assert not any("SELECT path, bytes" in sql for sql in executed_sql)

    # Hybrid fallback when B2 object is missing
    remote.data.clear()
    repo._dsl_cache.clear()
    monkeypatch.setattr(
        repo,
        "connection",
        lambda write=False: fake_conn([meta_row, {"artifacts": raw}]),
    )
    loaded_fb = repo.get("ko/p1")
    assert loaded_fb["artifacts"] == artifacts
    assert repo.last_content_source == "database-fallback"

    # Strict b2 mode fails closed with StorageError when object is missing
    monkeypatch.setenv("STORAGE_BACKEND", "b2")
    monkeypatch.setattr(repo, "connection", lambda write=False: fake_conn([meta_row]))
    with pytest.raises(st.StorageError):
        repo.get("ko/p1")

    # save() writes new revision payload to B2 before inserting into Postgres
    monkeypatch.setenv("STORAGE_BACKEND", "hybrid")
    bank_objects.write(raw, dsl_bytes)
    new_artifacts = {"semantic": {"problem_id": "p1"}, "layout": {"slots": [{"id": "s1"}]}}
    new_raw = encode(new_artifacts)
    new_hash = digest(new_raw.encode())
    new_meta_row = {**meta_row, "revision": 2, "current_revision": 2, "digest": new_hash}
    save_responses = [
        None,  # SELECT current_revision FOR UPDATE
        meta_row,  # self.get(editor_id, cur=cur)
        {"path": "examples/problems/ko/p1/problem.dsl.py", "digest": dsl_hash},  # _dsl_bytes
        {"max_rev": 1},  # max(revision)
        None,  # INSERT revisions
        None,  # UPDATE problems
        [{"revision": 2}, {"revision": 1}],  # _prune_revisions
        new_meta_row,  # final self.get
    ]
    monkeypatch.setattr(repo, "connection", lambda write=False: fake_conn(save_responses))
    saved = repo.save("ko/p1", 1, art_hash, new_artifacts, [{"op": "update"}], "editor", "test")
    assert saved["revision"] == 2
    assert bank_objects.read(new_hash, dsl_hash) == (new_artifacts, dsl_bytes)


def test_b2_immutable_object_cache(monkeypatch):
    import io

    st._B2_OBJECT_CACHE.clear()
    store = object.__new__(st.BackblazeB2StorageAdapter)
    store.bucket = "test-bucket"
    store.role = "PUBLISHED"

    calls = []

    class FakeExceptions:
        class NoSuchKey(Exception):
            pass

    class FakeClient:
        exceptions = FakeExceptions

        def get_object(self, Bucket, Key):
            calls.append((Bucket, Key))
            return {"Body": io.BytesIO(f"payload:{Key}".encode())}

    store.client = FakeClient()

    first = store.get("problems/1/1/abc.json")
    second = store.get("problems/1/1/abc.json")
    assert first == second == b"payload:problems/1/1/abc.json"
    assert len(calls) == 1

    # Disabling cache via B2_CACHE_MAX_MB=0 always hits remote
    monkeypatch.setenv("B2_CACHE_MAX_MB", "0")
    third = store.get("problems/1/1/abc.json")
    assert third == first
    assert len(calls) == 2

    # Tiny byte budget evicts oldest entry
    st._B2_OBJECT_CACHE.clear()
    monkeypatch.setenv("B2_CACHE_MAX_MB", str(40 / (1024 * 1024)))
    a = store.get("a.json")  # len("payload:a.json") = 14
    b = store.get("b.json")  # total 28 <= 40
    c = store.get("c.json")  # total 42 > 40 -> evicts a.json
    assert len(calls) == 5
    assert store.get("b.json") == b and store.get("c.json") == c
    assert len(calls) == 5
    assert store.get("a.json") == a
    assert len(calls) == 6
    st._B2_OBJECT_CACHE.clear()


def test_b2_quota_exceeded_message_countdown():
    from datetime import datetime, timezone

    # 2026-12-13 21:01:26 KST == 2026-12-13 12:01:26 UTC -> 내일 오전 9시, 11시간 58분 남음
    msg = st.b2_quota_exceeded_message(datetime(2026, 12, 13, 12, 1, 26, tzinfo=timezone.utc))
    assert msg == "B2 한도를 모두 소진했습니다. 내일 오전 9시(UTC 00:00)까지 기다려 주세요. (11시간 58분 남음)"

    # 2026-12-14 03:30:00 KST == 2026-12-13 18:30:00 UTC -> 오늘 오전 9시, 5시간 30분 남음
    msg_today = st.b2_quota_exceeded_message(datetime(2026, 12, 13, 18, 30, 0, tzinfo=timezone.utc))
    assert msg_today == "B2 한도를 모두 소진했습니다. 오늘 오전 9시(UTC 00:00)까지 기다려 주세요. (5시간 30분 남음)"

    # 2026-12-14 08:15:00 KST == 2026-12-13 23:15:00 UTC -> 오늘 오전 9시, 45분 남음
    msg_mins = st.b2_quota_exceeded_message(datetime(2026, 12, 13, 23, 15, 0, tzinfo=timezone.utc))
    assert msg_mins == "B2 한도를 모두 소진했습니다. 오늘 오전 9시(UTC 00:00)까지 기다려 주세요. (45분 남음)"

    # 2026-12-14 08:59:30 KST == 2026-12-13 23:59:30 UTC -> 오늘 오전 9시, 1분 미만 남음
    msg_sec = st.b2_quota_exceeded_message(datetime(2026, 12, 13, 23, 59, 30, tzinfo=timezone.utc))
    assert msg_sec == "B2 한도를 모두 소진했습니다. 오늘 오전 9시(UTC 00:00)까지 기다려 주세요. (1분 미만 남음)"


def test_b2_cap_exceeded_raises_quota_error_and_propagates(monkeypatch, tmp_path):
    from botocore.exceptions import ClientError
    from modu_math_web.editor import studio_views
    from modu_math_web.problem_bank import bank_objects

    st._B2_OBJECT_CACHE.clear()
    monkeypatch.setenv("B2_STATE_DIR", str(tmp_path / "objects"))

    cap_error = ClientError(
        {
            "Error": {
                "Code": "AccessDenied",
                "Message": (
                    "Cannot download file, download bandwidth or transaction (Class B) "
                    "cap exceeded. See the Caps & Alerts page to increase your cap."
                ),
            }
        },
        "GetObject",
    )

    store = object.__new__(st.BackblazeB2StorageAdapter)
    store.bucket = "test-bucket"
    store.role = "CONTENT"

    class FakeExceptions:
        class NoSuchKey(Exception):
            pass

    class FakeClient:
        exceptions = FakeExceptions

        def get_object(self, Bucket, Key):
            raise cap_error

        def head_object(self, Bucket, Key):
            raise cap_error

    store.client = FakeClient()

    with pytest.raises(st.StorageQuotaExceededError, match=r"B2 한도를 모두 소진했습니다\. .*오전 9시\(UTC 00:00\)까지 기다려 주세요\. \(.*남음\)"):
        store.get("bank/v1/test.json")

    with pytest.raises(st.StorageQuotaExceededError, match="B2 한도를 모두 소진했습니다"):
        store.exists("bank/v1/test.json")

    monkeypatch.setattr(st, "usage", lambda db: {"CONTENT": 0, "PUBLISHED": 0, "total": 0, "limit": 9_000_000_000, "images": 0, "revisions": 0})
    with pytest.raises(st.StorageQuotaExceededError, match="B2 한도를 모두 소진했습니다"):
        store.put("bank/v1/test.json", b"{}")

    # bank_objects.read propagates StorageQuotaExceededError in b2 mode, falls back in hybrid
    monkeypatch.setattr(st, "bucket", lambda role: store)
    h1, h2 = "a" * 64, "b" * 64
    monkeypatch.setenv("STORAGE_BACKEND", "b2")
    with pytest.raises(st.StorageQuotaExceededError, match="B2 한도를 모두 소진했습니다"):
        bank_objects.read(h1, h2)
    monkeypatch.setenv("STORAGE_BACKEND", "hybrid")
    assert bank_objects.read(h1, h2) is None

    # studio_views._run surfaces the quota message directly on HTTP 503
    def _fail_quota():
        raise st.StorageQuotaExceededError("B2 한도를 모두 소진했습니다. 내일 오전 9시(UTC 00:00)까지 기다려 주세요. (11시간 58분 남음)")

    with pytest.raises(studio_views.StudioUnavailable) as exc_info:
        studio_views._run(_fail_quota)
    assert exc_info.value.status_code == 503
    assert "B2 한도를 모두 소진했습니다." in str(exc_info.value.detail)
    assert "11시간 58분 남음" in str(exc_info.value.detail)

    # Generic StorageError keeps the existing message
    def _fail_generic():
        raise st.StorageError("Object retrieval failed")

    with pytest.raises(studio_views.StudioUnavailable) as generic_info:
        studio_views._run(_fail_generic)
    assert "콘텐츠 저장소 오류입니다." in str(generic_info.value.detail)
