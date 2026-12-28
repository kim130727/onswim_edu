# Editor Contract First MathMD v0.2 규격서

- 작성일: 2026-12-28
- 연계 문서: [웹 에디터(`editor_next`) 기술명세 v1.0](../applications/editor-next-spec.md) · [수학 Markdown 및 양방향 MCP 설계 검토서](온쉼에듀%20수학%20Markdown%20및%20양방향%20MCP%20설계%20검토서.md)
- 검증기 구현: [mathmd_v02_contract.py](../../src/modu_math/pipeline/mathmd_v02_contract.py)
- 예제 모음: [examples/mathmd-example/v0.2/](../../examples/mathmd-example/v0.2/)

---

## 1. 설계 원칙 (Editor Contract First)

MathMD v0.2는 문항의 수학적 내용(**What**)과 `editor_next` API·MCP 실행 분류 및 명령(**How**)을 **하나의 읽기 쉬운 Markdown 문서 안에서 4개의 표준 계약 블록**으로 분리해 기술한다.

1. **사람과 AI의 공동 편집**: Raw `layout.json` 1줄 덤프 대신, 누구나 읽고 고칠 수 있는 Markdown 표를 정본 인터페이스로 사용한다.
2. **에디터 기능 100% 보존**: `editor_next`의 정답 방식 6종, `EditorShape` 11종, 위젯 5종, `LayoutPatch` 6종(`add`/`update`/`delete`/`group`/`ungroup`/`layer`) + `lock`/`verify`, `tutor_flow`를 누락 없이 표현한다.
3. **계약 우선 검증**: `answer_mode`와 캔버스 슬롯·정답·반례 간의 불변조건을 파싱 단계에서 즉시 검증한다.
4. **학생 배포 격리**: `## 에디터 명령`, `## 검증 사례`, `## 해설` 및 `의도(메모)` 열은 학생 배포 JSON에 절대 포함하지 않는다.

---

## 2. 4대 필수 계약 블록

### 블록 1. Frontmatter + `## 1. 에디터 실행 분류`

| 필수 키 | 허용 값 | 역할 |
| --- | --- | --- |
| `mode` | `author` · `patch` · `review` | 신규 컴파일 / 부분 패치 / 읽기 전용 검토 |
| `target_api` | `offline` · `studio_draft` · `problem_bank` | 저장 API 계열 일치 강제 (명세 3장) |
| `answer_mode` | `short_answer` · `multiple_choice` · `multi_select` · `ox_choice` · `canvas_blank` · `interactive_widget` | `editor_next` 정답 방식 6종 (`ED-08`) |
| `canvas_mode` | `document_only` · `hybrid` | 순수 문서 흐름 vs 지문+캔버스 혼합 |
| `components` | `EditorShape` 11종 / 위젯 5종 / 프리셋 목록 | Component First 상위 교구 선언 |
| `guards` | `zero_diff`, `lock_answer`, `expected_version`, `exclude_solution` | 저장 전 강제할 경계 계약 |

### 블록 2. `## 2. 문제 및 캔버스 구성`

- 학생에게 표시할 발문(`> ...`)과 캔버스 요소 표를 기술한다.
- 캔버스 요소 표 열: `요소 ID` | `에디터 종류` | `역할` | `핵심 속성 / 파라미터` | `편집·잠금`
- 원본 PNG의 정답 표시·해설 전용 그림은 `## 2`에서 제외하고 `## 5. 해설 및 튜터 흐름`으로 격리한다.

### 블록 3. `## 3. 응답·채점 계약`

`answer_mode`에 따라 아래 계약을 강제한다.

- **`short_answer`**: `응답 ID` | `입력 위치(document)` | `고정 텍스트/단위` | `정답` | `허용 동치`
- **`multiple_choice` / `multi_select` / `ox_choice`**: `보기 ID` | `표시 라벨` | `연결 캔버스 대상` | `정답 여부` (`multi_select`는 2개 이상 보기와 1개 이상 정답 필수)
- **`canvas_blank`**: `슬롯 ID` | `위치/역할` | `입력 방식(canvas)` | `Tab 순서` | `정답` | `채점 규칙` (유일한 양수 Tab 순서 필수, 장식 `□` 제외)
- **`interactive_widget`**: `위젯 ID` | `허용 조작` | `정답 상태` | `채점 기준`

### 블록 4. `## 4. 에디터 실행 명령` + `## 5. 검증 사례`

- `## 4. 에디터 실행 명령` 표 열: `#` | `명령` | `대상` | `변경 내용` | `의도`
- 허용 명령(`op`): `add`, `update`, `delete`, `group`, `ungroup`, `layer`, `lock`, `verify`
- `## 5. 검증 사례` 표 열: `구분` (`정답` / `오답 반례`) | `제출 답안` | `기대 판정` (`PASS` / `FAIL`) | `검증 사유`
  - 모든 문항은 **정상 답안 1건 이상 + 오답 반례 1건 이상**을 함께 기록해 `ED-08` 학생 미리보기 채점을 자동 검증한다.
