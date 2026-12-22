import json
from datetime import datetime, timedelta, timezone

import pytest

from modu_math_web.editor.services.mcp_metrics import summarize

NOW = datetime(2026, 12, 19, 13, 0, tzinfo=timezone.utc)


def _ts(minutes: float) -> str:
    return (NOW - timedelta(minutes=minutes)).isoformat().replace("+00:00", "Z")


def _write(path, rows):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("\n".join(json.dumps(r, ensure_ascii=False) for r in rows) + "\n", encoding="utf-8")


@pytest.fixture
def metrics(tmp_path):
    log = tmp_path / "mcp-metrics.jsonl"
    _write(log, [
        {"ts": _ts(50), "ms": 200, "session": "s1", "mode": "offline", "tool": "get_problem_context",
         "problem_id": "초등_001", "ok": True},
        {"ts": _ts(49), "ms": 900, "session": "s1", "mode": "offline", "tool": "author_offline_problem",
         "problem_id": "초등_001", "ok": False, "error": "Check answer"},
        {"ts": _ts(48), "ms": 900, "session": "s1", "mode": "offline", "tool": "author_offline_problem",
         "problem_id": "초등_001", "ok": True, "version": "0123456789abcdef", "auto_score": 96},
        {"ts": _ts(5), "ms": 100, "session": "s1", "mode": "offline", "tool": "get_problem_context",
         "problem_id": "초등_002", "ok": True},
        "not json",
    ])
    return log


def test_runs_without_agent_logs(metrics):
    data = summarize(metrics, agent_roots=[], now=NOW)
    assert data["totals"] == {"runs": 2, "completed": 1, "running": 1, "stopped": 0, "target_met": 1}
    running, done = data["runs"]
    assert running["problem_id"] == "초등_002" and running["status"] == "running"
    assert done["status"] == "completed" and done["auto_score"] == 96
    assert done["mcp_calls"] == 3 and done["mcp_errors"] == 1 and done["source_reads"] == 1
    assert done["elapsed_sec"] == 121
    assert done["editor_url"].endswith("drafts%2Foffline%2F초등_001%2F0123456789abcdef")
    assert done["tool_calls"] is None and done["checks"]["tool_calls"] == "unknown"


def test_codex_session_enrichment(metrics, tmp_path):
    session = tmp_path / "codex" / "2026" / "rollout.jsonl"
    rows = [
        {"timestamp": _ts(55), "type": "event_msg", "payload": {"type": "task_started"}},
        {"timestamp": _ts(54), "type": "event_msg", "payload": {"type": "token_count"}},
        {"timestamp": _ts(54), "type": "response_item", "payload": {
            "type": "custom_tool_call", "name": "exec",
            "input": "await tools.exec_command({cmd:'dir examples/problems/ko/초등_001.png'}); await tools.exec_command({cmd:'x'})"}},
        {"timestamp": _ts(52), "type": "compacted", "payload": {}},
        {"timestamp": _ts(50), "type": "response_item", "payload": {
            "type": "function_call", "name": "mcp__onswim_offline__get_problem_context",
            "arguments": "{\"problem_id\":\"초등_001\"}"}},
        {"timestamp": _ts(49), "type": "event_msg", "payload": {"type": "token_count"}},
        {"timestamp": _ts(10), "type": "event_msg", "payload": {"type": "token_count"}},
    ]
    _write(session, rows)
    data = summarize(metrics, agent_roots=[("codex", tmp_path / "codex")], now=NOW)
    done = data["runs"][1]
    assert done["agent"]["client"] == "codex"
    assert done["tool_calls"] == 3
    assert done["ai_steps"] == 2
    assert done["compactions"] == 1
    assert done["source_reads"] == 2
    assert done["agent"]["tool_breakdown"][0] == ("exec_command", 2)
    assert done["checks"]["compactions"] == "warn" and done["checks"]["source_reads"] == "warn"
    assert "프롬프트" not in json.dumps(data, ensure_ascii=False)


def test_opencode_session_enrichment(metrics, tmp_path):
    import sqlite3

    db_path = tmp_path / "opencode.db"
    conn = sqlite3.connect(db_path)
    conn.executescript("""
        CREATE TABLE session_v2 (id TEXT PRIMARY KEY, slug TEXT, time_updated INTEGER);
        CREATE TABLE session_message (id TEXT PRIMARY KEY, session_id TEXT, type TEXT, time_created INTEGER);
        CREATE TABLE session_part (message_id TEXT, session_id TEXT, ordinal INTEGER, type TEXT, time_created INTEGER, data TEXT);
    """)
    ms = lambda mins: int((NOW - timedelta(minutes=mins)).timestamp() * 1000)
    conn.execute("INSERT INTO session_v2 VALUES ('s-oc', 'quiet-otter', ?)", (ms(48),))
    conn.executemany(
        "INSERT INTO session_message VALUES (?, 's-oc', ?, ?)",
        [("m1", "user", ms(52)), ("m2", "assistant", ms(51)), ("m3", "compaction", ms(50)), ("m4", "assistant", ms(49))],
    )
    conn.executemany(
        "INSERT INTO session_part VALUES (?, 's-oc', ?, 'tool', ?, ?)",
        [
            ("m2", 0, ms(50), json.dumps({"name": "onswim_offline_get_problem_context", "state": {"input": {"problem_id": "초등_001"}}})),
            ("m2", 1, ms(49.5), json.dumps({"name": "read", "state": {"input": {"path": "examples/problems/ko/초등_001.png"}}})),
            ("m4", 0, ms(48.5), json.dumps({"name": "onswim_offline_author_offline_problem", "state": {"input": {"problem_id": "초등_001"}}})),
        ],
    )
    conn.commit()
    conn.close()

    data = summarize(metrics, agent_roots=[("opencode", db_path)], now=NOW)
    done = data["runs"][1]
    assert done["agent"]["client"] == "opencode"
    assert done["agent"]["session_file"] == "quiet-otter"
    assert done["tool_calls"] == 3
    assert done["ai_steps"] == 2
    assert done["compactions"] == 1
    assert done["source_reads"] == 2


def test_missing_log(tmp_path):
    data = summarize(tmp_path / "none.jsonl", agent_roots=[], now=NOW)
    assert data["sources"]["mcp_log_found"] is False and data["runs"] == []


def test_contract_audit_requires_local_editor(tmp_path):
    from django.test import Client, override_settings

    client = Client()
    url = "/api/editor/mcp-metrics/?view=contracts"
    (tmp_path / "demo.dsl.py").write_text("raise AssertionError()")
    with override_settings(DEBUG=True, PROBLEMS_ROOT=tmp_path):
        local = client.get(url, HTTP_HOST="localhost", REMOTE_ADDR="127.0.0.1").json()
        assert local["counts"] == {"NOT_CHECKED": 1}
        assert local["issues"][0]["editor_id"] == "demo.dsl.py"
        full = client.get(url + "&quality=1", HTTP_HOST="localhost", REMOTE_ADDR="127.0.0.1").json()
        assert full["quality"] and full["rules"]["visual.source"] == 1
        assert client.get(url, HTTP_HOST="localhost", REMOTE_ADDR="192.168.1.10").status_code == 404


def test_mcp_metrics_view_local_only(metrics, monkeypatch):
    from django.test import Client, override_settings

    monkeypatch.setenv("MODU_MCP_METRICS_FILE", str(metrics))
    monkeypatch.setenv("MODU_AGENT_SESSION_ROOTS", "")
    client = Client()

    with override_settings(DEBUG=True):
        res = client.get("/api/editor/mcp-metrics/", HTTP_HOST="127.0.0.1:8000", REMOTE_ADDR="127.0.0.1")
        assert res.status_code == 200
        body = res.json()
        assert body["ok"] is True
        assert body["totals"]["runs"] == 2

        res = client.get("/api/editor/mcp-metrics/", HTTP_HOST="127.0.0.1:8000", REMOTE_ADDR="192.168.1.10")
        assert res.status_code == 404

    with override_settings(DEBUG=False):
        res = client.get("/api/editor/mcp-metrics/", HTTP_HOST="127.0.0.1:8000", REMOTE_ADDR="127.0.0.1")
        assert res.status_code in {401, 404}

