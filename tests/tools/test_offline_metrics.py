import sqlite3
from contextlib import closing
from pathlib import Path

from scripts.offline_metrics import sessions


def test_metrics_scoped_by_project_and_literal_title():
    with closing(sqlite3.connect(":memory:")) as db:
        db.executescript("""
            CREATE TABLE session_v2(id,directory,title,time_created,time_updated,
                                    idle_outcome,tokens_output,tokens_reasoning);
            INSERT INTO session_v2 VALUES
                (1,'repo','work P_1',1000,2500,'interrupted',10,2),
                (2,'other','work P_1',1000,3000,'succeeded',0,0),
                (3,'repo','work PX1',1000,3000,'succeeded',0,0);
            CREATE TABLE session_message(session_id,type);
            INSERT INTO session_message VALUES (1,'assistant'),(1,'compaction');
            CREATE TABLE session_part(session_id,type,data);
            INSERT INTO session_part VALUES (1,'tool','{"name":"read"}'),(1,'tool','{"name":"read"}');
        """)
        result, = sessions(db, Path("repo"), "P_1", 5)
        assert result["session_seconds"] == 1.5
        assert result["tools"] == {"read": 2}
        assert result["calls"] == 2 and result["compactions"] == 1
