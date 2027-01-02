"""Local MCP worker. One JSON request on stdin, one result on stdout."""
import base64
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import sqlite3
import sys
import tempfile
from contextlib import closing
from io import BytesIO
from urllib.parse import quote

from find_source import INDEX, ROOT, find_source


SRC = str(Path(__file__).resolve().parents[1] / "src")
if SRC not in sys.path:
    sys.path.insert(0, SRC)

from modu_math.avatar import load_illustration_manifest
from modu_math.pipeline.author_contracts import ContractFailure, catalog, evaluate, prepare_slots, summarize
from modu_math.pipeline import mathmd as mathmd_codec


def setup(root):
    import django
    from django.conf import settings

    if not settings.configured:
        os.environ.update(MODU_LOCAL_OFFLINE="1", STORAGE_BACKEND="local",
                          DJANGO_SETTINGS_MODULE="modu_math_web.settings",
                          MODU_PROBLEMS_ROOT=str(root), DATABASE_URL="sqlite:///:memory:")
        for key in ("PROBLEM_BANK_DATABASE_URL", "REVIEW_DATABASE_URL",
                    "MODU_STUDIO_POSTGRES_URL", "MODU_PROBLEM_BANK_DB"):
            os.environ.pop(key, None)
        django.setup()
    if Path(settings.PROBLEMS_ROOT).resolve() != root.resolve():
        raise ValueError("Offline editor root mismatch")


def check(artifacts, submitted):
    from modu_math_web.learning.models import answer_matches
    from modu_math_web.problem_bank.editor_core import verify_compiled_artifacts
    from modu_math_web.problem_bank.scoring import score_artifacts

    verify_compiled_artifacts(artifacts, require_answer_sync=True)
    answer = artifacts["solvable"]["answer"]
    if (submitted is None or submitted in ("", [], {}) or
            not answer_matches(answer, submitted) or answer_matches(answer, "__invalid_answer__")):
        raise ValueError("Check answer.value, answer_key and test_answer")
    score = score_artifacts(artifacts)
    if not score["passed"] or score["metrics"]["out_of_bounds_count"]:
        raise ValueError(json.dumps(score["deductions"][:4], ensure_ascii=False))
    return {"auto_score": score["auto_score"], "deductions": score["deductions"][:4],
            "grading_checked": True, "visual_review_required": True}


def select_unwritten(root, filters):
    """Choose a stable list once. Folder labels are hints, not the actual question."""
    fields = ("grade", "semester", "unit", "problem_type")
    where = [f"{key} = ?" for key in fields if key in filters]
    if not where:
        raise ValueError("Specify grade, semester, unit or problem_type")
    limit = filters.get("limit", 100)
    if not 1 <= limit <= 100:
        raise ValueError("limit must be 1..100")
    sql = "SELECT problem_id, source_path FROM sources WHERE " + " AND ".join(where)
    ids = []
    with closing(sqlite3.connect((root / INDEX).as_uri() + "?mode=ro", uri=True)) as db:
        for pid, source in db.execute(sql + " ORDER BY problem_id", [filters[k] for k in fields if k in filters]):
            if (root / source).with_suffix(".dsl.py").exists():
                continue
            if _draft_folders(root / "drafts/offline" / pid):
                continue
            ids.append(pid)
            if len(ids) == limit:
                break
    return ids


def batch(args, root):
    """Persist one queue step per call, keeping only one PNG in each response."""
    import time

    step_t0 = time.perf_counter()
    now = time.time()
    name, op = args["batch_id"], args["operation"]
    if not re.fullmatch(r"[\w-]{1,64}", name):
        raise ValueError("Invalid batch_id")
    path = root / ".modu-cache/offline-batches.sqlite3"
    with closing(sqlite3.connect(path, timeout=8)) as db, db:
        db.row_factory = sqlite3.Row
        db.execute("""CREATE TABLE IF NOT EXISTS jobs (
            batch TEXT, pid TEXT, pos INTEGER, state TEXT DEFAULT 'pending',
            attempts INTEGER DEFAULT 0, result TEXT, PRIMARY KEY(batch,pid))""")
        db.execute("""CREATE TABLE IF NOT EXISTS batch_meta (
            batch TEXT PRIMARY KEY, started_at REAL, last_step_at REAL)""")
        db.execute("BEGIN IMMEDIATE")
        rows = db.execute("SELECT * FROM jobs WHERE batch=? ORDER BY pos", (name,)).fetchall()
        meta = db.execute("SELECT started_at, last_step_at FROM batch_meta WHERE batch=?", (name,)).fetchone()
        if op == "start":
            if rows:
                raise ValueError("Batch already exists. Use next or report to resume")
            if ("problem_ids" in args) == ("filters" in args):
                raise ValueError("Specify either problem_ids or filters")
            ids = args["problem_ids"] if "problem_ids" in args else select_unwritten(root, args["filters"])
            if not 1 <= len(ids) <= 100 or len(set(ids)) != len(ids):
                raise ValueError("Expected 1..100 distinct IDs. Check source filters")
            if any(not re.fullmatch(r"[\w-]{1,120}", pid) for pid in ids):
                raise ValueError("Invalid PNG stem")
            db.executemany("INSERT INTO jobs(batch,pid,pos) VALUES (?,?,?)",
                           [(name, pid, pos) for pos, pid in enumerate(ids)])
            db.execute("INSERT OR REPLACE INTO batch_meta(batch,started_at,last_step_at) VALUES (?,?,?)",
                       (name, now, now))
            meta = {"started_at": now, "last_step_at": now}
        elif not rows:
            raise ValueError("Unknown batch_id")
        elif op == "retry":
            db.execute("UPDATE jobs SET state='pending',result=NULL WHERE batch=? AND state='failed'", (name,))
        elif op not in ("next", "submit", "skip", "report"):
            raise ValueError("Unknown operation")

        response = {"batch_id": name}
        pending = db.execute("SELECT pid, attempts FROM jobs WHERE batch=? AND state='pending' ORDER BY pos",
                             (name,)).fetchall()
        if op in ("submit", "skip"):
            if not pending or pending[0]["pid"] != args["problem_id"]:
                raise ValueError("Stale submission. Use next for current ID")
            current_job = pending.pop(0)
            pid = current_job["pid"]
            pending_attempts = current_job["attempts"]
            if op == "skip":
                state, result = "failed", {"error": args["reason"][:300]}
            else:
                if ("spec" in args) == ("mathmd" in args) or "test_answer" not in args:
                    raise ValueError("submit requires exactly one of spec or mathmd, plus test_answer")
                try:
                    result = process("author", args, root)
                    state = "draft"
                except ContractFailure as exc:
                    state, result = "failed", {"error": str(exc)[:500], "contracts": exc.report}
                except Exception as exc:
                    state, result = "failed", {"error": str(exc)[:500]}
            # Transport the last preview once, outside the persisted job and next source.
            if preview_png := result.pop("preview_png", None):
                response["preview_png"] = preview_png
            mcp_ms = round((time.perf_counter() - step_t0) * 1000)
            prev_ts = meta["last_step_at"] if meta else now
            step_total_ms = max(mcp_ms, round((time.time() - prev_ts) * 1000))
            result["timing"] = {
                "mcp_ms": mcp_ms,
                "llm_ms": max(0, step_total_ms - mcp_ms),
                "step_total_ms": step_total_ms,
            }
            attempts_next = int(pending_attempts) + 1
            if state == "failed":
                hint = _failure_hint(result.get("error", ""), attempts_next)
                if hint:
                    result["hint"] = hint
            db.execute("UPDATE jobs SET state=?,result=?,attempts=attempts+1 WHERE batch=? AND pid=?",
                       (state, json.dumps(result), name, pid))
            db.execute("INSERT OR REPLACE INTO batch_meta(batch,started_at,last_step_at) VALUES (?,?,?)",
                       (name, meta["started_at"] if meta else now, time.time()))
            response["last"] = {"problem_id": pid, "state": state, **result}
        if op == "report":
            offset = args.get("offset", 0)
            all_items = [json.loads(r["result"] or "{}") for r in rows]
            timings = [it["timing"] for it in all_items if isinstance(it.get("timing"), dict)]
            started_at = meta["started_at"] if meta else now
            total_s = round(max(0.0, time.time() - started_at), 2)
            done_n = len(timings)
            response["timing_summary"] = {
                "total_s": total_s,
                "items_measured": done_n,
                "avg_s_per_item": round(total_s / done_n, 2) if done_n else 0.0,
                "avg_mcp_ms": round(sum(t["mcp_ms"] for t in timings) / done_n) if done_n else 0,
                "avg_llm_ms": round(sum(t["llm_ms"] for t in timings) / done_n) if done_n else 0,
            }
            response["items"] = [
                {"problem_id": r["pid"], "state": r["state"], "attempts": r["attempts"],
                 **json.loads(r["result"] or "{}")} for r in rows[offset:offset + 10]]
        elif args.get("include_next", True):
            for row in pending:
                pid = row["pid"]
                try:
                    nxt = process("context", {"problem_id": pid}, root)
                    if op in ("submit", "skip"):
                        # Avoid resending ~9 KB of static guides/contracts on every batch turn.
                        nxt.pop("authoring", None)
                        nxt.pop("contracts", None)
                    response.update(nxt)
                    break
                except (LookupError, OSError, ValueError) as exc:
                    db.execute("UPDATE jobs SET state='failed',result=? WHERE batch=? AND pid=?",
                               (json.dumps({"error": str(exc)[:300]}), name, pid))
        response["counts"] = dict(db.execute(
            "SELECT state,count(*) FROM jobs WHERE batch=? GROUP BY state", (name,)))
        return response


def process(action, args, root=ROOT):
    if action in {"author", "export_mathmd", "sync_mathmd", "review", "improve", "feedback"}:
        # Separate MCP clients can write concurrently. Serialize the choice of
        # destination and the swap, including the first write for a source ID.
        with closing(sqlite3.connect(root / ".modu-cache/offline-writer.sqlite3", timeout=15)) as lock:
            lock.execute("BEGIN IMMEDIATE")
            return _process(action, args, root)
    return _process(action, args, root)


def _draft_folders(base):
    flat = [base] if (base / "problem.dsl.py").is_file() else []
    legacy = sorted((p.parent for p in base.glob("*/problem.dsl.py")
                     if re.fullmatch("[0-9a-f]{16}", p.parent.name)),
                    key=lambda d: (-(d / "problem.dsl.py").stat().st_mtime_ns, d.name))
    return flat + legacy


def _snapshot(directory):
    if not directory.exists():
        return {}
    if not (directory / "author.json").is_file():
        raise ValueError("Cannot replace a folder without its offline author spec")
    files = {}
    for path in directory.iterdir():
        if path.is_symlink() or not path.is_file():
            raise ValueError(f"Unexpected draft entry: {path.name}")
        files[path.name] = path.stat().st_mtime_ns
    return files


def _draft_revision(directory):
    """Local optimistic concurrency token, independent of Studio approval revisions."""
    digest = hashlib.sha256()
    for entry in sorted(directory.iterdir()):
        if entry.is_symlink() or not entry.is_file():
            raise ValueError(f"Unexpected draft entry: {entry.name}")
        if entry.name != ".mathmd-revision":
            digest.update(entry.name.encode("utf-8") + b"\0")
            content = hashlib.sha256()
            with entry.open("rb") as stream:
                for chunk in iter(lambda: stream.read(65536), b""):
                    content.update(chunk)
            digest.update(content.digest())
    return digest.hexdigest()


def _mathmd_status(directory):
    state = directory / ".mathmd-revision"
    source = directory / "problem.mathmd"
    if not (source.exists() or state.exists()):
        return {}
    revision = _draft_revision(directory)
    stale = not source.exists() or not state.exists() or state.read_text("ascii") != revision
    return {"stale": True} if stale else {"stale": False, "draft_revision": revision}


AUTHORING = {
    "region_guide": {
        "version": 1,
        "question": "문제지문(prompt → slot.question)에는 조건과 지시를 한 번만 쓴다. 표·대화·그림의 내용을 중복하지 않는다.",
        "canvas": "캔버스에는 자료와 교구를 배치하고 눈금·치수·식 속 빈칸 위치를 보존한다. "
                  "점 찍기만 요구하면 별도 입력칸을 만들지 않는다. 점 찍기와 수 쓰기를 요구하면 둘 다 유지한다.",
        "response": "답지문은 학생에게 보이는 문구다. slot.answer_prompt 같은 표시 텍스트에 정답을 쓰지 않는다. "
                    "단위는 원문대로 한 번만 표시하고 입력용 빈칸은 슬롯 ID로 정답과 연결한다. 세 영역을 강제로 만들지 않는다. "
                    "세로셈·가로셈(vertical_arithmetic), 연속 연산 흐름도(math_flow: start+steps[{operator,target}]), 원형 분할 규칙 도식(number_bond: cards[{label,isExample,left,right,bottom}])은 최상위 panel_blocks만 넘기면 answer/blanks/review/show_canvas=false가 자동 구성된다.",
        "checks": ["prompt.stem_canvas_split.v1", "prompt.math_diagram.v1", "answer.canvas_blank_binding.v1"],
    },
    "mathmd": "단건 작성 전용. EXAMPLE을 문항 ID로 바꾼다. 넓이·분수 변환·단일/복수 선택·복수 입력 지원(v0.1) 및 Editor Contract First 표 형식(v0.2: voxel_3d·vertical_arithmetic·table·dialogue·multi_select·canvas_blank·short_answer) 지원. test_answer는 선택지 ID 또는 ID 목록, 빈칸별 ID와 값의 객체, 넓이는 숫자다. 수정 시 mathmd_status.draft_revision을 함께 보낸다.",
    "mathmd_example": mathmd_codec.example(),
    "mathmd_v02_example": (
        '---\nmathmd_version: "0.2"\nid: "EXAMPLE"\nbase_revision: null\nexpected_version: null\n'
        'mode: "author"\ntarget_api: "offline"\nanswer_mode: "short_answer"\ncanvas_mode: "hybrid"\n---\n\n'
        "## 1. 에디터 실행 분류\n| 항목 | 값 |\n| --- | --- |\n| mode | `author` |\n\n"
        "## 2. 문제 및 캔버스 구성\n> 여기에 원본 지문만 씁니다(표는 table, 캐릭터·말풍선은 dialogue 요소로 선언하고 말풍선 대사를 지문에 합치지 말 것).\n\n"
        "| 요소 ID | 에디터 종류 | 역할 | 핵심 속성 / 파라미터 | 편집·잠금 |\n| --- | --- | --- | --- | --- |\n"
        "| `slot.question` | `text_box` | 발문 | `x: 40, y: 20, width: 820, height: 80` | 이동 |\n"
        "| `slot.data_table` | `table` | 자료 표(표가 있을 때만) | `title: \"표 제목\", rows: [[\"항목\",\"A\",\"B\"],[\"값\",7,6]], x: 60, y: 165` | 이동 |\n"
        "| `slot.dialogue` | `dialogue` | 캐릭터·말풍선(인물·말풍선이 있을 때만; 이름 없으면 name 빈 문자열) | `speakers: [{\"name\": \"\", \"gender\": \"girl\", \"text\": \"말풍선 대사\"}]` | 이동 |\n\n"
        "## 3. 응답·채점 계약\n| 응답 ID | 입력 위치 | 앞/뒤 고정 텍스트 | 정답 | 허용 동치 |\n| --- | --- | --- | --- | --- |\n"
        "| `ans.1` | 문서 흐름 (`document`) | `( {{ans.1}} )` | `5` | `5` |\n\n"
        "## 4. 에디터 실행 명령\n| # | 명령 (`op`) | 대상 (`target`) | 변경 내용 (`value`) | 의도 |\n| ---: | --- | --- | --- | --- |\n"
        "| 1 | `verify` | `EXAMPLE` | `test_answer: \"5\"` | 채점 확인 |\n\n"
        "## 5. 검증 사례\n| 구분 | 제출 답안 | 기대 판정 | 검증 사유 |\n| --- | --- | --- | --- |\n"
        "| 정답 | `5` | `PASS` | 정답 |\n| 오답 반례 | `0` | `FAIL` | 오답 |"
    ),
    "mathmd_v02_cheatsheet": (
        "v0.2 answer_mode별 ## 3. 응답·채점 계약 형식: "
        "(1) short_answer: | 응답 ID | 입력 위치 | 앞/뒤 고정 텍스트 | 정답 | 허용 동치 | "
        "(2) multiple_choice / multi_select / ox_choice: | 보기 ID | 표시 라벨 | 정답 여부 | "
        "(예: | `choice.1` | `가` | 오답 |, | `choice.2` | `나` | 정답 |; test_answer는 보기 ID 또는 목록) "
        "(3) canvas_blank: | 슬롯 ID | 정답 | (## 2에 kind=`blank` 선언). "
        f"자주 쓰는 ## 2 요소: table(rows/title), dialogue(speakers), illustration(asset: {'|'.join(sorted(load_illustration_manifest().keys()))}), number_line, fraction, mixed_fraction, vertical_arithmetic, blank. "
        "short_answer 답란은 y=395 부근에 배치되므로 표·그림은 y<=360에 맞춰 겹침을 피한다."
    ),
    "mathmd_examples": {kind: mathmd_codec.example(kind) for kind in mathmd_codec.EXAMPLE_TYPES if kind != "square"},
    "usage": "원본을 직접 풀고 예시의 값과 보기 수를 원본에 맞춘다. prompt는 자동 표시된다. 단답형은 answer.value와 별도 test_answer를 쓴다.",
    "choice_example": {
        "spec": {
            "title": "분수 비교", "prompt": "더 큰 분수를 고르세요.", "problem_type": "multiple_choice",
            "layout_preset": "choice_grid_2x2",
            "cards": [{"label": "①", "fraction": {"num": 1, "den": 3}},
                      {"label": "②", "fraction": {"num": 2, "den": 3}}],
            "answer": {"value": "②", "choices": [
                {"id": "choice.1", "label": "①", "text": "1/3", "value": "①"},
                {"id": "choice.2", "label": "②", "text": "2/3", "value": "②"},
            ]},
        },
        "test_answer": "②",
    },
    "layout": (
        "카드는 text, fraction 또는 mixed_fraction(whole,num,den)을 쓴다. 복합식은 slots에 id,kind,x,y와 text 또는 분수 필드를 넣는다. "
        "입체도형은 kind='solid_3d'(shape: cuboid/cube/prism/pyramid/cylinder/cone/sphere, baseSides, basePolygon, vertexLabels, rotation, cameraAngles, lockCamera), "
        "전개도는 kind='net_2d'(baseSides, lateralWidths, topAttachIndex, bottomAttachIndex, netVertexLabels), "
        "선분 길이 점선 호는 kind='dimension_arc'(x1,y1,x2,y2,bulge,label|fraction,unit)을 우선 사용한다. "
        "마지막 분모까지 여백을 두고 out_of_bounds 시 행 간격과 auto_fit.padding_y(예: 60)를 조정한다."
    ),
}


def _failure_hint(error_text, attempts_next=1):
    msg = str(error_text or "")
    hints = []
    if "missing required section" in msg:
        hints.append("v0.2는 ## 1. 에디터 실행 분류 ~ ## 5. 검증 사례 5개 섹션이 모두 필요합니다.")
    if any(k in msg for k in ("single_choice", "answer_mode", "보기 ID", "표시 라벨", "정답 여부")):
        hints.append("v0.2 객관식/복수선택은 answer_mode: multiple_choice 또는 multi_select, ## 3 헤더를 | 보기 ID | 표시 라벨 | 정답 여부 | 로 작성하세요.")
    if any(k in msg for k in ("Check answer.value", "test_answer", "answer_key")):
        hints.append("test_answer는 ## 3의 정답(선택형은 보기 ID 또는 ID 목록)과 일치해야 합니다.")
    if any(k in msg for k in ("out_of_bounds", "slot_overlap")):
        hints.append("요소 겹침/범위 초과: table·dialogue 높이나 y 좌표를 줄여 답란(y=395)과 겹치지 않게 조정하세요.")
    if attempts_next >= 3:
        hints.append("Failed 3+ times on this problem. Use skip(reason=...) instead of retrying indefinitely.")
    return " ".join(hints)


def _preview(png, svg):
    from modu_math_web.editor.services.visual_comparison import compare_preview

    raster = BytesIO()
    comparison = compare_preview(png, svg, preview_png=raster)
    result = {"visual_comparison": comparison,
              "visual_review_required": True}
    src_size = comparison.get("source_size") or [0, 0]
    prv_size = comparison.get("preview_size") or [0, 0]
    if (
        isinstance(comparison.get("ink_difference"), (int, float))
        and comparison["ink_difference"] >= 0.85
        and len(src_size) >= 2 and src_size[1] >= 300
        and len(prv_size) >= 2 and prv_size[1] <= 260
    ):
        result["visual_warning"] = (
            "원본 대비 시각 차이가 큽니다(ink_difference>=0.85, 미리보기 높이<=260). "
            "원본의 캐릭터·말풍선(dialogue), 표(table), 도형이 누락되지 않았는지 preview와 대조하세요."
        )
    if 0 < raster.tell() <= 768 * 1024:
        result["preview_png"] = base64.b64encode(raster.getbuffer()).decode("ascii")
    return result


def _labels(root, pid):
    with closing(sqlite3.connect((root / INDEX).as_uri() + "?mode=ro", uri=True)) as db:
        db.row_factory = sqlite3.Row
        row = db.execute(
            "SELECT grade,semester,unit,problem_type FROM sources WHERE problem_id=?",
            (pid,),
        ).fetchone()
        if row is None:
            parent = re.sub(r"_\d+$", "", pid)
            if parent != pid:
                row = db.execute(
                    "SELECT grade,semester,unit,problem_type FROM sources WHERE problem_id=?",
                    (parent,),
                ).fetchone()
        return dict(row) if row is not None else {}


def _feedback(root, pid, labels, record=None):
    path = root / ".modu-cache/offline-feedback.sqlite3"
    if not record and not path.exists():
        return [], []
    scope = json.dumps(labels, sort_keys=True) if all(labels.values()) else None
    with closing(sqlite3.connect(path)) as db, db:
        db.row_factory = sqlite3.Row
        if record:
            db.execute("""CREATE TABLE IF NOT EXISTS feedback (
                pid TEXT, revision TEXT, category TEXT, feedback TEXT, guidance TEXT, scope TEXT,
                UNIQUE(pid,revision,category,feedback))""")
            db.execute("""INSERT INTO feedback VALUES (?,?,?,?,?,?)
                ON CONFLICT(pid,revision,category,feedback) DO UPDATE SET guidance=excluded.guidance,
                scope=excluded.scope""", (pid, record["draft_revision"], record["category"],
                                         record["feedback"], record.get("guidance"), scope))
        history = db.execute("""SELECT revision,category,feedback,guidance FROM feedback
                                WHERE pid=? ORDER BY rowid DESC LIMIT 10""", (pid,))
        tips = db.execute("""SELECT category,guidance,COUNT(DISTINCT pid) AS examples FROM feedback
                             WHERE scope=? AND pid<>? AND guidance IS NOT NULL
                             GROUP BY category,guidance ORDER BY examples DESC, MAX(rowid) DESC LIMIT 5""",
                          (scope, pid))
        return list(map(dict, history)), list(map(dict, tips))


def _inspect_saved(root, base):
    setup(root)
    from modu_math_web.editor.services.problems import read_problem_detail
    from modu_math_web.problem_bank.scoring import score_artifacts

    revision = _draft_revision(base)
    detail = read_problem_detail(base.relative_to(root).as_posix())
    if _draft_revision(base) != revision:
        raise ValueError("Draft changed during review. Review again.")
    checks = evaluate(detail, "ensures")
    quality = None
    if all(detail.get(key) for key in ("renderer", "layout", "semantic", "solvable")):
        quality = score_artifacts(detail)
    return checks, quality, detail.get("svg")


def _audit_related(root, pid, offset):
    labels = _labels(root, pid)
    if not all(labels.values()):
        raise ValueError("Missing classification for related draft audit")
    with closing(sqlite3.connect((root / INDEX).as_uri() + "?mode=ro", uri=True)) as db:
        rows = db.execute("""SELECT problem_id FROM sources WHERE grade=:grade AND semester=:semester
            AND unit=:unit AND problem_type=:problem_type AND problem_id<>:pid ORDER BY problem_id""",
                          {**labels, "pid": pid})
        ids = {row[0] for row in rows}
    drafts = root / "drafts/offline"
    folders = sorted((p for p in drafts.iterdir() if p.name in ids and (p / "author.json").is_file()),
                     key=lambda p: p.name) if drafts.exists() else []
    items = []
    for folder in folders[offset:offset + 10]:
        try:
            if folder.resolve() != folder or _draft_folders(folder) != [folder]:
                raise ValueError("Invalid or ambiguous draft")
            checks, quality, _ = _inspect_saved(root, folder)
            items.append({"problem_id": folder.name, "status": checks["status"],
                          "issues": [c for c in checks["checks"] if c["status"] != "PASS"],
                          "quality": quality})
        except Exception as exc:
            items.append({"problem_id": folder.name, "status": "ERROR", "error": str(exc)[:300]})
    return {"folder_labels": labels, "total": len(folders), "items": items,
            "next_offset": offset + 10 if offset + 10 < len(folders) else None,
            "visual_review_required": True}


def _find_source_or_parent(pid: str, root: Path, *, allow_sqlite_fallback: bool = False) -> dict[str, str]:
    try:
        return find_source(pid, root)
    except LookupError:
        parent = re.sub(r"_\d+$", "", pid)
        if parent != pid:
            try:
                found = find_source(parent, root)
                return {**found, "id": pid}
            except LookupError:
                pass
        if allow_sqlite_fallback:
            db_path = _resolve_master_sqlite_path(root)
            if db_path.is_file():
                with closing(sqlite3.connect(f"{db_path.as_uri()}?mode=ro", uri=True, timeout=1)) as db:
                    row = db.execute(
                        "SELECT source_path FROM problems WHERE language=? AND problem_id=?",
                        ("ko", pid),
                    ).fetchone()
                if row and row[0]:
                    rel = str(row[0]).removeprefix("examples/problems/")
                    return {"id": pid, "source": rel}
        raise


def _process(action, args, root):
    if action == "batch":
        return batch(args, root)
    if action == "status":
        with closing(sqlite3.connect((root / INDEX).as_uri() + "?mode=ro", uri=True)) as db:
            count = db.execute("SELECT count(*) FROM sources").fetchone()[0]
        return {"mode": "offline", "indexed": count, "storage": "local"}

    pid = args["problem_id"]
    if not re.fullmatch(r"[\w-]{1,120}", pid):
        raise ValueError("Expected a single PNG stem")
    source = _find_source_or_parent(
        pid, root, allow_sqlite_fallback=action in {"review", "feedback", "improve", "validate"}
    )
    png = root / source["source"]
    drafts_root = root / "drafts/offline"
    base = drafts_root / pid
    if base.resolve() != base or not base.is_relative_to(root):
        raise ValueError("Invalid draft root")
    if action == "audit":
        return _audit_related(root, pid, args.get("offset", 0))
    improving = action == "improve"
    hydrated_from_sqlite = False
    if action in {"review", "feedback", "improve", "validate"}:
        if not (base / "problem.dsl.py").is_file() or (
            action in {"review", "feedback", "improve"} and not (base / "author.json").is_file()
        ):
            hydrated_from_sqlite = _hydrate_draft_from_master_sqlite(root, pid, base)
    if action in {"review", "feedback", "improve"}:
        if _draft_folders(base) != [base] or not (base / "author.json").is_file():
            raise ValueError("Expected one current offline draft with author.json")
        current = _draft_revision(base)
        if action != "review" and args.get("draft_revision") != current:
            raise ValueError("Draft revision conflict. Review again.")
        labels = _labels(root, pid)
        if action == "feedback":
            history, _ = _feedback(root, pid, labels, args)
            return {"problem_id": pid, "feedback": history,
                    "shared_locally": bool(args.get("guidance") and all(labels.values()))}
        previous_spec = json.loads((base / "author.json").read_text("utf8"))
        status = _mathmd_status(base)
        if action == "review":
            # Review already has the existing draft spec; omit static ~13 KB authoring guides/contracts.
            history, guidance = _feedback(root, pid, labels)
            context = {
                **source,
                "folder_labels": labels,
                "review_guidance": guidance,
                "mathmd_status": status,
                "existing_dsl": png.with_suffix(".dsl.py").is_file(),
                "drafts": [p.name for p in _draft_folders(base)[:1]],
            }
            if png.is_file():
                if png.stat().st_size > 8 * 1024 * 1024:
                    raise ValueError("PNG exceeds 8 MiB")
                context["image"] = base64.b64encode(png.read_bytes()).decode("ascii")
            editor_id = base.relative_to(root).as_posix()
            checks, quality, svg = _inspect_saved(root, base)
            context.update(_preview(png, svg), diagnostics=checks, quality=quality)
            if _draft_revision(base) != current:
                raise ValueError("Draft changed during review. Review again.")
            context.update(spec=previous_spec, draft_revision=current, feedback=history,
                           url="http://127.0.0.1:8000/editor-konva/?problem=" + quote(editor_id, safe=""))
            if status and not status["stale"]:
                context["mathmd"] = (base / "problem.mathmd").read_bytes().decode()
            if hydrated_from_sqlite:
                _prune_draft_folder_to_svg_only(base)
            return context
        if status:
            if status["stale"] or "changes" in args or not args.get("mathmd"):
                raise ValueError("Existing MathMD requires a fresh baseline and full MathMD replacement")
        else:
            changes = args.get("changes")
            if not changes or "mathmd" in args or "mathmd" in changes:
                raise ValueError("Supply changed spec fields only")
            args = {**args, "spec": {**previous_spec, **changes}}
        action = "author"
    if action == "context":
        labels = _labels(root, pid)
        image_b64 = None
        if png.is_file():
            if png.stat().st_size > 8 * 1024 * 1024:
                raise ValueError("PNG exceeds 8 MiB")
            image_b64 = base64.b64encode(png.read_bytes()).decode("ascii")
        out = {**source, "folder_labels": labels, "authoring": AUTHORING,
                "review_guidance": _feedback(root, pid, labels)[1],
                "mathmd_status": _mathmd_status(base),
                "contracts": catalog(),
                "existing_dsl": png.with_suffix(".dsl.py").is_file(),
                "drafts": [p.name for p in _draft_folders(base)[:1]]}
        if image_b64 is not None:
            out["image"] = image_b64
        return out

    if action == "export_mathmd":
        status = _mathmd_status(base)
        if not status or status["stale"]:
            raise ValueError("MathMD missing or stale. Review local changes before export.")
        text = (base / "problem.mathmd").read_bytes().decode()
        if args.get("reconstruct"):
            artifacts = {}
            for key in ("semantic", "layout", "solvable"):
                paths = list(base.glob(f"problem.{key}*.json"))
                if len(paths) != 1:
                    raise ValueError(f"Expected one {key} artifact")
                artifacts[key] = json.loads(paths[0].read_text("utf8"))
            text = mathmd_codec.from_artifacts(text, pid, artifacts, revision=mathmd_codec.base_revision(text))
        if status != _mathmd_status(base):
            raise ValueError("Draft changed during export")
        return {**status, "problem_id": pid, "mathmd": text}

    setup(root)
    from modu_math.dsl.exporter import export_layout_to_dsl_source
    from modu_math_web.editor.services.build import compile_problem_artifacts, _parse_solvable_schema_tag
    from modu_math_web.editor.services.problems import ARTIFACT_FILES, ProblemPaths, read_problem_detail
    from modu_math_web.problem_bank.editor_core import author_inputs, compile_author_spec

    version = None
    mathmd = None
    approval = None
    revision = None
    if action == "sync_mathmd":
        from modu_math_web.learning.models import answer_matches
        from modu_math_web.problem_bank.mathmd_sync import Approval

        status = _mathmd_status(base)
        if status.get("stale") or (base.exists() and not status):
            raise ValueError("Local draft stale or missing MathMD baseline. Review local changes.")
        studio_id = Path(source["source"]).with_suffix(".dsl.py").as_posix()
        approval = Approval(studio_id, pid, args, status)
        previous_text = (base / "problem.mathmd").read_bytes().decode() if status else None
        candidate = approval.prepare(previous_text, args["test_answer"], answer_matches=answer_matches)
        if candidate is None:
            approval.result.update(_preview(png, approval.artifacts.get("svg")))
            approval.recheck()
            return approval.result
        revision = approval.revision
        args = {"problem_id": pid, "mathmd": candidate, "test_answer": args["test_answer"],
                "draft_revision": status.get("draft_revision")}
        action = "author"
    if action == "author":
        if ("spec" in args) == ("mathmd" in args):
            raise ValueError("Supply exactly one of spec or mathmd")
        if "mathmd" in args:
            mathmd = args["mathmd"]
            spec = mathmd_codec.to_spec(mathmd, pid, revision=revision)
        else:
            if "draft_revision" in args and not improving:
                raise ValueError("draft_revision requires mathmd")
            spec = dict(args["spec"])
            if isinstance(spec.get("mathmd"), str) and spec["mathmd"].strip():
                mathmd = spec.pop("mathmd")
                spec = mathmd_codec.to_spec(mathmd, pid, revision=revision)
            else:
                spec = _normalize_panel_blocks_spec(spec)
        drafts = _draft_folders(base)
        if len(drafts) > 1:
            raise ValueError("Multiple legacy drafts found. Move older copies outside the upload folder first.")
        existing_draft = drafts[0] if drafts else None
        target = base
    elif action == "validate":
        version = args.get("version")
        if version:
            if not re.fullmatch("[0-9a-f]{16}", version):
                raise ValueError("Invalid draft version")
            target = base / version
        else:
            target = base
            if not (target / "problem.dsl.py").is_file():
                drafts = _draft_folders(base)
                if len(drafts) == 1 and drafts[0] != base:
                    target = drafts[0]
                    version = target.name
    else:
        raise ValueError("Unknown action")
    if target.resolve() != target:
        raise ValueError("Invalid draft path")
    editor_id = target.relative_to(root).as_posix()
    url = "http://127.0.0.1:8000/editor-konva/?problem=" + quote(editor_id, safe="")
    submitted = args["test_answer"]
    created = False
    input_report = {}

    def reopen(before_save=None):
        preflight = input_report
        if before_save is None:
            if (target / "author.json").is_file():
                inputs = json.loads((target / "author.json").read_text(encoding="utf-8"))
                _, preflight = prepare_slots(author_inputs(inputs)[2])
            else:
                preflight = evaluate({}, "requires")
        detail = read_problem_detail(editor_id)
        artifacts = {k: detail[k] for k in ARTIFACT_FILES}
        if mathmd is not None:
            if (target / "problem.mathmd").read_bytes() != mathmd.encode():
                raise ValueError("MathMD changed during save")
            mathmd_codec.from_artifacts(mathmd, pid, artifacts, revision=revision)
            if approval:
                approval.verify(artifacts)
        post = evaluate(artifacts, "ensures", enforce=True)
        checks = preflight["checks"] + post["checks"]
        if before_save is not None:
            saved = evaluate({**artifacts, "before": before_save}, "invariants", enforce=True)
            checks.extend(saved["checks"])
        result = check(artifacts, submitted)
        pres = (artifacts.get("solvable") or {}).get("answer", {}).get("presentation") or {}
        if pres.get("show_canvas") is False:
            result.update(
                visual_review_required=False,
                visual_comparison={"status": "SKIPPED", "message": "Canvas hidden (panel_blocks mode)"},
            )
        else:
            result.update(_preview(png, artifacts.get("svg")))
        result["contracts"] = {**summarize(checks), "repairs": preflight.get("repairs", [])}
        preview = f"examples/problems/{editor_id}/problem.svg" if detail["svg"] else None
        out = {**result, "editor_id": editor_id, "url": url,
               "created": created, "preview": preview}
        if version:
            out["version"] = version
        if status := _mathmd_status(target):
            out["mathmd_status"] = status
            if mathmd is not None and status["stale"]:
                raise ValueError("MathMD stale after reopen")
        if approval:
            approval.recheck()
            out.update(approved_revision=int(revision), applied=True, state="synced")
        return out

    if action == "author":
        source_draft = existing_draft if existing_draft is not None else target
        before = _snapshot(source_draft)
        same_source = True
        if mathmd is not None:
            status = _mathmd_status(source_draft)
            if approval and status != approval.status:
                raise ValueError("Local MathMD changed during sync")
            if before and (not status or status["stale"] or source_draft != target):
                raise ValueError("Existing draft missing MathMD baseline or stale. Review before replacing.")
            original = (target / "problem.mathmd").read_bytes() if before else None
            if original and not approval and mathmd_codec.base_revision(original.decode()) is not None:
                raise ValueError("Use sync_mathmd for an approved baseline")
            same_source = original == mathmd.encode()
            check_revision = (before and not same_source) or "draft_revision" in args
            if check_revision and args.get("draft_revision") != status.get("draft_revision"):
                raise ValueError("MathMD draft_revision conflict. Reload current draft.")
        if improving and same_source and previous_spec == spec:
            raise ValueError("No changes to preview")
        if not improving and not approval and same_source and before and source_draft == target and json.loads((target / "author.json").read_text(encoding="utf-8")) == spec:
            try:
                return reopen()
            except ContractFailure:
                pass
        if not spec.get("prompt") or not spec.get("answer"):
            raise ValueError("spec.prompt and spec.answer are required")
        bundle = compile_author_spec(pid, spec, input_report=input_report)
        dsl = export_layout_to_dsl_source(bundle["layout"], semantic=bundle["semantic"])
        dsl += f"\nSEMANTIC_OVERRIDE = {bundle['semantic']!r}\nSOLVABLE = {bundle['solvable']!r}\n"
        staging_root = root / ".modu-cache" if approval and not approval.apply else drafts_root
        staging_root.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(dir=staging_root, prefix=".staging-") as tmp:
            stage = Path(tmp) / "draft"
            stage.mkdir()
            # Retain editor adjustments and local assets, but rebuild every generated file.
            generated = {"author.json", "problem.dsl.py"}
            generated.update("problem" + suffix for suffix in ARTIFACT_FILES.values())
            for name in before:
                if name in generated:
                    continue
                if re.fullmatch(r"problem\.solvable\.v[0-9.]+\.json", name):
                    continue
                shutil.copy2(source_draft / name, stage / name)
            if not (stage / "input.png").exists() and png.is_file():
                shutil.copy2(png, stage / "input.png")
            paths = ProblemPaths(editor_id, "", root, stage, stage / "problem.dsl.py", "problem")
            paths.dsl_path.write_text(dsl, encoding="utf-8")
            built = compile_problem_artifacts(paths)
            evaluate(built, "ensures", enforce=True)
            assessment = check(built, submitted)
            for key in ARTIFACT_FILES:
                content = built[key] if key == "svg" else json.dumps(built[key], ensure_ascii=False, allow_nan=False)
                output = paths.artifact_path(key)
                if key == "solvable":
                    tag = _parse_solvable_schema_tag(built[key])
                    output = stage / f"problem.solvable.{tag}.json"
                output.write_text(content, encoding="utf-8")
            (stage / "author.json").write_text(json.dumps(spec, ensure_ascii=False), encoding="utf-8")
            if mathmd is not None:
                mathmd_codec.from_artifacts(mathmd, pid, built, revision=revision)
                (stage / "problem.mathmd").write_bytes(mathmd.encode())
                state = stage / ".mathmd-revision"
                state.write_text(_draft_revision(stage), encoding="ascii")
            if _snapshot(source_draft) != before:
                raise ValueError("Draft changed during compilation. Retry with the current draft.")
            if approval:
                approval.verify(built)
                if _mathmd_status(target) != approval.status:
                    raise ValueError("Local draft changed during sync")
                approval.recheck()
                if not approval.apply:
                    return {**approval.result, "grading_checked": True, **_preview(png, built["svg"])}
                if same_source:
                    return {**reopen(), "applied": False}
            if improving:
                if _draft_revision(target) != current:
                    raise ValueError("Draft revision conflict. Review again.")
                fields = sorted(k for k in previous_spec.keys() | spec.keys()
                                if k not in spec or k not in previous_spec or spec[k] != previous_spec[k])
                png_digest = hashlib.sha256(png.read_bytes()).hexdigest() if png.is_file() else "no-source-png"
                payload = [pid, current, spec, mathmd, submitted, {k: built[k] for k in ARTIFACT_FILES},
                           png_digest]
                token = hashlib.sha256(json.dumps(payload, sort_keys=True).encode()).hexdigest()
                if not args.get("apply"):
                    pres = (spec.get("answer") or {}).get("presentation") or {}
                    if pres.get("show_canvas") is False:
                        preview = {
                            "visual_review_required": False,
                            "visual_comparison": {"status": "SKIPPED", "message": "Canvas hidden (panel_blocks mode)"},
                        }
                    else:
                        preview = _preview(png, built["svg"])
                        if not preview.get("preview_png") and len(built["svg"]) <= 100_000:
                            preview["preview_svg"] = built["svg"]
                    return {**assessment, **preview, "changed_fields": fields,
                            "review_token": token, "applied": False, "draft_revision": current,
                            "repairs": input_report.get("repairs", [])}
                if token != args.get("review_token"):
                    raise ValueError("Review token conflict. Preview again.")
            previous = drafts_root / f".replacing-{pid}"
            if previous.exists():
                raise ValueError("Interrupted save. Check .replacing before continuing.")
            had_target = target.exists()
            if had_target:
                target.rename(previous)
            installed = False
            try:
                stage.rename(target)
                installed = True
                created = not before
                saved = reopen(built)
                if improving:
                    saved.update(applied=True, changed_fields=fields, draft_revision=_draft_revision(target))
            except BaseException:
                if installed:
                    target.rename(stage)
                if had_target:
                    previous.rename(target)
                raise
            if had_target:
                previous.rename(Path(tmp) / "retired")
            try:
                sync_result = _sync_draft_to_master_sqlite(
                    root, pid, built, dsl, spec=spec, improving=improving
                )
                if sync_result.get("reason") != "master_db_not_found":
                    saved["sqlite_sync"] = sync_result
                if sync_result.get("synced") and mathmd is None:
                    _prune_draft_folder_to_svg_only(target)
                    saved["sqlite_sync"]["disk_kept"] = ["problem.svg"]
            except Exception as sync_exc:
                saved["sqlite_sync"] = {"synced": False, "error": str(sync_exc)}
            return saved

    if not (target / "problem.dsl.py").is_file():
        raise ValueError("Draft not found")
    return reopen()


def _resolve_master_sqlite_path(root: Path) -> Path:
    env_db = os.environ.get("MODU_PROBLEM_BANK_DB", "").strip()
    return Path(env_db) if env_db else (root.parent.parent / "data" / "problem-bank" / "master.sqlite")


def _prune_draft_folder_to_svg_only(target: Path) -> None:
    """Keep only problem.svg on disk after full persistence in master.sqlite."""
    if not target.is_dir():
        return
    for entry in list(target.iterdir()):
        if entry.name == "problem.svg":
            continue
        if entry.is_dir():
            shutil.rmtree(entry, ignore_errors=True)
        else:
            try:
                entry.unlink()
            except OSError:
                pass


def _normalize_panel_blocks_spec(spec: dict) -> dict:
    """Expand compact top-level `panel_blocks` shorthand into full answer/presentation/review fields."""
    if not isinstance(spec, dict):
        return spec
    spec = dict(spec)
    top_blocks = spec.pop("panel_blocks", None)
    answer = dict(spec.get("answer") or {}) if isinstance(spec.get("answer"), dict) else {}
    pres = dict(answer.get("presentation") or {}) if isinstance(answer.get("presentation"), dict) else {}
    blocks = top_blocks if isinstance(top_blocks, list) else pres.get("panel_blocks")
    if not isinstance(blocks, list) or not blocks:
        return spec

    has_choices = isinstance(answer.get("choices"), list) and len(answer.get("choices") or []) > 0
    pres.setdefault("mode", "choice" if has_choices else "panel_input")
    if "show_canvas" not in pres:
        pres["show_canvas"] = False
    pres.setdefault("editor_managed", True)
    pres["panel_blocks"] = blocks
    if top_blocks is not None and "slots" not in spec:
        spec["slots"] = []

    claimed_slots: list[tuple[int, str, str, str]] = []
    def _collect_node(b_idx: int, slot: object, fallback_key: str) -> None:
        if not isinstance(slot, dict) or "fieldIndex" not in slot or "answer" not in slot:
            return
        f_idx = int(slot["fieldIndex"])
        key = str(slot.get("key") or fallback_key)
        val = str(slot["answer"])
        bid = f"b{b_idx}_{key.replace(':', '_')}"
        claimed_slots.append((f_idx, bid, key, val))

    for b_idx, blk in enumerate(blocks):
        if not isinstance(blk, dict):
            continue
        b_type = blk.get("type")
        if b_type == "vertical_arithmetic":
            for s_idx, slot in enumerate(blk.get("blankSlots") or []):
                _collect_node(b_idx, slot, f"f{s_idx}")
            for r_idx, row in enumerate(blk.get("partialRows") or []):
                _collect_node(b_idx, row, f"partial_{r_idx}")
            _collect_node(b_idx, blk.get("totalBlank"), "total")
        elif b_type == "math_flow":
            _collect_node(b_idx, blk.get("start"), "start")
            for s_idx, step in enumerate(blk.get("steps") or []):
                if isinstance(step, dict):
                    _collect_node(b_idx, step.get("target"), f"step{s_idx + 1}")
        elif b_type == "number_bond":
            for c_idx, card in enumerate(blk.get("cards") or []):
                if isinstance(card, dict):
                    for area in ("left", "right", "bottom"):
                        _collect_node(b_idx, card.get(area), f"c{c_idx}_{area}")

    if claimed_slots:
        claimed_slots.sort(key=lambda item: item[0])
        values = [item[3] for item in claimed_slots]
        if top_blocks is not None or not answer.get("blanks"):
            answer["blanks"] = [{"id": bid, "expected": val} for _, bid, _, val in claimed_slots]
            answer["answer_key"] = [{"id": bid, "value": val} for _, bid, _, val in claimed_slots]
            answer["value"] = values
            answer["values"] = values
            answer.setdefault("unit", "")
        if "review" not in pres:
            pres["review"] = {
                "mode": pres["mode"],
                "show_canvas": pres["show_canvas"],
                "status": "verified",
                "note": "",
                "choices": [],
                "answers": [
                    {"ref": bid, "label": key, "value": val, "unit": ""}
                    for _, bid, key, val in claimed_slots
                ],
                "panel_blocks": blocks,
            }
    elif "review" not in pres:
        if has_choices:
            target_val = str(answer.get("value") or "")
            review_choices = [
                {
                    "id": str(c.get("id") or f"choice.{i + 1}"),
                    "label": str(c.get("label") or str(i + 1)),
                    "text": str(c.get("text") or c.get("value") or ""),
                    "correct": str(c.get("value") or c.get("text") or c.get("id") or "") == target_val
                    or str(c.get("id") or "") == target_val,
                    "sourceRefs": [],
                }
                for i, c in enumerate(answer.get("choices") or [])
                if isinstance(c, dict)
            ]
            pres["review"] = {
                "mode": "choice",
                "show_canvas": pres["show_canvas"],
                "status": "verified",
                "note": "",
                "choices": review_choices,
                "answers": [],
                "panel_blocks": blocks,
            }
        elif answer.get("value") not in (None, "", []):
            val_str = str(answer["value"])
            pres["review"] = {
                "mode": pres["mode"],
                "show_canvas": pres["show_canvas"],
                "status": "verified",
                "note": "",
                "choices": [],
                "answers": [{"ref": "answer", "label": "", "value": val_str, "unit": str(answer.get("unit") or "")}],
                "panel_blocks": blocks,
            }

    answer["presentation"] = pres
    spec["answer"] = answer
    return spec


def _hydrate_draft_from_master_sqlite(root: Path, pid: str, base: Path) -> bool:
    """Materialize a working copy from master.sqlite so review/improve works even when disk keeps only problem.svg."""
    db_path = _resolve_master_sqlite_path(root)
    if not db_path.is_file():
        return False

    from modu_math_web.editor.services.build import _parse_solvable_schema_tag
    from modu_math_web.problem_bank.repository import Repository

    repo = Repository(db_path)
    with repo.connection() as db:
        row = db.execute(
            "SELECT editor_id, source_path FROM problems WHERE language=? AND problem_id=?",
            ("ko", pid),
        ).fetchone()
    if row is None:
        return False

    editor_id = str(row["editor_id"])
    detail = repo.get(editor_id)
    artifacts = detail.get("artifacts") or {}
    if not isinstance(artifacts, dict) or "renderer" not in artifacts:
        return False

    raw_sources = repo.sources(editor_id)
    source_map = (
        raw_sources
        if isinstance(raw_sources, dict)
        else {str(item["path"]): item for item in raw_sources if isinstance(item, dict) and "path" in item}
    )
    dsl_path_key = str(row["source_path"] or f"examples/problems/drafts/offline/{pid}/problem.dsl.py")
    dsl_entry = source_map.get(dsl_path_key) or next(
        (v for k, v in source_map.items() if k.endswith(".dsl.py")),
        None,
    )
    author_key = f"examples/problems/drafts/offline/{pid}/author.json"
    author_entry = source_map.get(author_key)

    base.mkdir(parents=True, exist_ok=True)
    if dsl_entry and isinstance(dsl_entry.get("bytes"), (bytes, bytearray)):
        (base / "problem.dsl.py").write_bytes(bytes(dsl_entry["bytes"]))
    elif not (base / "problem.dsl.py").exists():
        (base / "problem.dsl.py").write_text("# hydrated from master.sqlite\n", encoding="utf-8")

    for key in ("semantic", "layout", "renderer", "solvable"):
        payload = artifacts.get(key)
        if payload is None:
            continue
        if key == "solvable":
            tag = _parse_solvable_schema_tag(payload)
            out_path = base / f"problem.solvable.{tag}.json"
        else:
            out_path = base / f"problem.{key}.json"
        out_path.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")

    if author_entry and isinstance(author_entry.get("bytes"), (bytes, bytearray)):
        (base / "author.json").write_bytes(bytes(author_entry["bytes"]))
    elif not (base / "author.json").exists():
        solv = artifacts.get("solvable") or {}
        sem = artifacts.get("semantic") or {}
        inferred_spec = {
            "title": str(solv.get("title") or sem.get("title") or pid),
            "prompt": str(solv.get("prompt") or sem.get("prompt") or ""),
            "answer": solv.get("answer") or sem.get("answer") or {"value": ""},
        }
        (base / "author.json").write_text(json.dumps(inferred_spec, ensure_ascii=False), encoding="utf-8")

    return True


def _sync_draft_to_master_sqlite(
    root: Path,
    pid: str,
    built: dict,
    dsl: str,
    *,
    spec: dict | None = None,
    improving: bool = False,
) -> dict:
    """Sync validated offline MCP draft into the unified master.sqlite authoring DB."""
    db_path = _resolve_master_sqlite_path(root)
    if not db_path.is_file():
        return {"synced": False, "reason": "master_db_not_found"}

    from modu_math_web.problem_bank.repository import Repository, digest as pb_digest

    repo = Repository(db_path)
    artifacts = {
        "semantic": built["semantic"],
        "layout": built["layout"],
        "renderer": built["renderer"],
        "solvable": built["solvable"],
    }
    title = str(
        artifacts["solvable"].get("title")
        or artifacts["renderer"].get("title")
        or artifacts["semantic"].get("title")
        or pid
    )
    ptype = str(
        artifacts["solvable"].get("problem_type")
        or artifacts["semantic"].get("problem_type")
        or "short_answer"
    )
    source_path = f"examples/problems/drafts/offline/{pid}/problem.dsl.py"
    author_path = f"examples/problems/drafts/offline/{pid}/author.json"
    editor_id = f"ko:{pid}"

    with repo.connection() as db:
        row = db.execute(
            "SELECT editor_id FROM problems WHERE language=? AND problem_id=?",
            ("ko", pid),
        ).fetchone()

    def _store_author_spec(target_editor_id: str) -> None:
        if spec is None:
            return
        spec_bytes = json.dumps(spec, ensure_ascii=False).encode("utf-8")
        with repo.connection(write=True) as db:
            db.execute(
                "INSERT OR REPLACE INTO source_files (path, digest, encoding, bytes) VALUES (?,?,?,?)",
                (author_path, pb_digest(spec_bytes), "utf-8", spec_bytes),
            )
            db.execute(
                "INSERT OR IGNORE INTO problem_files (editor_id, path) VALUES (?,?)",
                (target_editor_id, author_path),
            )

    if row is None:
        created_row = repo.create_problem(
            editor_id=editor_id,
            problem_id=pid,
            language="ko",
            source_path=source_path,
            title=title,
            problem_type=ptype,
            artifacts=artifacts,
            dsl_source=dsl,
            actor="mcp_offline",
            reason="Author offline problem via MCP",
        )
        _store_author_spec(created_row["editor_id"])
        return {
            "synced": True,
            "action": "created",
            "editor_id": created_row["editor_id"],
            "revision": created_row["revision"],
        }

    existing_editor_id = str(row["editor_id"])
    current_state = repo.get(existing_editor_id)
    updated_row = repo.save(
        existing_editor_id,
        current_state["revision"],
        current_state["digest"],
        artifacts,
        [],
        "mcp_offline",
        "Improve offline problem via MCP" if improving else "Update offline problem via MCP",
    )
    dsl_bytes = dsl.encode("utf-8")
    with repo.connection(write=True) as db:
        db.execute(
            "UPDATE problems SET title=?, problem_type=? WHERE editor_id=?",
            (title, ptype, existing_editor_id),
        )
        db.execute(
            "INSERT OR REPLACE INTO source_files (path, digest, encoding, bytes) VALUES (?,?,?,?)",
            (source_path, pb_digest(dsl_bytes), "utf-8", dsl_bytes),
        )
        db.execute(
            "INSERT OR IGNORE INTO problem_files (editor_id, path) VALUES (?,?)",
            (existing_editor_id, source_path),
        )
    _store_author_spec(existing_editor_id)
    return {
        "synced": True,
        "action": "updated",
        "editor_id": updated_row["editor_id"],
        "revision": updated_row["revision"],
    }


def _log_timing(action, payload, elapsed_ms, *, status="ok", output=None, error=None):
    try:
        from datetime import datetime

        log_path = ROOT / ".modu-cache" / "offline-timing.jsonl"
        log_path.parent.mkdir(parents=True, exist_ok=True)
        op = f"{action}:{payload.get('operation')}" if action == "batch" and payload.get("operation") else action
        last = output.get("last") if isinstance(output, dict) and isinstance(output.get("last"), dict) else {}
        entry = {
            "ts": datetime.now().strftime("%H:%M:%S"),
            "action": op,
            "problem_id": payload.get("problem_id") or last.get("problem_id") or (output or {}).get("id"),
            "elapsed_ms": round(elapsed_ms),
            "status": status,
        }
        if last.get("state"):
            entry["state"] = last["state"]
        if error:
            entry["error"] = str(error)[:200]
        with log_path.open("a", encoding="utf-8") as stream:
            stream.write(json.dumps(entry, ensure_ascii=False) + "\n")
    except Exception:
        pass


def _serve_loop(root=ROOT):
    """Persistent JSONL worker loop: keeps Python + Django warm across MCP calls."""
    import time

    proto_out = sys.stdout
    sys.stdout = sys.stderr
    try:
        setup(root)
    except Exception:
        # Defer setup errors to per-request handling so protocol stays alive.
        pass
    for raw_line in sys.stdin:
        line = raw_line.strip()
        if not line:
            continue
        req_id = None
        action = ""
        payload = {}
        t0 = time.perf_counter()
        try:
            req = json.loads(line)
            req_id = req.get("id")
            action = str(req.get("action") or "")
            payload = req.get("args") if isinstance(req.get("args"), dict) else {}
            output = process(action, payload, root)
            _log_timing(action, payload, (time.perf_counter() - t0) * 1000, status="ok", output=output)
            resp = {"id": req_id, "ok": True, "result": output}
        except Exception as exc:
            _log_timing(action, payload, (time.perf_counter() - t0) * 1000, status="error", error=exc)
            resp = {"id": req_id, "ok": False, "error": f"{type(exc).__name__}: {str(exc)[:700]}"}
        proto_out.write(json.dumps(resp, ensure_ascii=False) + "\n")
        proto_out.flush()


if __name__ == "__main__":
    import time

    if len(sys.argv) >= 2 and sys.argv[1] == "--serve":
        _serve_loop(ROOT)
        sys.exit(0)

    _t0 = time.perf_counter()
    _action = sys.argv[1]
    _payload = {}
    try:
        _payload = json.load(sys.stdin)
        output = process(_action, _payload)
        _log_timing(_action, _payload, (time.perf_counter() - _t0) * 1000, status="ok", output=output)
        print(json.dumps(output, ensure_ascii=False))
    except Exception as exc:
        _log_timing(_action, _payload, (time.perf_counter() - _t0) * 1000, status="error", error=exc)
        sys.exit(f"{type(exc).__name__}: {str(exc)[:700]}")
