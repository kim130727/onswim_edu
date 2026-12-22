# 온쉼에듀 Contract First Python DSL 통합 개발 기획서

**OnSwim Edu · Contract-Driven Mathematical DSL**  
버전: v1.0 (설계 제안) | 작성일: 2026-12-21  
대상: Core DSL, Semantic Engine, Rendering Engine, Verification Engine, MCP, Harness, Studio, 학생·검토 앱

> 수학적 의미를 먼저 정의하고, 검증된 교구를 선택하며, 실행 가능한 계약을 통해 문항을 제작하고 검증한다. AI의 자유로운 구현을 최소화하고 사람이 정의한 계약의 준수 여부를 시스템이 확인한다.

## 0. 요약 및 의사결정

구현 범위와 검사 실행법은 [검사 등록과 재검증](../core/verification/README.md#검사-등록과-재검증)을 따른다. 아래의 교구별 계약, 별도 스키마와 단계별 수용 기준은 설계 제안이다.

온쉼에듀의 기존 Python DSL을 유지하면서 Rattle의 사전조건(requires), 사후조건(ensures), 불변조건(invariants) 개념을 적용한다. Component First를 단순한 작성 권장 사항이 아닌 **실행 가능한 Component Selection Contract**로 승격한다.

- **권장:** 현행 엔진과 데이터 계약을 재사용하여 작은 Contract Layer를 추가한다.
- **비권장:** Rattle로 언어 전환, 새 컴파일러 개발, 엔진 전체 이동, 기존 2만 문항 일괄 재작성, 별도 계약 서버·DB 도입.
- **장기 목표:** 문항 20,000개 이상을 지속적으로 저작·검증·배포할 수 있는 계약 기반 생산 체계.
- **첫 번째 완료 조건:** 직사각형 넓이 문항에서 정상 교구는 통과하고, 독립 선 4개로 직사각형을 대신한 경우 정확한 오류 코드로 거부하며, 정당한 작도 예외는 통과하는 수직 슬라이스를 완성한다.
- **중요:** 자동 계약 통과는 원본 재현, 교육적 타당성 및 최종 배포 승인과 동의어가 아니다.

### 확인 근거 및 범위

본 기획서는 저장소의 README, AGENTS.md, docs/contracts/README.md, schema/contract/README.md, docs/core/{semantic,rendering,verification}/README.md, docs/orchestration/harness.md 및 validate_contracts.py의 일부를 확인한 결과와 사용자와의 논의를 토대로 한다. 저장소의 전체 코드 실행·테스트·교구 목록 전수조사는 하지 않았다. 아래 신규 API·파일명·규칙은 구현 제안이며 실제로 존재하는 API로 간주하지 않는다. 공유 Notion 문서는 로그인 제한으로 본문을 열지 못했으며 사용자가 대화에 제공한 Component Selection Contract 내용을 반영했다.

## 1. 배경 및 목표

### 1.1 해결할 문제

1. 시각적으로 같은 결과를 AI가 여러 방식으로 조립하여 DSL 표현이 일관되지 않음.
2. 사각형을 개별 Line 4개로 그릴 경우 객체 의미·속성·관계가 손실되고 편집이 복잡해짐.
3. 20,000개 규모에서 전체 코드·교구 지침을 매번 모델에 읽히고 고급 모델로 전체 검수하면 비용과 시간이 커짐.
4. JSON 스키마 준수나 교차 참조 일치만으로 수학적 정답이나 원본 일치가 보장되지는 않음.
5. MD 규칙과 실제 검증 코드가 따로 관리되면 규칙 변경이 프로그램에 반영되지 않을 수 있음.

### 1.2 설계 원칙

| 원칙 | 결정할 내용 | 강제 방법 |
|---|---|---|
| Contract First | 생성 전후 준수 조건 | 공통 계약과 실행 검사 |
| Semantic First | 수학적 대상의 의미·관계 | DomainObject, 수식·조건·정답 |
| Component First | 적합한 전용 교구 | 선택 계약, 교구 레지스트리 |
| Verification First | 통과·실패의 명확한 기준 | 사전에 작성한 정상/반례 테스트, 자동 검사 |
| Regression First | 발견된 오류의 재발 방지 | [실패 사례의 계약화](README.md#실패-사례의-계약화)에 따른 회귀 검사 |

사용자가 정의한 핵심 원칙: 동일한 수학적 의미를 표현하는 검증된 상위 컴포넌트가 존재한다면, 하위 기본 요소를 조합하여 재구현하지 않는다. 컴포넌트 선택은 Contract를 따르고 Verification Engine에서 준수 여부를 검증한다.

### 1.3 Rattle에서 참고하는 것과 하지 않는 것

Rattle은 Rust 계열의 연구용 언어로 전제·사후 조건을 형식 논리와 증명 의무로 표현한다. 온쉼에듀는 그 사상을 도메인 전용 저작 제약으로 활용한다. Python 런타임 검사, JSON 검증, 속성 기반 테스트가 Rattle의 형식적 증명과 동일한 보증을 제공한다고 주장하지 않는다. Rattle 도입이나 Rust/WASM 전환은 이번 MVP 범위에서 제외한다.

## 2. 현재 아키텍처와 확장 범위

| 영역 | 현행 저장소 위치 / 확인된 기능 | 이번 제안 |
|---|---|---|
| 저작 원본 | problem.dsl.py가 공식 저작 SSOT | 계약 참조와 선택 규칙 추가 |
| Semantic | src/modu_math/dsl/, src/modu_math/semantic/, src/modu_semantic/ | 의미 객체·교구 대응 검증 |
| Rendering | src/modu_math/layout/, src/modu_math/renderer/, packages/student-renderer/ | 상위 객체에서 기본 도형으로 안전하게 변환, 출처 추적 |
| Verification | src/modu_math/solvable/, src/modu_math/pipeline/validate_contracts.py | 로직 계약 실행기, 진단 코드 연결 |
| 데이터 계약 | schema/, schema/contract/, packages/student-renderer/src/types.ts | 기존 스키마 유지, 새 규칙 스키마 분리 |
| MCP | packages/problem-bank-mcp/ | 문항 유형별 계약 조회 및 제출 검증 |
| Harness | scripts/offline_author.py, scripts/offline_metrics.py, .agents/, tools/ | 계약 선택·실패 재시도·토큰/시간 계측 |
| Studio | src/modu_math_web/editor_next/ | 계약 오류 표시, 의미 객체 단위 편집 |
| 학생·검토 앱 | apps/mobile/, 공통 student-renderer | 기존 renderer.json 기반 배포 유지 |

README상 현재 컴파일러는 Semantic·Layout·Renderer 형식 검사를 수행하고 옵션에 따라 교차 참조를 검사한다. 기존 validate_contracts.py는 semantic ID, layout source_ref, renderer refs 등을 검증한다. 이러한 **데이터 계약**과 새 **저작/행동 계약**은 목적이 다르므로 구분하되 한 검증 파이프라인으로 연결한다.

기존 AGENTS.md에 따라 경로를 재편하지 않고 앱별 직접 import를 금지하며, 공통 렌더러와 schema/를 복제하지 않는다. 운영 환경과 배포 설정은 본 기획의 변경 대상이 아니다.

## 3. 목표 아키텍처

```mermaid
flowchart TD
    A["원본 PNG / 문항 ID"] --> B["Harness: 판독·독립 풀이"]
    R["Contract Registry + Component Catalog"] --> B
    B --> M["MCP: 관련 계약과 교구 API만 제공"]
    M --> D["AI: 표준 ProblemAuthorSpec / Python DSL"]
    D --> P["사전조건 + 작성 구조 검사"]
    P --> S["Semantic Engine"]
    S --> V["수학·컴포넌트 의미 검사"]
    V --> L["Layout / Renderer 생성"]
    L --> Q["기존 JSON/교차 검증 + 사후조건"]
    Q --> T{"자동 검사"}
    T -->|FAIL| F["구조화 오류: 제한된 수정"]
    F --> D
    T -->|PASS 또는 WARN| H["원본 대조·독립 풀이·시각 검토"]
    H --> O["승인된 리비전 / 배포"]
```

계약은 엔진이 공통으로 의존하는 규칙·형식의 단일 공급원이다. Registry는 계약을 읽고 유효성을 확인하며, Verification이 실행하고, Harness는 결과에 따라 작업을 배정한다. Semantic과 Rendering이 서로 또는 Django·MCP에 직접 의존하도록 만들지 않는다.

## 4. Contract 모델

### 4.1 규칙 유형

| 유형 | 설명 | 검사 시점 | 대표 사례 |
|---|---|---|---|
| requires | 생성 입력/환경의 전제조건 | DSL 실행 전 또는 의미 모델 확정 시 | 길이 양수, 변수 범위, 지원 교구 |
| component_selection | 의미와 저작 교구의 대응 | 저작 구조 및 Semantic↔Layout 검사 | rectangle → Rectangle |
| invariants | 각 유효한 상태에서 유지되는 조건 | 컴파일 후, 편집·재생성 후, 승인 직전 | 객체 ID, 직각, 단위 일관성 |
| ensures | 결과가 만족해야 하는 사후조건 | semantic/solvable/layout/renderer 생성 후 | 넓이 정답, 입력 연결 |
| forbids | 피해야 할 구조·행위 | 정적/의미 검증 | 전용 교구 우회 구현 |
| exceptions | 명시적으로 승인된 예외 | 해당 문항 검증 과정 | 선분 연결 작도 문항 |

### 4.2 강제 수준과 상태

- MUST: 위반 시 FAIL, 승인 불가.
- SHOULD: 위반 시 WARN, 근거를 검토하도록 표시.
- MAY: 선택적 규칙.
- PASS: 실행된 해당 규칙을 만족.
- FAIL: 실행 결과 불만족.
- WARN: 권고 위반 또는 사람이 확인할 요소.
- NOT_CHECKED: 검사 입력 부족/지원 불가. MUST 규칙이면 승인 차단.
- ERROR: 검사기 자체 오류, 통과로 간주 금지.

문항의 운영 상태(미작성·미검토·수정·완료)와 자동 규칙 판정은 별개로 보존한다.

### 4.3 계약의 식별과 버전

형식: domain.concept.operation.vN (예: geometry.rectangle.area.v1). 계약 ID, 스키마 버전, 문항 리비전, 렌더러 버전을 분리한다. 공통 계약은 작은 규칙 조합으로 재사용하고, 필요한 경우에만 명시적 상속을 적용한다. 상속 순환·중복 rule_id·조건 충돌은 등록 단계에서 거부한다. 새 의미나 판정 변화는 버전을 올리고 기존 버전은 이전 문항 재현용으로 보존한다.

## 5. Component Selection Contract

### 5.1 우선순위

1. 전용 수학교구: 시계, 수직선, 분수 모형, 각도기, 표, 그래프.
2. 의미 기반 도형: 직사각형, 정사각형, 삼각형, 원, 다각형.
3. 기본 요소: 적절한 상위 교구가 없거나, 교육 목표 자체가 구성·작도일 때만 허용.

| 수학적 의미 | 권장 canonical 교구 후보 | 지양할 저작 방식 |
|---|---|---|
| 직사각형 | Rectangle | Line 4개, 일반 Polygon으로 우회 |
| 정사각형 | Square | Line 4개 |
| 일반 사각형 | Quadrilateral | 독립 Line 4개 |
| 삼각형 | Triangle | Line 3개 |
| 원 | Circle | 다수의 선분 |
| 각도 | Angle | 선과 호 개별 조립 |
| 표 | Table | 선과 텍스트 수동 배치 |
| 수직선 | NumberLine | 눈금·축 수동 구성 |
| 시계 | Clock | 원·바늘 개별 생성 |
| 원형 분수 모형 | FractionCircle | 개별 부채꼴 |
| 좌표평면 | CoordinatePlane | 독립 축과 눈금 |
| 막대그래프 | BarChart | 개별 사각형 |

위 명칭은 제안된 의미 기반 후보이며 실제 등록 교구의 클래스명, 지원 렌더러와 파라미터를 조사해 기존 canonical ID에 매핑한다. 존재하지 않는 교구를 이미 구현된 것처럼 AI에 제공하지 않는다. 예를 들어 정사각형을 지원하는 기존 Rectangle의 정사각형 모드가 있으면, 별도 클래스 신설보다 기존 기능과 단변 제약을 계약에 연결하는 방식을 검토한다.

### 5.2 중요한 구분: 작성과 렌더링

Rectangle은 작성 단계에서 하나의 의미 있는 객체여야 한다. 다만 렌더러가 Rectangle을 4개의 선 또는 SVG path로 변환하는 것은 정상적인 내부 구현이다. 금지하는 대상은 **저작자가 상위 교구를 우회하는 것**이지 렌더러의 기본 요소 출력이 아니다. 교구 출처를 source_ref/그룹 ID 등 기존 참조 규약에 맞추어 연결한다.

### 5.3 검출 전략과 예외

- 1차: MCP spec/DSL의 교구 선언과 의도·semantic_type 사이의 불일치를 검사한다.
- 2차: Semantic domain.objects ID와 Layout slot/diagram의 대응을 검사한다.
- 3차: 의미 그룹 내 독립 선 4개가 폐곡선·평행·직각 등의 조건을 만족하는 경우 우회 후보를 잡는다. 수치 오차 허용폭과 좌표계 차이를 명시한다.
- 4차: 의미 타입 또는 원본 의도가 불확실하면 WARN/NOT_CHECKED로 분류하고 사람이 확인한다. 단순히 Line이 4개 존재한다는 이유로 오류 처리하지 않는다.
- 정당한 예외: 작도, 꼭짓점 연결, 도형 분해·변 비교, 자유 그림, 상위 교구 미지원. 목적·대상·사유·승인자/승인 정책을 기록한다. 지원 교구가 없고 대체 표현이 교육 목표에 부합할 때만 검토를 거쳐 적용한다.
- AI가 자신의 계약을 느슨하게 변경하거나 예외를 자가 승인하는 것은 금지한다.

## 6. Python DSL 및 계약 표현 설계

### 6.1 공통 규칙과 문항 참조 (권장안)

아래 YAML은 사람이 쉽게 읽는 예시다. MVP에서는 기존 저장소의 JSON 기반 인프라와 jsonschema를 재사용해 JSON을 canonical 계약 저장 형식으로 권장한다. YAML을 사용한다면 안전한 파서로 읽어 같은 형태로 정규화하고 한 형식만 원본으로 관리한다.

```yaml
contract_id: geometry.rectangle.area.v1
contract_schema_version: 1
semantic_type: rectangle
requires:
  - rule_id: positive_width
    check: positive_length
    args: {field: width}
    severity: MUST
  - rule_id: positive_height
    check: positive_length
    args: {field: height}
    severity: MUST
component_selection:
  required: [Rectangle]
  forbidden_patterns:
    - independent_lines_forming_rectangle
    - manual_polygon_as_rectangle
invariants:
  - rule_id: right_angles
    check: rectangle_right_angles
    severity: MUST
ensures:
  - rule_id: area_answer
    check: rectangle_area_answer
    severity: MUST
  - rule_id: area_unit
    check: squared_length_unit
    severity: MUST
fallback:
  allowed: false
```

```python
# 제안 문법 — 현행 DSL 빌더에 맞게 어댑터 필요
@problem_contract("geometry.rectangle.area.v1")
def build():
    rectangle = Rectangle(width=8, height=5, unit="cm")
    return Problem(
        question="직사각형의 넓이를 구하세요.",
        components=[rectangle],
        answer=40,
        answer_unit="cm²",
    )
```

MVP에서는 실제 DSL 파서가 데코레이터를 인식하는지 확인한다. 영향이 크면 계약 ID를 기존 허용 메타데이터 또는 별도의 revision-bound authoring manifest에서 전달하는 방식으로 먼저 구현한다. 문제당 별도 계약 파일을 생성하는 방식은 지양한다.

### 6.2 안전한 실행 규칙

문자열 'width > 0' 등을 그대로 eval/exec 하지 않는다. allowlist에 등록된 검사 함수와 형식이 정해진 인자만 호출한다. 생성 LLM이 전송한 Python DSL을 임의 프로그램으로 실행하는 새 경로를 만들지 않는다. 기존 제한 파서를 재사용하고 함수 호출·import 허용 목록을 검토한다. 실행이 불가피한 경우 격리된 워커, 실행 시간·메모리 제한, 네트워크 차단, 쓰기 경로 제한, 비밀정보 미주입을 적용한다. CLI나 모델은 검사기 코드나 승인 계약을 임의 수정할 권한을 가지지 않는다.

```python
# 검증기 구조 개념 예시
from fractions import Fraction

def rectangle_area_answer(obj, answer):
    width = Fraction(str(obj["width"]))
    height = Fraction(str(obj["height"]))
    expected = width * height
    actual = Fraction(str(answer["value"]))
    return expected == actual

RULES = {"rectangle_area_answer": rectangle_area_answer}
```

실제 검증기는 단위 정규화, 값 형식 검증, 검사 불능 처리, 객체 참조 및 여러 정답 표현을 처리한다. 예시 함수만으로 모든 기하 문제를 검증하는 것은 아니다. 정답은 학생 화면에 노출하지 않는다.

### 6.3 동적 문항

공통 계약에서 변수가 허용되는 범위와 상호 조건을 정의한다. 예: width, height는 자연수 1~20; square 문항은 width == height; 단위는 지원 단위 목록. seed 및 생성 인자를 리비전에 연결해 재현한다. 경계값·반례·속성 기반 테스트로 확인한다. 런타임 범위 검사 또는 독립 solver를 적용한다. 샘플 테스트 통과를 전 범위 수학적 증명으로 표현하지 않는다.

## 7. Contract Registry와 교구 Catalog

Registry 최소 필드: contract_id, schema_version, 적용 semantic_type, rule_id 및 severity, requires/invariants/ensures, component_selection, 예외 정책, 상태(active/deprecated), 변경 사유.

Catalog 최소 필드: component_id, semantic_types, required_props, optional_props, prop_schema, 호환 alias, DSL 호출 예시, 판정 상태(verified/experimental/unsupported), renderer 지원, editor 편집 지원, 접근성/모바일 지원, 버전. 구현에 존재하는 교구만 등록한다. DSL 생성용 API와 실제 렌더러 기능의 차이를 표시한다.

| 책임 | 권한 |
|---|---|
| 설계 담당자 | 공통 규칙 제안, 반례 테스트 정의 |
| 코드 담당자 | 검사 실행기와 교구 구현 |
| 관리자/검토자 | 계약 변경 및 예외 승인 |
| 생성 AI | 승인된 계약 조회, 문항 작성·제한된 수정 |

등록된 계약과 교구 메타데이터에서 간결한 MCP 안내를 생성한다. MD에는 사람이 읽는 설명 및 링크만 두고 규칙 본문을 여러 문서에 복제하지 않는다.

## 8. Verification Engine 확장

| 단계 | 기존 또는 신규 | 입력 → 결과 |
|---|---|---|
| V0 입력 확인 | 신규 | 계약/버전, 문항 ID, 제한 DSL/spec 유효성 |
| V1 requires | 신규 | 입력·의미 객체 길이/유형/범위 |
| V2 컴포넌트 검사 | 신규 | 생성 spec/DSL + Semantic/교구 대응 |
| V3 개별 스키마 검사 | 기존 재사용 | Semantic/Solvable/Layout/Renderer 구조 |
| V4 교차 참조 | 기존 재사용 | source_ref, layout IDs, required_layout |
| V5 수학/정답 | 기존 정답 비교 + 신규 | 독립 계산, 단위, 조건 및 답 일관성 |
| V6 렌더링 검사 | 기존 확장 | 영역 이탈, 겹침 후보, 표시·입력 참조 |
| V7 최종 검토 | 기존 절차 유지 | 원본 대조, 교육적 의미, 모바일·시각 품질 |

기존 교차 검사는 기본 설정에 따라 꺼질 수 있으므로 enforce 대상으로 등록된 계약에서는 승인 경로에서 명시적으로 활성화한다. 기존 validate_contract_bundle 및 validate_semantic_solvable_answer_match를 유지한다. 상호 일치하는 두 JSON이 모두 같은 오답을 담는 사례도 독립 풀이로 잡는다.

### 8.1 품질보고서 (제안)

```json
{
  "problem_id": "pilot-001",
  "revision": "draft-3",
  "contract_id": "geometry.rectangle.area.v1",
  "policy_mode": "enforce",
  "status": "FAIL",
  "checks": [
    {"rule_id": "positive_width", "status": "PASS"},
    {"rule_id": "component_selection", "status": "FAIL"}
  ],
  "violations": [
    {
      "code": "COMPONENT_REQUIRED",
      "rule_id": "component_selection",
      "severity": "MUST",
      "stage": "authoring",
      "object_ref": "rect_1",
      "expected": "Rectangle",
      "actual": "4 independent Line objects",
      "repair_hint": "Replace the authoring group with the registered rectangle component; retain vertices, dimensions and labels."
    }
  ],
  "visual_review": "PENDING",
  "approval": "NOT_APPROVED"
}
```

추가 오류 코드: CONTRACT_UNKNOWN, CONTRACT_VERSION_MISMATCH, REQUIRED_PROP_MISSING, PRECONDITION_FAILED, SEMANTIC_COMPONENT_MISMATCH, FALLBACK_NOT_AUTHORIZED, INVARIANT_FAILED, ANSWER_MISMATCH, UNIT_MISMATCH, REFERENCE_BROKEN, LAYOUT_OVERFLOW, CHECK_NOT_AVAILABLE, VALIDATOR_ERROR. 보고서는 가능한 한 deterministic하게 프로그램이 생성한다. AI는 해석·수정·불확실한 원본 대조를 맡는다. 통과 여부는 검사 범위와 함께 저장한다.

## 9. MCP + Harness 연동

### 9.1 기존 흐름을 유지

기존 get_problem_context / batch_author_problems(start, next, submit, report, retry, skip)와 author_offline_problem, validate_offline_problem 흐름을 보존한다. 현재 AGENTS.md의 ProblemAuthorSpec, slots, 별도 test_answer 전달 규칙을 따른다. 직접 DSL 생성만 강요하지 않고 **표준 spec에서 기존 작성 도구가 안전하게 DSL을 만드는 경로를 우선**한다.

MCP 제안 확장:
- get_problem_context 응답에 후보 contract_id, 적용 근거, 축약된 교구 목록을 추가.
- 필요한 경우 get_contract(contract_id), get_component_spec(component_id) 제공.
- submit/author 응답에 계약 판정 요약과 구조화 진단 추가. protocol 호환을 유지한다.
- validate_offline_problem에서 같은 버전·계약으로 재검사.
- batch report는 기존 10건 단위 페이지를 유지하고 실패 코드/재시도 수를 집계.

### 9.2 모델별 작업 분담

| 책임 | 권장 실행 주체 |
|---|---|
| 원본 판독, 유형·계약 후보 결정 | Vision 지원 모델 + 결정적 규칙 |
| 1차 문항 구성 | 저가형 LLM (예: DeepSeek 계열; 입력 이미지 미지원 시 구조화된 판독 결과 사용) |
| 검증·보고서 작성 | Python 검증기 |
| 국소 수정 | 동일 저가형 모델 또는 결정적 수정기 |
| 복합 오류, 교구 미구현, 수학·시각 판단 | Codex·Antigravity 등 고급 모델 및 사람 |
| 최종 승인·배포 | 권한 있는 검토자 |

### 9.3 재시도 정책

초안 → 검사 → FAIL이면 오류 코드/관련 객체/필요 계약만 모델에 전달 → 최대 2회 국소 수정(초기 제안) → 반복 실패 또는 미지원 오류는 고급 모델/사람에게 이관. 원본 이미지는 같은 배치에서 불필요한 재조회 금지. 원본 판독 불명확, 계약 모호성, 신규 컴포넌트 필요는 무한 재시도하지 않는다.

배치별 모델명, 계약 버전, 입력/출력 토큰, 추론 비용(실제 측정 가능한 경우), 검증 시간, 실패 유형, 수동 검토 시간과 승인율을 계측한다. 모델이 달라져도 동일한 계약 및 검사기를 사용한다.

## 10. Studio·Semantic DB·학생 앱 및 배포

- Studio: 계약 ID 및 판정 패널, 오류 객체 선택·강조, canonical 교구 추천, 속성 변경 후 즉시 또는 저장 시 검증. 계약의 승인 규칙은 관리자만 수정. 원본 이미지와 학생 미리보기 대조.
- Semantic DB: DomainObject ID·type·properties·refs의 기존 구조를 사용. width/height 및 의미 관계를 보존하고 화면 좌표와 의미 값을 구분한다. 렌더링에서 폭(px)과 수학적 길이(cm)가 혼동되지 않도록 한다.
- Student Renderer: 현재 공통 렌더러를 이용하며 학생 앱에 Python/계약 검사기 전체를 배포하지 않는다. 승인된 renderer.json을 계속 소비한다. 교구 조작을 도입할 경우 semantic 관계가 유지되는 유효 변경만 허용하며 학생 응답은 기존 채점 API를 따른다.
- 승인 연계: 계약 PASS는 자동 검사 단계의 통과일 뿐 승인으로 간주하지 않는다. 시각/교육 검토 통과와 관리자 승인 리비전·산출물 해시를 묶는다. 수정하면 관련 판정 무효화 후 재검증한다.
- 대규모 배포: Registry 계약은 생성/CI 측에 한 벌만 저장. 계약 전체나 검토 로그를 학생용 모든 JSON에 중복 넣지 않는다. 문항 버전·계약 버전·판정의 최소 메타데이터는 저작/검토 쪽에 보관한다. Cloudflare Pages 및 객체 저장 방식은 변경하지 않으며 향후 필요 시 별도 승인과 성능 테스트를 거친다.

## 11. 추천 파일 구조 (현재 경로 유지)

```text
onswim_edu/
├── schema/
│   ├── contract/                  # 기존 canonical 데이터 계약 묶음
│   └── authoring_contract/        # 신규 제안: JSON 명세/공통 계약
│       ├── contract.v1.json
│       ├── catalog.v1.json
│       ├── geometry/
│       │   └── rectangle.area.v1.json
│       └── component_catalog.json
├── src/modu_math/
│   ├── dsl/                       # 기존 파서 및 참조 확장
│   ├── semantic/                  # 기존
│   ├── layout/                    # 기존
│   ├── renderer/                  # 기존
│   ├── solvable/                  # 기존
│   ├── contracts/                 # 신규 제안: 작은 규칙 모듈
│   │   ├── registry.py
│   │   ├── rules.py
│   │   └── diagnostics.py
│   └── pipeline/
│       ├── compile_problem.py     # 기존 훅 연결
│       └── validate_contracts.py   # 기존 참조 검증 보존
├── packages/problem-bank-mcp/     # 기존 MCP
├── scripts/offline_author.py      # 기존 Harness
├── tests/
│   └── contracts/                 # 정상·반례·회귀 테스트
└── docs/
    ├── contracts/README.md        # 계약 기준 문서 갱신
    ├── core/verification/README.md
    ├── core/semantic/README.md
    └── orchestration/harness.md
```

실제 코드 구조 조사 결과에 따라 신규 모듈 파일 수는 줄인다. docs/에는 동일한 기획 내용의 복제본을 추가하지 않는다. 본 문서는 도입 시 의사결정 자료로 사용하고, 확정된 규칙은 각 기존 기준 문서와 실행 코드로 이관한다. 과거 기획서는 docs/archive에 보존할지 별도 결정한다. 작업은 GitHub Issues, 완료는 PR/커밋으로 관리한다.

## 12. 단계별 개발 로드맵 및 수용 기준

| 단계 | 주요 작업 | 수용 기준 |
|---|---|---|
| 0. 인벤토리/베이스라인 | 실제 DSL·교구 ID·schemas·검증·표준 MCP 조사 | 현행 정상 문항·오류 문항 실행 결과와 교구 목록 기록 |
| 1. 직사각형 MVP | 계약 스키마/Registry/규칙 실행기 및 교구 검사 | 정상 Rectangle PASS, 독립 선 우회 FAIL, 작도 예외 PASS, 정답/단위 오류 FAIL |
| 2. 파이프라인 연결 | 기존 validate 및 compile에 선택적 훅 추가 | 기존 무계약 문항 결과 유지, 계약 미지원 상태 명확, 검사기 오류 승인 차단 |
| 3. MCP / Harness | 계약 조회·구조화 보고서·재시도 연결 | 10개 배치에서 올바른 ID 순서·재개·국소 수정·로그 검증 |
| 4. 100문항 파일럿 | 기하/시계/수직선/분수/표/그래프 등 대표 유형 | 독립 검토 기반 비용·품질 A/B 평가, 회귀 비교 |
| 5. Studio 연동 | 계약 상태 및 교구 추천·수정 후 재검증 | 편집·저장·재열기·학생 미리보기 일치 |
| 6. 점진적 확장 | 유형별 계약 활성화, 신규 문항 우선, 기존 문항 선별 이관 | 기준 충족 유형부터 enforce, 승인/배포 과정 유지 |

일정은 실사 이전 확정하지 않는다. 위 순서를 권장하며 MVP에서 교구 12종 전체를 새로 개발하지 않는다.

### 12.1 레거시 마이그레이션

- off: 기존 방식, 미도입 경로.
- audit: 계약을 평가하지만 기존 문항 승인 상태는 바꾸지 않으며 위반·검사 불능을 기록.
- enforce: 계약이 활성화된 신규/수정 문항에 MUST 판정을 강제한다.
- 변경 전 기존 DSL·JSON·원본 및 승인 리비전 보존. 코드 이동과 신규 기능은 별 PR로 처리.
- 배포 결과는 자동 교체하지 않고 승인된 신규 버전만 내보낸다. 문제가 있으면 enforce 옵션 전환 또는 해당 릴리스 복구로 대응한다.
- 기존 문항 20,000개를 한 번에 강제 적용하거나 일괄 교체하지 않는다.

## 13. 테스트 및 파일럿 계획

최초 테스트 집합:
1. 양수 정수·유리수 길이 정상 Rectangle.
2. 0/음수/누락/문자열 오류 및 단위 불일치.
3. 선 4개로 만든 폐곡선 우회, 일반 Polygon 우회.
4. 작도 문제의 명시적 예외 및 허용되지 않은 예외.
5. 실제 의미 객체는 사각형이 아니거나 의도 불명확한 경우 오탐 방지.
6. Rectangle을 렌더러가 여러 primitive로 출력한 정상 사례.
7. Semantic과 Solvable 답이 서로 같지만 둘 다 수학적으로 틀린 사례.
8. 교차 source_ref 누락·불량, 슬롯/객체 ID 중복.
9. 학생 화면 정답 노출 방지, 모바일·다국어·터치·잘림 검사.
10. 기존 무계약 DSL 재실행, 편집 재열기, 결정적 출력 및 오류 재검사.
11. 동적 변수 경계값, seed 재현, unsupported 규칙·검사기 오류.
12. 계약 조작, 임의 실행, 네트워크 접근, 오류 보고서 속 인젝션 차단.

파일럿은 같은 100개 원본을 기존 방식(A)과 계약 방식(B)으로 작성하고 같은 검토 기준, 모델 등급, 기기 환경 및 독립 답안을 사용한다. 초등 대표 단원, 전용교구 및 예외 작도 사례를 포함한다. A/B는 각각 초안 뿐 아니라 **승인 가능한 문항**까지 필요한 비용을 비교한다. 저품질 초안을 많이 생산한 것을 개선으로 간주하지 않는다.

| KPI | 계산 | 파일럿 제안 목표 (실측 전 가설) |
|---|---|---|
| 교구 선택 정확률 | 검토자 기준 올바른 선택 / 해당 문항 | 95% 이상 |
| MUST 누락 | 알려진 필수 위반 중 검출 못한 건 | 고정 반례 세트 0건 |
| 오탐률 | 정상·허용 예외 중 잘못 거부된 비율 | 5% 이하 |
| 1차 자동 통과율 | 1차 PASS / 시도 수 | A 대비 향상 여부 |
| 승인당 토큰 | 총 입력·출력 토큰 / 승인 수 | A 대비 20% 이상 절감 목표 |
| 승인당 비용 | 모델·재시도 비용 / 승인 수 | 실제 결제/API 측정값 기준 감소 |
| 승인당 시간 | 전체 생성·검증·수동 검토 시간 / 승인 수 | A보다 낮거나 동등 |
| 승인 후 결함률 | 승인 표본에서 발견된 오류 비율 | A보다 악화되지 않음 |
| 검증 처리량 | 계약 검사 포함 소요 시간, p50/p95 | 현행 처리량·메모리 대비 허용 범위 결정 |
| 호환성 | 기존 대표 회귀/재열기/학생 표시 | 필수 회귀 100% 통과 |

목표는 제안이며 측정된 성능 또는 보장된 절감률이 아님. 100문항으로 드문 유형의 오류율을 확정할 수 없으므로 단계별 추가 표본 검사 실시.

## 14. 위험과 대응

| 위험 | 대응 |
|---|---|
| 규칙 과잉·계약 폭증 | 유형별 공통 계약과 소규모 재사용 rule, 문항마다 계약 금지 |
| 단순 도형을 잘못 금지 | 의미 객체/교육 목적 기준 검사, 명시된 작도 예외 |
| 기존 교구 API 중복 | Catalog 실사, alias/type 매핑, 실존 교구 우선 |
| 자동 점수 맹신 | PASS와 승인 분리, 원본·독립 풀이·시각 검토 유지 |
| AI가 느슨한 계약을 선택 | 의도 분석 근거 기록, 지정 규칙 및 관리자 승인 |
| 보안/임의 실행 | 제한 DSL, 안전한 규칙 레지스트리, 격리 실행 |
| JSON 호환성 깨짐 | 기존 root key 금지 정책 준수, 스키마 변경 시 버전·마이그레이션 |
| 2만 개 일괄 검사 부담 | 변경된 문항+계약 의존성 기반 캐시; 계약/검사기/입력 해시 변경 시 무효화 |
| 문서 누적 | 기준 문서 갱신, 계약 코드가 원본, 이슈/PR로 이력 관리 |
| 운영 환경 영향 | 로컬·CI와 운영 분리, 운영 DB/B2/R2 테스트 쓰기 금지 |

## 15. 개발 착수용 Issue/PR 목록

| 순서 | Issue | 구현 목표 및 완료 증거 |
|---|---|---|
| P0-01 | 현행 계약·교구 인벤토리 | canonical ID/속성/support 목록과 10개 기준 문항 |
| P0-02 | 저작 계약 스키마 및 Registry | 정상/중복/미지원 버전 fixture |
| P0-03 | 직사각형 계약과 규칙 함수 | 양수/우회/정답/단위/예외 테스트 |
| P0-04 | DSL/spec → 계약 검사 통합 | existing pipeline 무계약 회귀 및 audit 모드 |
| P0-05 | 구조화 진단 | rule_id/stage/object_ref 기반 오류, 실패 시 승인 차단 |
| P1-01 | MCP 계약 정보 | 실제 표준 도구에 선택적 필드 연결, 프로토콜 회귀 |
| P1-02 | Harness 제한 재시도 | 동일 배치 재개, 오류 국소 수정, 실패 이관 |
| P1-03 | 100문항 A/B 평가 | 승인당 비용·시간·품질 보고서 |
| P2-01 | Studio 계약 패널 | 교구 선택/편집/재열기/재검증 UI |
| P2-02 | 유형별 확장 및 운영 정책 | 유형 단위 enforce, 승인 리비전 추적 |

최초 PR은 준비 및 대표 문항 검증에 집중하고, 기존 엔진의 전면 리팩터링·학생 앱 배포 변경·DB 마이그레이션은 포함하지 않는다.

## 16. 최종 결정 제안

온쉼에듀의 최상위 설계 원칙으로 Contract First·Semantic First·Component First·Verification First·Regression First를 채택한다. Python DSL을 계약의 구현체로 유지하고, AI는 승인된 계약에 맞는 저작물을 만드는 생산자로, Verification Engine은 계약을 실행하는 검증자로, Harness는 생산·재검증의 제어자로 운영한다.

**성공 기준은 계약 파일이 많아지는 것이 아니라, 기존 기능을 유지하면서 문항당 작성·수정 비용이 감소하고 의미가 보존되며 오류가 명확히 검출되는 것이다.**

## 참고 자료 및 현재 구현 확인 경로

- Rattle 공식 저장소: https://github.com/anthropics/rattle — 연구용 언어, requires/ensures, 형식 검증 접근
- 온쉼에듀: https://github.com/kim130727/onswim_edu
- README: https://github.com/kim130727/onswim_edu/blob/main/README.md
- 개발 규칙: https://github.com/kim130727/onswim_edu/blob/main/AGENTS.md
- 데이터 계약: https://github.com/kim130727/onswim_edu/blob/main/docs/contracts/README.md
- Canonical bundle: https://github.com/kim130727/onswim_edu/blob/main/schema/contract/README.md
- Semantic: https://github.com/kim130727/onswim_edu/blob/main/docs/core/semantic/README.md
- Rendering: https://github.com/kim130727/onswim_edu/blob/main/docs/core/rendering/README.md
- Verification: https://github.com/kim130727/onswim_edu/blob/main/docs/core/verification/README.md
- Harness: https://github.com/kim130727/onswim_edu/blob/main/docs/orchestration/harness.md
- 기존 교차 검증: https://github.com/kim130727/onswim_edu/blob/main/src/modu_math/pipeline/validate_contracts.py

*본 문서는 구현 전 설계안이며 신규 API와 목표 수치는 개발·테스트를 통해 확정한다.*
