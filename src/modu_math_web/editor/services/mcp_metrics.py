"""Aggregate local MCP authoring metrics for the offline editor dashboard.

Sources
- MCP call log written by ``packages/problem-bank-mcp`` (``.tmp/problem-bank/mcp-metrics.jsonl``).
- Optional agent session logs (OpenCode ``~/.local/share/opencode/opencode.db``,
  Codex ``~/.codex/sessions``, Antigravity ``~/.gemini/antigravity/brain``)
  used for counts that only the agent knows: total tool calls, model steps and context compactions.

Only counts, tool names and timestamps leave this module. Prompts and tool arguments are never returned.
"""

from __future__ import annotations

import json
import os
import re
import sqlite3
import statistics
from contextlib import closing
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Iterable

RUN_IDLE_GAP = timedelta(minutes=30)
ACTIVE_WINDOW = timedelta(minutes=20)
MAX_USER_LOOKBACK = timedelta(hours=2)
SESSION_MAX_AGE = timedelta(days=14)
MAX_SESSION_BYTES = 64 * 1024 * 1024
MAX_EVENTS = 20000

SOURCE_TOOLS = {"get_problem_context", "find_source_by_id"}
FINISH_TOOLS = {"author_offline_problem", "validate_offline_problem", "batch_author_problems"}

TARGETS: list[dict[str, Any]] = [
    {"key": "tool_calls", "label": "도구 호출", "min": 10, "max": 20, "unit": "회"},
    {"key": "ai_steps", "label": "AI 응답 단계", "min": 5, "max": 10, "unit": "회"},
    {"key": "compactions", "label": "컨텍스트 압축", "min": 0, "max": 0, "unit": "회"},
    {"key": "source_reads", "label": "원본 읽기", "min": 1, "max": 1, "unit": "회"},
    {"key": "elapsed_sec", "label": "문항당 소요 시간", "min": 60, "max": 180, "unit": "초"},
]


def _parse_ts(value: Any) -> datetime | None:
    if not isinstance(value, str) or not value:
        return None
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)


def _iso(value: datetime | None) -> str | None:
    return value.astimezone(timezone.utc).isoformat().replace("+00:00", "Z") if value else None


# --------------------------------------------------------------------------- MCP log


def load_mcp_events(path: Path) -> list[dict[str, Any]]:
    if not path.is_file():
        return []
    events: list[dict[str, Any]] = []
    with path.open("r", encoding="utf-8", errors="replace") as handle:
        for line in handle:
            try:
                row = json.loads(line)
            except json.JSONDecodeError:
                continue
            ts = _parse_ts(row.get("ts")) if isinstance(row, dict) else None
            if ts is None or not isinstance(row.get("tool"), str):
                continue
            row["_ts"] = ts
            events.append(row)
    events.sort(key=lambda item: item["_ts"])
    return events[-MAX_EVENTS:]


@dataclass
class Run:
    problem_id: str
    session: str
    events: list[dict[str, Any]] = field(default_factory=list)

    @property
    def started(self) -> datetime:
        return self.events[0]["_ts"]

    @property
    def last(self) -> datetime:
        last = self.events[-1]
        return last["_ts"] + timedelta(milliseconds=int(last.get("ms") or 0))

    @property
    def completed(self) -> bool:
        return any(e["tool"] in FINISH_TOOLS and e.get("ok") for e in self.events)


def build_runs(events: Iterable[dict[str, Any]]) -> list[Run]:
    """One run = consecutive MCP calls for one problem in one MCP session."""
    runs: list[Run] = []
    open_runs: dict[tuple[str, str], Run] = {}
    for event in events:
        pid = event.get("problem_id")
        if not isinstance(pid, str) or not pid:
            continue
        key = (str(event.get("session") or ""), pid)
        run = open_runs.get(key)
        restart = run is not None and (
            event["_ts"] - run.last > RUN_IDLE_GAP
            or (run.completed and event["tool"] == "get_problem_context")
        )
        if run is None or restart:
            run = Run(problem_id=pid, session=key[0])
            open_runs[key] = run
            runs.append(run)
        run.events.append(event)
    return runs


# --------------------------------------------------------------------------- agent sessions


@dataclass
class AgentEvent:
    ts: datetime
    kind: str  # user | model | tool | compaction
    name: str = ""
    text: str = ""
    count: int = 1


@dataclass
class AgentSession:
    client: str
    path: Path
    events: list[AgentEvent]

    @property
    def start(self) -> datetime:
        return self.events[0].ts

    @property
    def end(self) -> datetime:
        return self.events[-1].ts


_CODE_TOOL = re.compile(r"\btools\.([A-Za-z_][\w]*)\s*\(")
_session_cache: dict[str, tuple[float, int, AgentSession | None]] = {}


def _tool_name(name: str) -> str:
    """``mcp__onswim_offline__get_problem_context`` -> ``get_problem_context``."""
    if name.startswith("mcp__"):
        return name.rsplit("__", 1)[-1]
    for prefix in ("onswim_offline_", "onswim_offline:", "onswim-problem-bank_"):
        if name.startswith(prefix):
            return name[len(prefix):]
    return name


def _codex_events(lines: Iterable[str]) -> list[AgentEvent]:
    events: list[AgentEvent] = []
    for line in lines:
        try:
            row = json.loads(line)
        except json.JSONDecodeError:
            continue
        ts = _parse_ts(row.get("timestamp"))
        payload = row.get("payload") if isinstance(row.get("payload"), dict) else {}
        if ts is None:
            continue
        kind, ptype = row.get("type"), payload.get("type")
        if kind == "compacted" or ptype == "context_compacted":
            events.append(AgentEvent(ts, "compaction"))
        elif kind == "event_msg" and ptype == "task_started":
            events.append(AgentEvent(ts, "user"))
        elif kind == "event_msg" and ptype == "token_count":
            events.append(AgentEvent(ts, "model"))
        elif kind == "response_item" and ptype in {"custom_tool_call", "function_call"}:
            name = str(payload.get("name") or "tool")
            text = str(payload.get("input") or payload.get("arguments") or "")
            inner = list(_CODE_TOOL.finditer(text)) if name == "exec" else []
            if inner:
                for index, match in enumerate(inner):
                    end = inner[index + 1].start() if index + 1 < len(inner) else len(text)
                    events.append(AgentEvent(ts, "tool", _tool_name(match.group(1)), text[match.start():end]))
            else:
                events.append(AgentEvent(ts, "tool", _tool_name(name), text))
    return events


def _antigravity_events(lines: Iterable[str]) -> list[AgentEvent]:
    events: list[AgentEvent] = []
    for line in lines:
        try:
            row = json.loads(line)
        except json.JSONDecodeError:
            continue
        ts = _parse_ts(row.get("created_at"))
        if ts is None:
            continue
        kind = row.get("type")
        if kind == "USER_INPUT" and row.get("source") == "USER_EXPLICIT":
            events.append(AgentEvent(ts, "user"))
        elif kind == "CHECKPOINT":
            events.append(AgentEvent(ts, "compaction"))
        elif kind == "PLANNER_RESPONSE":
            events.append(AgentEvent(ts, "model"))
            for call in row.get("tool_calls") or []:
                if not isinstance(call, dict):
                    continue
                name = str(call.get("name") or "tool")
                args = call.get("args") if isinstance(call.get("args"), dict) else {}
                if name == "call_mcp_tool":
                    name = str(args.get("ToolName") or name).strip('"')
                events.append(AgentEvent(ts, "tool", name, json.dumps(args, ensure_ascii=False)))
    return events


def _load_session(path: Path, client: str) -> AgentSession | None:
    try:
        stat = path.stat()
    except OSError:
        return None
    cached = _session_cache.get(str(path))
    if cached and cached[0] == stat.st_mtime and cached[1] == stat.st_size:
        return cached[2]
    session: AgentSession | None = None
    if stat.st_size <= MAX_SESSION_BYTES:
        with path.open("r", encoding="utf-8", errors="replace") as handle:
            events = _codex_events(handle) if client == "codex" else _antigravity_events(handle)
        events.sort(key=lambda item: item.ts)
        if events:
            session = AgentSession(client, path, events)
    _session_cache[str(path)] = (stat.st_mtime, stat.st_size, session)
    return session


def _scan_opencode_db(db_path: Path, cutoff_ms: int) -> list[AgentSession]:
    if not db_path.is_file():
        return []
    sessions: list[AgentSession] = []
    try:
        with closing(sqlite3.connect(db_path.as_uri() + "?mode=ro", uri=True, timeout=1.0)) as conn:
            rows = conn.execute(
                "SELECT id, slug FROM session_v2 WHERE time_updated >= ? ORDER BY time_updated DESC LIMIT 100",
                (cutoff_ms,),
            ).fetchall()
            for session_id, slug in rows:
                events: list[AgentEvent] = []
                for ts_ms, msg_type in conn.execute(
                    "SELECT time_created, type FROM session_message "
                    "WHERE session_id = ? AND type IN ('user', 'assistant', 'compaction')",
                    (session_id,),
                ):
                    if not isinstance(ts_ms, (int, float)):
                        continue
                    ts = datetime.fromtimestamp(ts_ms / 1000.0, tz=timezone.utc)
                    kind = "model" if msg_type == "assistant" else msg_type
                    events.append(AgentEvent(ts, kind))
                for ts_ms, raw in conn.execute(
                    "SELECT time_created, data FROM session_part WHERE session_id = ? AND type = 'tool'",
                    (session_id,),
                ):
                    if not isinstance(ts_ms, (int, float)) or not isinstance(raw, str):
                        continue
                    try:
                        obj = json.loads(raw)
                    except json.JSONDecodeError:
                        continue
                    ts = datetime.fromtimestamp(ts_ms / 1000.0, tz=timezone.utc)
                    name = _tool_name(str(obj.get("name") or "tool"))
                    state = obj.get("state") if isinstance(obj.get("state"), dict) else {}
                    tool_input = state.get("input", "")
                    text = tool_input if isinstance(tool_input, str) else json.dumps(tool_input, ensure_ascii=False)
                    events.append(AgentEvent(ts, "tool", name, text))
                if events:
                    events.sort(key=lambda item: item.ts)
                    sessions.append(AgentSession("opencode", Path(slug or session_id), events))
    except (sqlite3.Error, OSError):
        return []
    return sessions


def default_agent_roots() -> list[tuple[str, Path]]:
    configured = os.environ.get("MODU_AGENT_SESSION_ROOTS")
    if configured is not None:
        roots = []
        for item in configured.split(os.pathsep):
            if item.strip():
                path = Path(item.strip()).expanduser()
                lower = path.as_posix().lower()
                client = "opencode" if "opencode" in lower else "antigravity" if "antigravity" in lower else "codex"
                roots.append((client, path))
        return roots
    home = Path.home()
    return [
        ("opencode", home / ".local" / "share" / "opencode" / "opencode.db"),
        ("codex", home / ".codex" / "sessions"),
        ("antigravity", home / ".gemini" / "antigravity" / "brain"),
    ]


def scan_agent_sessions(roots: list[tuple[str, Path]], now: datetime) -> list[AgentSession]:
    cutoff = (now - SESSION_MAX_AGE).timestamp()
    sessions: list[AgentSession] = []
    for client, root in roots:
        if client == "opencode":
            db_path = root / "opencode.db" if root.is_dir() else root
            sessions.extend(_scan_opencode_db(db_path, int(cutoff * 1000)))
            continue
        if not root.is_dir():
            continue
        pattern = "**/*.jsonl" if client == "codex" else "*/.system_generated/logs/transcript.jsonl"
        for path in root.glob(pattern):
            try:
                if path.stat().st_mtime < cutoff:
                    continue
            except OSError:
                continue
            session = _load_session(path, client)
            if session:
                sessions.append(session)
    return sessions


def _match_session(run_start: datetime, run_end: datetime, pid: str,
                   sessions: list[AgentSession]) -> AgentSession | None:
    margin = timedelta(minutes=5)
    best: tuple[int, AgentSession] | None = None
    for session in sessions:
        if session.end < run_start - margin or session.start > run_end + margin:
            continue
        hits = sum(1 for e in session.events if e.kind == "tool" and pid in e.text
                   and run_start - margin <= e.ts <= run_end + margin)
        if hits and (best is None or hits > best[0]):
            best = (hits, session)
    return best[1] if best else None


def _agent_metrics(session: AgentSession, pid: str, run_start: datetime,
                   run_end: datetime) -> dict[str, Any]:
    window_start = run_start
    for event in session.events:
        if event.kind == "user" and run_start - MAX_USER_LOOKBACK <= event.ts <= run_start:
            window_start = event.ts
    window = [e for e in session.events if window_start <= e.ts <= run_end + timedelta(seconds=5)]
    tools = [e for e in window if e.kind == "tool"]
    breakdown: dict[str, int] = {}
    for event in tools:
        breakdown[event.name] = breakdown.get(event.name, 0) + 1
    png = f"{pid}.png"
    source_reads = sum(
        1 for e in tools
        if e.name in SOURCE_TOOLS or (png in e.text and not e.name.endswith("author_offline_problem"))
    )
    return {
        "client": session.client,
        "session_file": session.path.name,
        "window_start": _iso(window_start),
        "tool_calls": len(tools),
        "ai_steps": sum(1 for e in window if e.kind == "model"),
        "compactions": sum(1 for e in window if e.kind == "compaction"),
        "agent_source_reads": source_reads,
        "tool_breakdown": sorted(breakdown.items(), key=lambda item: -item[1])[:10],
    }


# --------------------------------------------------------------------------- summary


def _status(key: str, value: float | int | None) -> str:
    if value is None:
        return "unknown"
    target = next(t for t in TARGETS if t["key"] == key)
    low, high = target["min"], target["max"]
    if low <= value <= high:
        return "ok"
    if value < low:
        # Fewer calls or less time is fine; skipping the source image is not.
        return "warn" if key == "source_reads" else "ok"
    return "warn" if value <= max(high * 2, high + 1) else "bad"


def summarize(metrics_path: Path, *, agent_roots: list[tuple[str, Path]] | None = None,
              now: datetime | None = None, limit: int = 50) -> dict[str, Any]:
    now = now or datetime.now(timezone.utc)
    events = load_mcp_events(metrics_path)
    runs = build_runs(events)[-limit:]
    roots = default_agent_roots() if agent_roots is None else agent_roots
    sessions = scan_agent_sessions(roots, now) if runs and roots else []

    rows: list[dict[str, Any]] = []
    for run in reversed(runs):
        completed = run.completed
        active = not completed and now - run.last <= ACTIVE_WINDOW
        end = run.last if not active else now
        mcp_tools: dict[str, int] = {}
        for event in run.events:
            mcp_tools[event["tool"]] = mcp_tools.get(event["tool"], 0) + 1
        scores = [e["auto_score"] for e in run.events if isinstance(e.get("auto_score"), (int, float))]
        versions = [e["version"] for e in run.events if e.get("version") and e.get("ok")]
        editor_ids = [e["editor_id"] for e in run.events if e.get("editor_id") and e.get("ok")]
        row: dict[str, Any] = {
            "id": f"{run.session}:{run.problem_id}:{_iso(run.started)}",
            "problem_id": run.problem_id,
            "mode": run.events[0].get("mode"),
            "status": "completed" if completed else "running" if active else "stopped",
            "started_at": _iso(run.started),
            "ended_at": _iso(None if active else run.last),
            "elapsed_sec": round((end - run.started).total_seconds()),
            "mcp_calls": len(run.events),
            "mcp_errors": sum(1 for e in run.events if not e.get("ok")),
            "mcp_source_reads": sum(1 for e in run.events if e["tool"] in SOURCE_TOOLS),
            "mcp_tools": sorted(mcp_tools.items(), key=lambda item: -item[1]),
            "auto_score": scores[-1] if scores else None,
            "version": versions[-1] if versions else None,
            "editor_id": editor_ids[-1] if editor_ids else None,
            "last_error": next((e.get("error") for e in reversed(run.events) if not e.get("ok")), None),
            "agent": None,
        }
        if run.problem_id and (row["editor_id"] or row["version"] or completed):
            editor_id = row["editor_id"] or (
                f"drafts/offline/{run.problem_id}/{row['version']}" if row["version"]
                else f"drafts/offline/{run.problem_id}"
            )
            row["editor_id"] = editor_id
            row["editor_url"] = "/editor-konva/?problem=" + editor_id.replace("/", "%2F")
        session = _match_session(run.started, end, run.problem_id, sessions)
        agent = _agent_metrics(session, run.problem_id, run.started, end) if session else None
        row["agent"] = agent
        row["tool_calls"] = agent["tool_calls"] if agent else None
        row["ai_steps"] = agent["ai_steps"] if agent else None
        row["compactions"] = agent["compactions"] if agent else None
        row["source_reads"] = max(row["mcp_source_reads"], agent["agent_source_reads"]) if agent \
            else row["mcp_source_reads"]
        row["checks"] = {t["key"]: _status(t["key"], row.get(t["key"])) for t in TARGETS}
        rows.append(row)

    done = [r for r in rows if r["status"] == "completed"]
    medians: dict[str, float | None] = {}
    for target in TARGETS:
        values = [r[target["key"]] for r in done if r.get(target["key"]) is not None]
        medians[target["key"]] = round(statistics.median(values), 1) if values else None
    latest = rows[0] if rows else None
    return {
        "ok": True,
        "generated_at": _iso(now),
        "sources": {
            "mcp_log": str(metrics_path),
            "mcp_log_found": metrics_path.is_file(),
            "mcp_events": len(events),
            "agent_roots": [{"client": c, "path": str(p), "found": p.exists()} for c, p in roots],
            "agent_sessions": len(sessions),
        },
        "targets": [
            {**t, "latest": latest.get(t["key"]) if latest else None,
             "latest_status": latest["checks"][t["key"]] if latest else "unknown",
             "median": medians[t["key"]],
             "median_status": _status(t["key"], medians[t["key"]])}
            for t in TARGETS
        ],
        "totals": {
            "runs": len(rows),
            "completed": len(done),
            "running": sum(1 for r in rows if r["status"] == "running"),
            "stopped": sum(1 for r in rows if r["status"] == "stopped"),
            "target_met": sum(1 for r in done if all(v in {"ok", "unknown"} for v in r["checks"].values())),
        },
        "runs": rows,
    }


def default_metrics_path() -> Path:
    configured = os.environ.get("MODU_MCP_METRICS_FILE")
    if configured:
        return Path(configured)
    return Path(__file__).resolve().parents[4] / ".tmp" / "problem-bank" / "mcp-metrics.jsonl"
