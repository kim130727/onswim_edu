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
    "S3_초등_4_007769": "날짜와 키 표, 두 꺾은선그래프 선택지. 폴더명은 막대그래프",
    "S3_초등_4_007866": "모양 조각과 목표 외곽선, OX 선택. 완성 예시는 해설",
    "S3_초등_5_004536": "대분수 덧셈과 풀이의 통분 단계를 분리",
    "S3_초등_6_002777": "마름모의 대각선 길이와 직각, 넓이 단위",
    "S3_초등_6_002780": "분자 빈칸은 기호, 자연수 목록은 별도 응답",
    "S3_초등_6_002782": "각기둥과 밑면·옆면 표의 두 응답",
    "S3_초등_6_002794": "마름모 그림과 둘레 지문, 한 변의 길이 응답",
    "S3_초등_6_002808": "어림 결과 세 개 중 선택, 주관식 폴더",
    "S3_중등_1_000706": "사분원 바깥 음영, 둘레와 넓이의 단위 구별",
    "S3_중등_2_017615": "기울기와 점 조건, 세로로 나열한 수식 선택지",
    "S3_중등_3_003131": "근호 안팎의 제곱 구분, 두 행의 선택지",
    "S3_고등_1_007186": "무리함수 식과 삼각형 조건, 교점 그래프는 해설 전용",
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
    "IO-001": ("Layout 왕복", "Layout v1", "저장된 Renderer와 재컴파일 결과 일치",
               "슬롯 순서 손실", "test_document_roundtrip"),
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
    flags = {
        "DOC-001": "paragraph" in kinds, "GFX-001": "graphic" in kinds,
        "GFX-002": doc.unlisted_edges, "ANS-001": "answer_field" in kinds,
        "ANS-002": doc.blank_refs, "ANS-003": doc.choice_refs,
        "EDT-001": any(t == "interactive_widget" for _, t in doc.describe()["graphic_objects"]),
        "IO-001": True,
    }
    return [key for key, enabled in flags.items() if enabled]


def audit_bundle(prefix, pid):
    result = {"status": "NOT_CHECKED", "features": [], "widget_edits": 0}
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
                    "roundtrip_pass": sum(r.get("roundtrip") == "PASS" for r in results),
                    "renderer_pass": sum(r.get("renderer") == "PASS" for r in results),
                    "widget_edits": sum(r["widget_edits"] for r in results)},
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
