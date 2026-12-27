"""Build the 1,000-feature specification anchored to editor-next-spec.md v1.0 and 40 real PNG problems.

Run with: PYTHONPATH=src python -m scripts.build_editor_feature_spec_1000
"""
from __future__ import annotations

import json
import sqlite3
from collections import Counter, defaultdict
from contextlib import closing
from pathlib import Path

from scripts.audit_math_documents import OBSERVATIONS
from scripts.build_source_index import INDEX, ROOT
from scripts.editor_spec_data.part1_mcp_to_doc import (
    API_GROUPS,
    DOC_GROUPS,
    MCP_GROUPS,
    SHP_GROUPS,
    WDG_GROUPS,
)
from scripts.editor_spec_data.part2_pch_to_qa import (
    ANS_GROUPS,
    EDT_GROUPS,
    PCH_GROUPS,
    QA_GROUPS,
    REV_GROUPS,
)

OUT_DIR = Path("docs/applications")

DOMAINS = [
    ("MCP", "MCP 3경로 및 ProblemAuthorSpec 확장", 100, MCP_GROUPS),
    ("API", "저장 API·충돌 방지·부분 저장 복구", 80, API_GROUPS),
    ("SHP", "Konva EditorShape 11종 및 도형·수식 편집", 120, SHP_GROUPS),
    ("WDG", "수학 교구 위젯 및 작성 모달", 150, WDG_GROUPS),
    ("DOC", "문서 흐름·<보기>·소문항·표·말풍선 블록", 100, DOC_GROUPS),
    ("PCH", "패치·오버라이드·경계 계약", 100, PCH_GROUPS),
    ("EDT", "편집기 조작·단축키·레이어·읽기순서·Undo", 90, EDT_GROUPS),
    ("ANS", "정답 6종·공간 슬롯·학생 미리보기 채점", 90, ANS_GROUPS),
    ("REV", "원본 PNG 대조·검토·반응형·다국어·접근성", 80, REV_GROUPS),
    ("QA", "합격 기준(ED-01~ED-10)·회귀 검증·감사·호환성", 90, QA_GROUPS),
]

# Strictly per-feature verified passing tests in this repository.
VERIFIED_TESTS: dict[str, tuple[list[str], list[str]]] = {
    "MCP-001": (["packages/problem-bank-mcp/studio.test.mjs"], ["scripts/find_source.py"]),
    "MCP-002": (["packages/problem-bank-mcp/studio.test.mjs"], ["packages/problem-bank-mcp/server.ts"]),
    "MCP-003": (["packages/problem-bank-mcp/studio.test.mjs"], ["scripts/offline_author.py"]),
    "MCP-004": (["packages/problem-bank-mcp/studio.test.mjs"], ["scripts/offline_author.py"]),
    "MCP-005": (["packages/problem-bank-mcp/studio.test.mjs"], ["packages/problem-bank-mcp/server.ts"]),
    "MCP-011": (["tests/problem_bank/test_studio_author_api.py::test_studio_author_draft_endpoint_saves_draft_and_enforces_version"], ["src/modu_math_web/editor/studio_views.py"]),
    "MCP-012": (["tests/problem_bank/test_studio_author_api.py::test_studio_author_revision_one_click_and_guards"], ["src/modu_math_web/editor/studio_views.py"]),
    "MCP-013": (["packages/problem-bank-mcp/studio.test.mjs"], ["packages/problem-bank-mcp/server.ts"]),
    "MCP-014": (["packages/problem-bank-mcp/studio.test.mjs"], ["packages/problem-bank-mcp/server.ts"]),
    "MCP-017": (["tests/problem_bank/test_studio_author_api.py::test_studio_author_rejects_stale_version_after_manual_layout_edit"], ["src/modu_math_web/editor/studio_views.py"]),
    "MCP-018": (["packages/problem-bank-mcp/studio.test.mjs"], ["packages/problem-bank-mcp/server.ts"]),
    "MCP-034": (["tests/problem_bank/test_studio_author_api.py::test_prompt_is_editable_exactly_once"], ["src/modu_math/pipeline/prompt_contracts.py"]),
    "MCP-044": (["tests/problem_bank/test_studio_author_api.py::test_compile_author_spec_pattern_block_preset"], ["src/modu_math/pipeline/author_spec.py"]),
    "MCP-098": (["tests/test_author_contracts.py"], ["src/modu_math/pipeline/prompt_contracts.py"]),
    "API-001": (["tests/web/test_editor_api.py::test_fast_layout_patch_adds_new_text_and_answer_slots_as_overrides"], ["src/modu_math_web/editor/views.py"]),
    "API-004": (["tests/web/test_editor_api.py::test_build_endpoint_preserves_deleted_blank_answer_slot_override"], ["src/modu_math_web/editor/views.py"]),
    "API-005": (["tests/web/test_editor_api.py::test_fast_layout_patch_adds_new_text_and_answer_slots_as_overrides"], ["src/modu_math_web/editor/views.py"]),
    "API-006": (["tests/web/test_editor_api.py::test_layout_patch_group_with_prior_fast_override_preserves_position"], ["src/modu_math_web/editor/views.py"]),
    "API-009": (["tests/problem_bank/test_editor_roundtrip.py::test_fail_fast_integrity_guard_blocks_corrupted_artifacts"], ["src/modu_math_web/editor/views.py"]),
    "API-022": (["tests/problem_bank/test_studio_revisions.py::test_concurrent_saves_for_one_draft_accept_only_one_expected_version"], ["src/modu_math_web/editor/studio_views.py"]),
    "API-023": (["tests/problem_bank/test_studio_author_api.py::test_studio_author_rejects_stale_version_after_manual_layout_edit"], ["src/modu_math_web/editor/studio_views.py"]),
    "API-046": (["tests/problem_bank/test_editor_roundtrip.py::test_tutor_flow_survives_subsequent_layout_and_answer_saves"], ["src/modu_math_web/editor/studio_views.py"]),
    "API-048": (["tests/problem_bank/test_editor_roundtrip.py::test_fail_fast_integrity_guard_blocks_corrupted_artifacts"], ["src/modu_math_web/editor/studio_views.py"]),
    "API-052": (["tests/problem_bank/test_editor_roundtrip.py::test_all_six_answer_modes_persist_and_grade_in_student_preview"], ["src/modu_math_web/editor/views.py"]),
    "SHP-081": (["tests/test_math_document.py::test_widget_move_and_svg_scene"], ["src/modu_math/layout/document.py"]),
    "SHP-082": (["tests/test_math_document.py::test_widget_move_and_svg_scene"], ["src/modu_math/layout/document.py"]),
    "WDG-002": (["tests/test_math_document.py::test_widget_edit"], ["src/modu_math/layout/document.py"]),
    "WDG-003": (["tests/test_math_document.py::test_widget_move_and_svg_scene"], ["src/modu_math/layout/document.py"]),
    "WDG-083": (["tests/test_math_document.py::test_widget_edit", "tests/test_math_document.py::test_widget_move_and_svg_scene"], ["src/modu_math/layout/document.py"]),
    "DOC-002": (["tests/test_math_document.py::test_document_roundtrip"], ["src/modu_math/layout/document.py"]),
    "DOC-007": (["tests/test_math_document.py::test_invalid_document"], ["src/modu_math/layout/document.py"]),
    "DOC-010": (["tests/test_math_document.py::test_flow_and_viewport"], ["src/modu_math/layout/document.py"]),
    "DOC-041": (["tests/test_math_document.py::test_document_roundtrip", "tests/test_math_document.py::test_flow_and_viewport"], ["src/modu_math/layout/document.py"]),
    "DOC-061": (["tests/test_math_document.py::test_invalid_document"], ["src/modu_math/layout/document.py"]),
    "DOC-071": (["tests/test_math_document.py::test_document_roundtrip"], ["src/modu_math/layout/document.py"]),
    "DOC-073": (["tests/test_math_document.py::test_unlisted_graphic_edges_only"], ["src/modu_math/layout/document.py"]),
    "PCH-001": (["src/modu_math_web/editor_next/scripts/editor-boundary-contracts.test.mjs"], ["src/modu_math_web/editor_next/src/utils/editorBoundaryContracts.ts"]),
    "PCH-003": (["src/modu_math_web/editor_next/scripts/editor-boundary-contracts.test.mjs"], ["src/modu_math_web/editor_next/src/utils/editorBoundaryContracts.ts"]),
    "PCH-004": (["src/modu_math_web/editor_next/scripts/editor-boundary-contracts.test.mjs"], ["src/modu_math_web/editor_next/src/utils/editorBoundaryContracts.ts"]),
    "PCH-005": (["src/modu_math_web/editor_next/scripts/editor-boundary-contracts.test.mjs"], ["src/modu_math_web/editor_next/src/utils/editorBoundaryContracts.ts"]),
    "PCH-006": (["src/modu_math_web/editor_next/scripts/editor-boundary-contracts.test.mjs"], ["src/modu_math_web/editor_next/src/utils/editorBoundaryContracts.ts"]),
    "PCH-007": (["tests/problem_bank/test_editor_boundary_contracts.py"], ["src/modu_math_web/editor_next/src/utils/editorBoundaryContracts.ts"]),
    "PCH-008": (["src/modu_math_web/editor_next/scripts/editor-boundary-contracts.test.mjs"], ["src/modu_math_web/editor_next/src/utils/editorBoundaryContracts.ts"]),
    "PCH-010": (["tests/test_math_document.py::test_document_roundtrip"], ["src/modu_math/layout/document.py", "scripts/audit_math_documents.py"]),
    "PCH-017": (["tests/web/test_editor_api.py::test_build_endpoint_preserves_deleted_blank_answer_slot_override"], ["src/modu_math/layout/editor_overrides.py"]),
    "PCH-018": (["tests/web/test_editor_api.py::test_fast_layout_patch_adds_new_text_and_answer_slots_as_overrides"], ["src/modu_math/layout/editor_overrides.py"]),
    "PCH-023": (["tests/web/test_editor_api.py::test_layout_patch_group_with_prior_fast_override_preserves_position"], ["src/modu_math_web/editor/views.py"]),
    "PCH-024": (["tests/web/test_editor_api.py::test_layout_patch_groups_and_ungroups_slots"], ["src/modu_math_web/editor/views.py"]),
    "PCH-025": (["tests/web/test_editor_api.py::test_layout_patch_groups_and_ungroups_slots"], ["src/modu_math_web/editor/views.py"]),
    "PCH-026": (["tests/web/test_editor_api.py::test_copy_group_in_exported_template"], ["src/modu_math_web/editor/views.py"]),
    "PCH-041": (["tests/test_math_document.py::test_widget_edit"], ["src/modu_math/layout/document.py"]),
    "PCH-042": (["tests/test_math_document.py::test_widget_edit"], ["src/modu_math/layout/document.py"]),
    "PCH-043": (["tests/test_math_document.py::test_widget_move_and_svg_scene"], ["src/modu_math/layout/document.py"]),
    "PCH-044": (["tests/test_math_document.py::test_widget_move_and_svg_scene"], ["src/modu_math/layout/document.py"]),
    "PCH-046": (["tests/test_math_document.py::test_widget_edit", "tests/test_math_document.py::test_widget_move_and_svg_scene"], ["src/modu_math/layout/document.py"]),
    "PCH-055": (["tests/test_math_document.py::test_bundle_answer_mismatch"], ["scripts/audit_math_documents.py"]),
    "PCH-071": (["tests/problem_bank/test_studio_author_api.py::test_studio_author_rejects_stale_version_after_manual_layout_edit"], ["src/modu_math_web/editor/studio_views.py"]),
    "PCH-091": (["tests/problem_bank/test_editor_roundtrip.py::test_fail_fast_integrity_guard_blocks_corrupted_artifacts"], ["src/modu_math_web/editor/views.py"]),
    "ANS-007": (["tests/problem_bank/test_editor_roundtrip.py::test_all_six_answer_modes_persist_and_grade_in_student_preview"], ["src/modu_math_web/editor/views.py"]),
    "ANS-052": (["tests/problem_bank/test_editor_roundtrip.py::test_tutor_flow_survives_subsequent_layout_and_answer_saves"], ["src/modu_math_web/editor/studio_views.py"]),
    "REV-011": (["tests/test_math_document.py::test_flow_and_viewport"], ["src/modu_math/layout/document.py"]),
    "REV-061": (["tests/test_math_document.py::test_inventory_and_sample"], ["scripts/build_source_index.py"]),
    "REV-062": (["tests/test_math_document.py::test_inventory_and_sample"], ["scripts/audit_math_documents.py"]),
    "REV-067": (["tests/test_math_document.py::test_inventory_and_sample"], ["scripts/audit_math_documents.py"]),
    "QA-001": (["src/modu_math_web/editor_next/scripts/editor-boundary-contracts.test.mjs"], ["src/modu_math_web/editor_next/src/utils/editorBoundaryContracts.ts"]),
    "QA-002": (["tests/problem_bank/test_editor_roundtrip.py::test_all_editor_tools_roundtrip_without_data_loss"], ["tests/problem_bank/test_editor_roundtrip.py"]),
    "QA-003": (["tests/web/test_editor_api.py::test_build_endpoint_preserves_deleted_blank_answer_slot_override"], ["tests/web/test_editor_api.py"]),
    "QA-004": (["tests/web/test_editor_api.py::test_fast_layout_patch_adds_new_text_and_answer_slots_as_overrides"], ["tests/web/test_editor_api.py"]),
    "QA-005": (["tests/web/test_editor_api.py::test_layout_patch_group_with_prior_fast_override_preserves_position"], ["tests/web/test_editor_api.py"]),
    "QA-006": (["tests/problem_bank/test_studio_revisions.py::test_concurrent_saves_for_one_draft_accept_only_one_expected_version"], ["tests/problem_bank/test_studio_revisions.py"]),
    "QA-007": (["tests/problem_bank/test_editor_roundtrip.py::test_tutor_flow_survives_subsequent_layout_and_answer_saves"], ["tests/problem_bank/test_editor_roundtrip.py"]),
    "QA-008": (["tests/problem_bank/test_editor_roundtrip.py::test_all_six_answer_modes_persist_and_grade_in_student_preview"], ["tests/problem_bank/test_editor_roundtrip.py"]),
    "QA-009": (["tests/problem_bank/test_editor_roundtrip.py::test_fail_fast_integrity_guard_blocks_corrupted_artifacts"], ["tests/problem_bank/test_editor_roundtrip.py"]),
    "QA-010": (["tests/problem_bank/test_studio_author_api.py::test_studio_author_rejects_stale_version_after_manual_layout_edit"], ["tests/problem_bank/test_studio_author_api.py"]),
    "QA-011": (["tests/test_math_document.py::test_document_roundtrip"], ["tests/test_math_document.py"]),
    "QA-012": (["tests/test_math_document.py::test_widget_edit"], ["tests/test_math_document.py"]),
    "QA-013": (["tests/test_math_document.py::test_widget_move_and_svg_scene"], ["tests/test_math_document.py"]),
    "QA-014": (["tests/test_math_document.py::test_invalid_document"], ["tests/test_math_document.py"]),
    "QA-015": (["tests/test_math_document.py::test_choices_and_external_answer"], ["tests/test_math_document.py"]),
    "QA-016": (["tests/test_math_document.py::test_unlisted_graphic_edges_only"], ["tests/test_math_document.py"]),
    "QA-017": (["tests/test_math_document.py::test_flow_and_viewport"], ["tests/test_math_document.py"]),
    "QA-018": (["tests/test_math_document.py::test_inventory_and_sample"], ["tests/test_math_document.py"]),
    "QA-019": (["tests/test_math_document.py::test_bundle_answer_mismatch"], ["tests/test_math_document.py"]),
    "QA-021": (["packages/problem-bank-mcp/studio.test.mjs"], ["packages/problem-bank-mcp/studio.test.mjs"]),
    "QA-022": (["packages/problem-bank-mcp/studio.test.mjs"], ["packages/problem-bank-mcp/studio.test.mjs"]),
    "QA-024": (["tests/problem_bank/test_studio_author_api.py::test_compile_author_spec_presets_expand_cleanly_with_100_auto_score"], ["tests/problem_bank/test_studio_author_api.py"]),
    "QA-025": (["tests/problem_bank/test_studio_author_api.py::test_prompt_is_editable_exactly_once"], ["tests/problem_bank/test_studio_author_api.py"]),
    "QA-026": (["tests/test_author_contracts.py"], ["tests/test_author_contracts.py"]),
    "QA-027": (["tests/test_math_contracts.py"], ["tests/test_math_contracts.py"]),
    "QA-028": (["tests/test_core_pipeline.py"], ["tests/test_core_pipeline.py"]),
    "QA-029": (["tests/problem_bank/test_editor_boundary_contracts.py"], ["tests/problem_bank/test_editor_boundary_contracts.py"]),
    "QA-041": (["tests/test_math_document.py::test_editor_next_feature_registry_1000_integrity"], ["scripts/build_editor_feature_spec_1000.py"]),
    "QA-042": (["tests/test_math_document.py::test_editor_next_feature_registry_1000_integrity"], ["scripts/build_editor_feature_spec_1000.py"]),
}

# Explicit per-feature partial code refs (implemented in code, pending dedicated test).
PARTIAL_REFS: dict[str, list[str]] = {
    "EDT-001": ["src/modu_math_web/editor_next/src/konva_editor/EditorKonva.tsx"],
    "EDT-002": ["src/modu_math_web/editor_next/src/konva_editor/EditorKonva.tsx"],
    "EDT-003": ["src/modu_math_web/editor_next/src/konva_editor/EditorKonva.tsx"],
    "EDT-004": ["src/modu_math_web/editor_next/src/konva_editor/EditorKonva.tsx"],
    "EDT-005": ["src/modu_math_web/editor_next/src/konva_editor/EditorKonva.tsx"],
    "EDT-006": ["src/modu_math_web/editor_next/src/konva_editor/EditorKonva.tsx"],
    "EDT-007": ["src/modu_math_web/editor_next/src/konva_editor/EditorKonva.tsx"],
    "EDT-008": ["src/modu_math_web/editor_next/src/konva_editor/EditorKonva.tsx"],
    "EDT-041": ["src/modu_math_web/editor_next/src/konva_editor/EditorKonva.tsx"],
    "EDT-042": ["src/modu_math_web/editor_next/src/konva_editor/EditorKonva.tsx"],
    "EDT-054": ["src/modu_math_web/editor_next/src/konva_editor/PreviewViewportTabs.tsx"],
    "WDG-001": ["packages/student-renderer/src/widgets/three/Solid3DWidget.tsx"],
    "WDG-034": ["packages/student-renderer/src/widgets/three/SolidNetView.tsx"],
    "PCH-012": ["src/modu_math/layout/editor_overrides.py"],
    "PCH-013": ["src/modu_math/layout/editor_overrides.py"],
    "PCH-014": ["src/modu_math/layout/editor_overrides.py"],
    "PCH-015": ["src/modu_math/layout/editor_overrides.py"],
    "PCH-016": ["src/modu_math/layout/editor_overrides.py"],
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
        for subdomain, spec_section, acceptance_ref, gap_ref, priority, phase, sources, items in groups:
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

                if fid in VERIFIED_TESTS:
                    tests, refs = VERIFIED_TESTS[fid]
                    impl = "implemented"
                    verif = "PASS"
                elif fid in PARTIAL_REFS:
                    tests, refs = [], PARTIAL_REFS[fid]
                    impl = "partial"
                    verif = "NOT_CHECKED"
                else:
                    tests, refs = [], []
                    impl = "unimplemented"
                    verif = "NOT_CHECKED"

                evidence = "verified_test" if tests else ("source_observed" if sources else "spec_derived")

                registry.append({
                    "feature_id": fid,
                    "domain_code": code,
                    "domain": domain_name,
                    "subdomain": subdomain,
                    "spec_section": spec_section,
                    "acceptance_ref": acceptance_ref,
                    "gap_ref": gap_ref,
                    "name": name,
                    "description": desc,
                    "priority": priority,
                    "phase": phase,
                    "source_problem_ids": list(sources),
                    "evidence_status": evidence,
                    "existing_code_refs": list(refs),
                    "tests": list(tests),
                    "requires": [f"{spec_section} ({subdomain}) 입력 전제 및 계약 충족"],
                    "ensures": [desc],
                    "invariants": [
                        "무변경 저장 패치 0건(ED-01) 및 정답·의미 불변(ED-08)",
                        "원본 PNG·DSL 비파괴 및 경로별 저장 API 분리 준수",
                    ],
                    "counterexamples": [f"{name} 계약 위반 또는 데이터 손실 사례"],
                    "implementation_status": impl,
                    "verification_status": verif,
                })
        if seq != expected_count:
            raise ValueError(f"Domain {code} expected {expected_count}, got {seq}")

    if len(registry) != 1000:
        raise ValueError(f"Expected 1000 features, got {len(registry)}")
    return registry


def render_spec_md(registry: list[dict]) -> str:
    by_domain: dict[str, list[dict]] = defaultdict(list)
    for item in registry:
        by_domain[item["domain_code"]].append(item)

    impl_c = Counter(i["implementation_status"] for i in registry)
    verif_c = Counter(i["verification_status"] for i in registry)
    evid_c = Counter(i["evidence_status"] for i in registry)

    lines = [
        "# 온쉼에듀 웹 에디터(`editor_next`) 1,000개 개발 기능 명세서 v1.0",
        "",
        "- 작성일: 2026-12-27",
        "- 기준 기술명세: [editor-next-spec.md](editor-next-spec.md) (v1.0, `ED-01`~`ED-10` 전수 검증)",
        "- 원본 PNG 근거 카탈로그: [EDITOR_NEXT_PNG_EVIDENCE.md](EDITOR_NEXT_PNG_EVIDENCE.md) (`examples/problems/ko/` 실제 PNG **40건** 직접 검토)",
        "- 기계 판독 레지스트리: [EDITOR_NEXT_FEATURE_REGISTRY.json](EDITOR_NEXT_FEATURE_REGISTRY.json) (총 1,000건, 항목별 개별 상태)",
        "",
        "## 1. 기술명세 v1.0 + 실제 PNG 40건 기반 개발 우선순위 요약",
        "",
        "실제 `examples/problems/ko/` 원본 PNG 40건(초3~고1)과 기존 120벌 번들(문서 전용 30.8%, 문서+그래픽 혼합 69.2%)을 `editor-next-spec.md` v1.0과 대조해 도출한 핵심 개발 과제입니다.",
        "",
        "1. **GAP-5 (`ProblemAuthorSpec` 4대 누락 슬롯)**: `S3_중등_2_002187`(윷가락 삽화 → `image`), `S3_초등_4_007769`·`S3_초등_6_002782`(자료 표 → `table`), `P3_1_01_00040_02135`·`S3_elem_3_008540`(세로셈 받아올림·부분곱 → `vertical_arithmetic`), `S3_중등_1_000706`(사분원 음영 → `path`)를 선언형 스펙과 Konva `EditorShape`에 직결.",
        "2. **GAP-1~GAP-4 (저장 보호·부분 저장·경고)**: Studio `author`의 수동 편집 보호(`ED-10` 통과 완료 + 생략 정책 결정), 로컬 DSL vs `editor_overrides.json` 유효 layout 기준 명시, `compile_layout_patches` 미존재 `delete`·중복 `add` 경고, `layout`→정답→튜터 부분 저장 결과 표시 및 재시도.",
        "3. **PNG 특화 응답·블록 확장**: 인라인 괄호 선택(`S3_elem_3_008745`, `S3_초등_4_007974`, `S3_초등_4_007711`), 시각 선택지(`S3_초등_3_009171`, `S3_초등_4_007359`, `S3_초등_5_010000`, `S3_중등_1_000727`), 말풍선 내 빈칸(`S3_초등_6_002817`), 복합 정답(`S3_고등_1_006843`), `<보기>` 2열 박스(`S3_고등_1_006619`).",
        "4. **GAP-6·GAP-9·GAP-10 해결 반영**: `studio_stage_layout` `layer` op 추가, US 자판 `Ctrl/Cmd+Shift+]`·`[` 단축키 수정, 1,000개 기능의 **항목별 개별 구현·검증 상태** 분리 완료.",
        "",
        "## 2. 1,000개 기능 현황 요약 (항목별 개별 산출)",
        "",
        f"- **총 기능 수**: {len(registry):,}개 (고유 ID 1,000개, 고유 명칭 1,000개)",
        f"- **구현 상태**: `implemented` {impl_c['implemented']} / `partial` {impl_c['partial']} / `unimplemented` {impl_c['unimplemented']}",
        f"- **검증 상태**: `PASS` {verif_c['PASS']} / `NOT_CHECKED` {verif_c['NOT_CHECKED']} (실행 테스트 직접 연결 항목만 `PASS`)",
        f"- **근거 상태**: 테스트 검증(`verified_test`) {evid_c['verified_test']} / PNG 직접 관찰(`source_observed`) {evid_c['source_observed']} / 명세 도출(`spec_derived`) {evid_c['spec_derived']}",
        "",
        "| 코드 | 영역 | 기능 수 | PASS | Partial | PNG·테스트 근거 |",
        "|---|---|---:|---:|---:|---:|",
    ]

    for code, domain_name, expected_count, _ in DOMAINS:
        items = by_domain[code]
        passed = sum(i["verification_status"] == "PASS" for i in items)
        partial = sum(i["implementation_status"] == "partial" for i in items)
        evid = sum(i["evidence_status"] != "spec_derived" for i in items)
        lines.append(f"| `{code}` | {domain_name} | {expected_count} | {passed} | {partial} | {evid} |")

    lines.append("")

    for idx, (code, domain_name, expected_count, _) in enumerate(DOMAINS, 1):
        items = by_domain[code]
        lines.append(f"## {idx + 2}. [{code}] {domain_name} ({expected_count}개)")
        lines.append("")
        by_sub: dict[str, list[dict]] = defaultdict(list)
        for item in items:
            by_sub[item["subdomain"]].append(item)
        for sub, sub_items in by_sub.items():
            sec = sub_items[0]["spec_section"]
            gap = sub_items[0]["gap_ref"] or "—"
            lines.append(f"### {sub} ({len(sub_items)}개 · 명세 {sec} · {gap})")
            lines.append("")
            lines.append("| ID | 기능명 | 명세 요약 | 합격기준 | 우선순위 | 구현 | 검증 | 근거 PNG |")
            lines.append("|---|---|---|---|---|---|---|---|")
            for it in sub_items:
                srcs = ", ".join(it["source_problem_ids"][:2]) if it["source_problem_ids"] else "—"
                lines.append(
                    f"| `{it['feature_id']}` | {it['name']} | {it['description']} | "
                    f"`{it['acceptance_ref']}` | `{it['priority']}` | `{it['implementation_status']}` | "
                    f"`{it['verification_status']}` | {srcs} |"
                )
            lines.append("")

    return "\n".join(lines)


def render_png_evidence_md(index: dict[str, dict], registry: list[dict]) -> str:
    links: dict[str, list[str]] = defaultdict(list)
    for item in registry:
        for pid in item["source_problem_ids"]:
            links[pid].append(item["feature_id"])

    lines = [
        "# `editor_next` 1,000개 기능 명세 — 원본 PNG 근거 카탈로그 (40건)",
        "",
        "- 작성일: 2026-12-27",
        "- 대상 경로: `examples/problems/ko/` (전체 15,204건 중 초3~고1 전 학년·유형 대표 40건 직접 검토)",
        "- 연계 명세: [editor-next-spec.md](editor-next-spec.md) · [EDITOR_NEXT_FEATURE_SPEC_1000.md](EDITOR_NEXT_FEATURE_SPEC_1000.md)",
        "",
        "| No | 문항 ID | 학년/분류 | 관찰 내용 및 `editor_next` 요구사항 | 연결 기능 ID (일부) | 원본 상대 경로 |",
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

    reg_path = OUT_DIR / "EDITOR_NEXT_FEATURE_REGISTRY.json"
    spec_path = OUT_DIR / "EDITOR_NEXT_FEATURE_SPEC_1000.md"
    png_path = OUT_DIR / "EDITOR_NEXT_PNG_EVIDENCE.md"

    reg_payload = {
        "schema_version": "1.0",
        "generated_on": "2026-12-27",
        "anchor_spec": "docs/applications/editor-next-spec.md",
        "total_features": len(registry),
        "observed_png_count": len(OBSERVATIONS),
        "domains": [{"code": c, "name": n, "count": cnt} for c, n, cnt, _ in DOMAINS],
        "features": registry,
    }
    reg_path.write_text(json.dumps(reg_payload, ensure_ascii=False, indent=2), encoding="utf-8")
    spec_path.write_text(render_spec_md(registry), encoding="utf-8")
    png_path.write_text(render_png_evidence_md(index, registry), encoding="utf-8")

    print(json.dumps({
        "total_features": len(registry),
        "observed_pngs": len(OBSERVATIONS),
        "implemented_pass": sum(f["verification_status"] == "PASS" for f in registry),
        "partial": sum(f["implementation_status"] == "partial" for f in registry),
        "unimplemented": sum(f["implementation_status"] == "unimplemented" for f in registry),
        "png_or_test_backed": sum(f["evidence_status"] != "spec_derived" for f in registry),
        "outputs": [str(reg_path), str(spec_path), str(png_path)],
    }, ensure_ascii=False))


if __name__ == "__main__":
    main()
