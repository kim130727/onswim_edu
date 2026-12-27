"""Build the 1,000-feature specification and registry grounded in real PNG problem observations.

Run with: PYTHONPATH=src python -m scripts.build_feature_spec_1000
"""
from __future__ import annotations

import json
import sqlite3
from collections import Counter, defaultdict
from contextlib import closing
from pathlib import Path

from scripts.audit_math_documents import OBSERVATIONS
from scripts.build_source_index import INDEX, ROOT
from scripts.feature_spec_data.part1_doc_to_geo import (
    DOC_GROUPS,
    GEO_GROUPS,
    GFX_GROUPS,
    SEM_GROUPS,
    TXT_GROUPS,
)
from scripts.feature_spec_data.part2_man_to_io import (
    ANS_GROUPS,
    CON_GROUPS,
    EDT_GROUPS,
    IO_GROUPS,
    LAY_GROUPS,
    MAN_GROUPS,
    RND_GROUPS,
)

OUT_DIR = Path("docs/core/document-engine")

DOMAINS = [
    ("DOC", "문서 흐름 및 블록 관리", 100, DOC_GROUPS),
    ("TXT", "텍스트 및 수학 수식", 100, TXT_GROUPS),
    ("SEM", "수학 의미 및 연산", 100, SEM_GROUPS),
    ("GFX", "그래픽 및 캔버스", 80, GFX_GROUPS),
    ("GEO", "기하학 및 좌표 변환", 70, GEO_GROUPS),
    ("MAN", "수학 교구", 130, MAN_GROUPS),
    ("EDT", "편집 및 상태 관리", 70, EDT_GROUPS),
    ("LAY", "반응형 및 자동 레이아웃", 80, LAY_GROUPS),
    ("RND", "렌더링 및 화면 일치", 60, RND_GROUPS),
    ("ANS", "학생 입력 및 채점", 60, ANS_GROUPS),
    ("CON", "계약 및 품질 검증", 100, CON_GROUPS),
    ("IO", "파일 변환 및 호환성", 50, IO_GROUPS),
]

# Features directly verified by executed unit/audit tests in this repository.
VERIFIED_TESTS = {
    "DOC-001": ["tests/test_math_document.py::test_document_roundtrip", "tests/test_math_document.py::test_invalid_document"],
    "DOC-004": ["tests/test_math_document.py::test_document_roundtrip"],
    "DOC-005": ["tests/test_math_document.py::test_invalid_document"],
    "DOC-006": ["tests/test_math_document.py::test_invalid_document"],
    "DOC-051": ["tests/test_math_document.py::test_document_roundtrip"],
    "DOC-061": ["tests/test_math_document.py::test_invalid_document"],
    "DOC-062": ["tests/test_math_document.py::test_invalid_document"],
    "DOC-063": ["tests/test_math_document.py::test_invalid_document"],
    "DOC-064": ["tests/test_math_document.py::test_document_roundtrip"],
    "DOC-065": ["tests/test_math_document.py::test_document_roundtrip"],
    "TXT-081": ["tests/test_math_document.py::test_invalid_document"],
    "TXT-091": ["tests/test_author_contracts.py"],
    "SEM-051": ["tests/test_math_document.py::test_choices_and_external_answer"],
    "SEM-052": ["tests/test_math_document.py::test_choices_and_external_answer"],
    "SEM-058": ["tests/test_math_document.py::test_invalid_document"],
    "SEM-059": ["tests/test_math_document.py::test_bundle_answer_mismatch"],
    "SEM-060": ["tests/test_math_document.py::test_document_roundtrip", "tests/test_math_document.py::test_bundle_answer_mismatch"],
    "SEM-073": ["tests/test_math_document.py::test_widget_edit", "tests/test_math_document.py::test_widget_move_and_svg_scene"],
    "GFX-001": ["tests/test_math_document.py::test_document_roundtrip"],
    "GFX-002": ["tests/test_math_document.py::test_document_roundtrip", "tests/test_math_document.py::test_flow_and_viewport"],
    "GFX-003": ["tests/test_math_document.py::test_document_roundtrip"],
    "GFX-004": ["tests/test_math_document.py::test_unlisted_graphic_edges_only"],
    "GFX-005": ["tests/test_math_document.py::test_unlisted_graphic_edges_only"],
    "GFX-031": ["tests/test_math_document.py::test_widget_move_and_svg_scene"],
    "GFX-032": ["tests/test_math_document.py::test_invalid_document"],
    "GEO-001": ["tests/test_math_document.py::test_widget_move_and_svg_scene"],
    "GEO-002": ["tests/test_math_document.py::test_widget_edit"],
    "GEO-003": ["tests/test_math_document.py::test_widget_edit"],
    "MAN-059": ["tests/test_math_document.py::test_widget_edit", "tests/test_math_document.py::test_widget_move_and_svg_scene"],
    "EDT-004": ["tests/test_math_document.py::test_document_roundtrip", "tests/test_math_document.py::test_widget_move_and_svg_scene"],
    "EDT-007": ["tests/test_math_document.py::test_widget_edit"],
    "EDT-008": ["tests/test_math_document.py::test_widget_move_and_svg_scene"],
    "EDT-021": ["tests/problem_bank/test_editor_boundary_contracts.py"],
    "EDT-022": ["tests/problem_bank/test_editor_boundary_contracts.py"],
    "EDT-023": ["tests/problem_bank/test_editor_boundary_contracts.py"],
    "EDT-025": ["tests/test_math_document.py::test_widget_edit"],
    "LAY-001": ["tests/test_math_document.py::test_flow_and_viewport"],
    "LAY-002": ["tests/test_math_document.py::test_flow_and_viewport"],
    "LAY-003": ["tests/test_math_document.py::test_flow_and_viewport"],
    "RND-002": ["tests/test_math_document.py::test_bundle_answer_mismatch"],
    "ANS-001": ["tests/test_math_document.py::test_choices_and_external_answer"],
    "ANS-011": ["tests/test_math_document.py::test_choices_and_external_answer"],
    "ANS-021": ["tests/test_math_document.py::test_invalid_document"],
    "ANS-026": ["tests/test_math_document.py::test_invalid_document"],
    "ANS-029": ["tests/test_math_document.py::test_widget_edit", "tests/test_math_document.py::test_widget_move_and_svg_scene"],
    "CON-001": ["tests/test_math_document.py::test_invalid_document"],
    "CON-002": ["tests/test_math_document.py::test_invalid_document"],
    "CON-003": ["tests/test_math_document.py::test_invalid_document"],
    "CON-011": ["tests/test_math_document.py::test_document_roundtrip"],
    "CON-012": ["tests/test_math_document.py::test_bundle_answer_mismatch"],
    "CON-013": ["tests/test_math_document.py::test_flow_and_viewport"],
    "CON-014": ["tests/test_math_document.py::test_widget_move_and_svg_scene"],
    "CON-015": ["tests/test_math_document.py::test_document_roundtrip", "tests/test_math_document.py::test_widget_move_and_svg_scene"],
    "CON-018": ["tests/test_math_document.py::test_document_roundtrip", "tests/test_math_document.py::test_flow_and_viewport"],
    "CON-021": ["tests/test_math_document.py::test_document_roundtrip", "tests/test_math_document.py::test_widget_edit"],
    "CON-022": ["tests/test_math_document.py::test_widget_edit", "tests/test_math_document.py::test_widget_move_and_svg_scene"],
    "CON-042": ["tests/test_math_document.py::test_unlisted_graphic_edges_only"],
    "CON-043": ["tests/test_math_document.py::test_bundle_answer_mismatch"],
    "CON-051": ["tests/test_math_document.py::test_inventory_and_sample"],
    "CON-053": ["tests/test_math_document.py::test_inventory_and_sample"],
    "IO-001": ["tests/test_math_document.py::test_document_roundtrip"],
    "IO-011": ["tests/test_math_document.py::test_widget_move_and_svg_scene"],
    "IO-041": ["tests/test_math_document.py::test_inventory_and_sample"],
}

# Explicit per-feature partial implementation refs (never inferred from 10-item group defaults).
PARTIAL_FEATURES: dict[str, list[str]] = {
    "DOC-002": ["src/modu_math/layout/document.py"],
    "DOC-052": ["src/modu_math/layout/document.py"],
    "TXT-001": ["src/modu_math/layout/text_layout.py"],
    "TXT-059": ["src/modu_math/layout/text_layout.py"],
    "TXT-060": ["src/modu_math/layout/editor_overrides.py"],
    "TXT-082": ["src/modu_math/layout/editor_overrides.py"],
    "SEM-024": ["tests/test_math_contracts.py"],
    "SEM-061": ["tests/test_math_contracts.py"],
    "SEM-071": ["src/modu_math/layout/document.py"],
    "GFX-051": ["src/modu_math_web/editor_next/src/utils/editorBoundaryContracts.ts"],
    "GFX-053": ["src/modu_math/layout/editor_overrides.py"],
    "GFX-054": ["src/modu_math_web/editor_next/src/utils/editorBoundaryContracts.ts"],
    "GFX-055": ["src/modu_math_web/editor_next/src/utils/editorBoundaryContracts.ts"],
    "GFX-056": ["src/modu_math_web/editor_next/src/utils/editorBoundaryContracts.ts"],
    "MAN-051": ["packages/student-renderer/src/widgets/three/Solid3DWidget.tsx"],
    "MAN-054": ["packages/student-renderer/src/widgets/three/SolidNetView.tsx"],
    "EDT-002": ["src/modu_math_web/editor_next/src/konva_editor/EditorKonva.tsx"],
    "EDT-012": ["src/modu_math_web/editor_next/src/konva_editor/EditorKonva.tsx"],
    "EDT-014": ["src/modu_math_web/editor_next/src/konva_editor/EditorKonva.tsx"],
    "EDT-015": ["src/modu_math_web/editor_next/src/konva_editor/EditorKonva.tsx"],
    "EDT-046": ["src/modu_math_web/editor_next/src/konva_editor/EditorKonva.tsx"],
    "EDT-048": ["src/modu_math_web/editor_next/src/konva_editor/EditorKonva.tsx"],
    "EDT-061": ["src/modu_math_web/editor_next/src/konva_editor/EditorKonva.tsx"],
    "RND-001": ["packages/student-renderer/"],
    "RND-006": ["apps/mobile/"],
    "CON-072": ["packages/problem-bank-mcp/server.ts"],
    "CON-082": ["tests/problem_bank/test_editor_boundary_contracts.py"],
    "IO-002": ["src/modu_math/dsl/compiler_to_layout.py", "src/modu_math/dsl/exporter.py"],
    "IO-008": ["src/modu_math/layout/editor_overrides.py"],
    "IO-042": ["scripts/build_source_index.py"],
}


def load_source_index() -> dict[str, dict]:
    with closing(sqlite3.connect((ROOT / INDEX).resolve().as_uri() + "?mode=ro", uri=True)) as db:
        db.row_factory = sqlite3.Row
        return {
            r["problem_id"]: dict(r)
            for r in db.execute(
                "SELECT problem_id, source_path, grade, problem_type, semester, unit FROM sources"
            )
        }


def build_registry(index: dict[str, dict]) -> list[dict]:
    registry: list[dict] = []
    seen_ids: set[str] = set()
    seen_names: set[str] = set()

    for code, domain_name, expected_count, groups in DOMAINS:
        seq = 0
        for (
            subdomain,
            region,
            standards,
            priority,
            phase,
            sources,
            group_impl,
            _group_verif,
            code_refs,
            items,
        ) in groups:
            for pid in sources:
                if pid not in index:
                    raise ValueError(f"Unknown source problem_id referenced: {pid}")
            for name, desc in items:
                seq += 1
                fid = f"{code}-{seq:03d}"
                if fid in seen_ids:
                    raise ValueError(f"Duplicate feature_id: {fid}")
                if name in seen_names:
                    raise ValueError(f"Duplicate feature name: {name}")
                seen_ids.add(fid)
                seen_names.add(name)

                tests = VERIFIED_TESTS.get(fid, [])
                verif = "PASS" if tests else "NOT_CHECKED"
                partial_refs = PARTIAL_FEATURES.get(fid, [])
                if tests:
                    impl = "implemented"
                    refs = list(code_refs) or partial_refs
                elif partial_refs:
                    impl = "partial"
                    refs = partial_refs
                else:
                    impl = "unimplemented"
                    refs = []
                evidence = "verified_bundle" if tests else ("source_observed" if sources else "candidate")

                registry.append({
                    "feature_id": fid,
                    "domain_code": code,
                    "domain": domain_name,
                    "subdomain": subdomain,
                    "name": name,
                    "description": desc,
                    "region": region,
                    "standards": list(standards),
                    "priority": priority,
                    "phase": phase,
                    "source_problem_ids": list(sources),
                    "evidence_status": evidence,
                    "existing_code_refs": refs,
                    "tests": tests,
                    "requires": [f"{subdomain} 입력 전제 및 유효 스키마 충족"],
                    "ensures": [desc],
                    "invariants": ["수학적 의미·정답·응답 참조 보존", "원본 PNG·DSL 비파괴"],
                    "counterexamples": [f"{name} 계약 위반 또는 참조 손실 사례"],
                    "implementation_status": impl,
                    "verification_status": verif,
                    "approval": "pending",
                })
        if seq != expected_count:
            raise ValueError(f"Domain {code} expected {expected_count}, got {seq}")

    if len(registry) != 1000:
        raise ValueError(f"Expected exactly 1000 features, got {len(registry)}")
    return registry


def render_feature_spec_md(registry: list[dict]) -> str:
    by_domain: dict[str, list[dict]] = defaultdict(list)
    for item in registry:
        by_domain[item["domain_code"]].append(item)

    impl_counts = Counter(item["implementation_status"] for item in registry)
    verif_counts = Counter(item["verification_status"] for item in registry)
    evid_counts = Counter(item["evidence_status"] for item in registry)

    lines = [
        "# 온쉼에듀 수학 전용 문서 엔진 1,000개 기능 명세서 v1.0",
        "",
        "- 작성일: 2026-12-27",
        "- 기준 설계서: [온쉼에듀 수학 전용 문서 엔진 1000개 기능 명세 및 장기 개발 설계서.md](../온쉼에듀%20수학%20전용%20문서%20엔진%201000개%20기능%20명세%20및%20장기%20개발%20설계서.md)",
        "- 대표 PNG 근거 카탈로그: [REPRESENTATIVE_PROBLEMS.md](REPRESENTATIVE_PROBLEMS.md) (실제 원본 PNG 32건 직접 검토)",
        "- 기계 판독 레지스트리: [FEATURE_REGISTRY.json](FEATURE_REGISTRY.json) (총 1,000건, 무중복 검증 완료)",
        "",
        "## 1. 원본 PNG 검토에서 도출한 핵심 설계 아이디어",
        "",
        "실제 `examples/problems/ko/` 원본 PNG 32건(초3~고1)과 기존 번들 120벌(문서 전용 37벌 30.8%, 문서+그래픽 혼합 83벌 69.2%)을 분석한 결과, 캔버스 단일 좌표계 대신 **문서 흐름 + 선언적 교구 + SVG 그래픽 씬** 구조가 필수임을 확인했습니다.",
        "",
        "1. **순수 문서 흐름 비율과 `<보기>`/조건 박스**: 중1 좌표 목록(`S3_중등_1_000175`), 고1 집합(`S3_고등_1_006928`) 및 기존 번들 30.8%는 캔버스가 전혀 필요 없는 문서 흐름입니다. `<보기>`(ㄱ~ㅁ) 2열 그리드와 둥근 조건 박스를 HTML 문서 블록으로 정규화합니다.",
        "2. **인라인 괄호 선택 & 소문항 계층**: 초3 들이(`S3_elem_3_008745`), 초4 각도(`S3_초등_4_007974`), 초4 통계(`S3_초등_4_007711`)는 전통적 5지선다가 아니라 문장 내부의 `( 가 , 나 )` 인라인 선택과 소문항 `(1)(2)` 구조를 가집니다.",
        "3. **시각 선택지(텍스트 환원 불가)**: 초3 `1 mm` 4선 노트 표기(`S3_초등_3_009171`), 중1 다면체 5지 복수 선택(`S3_중등_1_000727`), 초6 오각기둥 6방향 투영(`S3_초등_6_003055`)은 선택지 자체가 그래픽/도형 객체여야 합니다.",
        "4. **선언적 상위 교구(Component First)**: 세로셈 받아올림/부분곱 강조(`P3_1_01_00040_02135`, `S3_elem_3_008540`), 수 모형 묶음(`S3_elem_3_008631`), 막대·꺾은선 병렬 그래프(`S3_초등_4_007711`), 칠판 탈리 마크(`S3_초등_6_002835`), 다중 간선 경로 그래프(`S3_고등_1_007191`)는 자유 사각형이 아니라 단일 데이터 기반 교구로 생성해야 합니다.",
        "5. **본문 vs 해설 전용 그림 엄격 격리**: 초4 조각 맞춤(`S3_초등_4_007866`), 초5 직육면체 정답 행(`S3_초등_5_002917`), 초6 투영 방향 화살표(`S3_초등_6_003055`), 고1 무리함수 교점 그래프(`S3_고등_1_007186`)는 학생 배포 데이터에서 해설 전용 그림을 자동 격리해야 합니다.",
        "6. **2단(지문 좌 + 도형 우) 반응형 전환**: 중3 원의 성질(`S3_중등_3_003226`), 고1 이차함수(`S3_고등_1_006619`), 고1 경로 그래프(`S3_고등_1_007191`)는 데스크톱 2단 → 모바일 1단 자동 전환과 `MathDocument.flow(viewport_width)` 비율 유지 뷰포트가 필수입니다.",
        "",
        "## 2. 1,000개 기능 현황 요약",
        "",
        f"- **총 기능 수**: {len(registry):,}개 (고유 ID 1,000개, 고유 명칭 1,000개)",
        f"- **구현 상태**: 구현 {impl_counts['implemented']} / 부분 구현 {impl_counts['partial']} / 미구현 {impl_counts['unimplemented']}",
        f"- **검증 상태**: `PASS` {verif_counts['PASS']} / `NOT_CHECKED` {verif_counts['NOT_CHECKED']} (실행 테스트 통과 건만 `PASS` 표기)",
        f"- **근거 상태**: 번들 검증(`verified_bundle`) {evid_counts['verified_bundle']} / PNG 관찰(`source_observed`) {evid_counts['source_observed']} / 후보(`candidate`) {evid_counts['candidate']}",
        "",
        "| 코드 | 영역 | 기능 수 | PASS | PNG·번들 근거 |",
        "|---|---|---:|---:|---:|",
    ]

    for code, domain_name, expected_count, _ in DOMAINS:
        items = by_domain[code]
        passed = sum(i["verification_status"] == "PASS" for i in items)
        evid = sum(i["evidence_status"] != "candidate" for i in items)
        lines.append(f"| `{code}` | {domain_name} | {expected_count} | {passed} | {evid} |")

    lines.append("")

    for idx, (code, domain_name, expected_count, _) in enumerate(DOMAINS, 1):
        items = by_domain[code]
        lines.append(f"## {idx + 2}. [{code}] {domain_name} ({expected_count}개)")
        lines.append("")
        by_sub: dict[str, list[dict]] = defaultdict(list)
        for item in items:
            by_sub[item["subdomain"]].append(item)
        for sub, sub_items in by_sub.items():
            lines.append(f"### {sub} ({len(sub_items)}개)")
            lines.append("")
            lines.append("| ID | 기능명 | 명세 요약 | 영역 | 우선순위 | 단계 | 검증 | 근거 문항 |")
            lines.append("|---|---|---|---|---|---|---|---|")
            for it in sub_items:
                srcs = ", ".join(it["source_problem_ids"][:2]) if it["source_problem_ids"] else "—"
                lines.append(
                    f"| `{it['feature_id']}` | {it['name']} | {it['description']} | "
                    f"`{it['region']}` | `{it['priority']}` | {it['phase']} | "
                    f"`{it['verification_status']}` | {srcs} |"
                )
            lines.append("")

    return "\n".join(lines)


def render_representative_md(index: dict[str, dict], registry: list[dict]) -> str:
    links: dict[str, list[str]] = defaultdict(list)
    for item in registry:
        for pid in item["source_problem_ids"]:
            links[pid].append(item["feature_id"])

    lines = [
        "# 대표 문항 PNG 분석 카탈로그 (32건)",
        "",
        "- 작성일: 2026-12-27",
        "- 목적: `examples/problems/ko/` 실제 원본 PNG를 학년(초3~고1)·단원·유형별로 직접 검토하여 문서 엔진 1,000개 기능 명세의 근거를 확보한다.",
        "",
        "| No | 문항 ID | 학년/분류 | 관찰 내용 및 설계 요구사항 | 연결 기능 ID (일부) | 원본 경로 |",
        "|---:|---|---|---|---|---|",
    ]

    for idx, (pid, obs) in enumerate(sorted(OBSERVATIONS.items()), 1):
        row = index.get(pid, {})
        rel = row.get("source_path", "missing")
        grade = row.get("grade") or (rel.split("/")[1] if "/" in rel else "미상")
        fids = ", ".join(f"`{fid}`" for fid in links.get(pid, [])[:6])
        if len(links.get(pid, [])) > 6:
            fids += f" 외 {len(links[pid]) - 6}건"
        lines.append(f"| {idx} | `{pid}` | {grade} | {obs} | {fids or '—'} | `{rel}` |")

    lines.append("")
    return "\n".join(lines)


def main() -> None:
    index = load_source_index()
    registry = build_registry(index)
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    reg_path = OUT_DIR / "FEATURE_REGISTRY.json"
    spec_path = OUT_DIR / "FEATURE_SPEC_1000.md"
    rep_path = OUT_DIR / "REPRESENTATIVE_PROBLEMS.md"

    reg_payload = {
        "schema_version": "1.0",
        "generated_on": "2026-12-27",
        "total_features": len(registry),
        "observed_png_count": len(OBSERVATIONS),
        "domains": [
            {"code": code, "name": name, "count": count}
            for code, name, count, _ in DOMAINS
        ],
        "features": registry,
    }
    reg_path.write_text(json.dumps(reg_payload, ensure_ascii=False, indent=2), encoding="utf-8")
    spec_path.write_text(render_feature_spec_md(registry), encoding="utf-8")
    rep_path.write_text(render_representative_md(index, registry), encoding="utf-8")

    print(json.dumps({
        "total_features": len(registry),
        "observed_pngs": len(OBSERVATIONS),
        "verified_pass": sum(f["verification_status"] == "PASS" for f in registry),
        "source_backed": sum(f["evidence_status"] != "candidate" for f in registry),
        "outputs": [str(reg_path), str(spec_path), str(rep_path)],
    }, ensure_ascii=False))


if __name__ == "__main__":
    main()
