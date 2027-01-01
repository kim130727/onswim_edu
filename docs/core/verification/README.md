# Verification Engine · 문항 검증

## 1. 목적

오류가 생긴 단계와 문항을 찾아 작성자가 수정하고 같은 조건으로 재검사할 수 있게 한다.

## 2. 담당 범위와 책임

형식 오류, 객체 연결 오류, 정답 불일치, 화면 품질을 구분한다. 수학적 타당성과 원본 재현 여부는 독립 풀이와 시각 검토로 확인한다.

## 3. 현재 구현

**Implemented** — 컴파일러는 출력하는 Semantic·Layout·Renderer JSON을 각각 검사한다. `cross_layer_validate`가 지정되면 그 값이 우선하며, 생략하면 `validate`를 따른다. 기본값은 꺼짐이다. Semantic 출력이 없으면 해당 컴파일 경로의 묶음 검사는 실행되지 않는다.

**Partial** — 오프라인 작성은 정답 동기화와 채점, 품질 점수, 경계 이탈을 검사한다. 화면 전체의 가독성이나 모든 수식의 진위를 자동 판정하지 않는다.

### 검사 등록과 재검증

[실패 사례의 계약화](../../contracts/README.md#실패-사례의-계약화)를 적용한다. [공통 검사기](../../../src/modu_math/pipeline/author_contracts.py)의 `RULES`가 실행 규칙과 오프라인 작성 안내의 단일 원본이다. 아래 단계는 각각 입력이 준비되는 경로에서 실행한다.

| 단계 | 적용 경로 | 검사 범위 |
| --- | --- | --- |
| `requires` | 웹과 오프라인의 `compile_author_spec`에서 프리셋을 펼친 직후 | 도형 치수, 좌표, 분수·대분수·선택 카드의 숫자 분모, 수직선 분할 수를 검사한다. 분할 수는 1~40 사이 정수이며 생략하면 10이다. |
| `ensures` | 공통 `editor_core.validate`와 오프라인 저장 전·재열기 | 문항 ID와 참조, 정답 동기화, 제출 슬롯 대응, 명시한 도형의 교구 선택, 지원 수식의 독립 검산, 배치된 입력란의 경계와 겹침을 확인한다. |
| `invariants` 편집 | Studio 배치 수정과 저작 의도가 명시된 파일 기반 편집기의 재빌드 | 선언한 도형의 유지, 분수 구성 요소와 값, 수직선 눈금의 정렬 및 간격을 확인한다. 배치 편집 중 분자·분모 변경은 거부한다. 수학적 값을 바꾸려면 저작 입력과 정답을 함께 수정해 다시 생성한다. |
| `invariants` 저장 | 오프라인에서 새로 쓰거나 교체한 직후 | 저장 직전과 재열기 후 Semantic·Solvable·Layout·Renderer JSON을 대조한다. 실패하면 쓰기를 취소하고 이전 초안이 있으면 복원한다. 기존 초안을 읽기만 하면 이 단계는 실행하지 않는다. |

1. [회귀 테스트](../../../tests/test_author_contracts.py)에 최소 반례와 예상 사유를 먼저 추가한다. `test_every_registered_rule_detects_its_counterexample`은 등록 ID와 반례 ID의 일치 및 실제 거부 사유를 확인한다. 경계값과 허용 예외는 별도로 검사한다.
2. `Rule`에 버전을 포함한 고유 ID, 단계, 입력 키, 검사 함수, 설명을 등록한다. 규칙 위반은 `Violation`으로 알린다. 필수 입력 부재는 `NOT_CHECKED`, 예상하지 못한 예외는 `ERROR`다. 강제 검사에서 통과하지 못하면 `ContractFailure.report`에 단계별 결과가 남는다.
3. 안전하게 바꿀 수 있는 슬롯 표기만 `repair`로 등록한다. 실패한 규칙에 모두 수정 함수가 있을 때만 복사본에 한 번 적용하고 전제 전체를 다시 검사한다. 숫자 0인 `numerator`를 `num=0`으로 명시하고, `square`·`rectangle` 슬롯은 기존 `rect` 교구로 변환한다. 원의 `radius`는 `r`로 바꾸고 다각형 끝에 반복된 시작 꼭짓점을 한 번 제거한다. 두 치수가 충돌하거나 수정 후에도 유효하지 않으면 거부한다. 원본 spec과 정답은 보존한다.
4. 다음 명령으로 관련 테스트와 기존 문항 감사를 실행한다. 변경한 Python 단위 전체는 `scripts/modu_monorepo.ps1 python-test`로 확인한다.

```powershell
.\.venv\Scripts\python.exe -m pytest tests/test_author_contracts.py tests/test_math_contracts.py tests/test_quality_audit.py tests/dsl/test_manipulative_contracts.py tests/tools/test_offline_author.py tests/web/test_mcp_metrics.py
.\.venv\Scripts\python.exe -X utf8 scripts/audit_author_contracts.py
.\.venv\Scripts\python.exe -X utf8 scripts/audit_author_contracts.py --full
```

[읽기 전용 감사](../../../scripts/audit_author_contracts.py)는 기본적으로 `examples/problems`를 탐색한다. 마지막 인자로 하위 폴더를 지정해 범위를 좁힐 수 있다. DSL을 실행하지 않고 저장된 JSON을 대상으로 스키마와 앞의 두 단계를 검사한다. 저장 전 상태가 필요한 불변조건은 감사 범위에서 제외한다. `author.json`이 없으면 전제는 미검사다. 자동 수정은 메모리에서만 시도한다. 각 줄에는 경로와 결과가, 마지막 줄에는 상태별 건수가 출력된다. 대상이 없거나 전체 통과가 아니면 종료 코드가 1이다.

오프라인 MCP의 원본 조회는 `contracts`에 등록 목록을, 작성 성공은 같은 키에 실행 결과와 수정 내역을 반환한다. 배치에서 계약 위반으로 실패하면 `last.contracts`와 `report`에서 원인을 확인하고 수정 후 `retry`로 실패 건만 다시 대기시킨다. 단건 오류는 기존 오류 메시지로 전달한다. 자동 검사 통과 후에도 원본 대조와 시각 검토를 수행한다.

### 저작 의도와 독립 검산

문항의 `math`는 선택 입력이다. [수학 검사기](../../../src/modu_math/pipeline/math_contracts.py)는 이를 `semantic.metadata.author_math`에서 읽는다. 아래 예에서 `side: 3`은 실제 길이이고 슬롯의 `side: 90`은 논리 좌표계 길이다. 표시 배율은 답을 바꾸지 않는다.

```json
{
  "prompt": "한 변이 3 cm인 정사각형의 넓이를 구하세요.",
  "math": {"object": "square", "slot_id": "s", "operation": "area", "side": 3, "unit": "cm"},
  "slots": [{"kind": "square", "id": "s", "side": 90, "x": 140, "y": 150}],
  "answer": {"value": "9", "unit": "cm²"}
}
```

- `math.object`가 `square`·`rectangle`이면 `rect`, `circle`이면 `circle`, `triangle`이면 세 꼭짓점의 `polygon`을 `slot_id`로 연결한다. 독립 선이나 다른 교구로 대체하면 거부한다. 학생이 각 변을 작도하는 경우에만 `mode: "construction"`과 구체적인 `reason`을 기록한다. 예외 사유의 교육적 타당성은 사람이 검토한다.
- `operation`을 생략하면 도형의 교구와 모양만 검사한다. 넓이 `area`와 둘레 `perimeter`에는 정사각형의 `side` 또는 직사각형의 `width`와 `height`, 길이 단위 `mm`·`cm`·`m`·`km`를 제공한다. 정수, 유한소수, 분수 문자열을 유리수로 비교한다. 넓이 단위에는 `²` 또는 `^2`가 필요하다.
- `answer.independent.v2`는 삼각형과 원의 넓이도 검산한다. `triangle`은 실제 밑변 `base`와 수직 높이 `height`의 곱을 2로 나눈다. `circle`은 반지름 `radius`의 제곱에 명시된 원주율 `pi: "3.14"`를 곱한다. 두 유형 모두 길이는 양수여야 하며 둘레는 지원하지 않는다. [검산 반례](../../../tests/test_math_contracts.py)에는 밑변과 높이의 곱을 그대로 제출한 경우와 원주율을 빠뜨린 경우가 있다.
- 보기·복수 입력이 없는 수치 답에서 지문 전체가 두 수의 사칙연산인 경우를 검산한다. 예를 들어 `2+3은 얼마인가요?`와 `1÷2=?`를 지원한다. 지원하지 않는 지문은 `answer.independent.v2`에 `NOT_CHECKED`와 `required: false`를 남긴다. 일반 작성은 다른 필수 검사를 통과하면 계속할 수 있고, 전체 품질 검사는 미검사로 집계한다.
- DSL의 여섯 도형 객체는 컴파일 시 정의된 모양 옵션, 격자의 행·열, 분할 수와 색칠 수를 검사한다. 자·컴퍼스·표·원 접기·분수 함수에서도 관련 치수와 입력을 검사한다. 표의 빈 셀은 허용하고 행·열을 벗어난 데이터는 거부한다. [DSL 회귀 테스트](../../../tests/dsl/test_manipulative_contracts.py)를 참고한다.
- [상호작용 교구 검사](../../../src/modu_math/pipeline/widget_contracts.py)는 [학생 렌더러의 교구 종류](../../../packages/student-renderer/src/widgets/types.ts)에 맞춰 명시된 속성을 검사한다. 빈 `props`를 사용하는 기존 기본값 모드는 유지한다. 검사 시점은 배치와 렌더러 데이터 검증 단계다. 학생이 실행 중 만든 상태의 정오 판정은 포함하지 않는다.
- 입력란 검사는 위치와 크기가 있는 표시 상태의 `blank`에 적용한다. 경계를 맞댄 입력란은 허용한다. 자유 배치한 그림과 글자의 가독성, 글꼴에 따른 잘림, 모바일 표시 결과는 시각 검토로 확인한다.

| 교구 | 자동으로 거부하는 사례 |
| --- | --- |
| 각도기 | 0 이하의 반지름, 두 끝점이 일치하는 기준선 |
| 그래프 | 뒤집힌 세로축 범위, 잘못된 눈금 간격, 범주와 계열 길이 불일치 |
| 평면도형 | 부족하거나 겹치는 점, 일직선에 놓인 삼각형 꼭짓점 |
| 쌓기나무 | 중복 블록, 정수가 아닌 좌표, 격자를 벗어난 블록 |
| 입체도형 | 양수가 아닌 치수, 변의 길이가 서로 다른 정육면체 |

### 복합 문장제 검산

저장된 정답을 계산에 사용하지 않는다. [검사 사례](../../../tests/test_math_contracts.py)의 묶음에서 일부 빼기, 두 수량을 합쳐 균등 분배하기, 물건 구입 후 거스름돈 구하기는 지문 전체가 지원 문형과 일치할 때 수와 단위를 추출한다. 결과의 `method`는 `word_template`이다.

그 밖의 수치 문장제에서는 저작자가 풀이식을 명시할 수 있다. 아래의 0, 1, 2, 3은 지문에 등장한 수 1.5, 4, 2, 5를 순서대로 가리킨다. 계산식은 (1.5 × 4 − 2) ÷ 5이다.

```json
{
  "prompt": "물 1.5 L가 든 병 4개 중 2 L를 마시고 남은 물을 5명이 똑같이 나누면?",
  "math": {"operation": "word_problem", "expression": ["/", ["-", ["*", 0, 1], 2], 3], "unit": "L"},
  "answer": {"value": "4/5", "unit": "L"}
}
```

`word_expression`은 사칙연산과 지문 수의 참조만 허용한다. 범위를 벗어난 참조, 0으로 나누기, 정답·단위 불일치를 거부한다. 지원 문형과 겹치면 두 계산이 일치해야 한다. 그 외 문형에서는 풀이식이 문장의 뜻을 반영하는지 별도로 확인한다. 지문에 번호·날짜가 섞이면 수의 순서를 확인한다.

### 학생 조작과 교구 상태

[공통 렌더러의 조작 검사](../../../packages/student-renderer/src/widgets/interactionContracts.ts)는 다섯 위젯에서 변경할 상태를 검사한다. 점을 겹치거나 삼각형을 일직선으로 만드는 이동을 막는다. 그래프는 범위 안의 눈금으로 이동하고 각도기는 기준선과 그린 선의 방향을 대조한다. 쌓기나무는 바닥과 격자 경계, 기본 블록, 추가 한도를 지킨다. 단위 정육면체 채우기는 세 치수가 각각 1~8 cm의 정수인 정육면체·직육면체만 있는 경우에 제공한다. 교구의 설정이나 문항 요소가 바뀌면 이전 조작 상태를 재사용하지 않는다. 에디터 패키지에서 `node --test scripts/widget-contracts.test.mjs`로 확인한다.

### 전체 품질 검사와 원본 비교

`--full`은 원본 PNG의 디코딩과 단색 여부를 확인한다. 저장된 산출물이 있는 문항에는 계약, 기존 품질 점수와 경계 이탈, 독립 검산 적용 여부, 원본 비교를 각각 보고한다. `sources.source_only`는 산출물에 대응하지 않는 PNG 수다. 이런 파일은 문항 검증을 마친 것으로 집계하지 않는다. 전체 검사에서 미확인 항목이나 검토 대상이 남으면 종료 코드는 1이다.

[원본 비교](../../../src/modu_math_web/editor/services/visual_comparison.py)는 로컬 Node와 에디터의 `@napi-rs/canvas`를 사용한다. 원본 PNG와 저장한 SVG를 비교하고 SVG가 없으면 렌더러 JSON으로 미리보기를 생성한다. 한글 미리보기는 저장소 글꼴을 사용한다. 외부 참조 등 지원하지 않는 SVG는 미검사로 남긴다. 원본 파일을 바꾸지 않는다.

흰 여백을 제외하고 비율을 유지한 채 32 × 32 영역별 명암 차이의 합을 두 이미지의 잉크량 합으로 나눈다. 차이가 0.10 이하면 `MATCH`, 그 밖에는 `REVIEW`다. 이 수치는 자동 분류용 초기 기준이다. 해설이 함께 인쇄된 원본과 학생용 미리보기는 구성이 다를 수 있다. 작은 수식이나 글자 차이를 놓칠 수 있으므로 유사도만으로 승인하지 않는다. 오프라인 작성·재검사 결과의 `visual_comparison`과 `--full`의 `visual`에서 확인한다.

### 로컬 계약 현황판

로컬 디버그 에디터의 **MCP 현황판 → 문항 계약 검사 → 저장된 문항 검사**에서 [감사 서비스](../../../src/modu_math_web/editor/services/contract_audit.py)를 실행한다. **원본 비교와 품질 검사 포함**을 선택하면 저장본의 원본 비교와 독립 검산 여부도 표시한다. 원본만 있는 PNG의 일괄 검사는 CLI에서 실행한다. 문항별 최종 상태는 검사 오류, 위반, 미검사, 통과 순으로 집계한다. 한 문항에 여러 문제가 있으면 상세 표에 각각 표시한다. 상태와 계약을 필터링하고 DSL이 있는 문항을 열어 수정한 뒤 다시 검사한다. 결과는 마지막 수동 검사 시점의 저장본 기준이며 배치 시도 이력은 별도로 조회한다. 브라우저 검사는 `src/modu_math_web/editor_next`에서 `node scripts/contract-audit.browser.mjs`로 실행한다.

### 실제 학생 화면 캡처 · `render` 계약 · 초안 보정 폐루프

[공통 렌더러 스냅샷](../../../packages/student-renderer/src/renderSnapshot.ts)은 `?studentPreview=1` 프리뷰 경로에서 `screenshot.png`, 그룹화된 `structured.svg`, `snapshot.json`을 추출한다. 일반 학생 앱·웹에디터·MCP 실행 경로에는 브라우저 캡처나 DOM 측정 오버헤드를 넣지 않는다.

- **`render` 단계 규칙** ([author_contracts.py](../../../src/modu_math/pipeline/author_contracts.py)): `render.clipped.v1`, `render.overflow.v1`, `render.overlap.v1`, `render.broken_image.v1`를 독립 `render` 단계로 평가한다. 기존 `requires`·`ensures`·`invariants` 호출에는 영향을 주지 않는다.
- **배치 캡처 · 감사 · 보정 · 비교 CLI**:
  ```powershell
  node scripts/batch_capture.mjs --limit 100 --workers 4 --resume
  .\.venv\Scripts\python.exe -X utf8 -m modu_math.cli audit-render .tmp/review_artifacts/batch
  .\.venv\Scripts\python.exe -X utf8 -m modu_math.cli repair-render .tmp/review_artifacts/batch --apply-draft
  node scripts/verify_repair_draft.mjs --dir .tmp/review_artifacts/batch --dataset .tmp/quality_dataset
  .\.venv\Scripts\python.exe -X utf8 -m modu_math.cli compare-render <before/snapshot.json> <after/snapshot.json>
  ```
- `--apply-draft`는 원본 `renderer.json`과 `problem.dsl.py`를 수정하지 않고 `<target>/draft/renderer.json` 복사본에만 허용된 위치·크기 보정을 적용한다. 재캡처 비교에서 회귀가 감지되면 초안을 `renderer.rejected.json`으로 격리하고 결과 패턴을 품질 데이터셋에 기록한다.
- 오프라인 MCP([server.ts](../../../packages/problem-bank-mcp/server.ts))는 `get_render_snapshot`, `get_screen_svg`, `list_failed_render_problems`, `search_repair_patterns` 읽기 전용 도구로 로컬 산출물만 즉시 조회한다.
- 통합 앱([App.tsx](../../../apps/mobile/src/App.tsx))의 검토·관리자 모드는 [roles.ts](../../../apps/mobile/src/authorization/roles.ts) 권한 가드와 `React.lazy`로 분리하며, 정적 모드(`VITE_STATIC_MODE=true`)에서는 학생 모드만 허용한다.

## 4. 데이터 흐름

DSL 작성 → 개별 JSON 검사 → 설정에 따른 참조 검사 → 작성 경로별 채점과 품질 판정 → 원본 대조 → 수정 후 재검사. 실패 시 문항 ID, 단계, 재현 입력과 사유를 남긴다.

## 5. 입출력 인터페이스

`validate_contract_bundle`은 Semantic·Layout·Renderer를 대조한다. `validate_semantic_solvable_answer_match`는 별도로 정답을 비교한다. 오프라인 `check`는 산출물과 학생 답을 받아 `auto_score`, 최대 4개 감점 사유, 채점·시각 검토 상태를 반환하거나 오류를 발생시킨다.

두 검사 모두 전달된 `problem_id` 사이의 일치를 확인한다. 참조나 답이 같아도 서로 다른 문항이면 `PROBLEM_ID_MISMATCH`와 충돌한 경로·값을 반환하는 예외를 발생시킨다. ID가 없는 정답 조각끼리도 비교할 수 있다. 이때 문항 동일성은 미확인이며 전체 산출물의 필수 키는 개별 스키마에서 검사한다.

## 6. 관련 코드

[참조 검사](../../../src/modu_math/pipeline/validate_contracts.py) · [컴파일 옵션](../../../src/modu_math/pipeline/compile_problem.py) · [작성 검증](../../../src/modu_math_web/problem_bank/editor_core.py) · [품질 점수](../../../src/modu_math_web/problem_bank/scoring.py) · [오프라인 검사](../../../scripts/offline_author.py)

## 7. 테스트와 검증 기준

| 오류 유형 | 재현과 기대 결과 |
| --- | --- |
| 문항 동일성 | [묶음과 정답 비교 테스트](../../../tests/test_core_pipeline.py)에서 한 산출물의 ID만 바꾸면 거부한다. 동일 ID와 기존 정답 조각 비교는 허용한다. |
| 참조 | 없는 의미 ID 또는 배치 ID를 연결하면 [묶음 검사](../../../tests/test_core_pipeline.py)가 실패한다. |
| 정답 | 서로 다른 정답 또는 독립 풀이와 다른 응답을 거부한다. [v1.2 오류 사례](dsl_solvable_v1_2_error_checklist.md)를 참고한다. |
| 품질 | 오프라인 검사에서 점수 판정이 실패하거나 경계 이탈이 있으면 저장 성공으로 처리하지 않는다. [작성 회귀 테스트](../../../tests/tools/test_offline_author.py)로 확인한다. |
| 화면 | 정답이 맞아도 도형과 눈금, 선택지 순서, 입력 위치가 원본과 다르면 수정한다. |

## 8. 알려진 제약

검증 책임이 여러 모듈에 분산되어 있다. 자동 점수는 시각 검토 완료나 배포 승인을 뜻하지 않는다.

## 9. 목표와 개선 방향

[실패 사례의 계약화](../../contracts/README.md#실패-사례의-계약화)를 따른다. **Planned** — 교구 선택과 조작별 불변조건 검사를 확대한다. Rust·WASM 적용과 형식 검증은 검토 대상이다. 현재 실행 경로에서의 도입은 확인되지 않았다.
