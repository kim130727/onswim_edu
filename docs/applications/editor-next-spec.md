# 온쉼에듀 웹 에디터(`editor_next`) 기술명세 v1.0

- 작성일: 2026-12-27
- 기준 커밋: `kim130727/onswim_edu` `c527b7e7` 및 본 문서와 함께 반영된 수정·회귀 테스트
- 대상: `src/modu_math_web/editor_next`, 에디터 API(`/api/editor/`), `packages/problem-bank-mcp`
- 제외: 학생 채점 UI, 교사용 화면, 운영 배포 절차
- 표기:
  - **현재 (`PASS`)**: 코드 확인 및 자동 테스트 실행으로 검증한 동작
  - **요구 (`Planned` / `Policy`)**: 계약을 강화하거나 제품 결정이 필요한 기준
- 관련 문서: [웹 에디터 1,000개 개발 기능 명세서](EDITOR_NEXT_FEATURE_SPEC_1000.md) · [원본 PNG 근거 40건](EDITOR_NEXT_PNG_EVIDENCE.md) · [문서 엔진 1,000개 기능 명세서](../core/document-engine/FEATURE_SPEC_1000.md) · [문항 데이터 계약](../contracts/README.md) · [편집 경계 계약](../../src/modu_math_web/editor_next/src/utils/editorBoundaryContracts.ts)

---

## 1. 목적과 범위

MCP가 생성한 수학 문항을 Konva 웹 에디터(`editor_next`)에서 데이터 손실 없이 열고, 편집하고, 저장하기 위한 입출력 계약·불변조건·합격 기준을 정의한다.

## 2. 구성과 데이터 흐름

MCP는 실행 방식(오프라인 MCP, Studio MCP, Trial MCP)에 따라 서로 다른 저장소에 기록하며, Konva 에디터(`/editor-konva/`)가 이를 이어서 수정한다. 에디터는 문항을 연 경로와 동일한 계열의 API로만 저장해야 한다.

![MCP는 세 경로로 문항을 만들고 에디터가 이어서 고칩니다](assets/editor-next-mcp-flow.png)

```mermaid
flowchart LR
    OfflineMCP["오프라인 MCP (author_offline_problem)"] --> OfflineStore["drafts/offline/문항ID (DSL과 JSON 산출물)"]
    StudioMCP["Studio MCP (studio_author_* / stage_layout)"] --> StudioStore["Studio 초안·리비전 (/api/editor/studio/)"]
    TrialMCP["Trial MCP (update_component / save_problem)"] --> BankStore["문제은행 (problem-bank/rpc/)"]

    OfflineStore --> Editor["Konva 에디터 (/editor-konva/)"]
    StudioStore --> Editor
    BankStore --> Editor
```

- 작성 경로(오프라인 MCP, Studio MCP)는 `ProblemAuthorSpec(JSON)`을 `compile_author_spec`으로 컴파일한다.
- Trial 경로는 기존 문항의 위치·크기·글자만 바꾼다.

| 산출물 | 역할 |
|---|---|
| `ProblemAuthorSpec` | MCP가 보내는 선언형 입력 |
| `layout` | 슬롯·영역. 에디터 패치가 적용되는 대상 |
| `renderer` | `layout`에서 다시 컴파일하는 화면 요소 |
| `semantic`, `solvable` | 정답·채점·의미 정보 |
| `problem.dsl.py` | 오프라인·로컬 파일 경로의 저작 원본 |

---

## 3. API 계약

저장 API는 세 계열이며 동시 수정 방지(잠금) 방식이 서로 다르다. 경로 앞의 `/api/editor/`는 생략한다.

| 계열 | 저장 요청 | 동시 수정 방지 | 결과 |
|---|---|---|---|
| 로컬 파일 | `POST problems/{id}/layout-patch/` `{patches, format, fast}` | 없음 | `{ok, problem_id, applied, dsl}` |
| 문제은행 | `POST problem-bank/editor/{id}/layout-patch/` | `expected_revision` + `expected_digest` | 불일치 시 `409 Conflict` |
| Studio 초안 | `PATCH studio/problems/{id}/draft/` | `parent_revision` + `expected_version` | `{version, parent_revision, artifacts}` |

- **한도**: Studio 패치는 요청당 200개, `tutor_flow`는 200단계, 커밋 사유는 1,000자다.
- **권한**: 문제은행 편집 API에서 교사의 쓰기 요청은 `403`이며(학생 미리보기 제외) Studio 승인 흐름을 사용한다.
- **Trial MCP**: 로컬 주소와 Bearer 토큰만 허용한다. 수정 항목은 `x`, `y`, `width`, `height`, `font_size`, `text`이고, `preview_changes`가 반환한 `receipt`로 `save_problem`을 호출한다. Studio가 설정되면 이 저장은 거부된다.
- **Studio MCP**: `studio_stage_layout`의 `op`는 `add`, `update`, `delete`, `group`, `ungroup`, `layer` 6종을 지원한다 (`layer` op는 `packages/problem-bank-mcp/server.ts`에 반영 완료).
- **충돌 처리 요구**: `409 Conflict` 응답을 받으면 편집 중인 문서를 유지하고, 다시 불러올지 사용자가 결정하도록 한다. 자동 덮어쓰기는 금지한다.

---

## 4. Konva 편집 모델과 현재 기능

에디터는 `layout`을 `EditorShape` 목록으로 변환해 편집하고, 저장 시 변경된 부분만 `LayoutPatch`로 되돌린다.
도형 종류는 `rect`, `circle`, `line`, `connector`, `path`, `text`, `image`, `math`, `baseTenBlock`, `interactiveWidget`, `table`이며 각각 `locked`를 가질 수 있다.

| 영역 | 현재 동작 |
|---|---|
| 도구 단축키 | `V` 선택, `H` 화면 이동, `L` 선, `A` 화살표, `R` 사각형, `O` 원, `P` 삼각형, `T` 텍스트, `M` 수식, `Esc` 선택 도구 |
| 선택·이동 | 다중 선택, `Ctrl/Cmd+A` 전체 선택, 화살표 `1px`, `Shift+화살표` `10px` (잠긴 도형 제외) |
| 편집 | `Delete`/`Backspace` 삭제, `Ctrl/Cmd+C`·`V`·`D` 복사·붙여넣기·복제, `Ctrl/Cmd+L` 잠금 |
| 묶기·순서 | `Ctrl/Cmd+G` 묶기, `+Shift` 해제, `Ctrl/Cmd+]` `[` 앞뒤 한 칸, `Ctrl/Cmd+Shift+]` `[` 맨 앞·맨 뒤 |
| 정렬 보조 | 스냅 안내선, 정렬·균등 분배, 회전 각도 스냅, 다각형 꼭짓점 편집 |
| 되돌리기 | `Ctrl/Cmd+Z`, 다시 실행 `Ctrl/Cmd+Y` 또는 `Ctrl/Cmd+Shift+Z`. 문서 스냅샷 최대 50개이며 문항 로드 시 초기화. 스택이 비면 확인 후 저장된 리비전을 불러옴 |
| 위젯 | `protractor_2d`, `graph_2d`, `geometry_2d`, `voxel_3d`, `solid_3d` |
| 작성 모달 | 세로셈, 곱셈, 나눗셈, 숫자 카드, 시각 자료 |
| 검토 | 원본 이미지 비교, 학생 미리보기, 정답 검수, 튜터 흐름 |

- **단축키 수정 반영**: `EditorKonva.tsx`의 맨 앞·맨 뒤 단축키가 US 자판에서 `Shift+]`(`}`)·`Shift+[`(`{`)를 놓치던 문제를 `event.code === "BracketRight" / "BracketLeft"` 및 `}`·`{` 허용으로 수정했다.
- **비활성 컨텍스트**: 입력란에 초점이 있거나 학생 미리보기·갤러리·플레이그라운드에서는 단축키가 동작하지 않는다. Studio 자동 저장 간격은 서버 설정값(기본 30초, 최소 10초)이다.

---

### 빠른 편집 도구

일반 편집 모드에서 화면 폭이 1200px 이상이면 작업 영역 왼쪽에 선택·글자 추가·사각형 그리기·이미지 추가 버튼이 나타난다. 선택 중인 도구는 전경과 배경이 반전된다. 캔버스 집중 모드와 정답 검수에서는 이 도구 모음을 숨긴다. 기존 상단 도구와 삽입 패널을 계속 사용할 수 있다.

에디터 Vite 개발 서버를 실행하고 에디터 패키지에서 `node scripts/editor-quick-tools.browser.mjs`로 확인한다. 개발 서버 주소가 기본값과 다르면 `MODU_EDITOR_TEST_URL`에 에디터 페이지 URL을 지정한다. 검사는 샘플 데이터와 모의 API를 사용한다.

### 4.1 교구 선택과 속성 편집

아래는 2026-12-31에 [교구 속성 패널](../../src/modu_math_web/editor_next/src/konva_editor/InteractiveWidgetInspector.tsx)에서 확인한 편집 기능이다. 마지막 열은 미리보기에서 수행할 검토 예시다. 교구를 편집할 수 있다는 사실만으로 학생 조작의 자동 채점까지 보장되지는 않는다.

| 교구와 용도 | 편집자가 설정하는 내용 | 미리보기에서 확인할 사례 |
| --- | --- | --- |
| 평면도형 `geometry_2d` · 도형의 성질 탐구 | 동적 삼각형, 각도 측정, 원과 반지름, 대칭 중 선택한다. 대칭은 세로축·가로축·점대칭을 구분한다. 모눈, 각도, 길이·반지름, 삼각형 분류 배지 표시를 조절한다. | 삼각형 종류를 묻는 문제에서 분류 배지가 답을 알려 주지 않는지 확인한다. 대칭 문제는 축 또는 중심이 원본과 일치해야 한다. |
| 각도기 `protractor_2d` · 각도 측정과 수선 작도 | 반지름, 초기 각도(°), 기준선 표시, 90° 수선 긋기 버튼 표시를 설정한다. | 한 변과 기준선의 방향을 대조한다. 학생이 직접 수선을 그어야 한다면 버튼이 풀이 단계를 대신하는지 검토한다. |
| 그래프 `graph_2d` · 항목별 크기와 변화 비교 | 막대·꺾은선·겹쳐 비교 중 선택한다. 제목, 항목별 값, Y축 최솟값과 최댓값, 큰 눈금과 작은 눈금, 축 생략 물결선을 조절한다. | 최솟값이 50인 그래프에서 55를 읽을 때 0부터 시작하는 축으로 오해할 여지가 있는지 확인한다. |
| 쌓기나무 `voxel_3d` · 층별 구조와 투영 탐구 | 가로·세로 칸 수와 최대 층을 정한다. 층별 칸을 편집하거나 층을 채우고 비우며 아래층을 복사한다. 초기 시점, 색상, 학생 추가 가능 블록 수(0~20), 시점 버튼과 투영도 표시를 설정한다. | 같은 칸에 두 개를 쌓으면 위에서 한 칸, 앞에서 두 층이 보여야 한다. 관찰만 요구할 경우 추가 가능 수를 0으로 설정하고 동작을 확인한다. |
| 입체도형 `solid_3d` · 치수와 부피 비교 | 직육면체·정육면체·원기둥·삼각기둥·경사 사각기둥을 추가하거나 삭제한다. 도형별 치수와 X·Y·Z 위치를 조절하고 겹쳐 비교와 1 cm³ 단위정육면체 채우기를 허용할 수 있다. | 원기둥의 밑면 입력값은 지름이다. 원본 반지름이 3 cm이면 지름 6 cm로 설정한다. 직육면체는 2×3×4 cm일 때 단위정육면체 24개와 대응하는지 확인한다. |

속성 패널은 선택한 위젯의 `kind`로 편집기를 고른다. 변경 시 위젯의 나머지 필드를 유지하고 `props`를 교체해 `onChangeWidget`으로 전달한다. 기본값과 정규화는 `@modu/student-renderer`의 공개 함수를 사용한다. 위젯 이름을 그대로 저작 도구의 슬롯 종류로 사용할 수 있는지는 해당 도구의 입력 계약에서 확인한다.

### 4.2 지문 편집과 정답 검수

대화형 문항은 인물의 대사를 캔버스에 유지한다. 예를 들어 “두 사람의 말을 읽고 답하세요”는 문제지문이고 각 인물이 제시한 조건은 말풍선에 들어간다. [대화 프리셋 생성 코드](../../src/modu_math_web/problem_bank/editor_core.py)는 `dialogue`의 첫 화자에 대해 슬롯 ID 뒤에 `.sp0.avatar`(인물), `.sp0.balloon.body`(말풍선), `.sp0.balloon.text`(대사)를 붙인다. 이름이 있으면 `.sp0.name`을 추가한다. 대사 안의 숫자와 단위는 문제의 조건이므로 미리보기에서 원본과 대조한다.

1. 원본과 비교해 조건과 지시는 문제지문에, 눈금이나 치수는 해당 교구에 남긴다. [배치 예시](../specs/editor-app-mcp.md#세-영역의-구분-기준)를 참고한다.
2. [정답 검수 패널](../../src/modu_math_web/editor_next/src/konva_editor/AnswerReviewPanel.tsx)의 ‘정답 영역 지문 편집’에서 학생에게 보이는 문구를 확인한다. 고정 문구와 학생이 입력할 값을 구분한다.
3. [검수 코드](../../src/modu_math_web/editor_next/src/konva_editor/answerReview.ts)가 인식하는 `answer.presentation.mode`는 패널 입력(`panel_input`), 캔버스 빈칸(`canvas_slots`), 선택지(`choice`), 캔버스 선택(`canvas_select`)이다. 그림을 고르는 문제와 그림을 보고 숫자를 쓰는 문제는 응답 위치가 다르다.
4. 학생 미리보기에서 각 입력 위치를 확인한다. 몫과 나머지처럼 답이 여러 개라면 정답과 순서를 바꾼 오답을 모두 시험한다. 저장 후 다시 열어 교구 설정과 응답 연결을 대조한다.

## 5. 저장 계약과 불변조건

### 5.1 로컬 파일 경로 저장 분기

- 에디터는 `format: false, fast: true`로 저장한다. 지원되는 패치는 `problem.editor_overrides.json`에 누적되고 `problem.dsl.py` 원본은 유지되며, 빌드 시 오버라이드가 덧씌워진다.
- 요청에 `group`·`ungroup`, `points`가 든 값, 오버라이드가 지원하지 않는 필드나 추가 종류가 하나라도 포함되면 해당 요청 전체가 DSL 원본 수정으로 처리된다.
- 따라서 DSL 파일만 직접 읽으면 화면의 최신 상태와 다를 수 있으므로, 읽기 도구는 오버라이드가 적용된 유효 `layout`을 기준으로 삼아야 한다.

### 5.2 Studio 컴파일 경로 (`compile_layout_patches`)

| 경우 | 현재 동작 |
|---|---|
| 없는 슬롯 `update` | 오류 |
| 없는 슬롯 `delete` | 오류 없이 건너뜀 (`applied`에 미포함) |
| 이미 있는 ID로 `add` | 기존 슬롯을 덮어씀 |
| `__canvas__` 대상 `update` | 캔버스 너비·높이 변경 |
| 컴파일 후 | `renderer` 재생성, `tutor_flow` 유지, SVG 비움, 의미 계약 검사 |
| 보이는 슬롯이 `renderer`에서 누락 | 데이터 손실 방지를 위해 저장 중단 |

### 5.3 불변조건 (요구 및 계약)

1. 아무것도 바꾸지 않고 저장하면 패치가 **0개**여야 한다 (`ZERO_DIFF_ROUND_TRIP`).
2. 복합 도형의 편집·삭제는 `sourceSlotIds`가 가리키는 실제 슬롯에만 적용한다 (`COMPOSITE_SOURCE_SLOT_IDS`).
3. 정답 입력칸과 정답 데이터는 배치 수정으로 사라지거나 바뀌지 않아야 한다.
4. 패치의 `applied` 수가 요청보다 적으면 사용자에게 알려야 한다.
5. 저장이 부분 성공하면(`layout` → 정답 검수 → 튜터 흐름 순차 저장) 무엇이 저장됐는지 표시하고 실패 단계만 재시도할 수 있어야 한다.

---

## 6. MCP 생성 결과 요구사항

### 6.1 입력 한도 (현재 `compile_author_spec`)

- 캔버스 기본 `900×600`, 각 변 `200–2000`, 슬롯 200개 이하. 슬롯 ID 중복과 미지원 종류는 오류다.
- **기본 종류**: `text`, `text_box`, `rect`, `polygon`(점 3개 이상), `line`, `circle`, `choice`(보기 2개 이상), `blank`, `interactive_widget`, `solid_3d`, `net_2d`
- **프리셋**: `fraction`, `mixed_fraction`, `choice_card`, `pattern_block`, `number_line`, `dimension_arc`, `arrow`, `right_angle`, `math_expr`, `tape_diagram`, `math_flow`, `dialogue`
- **현재 미지원**: `image`, `table`, `path`, 세로셈 전용 종류는 없다. 세로셈 카드는 기본 도형·텍스트로 조립해야 하며, 사진·삽화가 필요한 문항은 선언형 입력만으로 재현할 수 없다.

### 6.2 생성 요구

1. `prompt`는 편집 가능한 슬롯으로 정확히 한 번 나타나야 한다.
2. 글자, 도형, 보기, 정답 입력칸을 각각 별도 슬롯으로 두고 의미 있는 슬롯 ID를 사용한다.
3. 문제에 일부러 틀리게 적힌 값은 원문 그대로 옮기며 임의로 계산해 고치지 않는다.
4. 도형의 관계(평행, 교점, 현)는 원본 좌표를 따르며 거의 평행한 선을 임의로 평행하게 맞추지 않는다.
5. 정답은 `answer`에 넣고 `test_answer`로 채점을 확인한다.

### 6.3 재생성(재작성) 보호 정책

| 경로 | 현재 동작 | 요구 |
|---|---|---|
| 오프라인 재작성 | DSL과 산출물을 새로 만들고 기타 파일은 복사 | 수동 수정(`editor_overrides.json`)이 있으면 먼저 알리고, 잔존 오버라이드가 새 배치와 호환되는지 확인 |
| Studio `author` | `spec`을 새로 컴파일해 초안 교체 (`expected_version` 전달 시 불일치하면 `409 Conflict`, 생략 시 현재 버전 사용) | 수동 수정이 있는 초안에는 `expected_version` 필수화 검토 |
| Studio `author-revision` | `expected_revision`·`expected_digest` 확인 후 새 리비전 저장 | 승인·게시된 문항 차단 유지 |

---

## 7. 합격 기준 및 실행 검증 결과 (ED-01 ~ ED-10)

모든 10개 합격 기준에 대해 저장소 자동 테스트를 실행·검증했으며, 누락되었던 **ED-05(오버라이드+묶기 혼합)** 및 **ED-10(수동 편집 후 구버전 재작성 차단)** 회귀 테스트를 추가해 통과를 확인했다.

| ID | 동작 | 기대 결과 | 실패 반례 | 검증 테스트 | 결과 |
|---|---|---|---|---|---|
| `ED-01` | MCP 문항을 열고 그대로 저장 | 패치 0개 | 좌표 반올림만으로 `update` 발생 | `src/modu_math_web/editor_next/scripts/editor-boundary-contracts.test.mjs` | **PASS** |
| `ED-02` | 도형 종류별 이동·크기 변경 후 재열기 | 값 유지, 다른 슬롯 불변 | 복합 도형 일부만 이동 | `tests/problem_bank/test_editor_roundtrip.py::test_all_editor_tools_roundtrip_without_data_loss` | **PASS** |
| `ED-03` | 추가 후 삭제, 저장, 빌드 | 삭제한 요소가 다시 나타나지 않음 | override에 남아 부활 | `tests/web/test_editor_api.py::test_build_endpoint_preserves_deleted_blank_answer_slot_override` | **PASS** |
| `ED-04` | 새 텍스트·정답칸 추가 (`fast`) | override에 기록되고 빌드에 반영 | 저장 성공 표시 후 누락 | `tests/web/test_editor_api.py::test_fast_layout_patch_adds_new_text_and_answer_slots_as_overrides` | **PASS** |
| `ED-05` | `fast` override 후 묶기·해제 저장 및 빌드 | DSL 경로로 묶기 반영 + 기존 override 위치 유지 | 묶은 뒤 예전 위치로 복귀 | `tests/web/test_editor_api.py::test_layout_patch_groups_and_ungroups_slots`, `test_layout_patch_group_with_prior_fast_override_preserves_position` | **PASS** |
| `ED-06` | 두 창에서 같은 초안 저장 | 하나만 성공, 다른 쪽은 `409` 충돌 | 뒤의 저장이 조용히 덮어씀 | `tests/problem_bank/test_studio_revisions.py::test_concurrent_saves_for_one_draft_accept_only_one_expected_version` | **PASS** |
| `ED-07` | 튜터 흐름 저장 후 배치·정답 저장 | 튜터 흐름 유지 | 단계 소실 | `tests/problem_bank/test_editor_roundtrip.py::test_tutor_flow_survives_subsequent_layout_and_answer_saves` | **PASS** |
| `ED-08` | 정답 방식 6종 저장 후 학생 미리보기 채점 | 정답 통과, 오답 거절 | 배치 수정 후 채점 불가 | `tests/problem_bank/test_editor_roundtrip.py::test_all_six_answer_modes_persist_and_grade_in_student_preview` | **PASS** |
| `ED-09` | 손상된 산출물 저장 시도 | 저장 중단, 기존본 유지 | 일부만 기록 | `tests/problem_bank/test_editor_roundtrip.py::test_fail_fast_integrity_guard_blocks_corrupted_artifacts` | **PASS** |
| `ED-10` | 수동 배치 편집 후 구버전으로 MCP 재작성 | `409 Conflict` 반환, 수동 수정 보존 | 수정 내용이 알림 없이 소실 | `tests/problem_bank/test_studio_author_api.py::test_studio_author_rejects_stale_version_after_manual_layout_edit` | **PASS** |

---

## 8. 빈틈 해결 현황 및 결정 필요 사항

| 우선 | 항목 | 상태 | 영향 / 조치 내용 |
|---:|---|---|---|
| 1 | Studio `author`가 `expected_version` 생략 시 초안 교체 | **결정 필요** | 구버전 전달 시 `409` 차단은 `ED-10`으로 검증 완료. `expected_version` 생략 자체를 금지할지 정책 결정 필요 |
| 2 | 로컬 DSL과 `editor_overrides.json` 이원화 | **정책 유지 / 문서화** | 읽기 API·도구는 유효 `layout`을 기준으로 사용하도록 명시 |
| 3 | 없는 슬롯 `delete` 무시, 중복 ID `add` 덮어쓰기 | **결정 필요** | 기존 호출자 호환성 검토 후 경고 필드(`warnings`) 반환 또는 엄격 오류 전환 결정 |
| 4 | 부분 저장 (`layout` → 정답 → 튜터) | **결정 필요** | 단일 트랜잭션 API 통합 또는 프론트엔드 단계별 저장 결과·재시도 UI 도입 |
| 5 | `ProblemAuthorSpec`에 `image`, `table`, 세로셈 없음 | **설계 반영** | [FEATURE_SPEC_1000.md](../core/document-engine/FEATURE_SPEC_1000.md) 2단계 우선 확장 범위로 등록 |
| 6 | `studio_stage_layout`에 `layer` op 누락 | **해결 완료** | `packages/problem-bank-mcp/server.ts`에 `layer` op 추가 및 빌드 완료 |
| 7 | `reading_order` 편집 UI 미지원 | **결정 필요** | 접근성/낭독 순서 편집을 `editor_next` 범위에 포함할지 결정 |
| 8 | 되돌리기(Undo) 문서 스냅샷 50개 | **현행 유지 권장** | 메모리 병목이 실측될 때 명령 단위 이력으로 전환 재검토 |
| 9 | 1,000개 기능 명세 상태의 10개 묶음 단위 일괄 부여 | **해결 완료** | `scripts/build_feature_spec_1000.py`를 항목별 테스트·코드 참조 기반 상태로 분리 갱신 |
| 10 | `Ctrl/Cmd+Shift+]` `[` 단축키 US 자판 `}` `{` 미인식 | **해결 완료** | `EditorKonva.tsx`에서 `event.code` 및 `}`/`{` 키를 함께 검사하도록 수정 |
