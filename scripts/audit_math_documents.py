"""Read-only survey. Run with PYTHONPATH=src and python -m scripts.audit_math_documents."""
import argparse
import json
import re
import sqlite3
from collections import Counter, defaultdict
from contextlib import closing
from filecmp import cmp
from itertools import zip_longest
from pathlib import Path

from modu_math.layout.document import MathDocument
from modu_math.pipeline.validate_contracts import (
    CrossLayerValidationError, validate_contract_bundle, validate_semantic_solvable_answer_match,
)
from modu_math.renderer import compile_renderer_json
from scripts.build_source_index import INDEX, ROOT


# Observations from the source PNG, independent of any particular draft revision.
OBSERVATIONS = {
    "P3_1_01_00040_00469": "식과 답 두 줄, 개 단위는 답에만 표시",
    "P3_1_01_00040_02135": "세로셈 덧셈 664+257, 받아올림 2칸과 결과 3칸 자리값 정렬 입력",
    "S3_elem_3_008540": "세로셈 곱셈 869×4, 자리값 점선 안내선과 부분곱 240 분홍 강조, 4지 수식 박스 선택",
    "S3_elem_3_008631": "수 모형(십모형·일모형) 3등분 화살표 도식, 69÷3=□ 장식 빈칸과 5지선다",
    "S3_elem_3_008728": "자동차 2대씩 7묶음 중 3묶음 색칠, 말풍선 캐릭터 2명과 문장 내 세로 분수 선택",
    "S3_elem_3_008745": "물병 가·나 비커 들이 비교 그림, 소문항 (1)(2) 문장 내 괄호 선택지",
    "S3_초등_3_009171": "4선 노트 위 1 mm 올바른 표기 시각 비교 선택(텍스트만으로 환원 불가)",
    "S3_초등_4_007331": "보라색 선택 카드 2개 안 대분수 덧셈식 비교(복합 분수 카드 선택)",
    "S3_초등_4_007359": "모눈종이 위 삼각형 가·나 도형 직접 선택, 하단 파란 원 표시는 정답 전용",
    "S3_초등_4_007483": "중앙 숫자 카드 2.63과 좌우 캐릭터 말풍선(의도된 오독 원문 보존 필수)",
    "S3_초등_4_007711": "동일 자료의 막대그래프·꺾은선그래프 병렬 배치, 대각선 축 제목과 인라인 괄호 선택 3개",
    "S3_초등_4_007769": "날짜와 키 표, 두 꺾은선그래프 선택지. 폴더명은 막대그래프",
    "S3_초등_4_007866": "모양 조각과 목표 외곽선, OX 선택. 완성 예시는 해설",
    "S3_초등_4_007974": "나무 막대 각 가·나를 화살표로 겹쳐 비교하는 2단계 도식과 문장 내 괄호 선택",
    "S3_초등_5_002917": "겨냥도 입체도형 4개(숨은선 점선)와 하단 괄호 복수 ○표 선택, 하단 행은 정답 예시",
    "S3_초등_5_004536": "대분수 덧셈과 풀이의 통분 단계를 분리",
    "S3_초등_5_010000": "모눈종이 위 직육면체 전개도(실선·점선 접는선·파란 보완선) 2지 시각 선택",
    "S3_초등_6_002777": "마름모의 대각선 길이와 직각, 넓이 단위",
    "S3_초등_6_002780": "분자 빈칸은 기호, 자연수 목록은 별도 응답",
    "S3_초등_6_002782": "각기둥과 밑면·옆면 표의 두 응답",
    "S3_초등_6_002794": "마름모 그림과 둘레 지문, 한 변의 길이 응답",
    "S3_초등_6_002808": "어림 결과 세 개 중 선택, 주관식 폴더",
    "S3_초등_6_002817": "말풍선 대화문 내부에 인라인 빈칸 입력 4개가 포함된 비와 비율 문항",
    "S3_초등_6_002835": "칠판 위 5개 묶음 빗금(탈리 마크) 득표수와 백분율(%) 단답 응답",
    "S3_초등_6_003055": "정오각기둥과 6개 방향 투영도 복수 선택, 방향 화살표 그림은 해설 전용",
    "S3_중등_1_000175": "캔버스 없는 문서 전용 둥근 보기 박스 내 2×3 좌표 목록",
    "S3_중등_1_000652": "소문항 (1)(2)별 독립 다각형·연장선·내각 호 표기와 개별 각도 응답",
    "S3_중등_1_000706": "사분원 바깥 음영, 둘레와 넓이의 단위 구별",
    "S3_중등_1_000727": "밑줄 강조 지문('아닌')과 숨은선 포함 입체도형 5지 복수 선택",
    "S3_중등_2_001540": "캔버스 없는 문서 전용 일차부등식 해 집합(-2, -1, 0) 단답과 대입 풀이",
    "S3_중등_2_002187": "지문 우측 실생활 윷가락 4개 삽화(image 슬롯 필수)와 소문항 확률 단답",
    "S3_중등_2_017615": "기울기와 점 조건, 세로로 나열한 수식 선택지",
    "S3_중등_3_003131": "근호 안팎의 제곱 구분, 두 행의 선택지",
    "S3_중등_3_003226": "선분 윗줄 기호, 지문 우측 원·현·수선·직각·점선 치수호 도형과 근호 5지선다",
    "S3_고등_1_006619": "지문 우측 이차함수 좌표 그래프, 2열 <보기> 박스(ㄱ~ㅁ)와 조합 5지선다",
    "S3_고등_1_006843": "원의 방정식 표준형 변환과 복합 정답(중심 좌표 쌍 + 반지름 스칼라)",
    "S3_고등_1_006928": "캔버스 없는 문서 전용 <보기> 박스(ㄱ~ㄷ)와 조합 5지선다",
    "S3_고등_1_007075": "유리식 덧셈 간략화 수식 응답과 등호 정렬 단계별 풀이 해설",
    "S3_고등_1_007186": "무리함수 식과 삼각형 조건, 교점 그래프는 해설 전용",
    "S3_고등_1_007191": "지문 우측 다중 간선 경로 그래프(입구-쉼터-약수터)와 5지선다",
}


# One definition per contract. Evidence and run status are computed, never hand-counted.
FEATURES = {
    "DOC-001": ("문단 흐름", "vertical text/text_box", "읽기 순서와 지문 보존",
                "중복 소유", "test_invalid_document"),
    "GFX-001": ("그래픽 영역", "absolute", "논리 좌표와 그리기 순서 보존",
                "읽기 순서로 레이어 재정렬", "test_document_roundtrip"),
    "GFX-002": ("읽기 목록 밖의 선", "비대화형 선", "원래 목록과 선 모두 유지",
                "누락 입력을 선처럼 무시", "test_unlisted_graphic_edges_only"),
    "ANS-001": ("일반 응답", "short_answer", "단위 유지, 정답 비공개",
                "장식 빈칸 제출", "test_choices_and_external_answer"),
    "ANS-002": ("공간 응답", "제출 input", "blanks와 일대일 연결",
                "입력 삭제", "test_invalid_document"),
    "ANS-003": ("선택지", "choices", "선택지 ID와 선택적 슬롯 유지",
                "없는 슬롯 참조", "test_choices_and_external_answer"),
    "EDT-001": ("교구 크기 변경", "interactive_widget", "등비 변경 후 나머지 내용 동일",
                "한 축만 확대", "test_widget_edit"),
    "EDT-002": ("교구 위치 이동", "interactive_widget", "좌표 이동 후 의미·참조 유지, (0,0) 무변경",
                "단일 축만 패치하거나 비유한 좌표", "test_widget_move_and_svg_scene"),
    "LAY-001": ("반응형 문서 흐름", "viewport_width > 0", "문단 흐름과 비율 유지 뷰포트 분리",
                "0 이하 뷰포트 허용 또는 확대 왜곡", "test_flow_and_viewport"),
    "IO-001": ("Layout 왕복", "Layout v1", "저장된 Renderer와 재컴파일 결과 일치",
               "슬롯 순서 손실", "test_document_roundtrip"),
    "IO-002": ("SVG 좌표 투영", "graphic blocks", "viewBox·그리기 순서·읽기 순서 보존",
               "정답 노출 또는 원본 Layout 변형", "test_widget_move_and_svg_scene"),
}


def inventory(root):
    with closing(sqlite3.connect((root / INDEX).resolve().as_uri() + "?mode=ro", uri=True)) as db:
        db.row_factory = sqlite3.Row
        rows = {r["problem_id"]: dict(r) for r in db.execute(
            "SELECT problem_id,source_path AS source_ref,grade,problem_type AS source_type,"
            "semester,unit AS chapter FROM sources ORDER BY problem_id"
        )}
    bundles = defaultdict(list)
    for directory in sorted((root / "drafts/offline").glob("*")):
        if directory.is_dir():
            bundles[directory.name].append(directory / "problem")
    for path in sorted((root / "ko").rglob("*.dsl.py")):
        bundles[path.name.removesuffix(".dsl.py")].append(path.with_suffix("").with_suffix(""))
    for path in sorted((root / "ko").rglob("*.layout.json")):
        prefix = path.with_suffix("").with_suffix("")
        if prefix not in bundles[prefix.name]:
            bundles[prefix.name].append(prefix)
    for pid in sorted(set(rows) | set(bundles)):
        row = rows.get(pid, {"problem_id": pid})
        source = root / row.get("source_ref", "")
        if not row.get("grade"):
            match = re.search(r"/TS_\d+\.(중학교 \d+학년)_\d+\.([^/]+)/", row.get("source_ref", ""))
            if match:
                row.update(grade=match[1], source_type=match[2], classification_origin="folder")
        if not source.is_file() or source.stem != pid or not source.resolve().is_relative_to((root / "ko").resolve()):
            row["source_status"] = "missing"
        else:
            row["source_status"] = "indexed"
        row["bundles"] = [str(p.relative_to(root).as_posix()) for p in bundles[pid]]
        yield row


def sample(rows, limit):
    """Balance grade, source classification and unit without relying on folder ordering."""
    groups = defaultdict(lambda: defaultdict(list))
    for row in rows:
        groups[row.get("grade")][tuple(row.get(k) for k in ("source_type", "semester", "chapter"))].append(row)

    def interleave(sequences):
        return [item for batch in zip_longest(*sequences) for item in batch if item is not None]

    return interleave([interleave(group.values()) for group in groups.values()])[:limit]


def features(doc):
    kinds = {b.kind for b in doc.blocks}
    has_widget = any(t == "interactive_widget" for _, t in doc.describe()["graphic_objects"])
    flags = {
        "DOC-001": "paragraph" in kinds, "GFX-001": "graphic" in kinds,
        "GFX-002": doc.unlisted_edges, "ANS-001": "answer_field" in kinds,
        "ANS-002": doc.blank_refs, "ANS-003": doc.choice_refs,
        "EDT-001": has_widget, "EDT-002": has_widget,
        "LAY-001": True, "IO-001": True, "IO-002": "graphic" in kinds,
    }
    return [key for key, enabled in flags.items() if enabled]


def audit_bundle(prefix, pid):
    result = {"status": "NOT_CHECKED", "features": [], "widget_edits": 0, "widget_moves": 0}
    def artifact(ext):
        return prefix.parent / (prefix.name + "." + ext)

    def read(ext):
        return json.loads(artifact(ext).read_text(encoding="utf-8-sig"))

    try:
        solvable = "solvable.v1.2.json" if artifact("solvable.v1.2.json").exists() else "solvable.json"
        required = ["dsl.py", "layout.json", "semantic.json", "renderer.json", solvable]
        result["missing"] = [ext for ext in required if not artifact(ext).is_file()]
        result["has_override"] = artifact("editor_overrides.json").is_file()
        if result["missing"]:
            return result
        layout, semantic, renderer = read("layout.json"), read("semantic.json"), read("renderer.json")
        if layout["problem_id"] != pid:
            raise ValueError("bundle ID mismatch")
        doc = MathDocument(layout, semantic)
        result.update(doc.describe(), features=features(doc))
        result["solvable"] = solvable
        restored = json.loads(json.dumps(doc.to_layout(), allow_nan=False))
        reopened = MathDocument(restored, semantic)
        if restored != layout or doc.describe() != reopened.describe():
            raise ValueError("document roundtrip mismatch")
        result["roundtrip"] = "PASS"
        if compile_renderer_json(restored) != renderer:
            raise ValueError("renderer mismatch")
        result["renderer"] = "PASS"
        mobile_flow = doc.flow(360)
        desktop_flow = doc.flow(1200)
        scene = doc.svg_scene()
        if len(mobile_flow) != len(doc.blocks) or len(desktop_flow) != len(doc.blocks):
            raise ValueError("flow block count mismatch")
        if scene["width"] != doc.view_box[2] or scene["height"] != doc.view_box[3]:
            raise ValueError("svg scene dimension mismatch")
        result["flow"] = "PASS"
        validate_contract_bundle(semantic, layout, renderer)
        for key, kind in result["graphic_objects"]:
            if kind == "interactive_widget":
                patch = json.loads(json.dumps(doc.widget_patch(key, 0.9)))
                edited = doc.apply_patch(patch, semantic)
                changed = json.loads(json.dumps(edited.to_layout()))
                validate_contract_bundle(semantic, changed, compile_renderer_json(changed))
                if MathDocument(changed, semantic).describe() != doc.describe():
                    raise ValueError("changed response bindings")
                result["widget_edits"] += 1
                move = json.loads(json.dumps(doc.widget_move_patch(key, 10, -5)))
                moved = doc.apply_patch(move, semantic)
                moved_layout = json.loads(json.dumps(moved.to_layout()))
                validate_contract_bundle(semantic, moved_layout, compile_renderer_json(moved_layout))
                if MathDocument(moved_layout, semantic).describe() != doc.describe():
                    raise ValueError("changed response bindings on move")
                result["widget_moves"] += 1
        solve = read(solvable)
        result["answer_differences"] = sorted(
            k for k in semantic["answer"].keys() | solve["answer"].keys()
            if k != "confidence" and semantic["answer"].get(k) != solve["answer"].get(k)
        )
        validate_semantic_solvable_answer_match(semantic, solve)
        result["status"] = "PASS"
    except (ValueError, CrossLayerValidationError) as exc:
        result.update(status="FAIL", reason=str(exc))
    except Exception as exc:
        # Isolate malformed bundles without treating an interrupted check as a pass.
        result.update(status="ERROR", reason=type(exc).__name__)
    return result


def check_source(root, row, prefix):
    result = audit_bundle(prefix, row["problem_id"])
    if row["source_status"] == "missing":
        result["source_issue"] = "missing source"
    elif prefix.parent.parent == root / "drafts/offline":
        snapshot = prefix.parent / "input.png"
        if not snapshot.is_file() or not cmp(snapshot, root / row["source_ref"], shallow=False):
            result["source_issue"] = "missing or different draft PNG"
    if "source_issue" in result and result["status"] == "PASS":
        result["status"] = "NOT_CHECKED"
    return result


def survey(root, limit=100):
    rows = list(inventory(root))
    results = []
    for row in rows:
        row.update(status="NOT_CHECKED", evidence_status="pending_review")
        if row["problem_id"] in OBSERVATIONS and row["source_status"] == "indexed":
            row.update(evidence_status="source_observed", observation=OBSERVATIONS[row["problem_id"]])
        if not row["bundles"]:
            continue
        checks = {p: check_source(root, row, root / p) for p in row["bundles"]}
        results.extend(checks.values())
        row["checks"] = checks
        row["features"] = sorted({k for c in checks.values() for k in c["features"]})
        statuses = {c["status"] for c in checks.values()}
        row["status"] = next(s for s in ("ERROR", "FAIL", "NOT_CHECKED", "PASS") if s in statuses)
    selected = sample([r for r in rows if r["bundles"]], limit)
    images = sample([r for r in rows if not r["bundles"] and r["source_status"] == "indexed"], limit)
    registry = []
    for key, (name, scope, invariant, bad, test) in FEATURES.items():
        matches = [r for r in rows if key in r.get("features", [])]
        registry.append(dict(
            feature_id=key, name=name, requires=scope, invariants=[invariant], counterexamples=[bad],
            source_problem_ids=[r["problem_id"] for r in matches],
            existing_code_refs=["src/modu_math/layout/document.py"],
            tests=["tests/test_math_document.py::" + test],
            implementation_status="partial", verification_status="NOT_CHECKED",
            evidence_status="candidate", approval="pending", priority="core",
            bundle_results=dict(Counter(r["status"] for r in matches)),
        ))

    def counts(items):
        return dict(Counter(r["status"] for r in items))

    return {
        "version": 1, "registry": registry,
        "summary": {"total": len(rows), "all": counts(rows), "sample": counts(selected),
                    "sources": dict(Counter(r["source_status"] for r in rows)),
                    "source_observed": sum(r["evidence_status"] == "source_observed" for r in rows),
                    "image_only": sum(not r["bundles"] and r["source_status"] == "indexed" for r in rows),
                    "bundles": counts(results),
                    "document_only_bundles": sum(
                        not any(b["kind"] == "graphic" for b in r.get("document_blocks", []))
                        for r in results if "document_blocks" in r
                    ),
                    "mixed_bundles": sum(
                        any(b["kind"] == "graphic" for b in r.get("document_blocks", []))
                        for r in results if "document_blocks" in r
                    ),
                    "roundtrip_pass": sum(r.get("roundtrip") == "PASS" for r in results),
                    "renderer_pass": sum(r.get("renderer") == "PASS" for r in results),
                    "flow_pass": sum(r.get("flow") == "PASS" for r in results),
                    "widget_edits": sum(r["widget_edits"] for r in results),
                    "widget_moves": sum(r["widget_moves"] for r in results)},
        "sample_ids": [r["problem_id"] for r in selected],
        "image_review_ids": [r["problem_id"] for r in images], "records": rows,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--sample", type=int, default=100)
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    if args.sample < 1:
        parser.error("sample must be positive")
    report = survey(ROOT, args.sample)
    if args.output:
        if args.output.resolve().is_relative_to(ROOT.resolve()):
            parser.error("choose an output outside examples/problems")
        args.output.parent.mkdir(exist_ok=True, parents=True)
        with args.output.open("x", encoding="utf-8") as stream:
            json.dump(report, stream, ensure_ascii=False, indent=2)
    print(json.dumps(report["summary"]))
    if any(report["summary"]["all"].get(status) for status in ("FAIL", "ERROR")):
        raise SystemExit(1)
