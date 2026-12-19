"""Read local OpenCode v2 session totals for this project without printing prompts."""
import argparse
from contextlib import closing
from datetime import datetime
import json
from pathlib import Path
import sqlite3


def sessions(db, project, problem_id, limit):
    rows = db.execute("""
        SELECT id,time_created,time_updated,idle_outcome,tokens_output,tokens_reasoning
        FROM session_v2 WHERE replace(directory, char(92), '/') = ? COLLATE NOCASE
        AND instr(title, ?) > 0 ORDER BY time_created DESC LIMIT ?
    """, (project.as_posix(), problem_id, limit))
    for sid, start, end, outcome, output, reasoning in rows:
        messages = dict(db.execute("""
            SELECT type,count(*) FROM session_message WHERE session_id=? GROUP BY type
        """, (sid,)))
        parts = db.execute("""
            SELECT json_extract(data,'$.name'),count(*) FROM session_part
            WHERE session_id=? AND type='tool' GROUP BY 1
        """, (sid,))
        tools = {name or "unknown": count for name, count in parts}
        yield {
            "started": datetime.fromtimestamp(start / 1000).isoformat(timespec="seconds"),
            "outcome": outcome, "session_seconds": round((end - start) / 1000, 1),
            "user_messages": messages.get("user", 0), "assistant_steps": messages.get("assistant", 0),
            "compactions": messages.get("compaction", 0), "calls": sum(tools.values()),
            "tools": tools, "output_tokens": output, "reasoning_tokens": reasoning,
        }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("problem_id", help="Match in OpenCode session title")
    parser.add_argument("--limit", type=int, default=3, choices=range(1, 21))
    args = parser.parse_args()
    path = Path.home() / ".local/share/opencode/opencode.db"
    with closing(sqlite3.connect(path.as_uri() + "?mode=ro", uri=True)) as conn:
        for report in sessions(conn, Path(__file__).resolve().parents[1], args.problem_id, args.limit):
            print(json.dumps(report))
