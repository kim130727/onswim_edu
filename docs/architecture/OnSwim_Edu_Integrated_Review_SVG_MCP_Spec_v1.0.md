# 온쉼에듀 통합 관리자 모드 및 SVG 기반 MCP 자동 검증·보정 엔진 개발 명세서 v1.0

- 프로젝트명: OnSwim Edu
- 문서 버전: v1.0
- 작성일: 2027-01-01
- 저장소: https://github.com/kim130727/onswim_edu
- 목표: 수학 문제 20,000개 이상의 저작, 검토, 자동 보정 및 안정적 배포 지원
- 문서 상태: 개발 제안 및 구현 명세 초안

## 1. 프로젝트 개요

온쉼에듀는 Python DSL, Semantic JSON, Solvable JSON, Layout JSON, Renderer JSON을 기반으로 수학 문제를 구조화하고, 웹에디터와 학생 앱을 통해 학습 콘텐츠를 제공하는 플랫폼이다.

현재 학생 앱과 검토 앱은 공통 소스코드와 렌더러를 사용하지만 별도의 실행 환경으로 운영되고 있다. 수학 문제의 시각적 품질을 검증하는 과정에서는 문제지문 잘림, 캔버스 영역 침범, 도형·수식 겹침, 답지문 배치 오류, 모바일 크기에 따른 오류, 원본 문제와 실제 학생 화면 간 차이, 다국어 배치 문제 등이 발생할 수 있다. 대량 문항 검토에 필요한 인력과 AI 토큰 비용도 증가한다.

본 개발에서는 학생 앱과 검토 앱을 통합하고, 실제 학생 화면 전체를 SVG 및 구조화된 데이터로 추출하여 MCP 기반 자동 검증·보정 시스템을 구축한다.

## 2. 핵심 개발 목표

1. 학생 앱과 검토 앱을 하나의 앱으로 통합한다.
2. 로그인 권한에 따라 학생·검토자·관리자 모드를 제공한다.
3. 실제 학생 화면 전체를 SVG로 추출한다.
4. 문제지문·캔버스·답지문 영역을 독립적으로 분석한다.
5. CLI로 전체 문항을 일괄 캡처하고 검증한다.
6. 규칙 기반 검사로 오류를 먼저 검출한다.
7. 실패 문항만 MCP 및 AI로 보정한다.
8. 보정 전후의 화면과 수학적 정합성을 재검증한다.
9. 성공/실패 사례를 축적하여 오류 재발을 방지한다.
10. 관리자 최종 승인을 거친 문항만 배포한다.

## 3. 핵심 설계 원칙

- **Single App:** 학생 앱과 검토 앱 통합. 전문 저작용 Konva 웹에디터는 별도 유지.
- **Single Renderer:** 학생, 검토자, 관리자, 에디터 미리보기 및 자동 검증에 같은 Student Renderer 사용.
- **Single Source of Truth:** 기본 저작 원본은 `problem.dsl.py`. 언어별 배치는 기존 layout override 활용. SVG/PNG/Snapshot은 파생 산출물이다.
- **Contract First:** 정상 문항의 조건을 계약으로 정의하고 위반을 보정의 출발점으로 삼는다.
- **Rule First, AI Second:** 일반 코드로 해결할 수 있는 문제는 AI를 호출하지 않는다.
- **Minimal Patch:** DSL 전체를 재작성하지 않고 오류 요소와 속성만 수정한다.
- **Human Approval:** 자동 검증 성공을 최종 배포 승인과 동일시하지 않는다.
- **Reproducibility:** 렌더러 버전, 폰트, viewport, 문제 리비전 및 해시를 기록한다.
- **Security by Design:** 공개 학생 데이터와 검토·관리자 데이터는 서버 권한으로 분리한다.

```text
problem.dsl.py
  ├─ semantic.json → solvable.json
  └─ layout.json → renderer.json → Student Renderer
```

## 4. 전체 시스템 아키텍처

```mermaid
flowchart TD
  A[원본 문제 이미지] --> B[Python DSL]
  B --> C[Semantic Engine]
  C --> D[Solvable Engine]
  B --> E[Layout Engine]
  E --> F[Renderer JSON]
  F --> G[Shared Student Renderer]
  G --> H[학생 모드]
  G --> I[검토자 모드]
  G --> J[관리자 모드]
  G --> K[Headless Browser]
  K --> L[PNG Screenshot]
  K --> M[Full Screen SVG]
  K --> N[Render Snapshot JSON]
  L --> O[Verification Engine]
  M --> O
  N --> O
  O --> P{Contract 통과}
  P -->|통과| Q[관리자 승인 대기]
  P -->|실패| R[Rule Repair Engine]
  R --> S{규칙 보정 가능}
  S -->|가능| T[수정안 생성]
  S -->|불가| U[MCP AI Repair Engine]
  U --> T
  T --> V[새로운 문제 초안]
  V --> G
  Q --> W[최종 승인]
  W --> X[학생 공개]
  O --> Y[Quality Dataset]
  T --> Y
  W --> Y
```

## 5. 학생 앱 및 검토 앱 통합

### 5.1 현재 구조

2027-01-01 조회한 저장소 main 브랜치의 주요 코드:

| 경로 | 역할 |
|---|---|
| apps/mobile/ | 학생 앱 및 검토 앱 공통 소스 |
| apps/mobile/src/main.tsx | 실행 모드 분기 |
| apps/mobile/src/App.tsx | 학생 앱 메인 화면 |
| apps/mobile/src/screens/TestReviewWorkspace.tsx | 검토 작업 공간 |
| packages/student-renderer/ | 공통 학생 렌더러 |
| packages/problem-bank-mcp/ | 문제은행 MCP 서버 |
| src/modu_math_web/problem_bank/ | 문제은행 및 리비전 관리 |
| src/modu_math_web/editor_next/ | Konva 웹에디터 |

현재 main.tsx의 VITE_TEST_REVIEW_MODE 및 VITE_STATIC_MODE 기반 검토 모드 분기를 권한 기반 런타임 전환으로 확장한다. 현재 학생용 인증과 검토용 Supabase 인증은 서로 구분되어 있으므로 통합 과정에서 실제 인증 및 RLS 구조를 조사한다.

### 5.2 목표 구조

```text
OnSwim Edu App
├── 학생 모드: 학습, 풀이, 과제, 채점, 학습 기록
├── 검토자 모드: 배정 문항, 실제 학생 화면, 오류 기록, PNG/SVG, MCP 보정 요청
└── 관리자 모드: 전체 문항, 검토자 관리, 배정, 품질 현황, 승인, 배포
```

### 5.3 권한

| 기능 | Student | Reviewer | Admin |
|---|:---:|:---:|:---:|
| 공개 문제 열람·풀이 | O | O | O |
| 미승인 문항 열람 | X | 배정 문항 | O |
| 검토 의견·오류 유형 등록 | X | O | O |
| PNG·SVG 생성 | X | O | O |
| MCP 보정 요청 | X | O | O |
| 검토자 지정 | X | X | O |
| 보정 초안 검토 | X | 정책에 따라 | O |
| 최종 배포 승인 | X | X | O |
| 버전 복구 | X | X | O |

UI 메뉴 숨김만으로 보안을 구현하지 않는다. API 및 Supabase RLS에서 역할과 문항별 접근권한을 강제한다. 미승인 문항/정답/관리자 비밀키는 공개 번들에 포함하지 않는다. 관리자 기능은 Lazy Loading하며 검토 활동은 학생 학습 기록과 분리한다. 권한 변경 및 로그아웃 시 접근 토큰과 캐시를 적절히 갱신한다.

### 5.4 마이그레이션

1. 통합 앱에 관리자 모드 추가
2. 기존 검토 기능 이전
3. 인증·권한·데이터 호환성 검증
4. 기존 검토 앱과 통합 앱 병행 테스트
5. 안정화 및 운영 승인
6. 기존 검토 전용 배포 종료

기존 검토 앱을 성급히 삭제하지 않는다.

## 6. 문제 화면의 표준 구조

```text
ProblemView
├── PromptArea
│   ├── 문제 번호
│   ├── 문제지문
│   ├── 풀이 지시문
│   └── 인라인 수식
├── CanvasArea
│   ├── 도형, 그래프, 표, 수직선
│   ├── 교구, 수식
│   └── 인터랙티브 요소
└── AnswerArea
    ├── 객관식 선택지
    ├── 주관식 입력란
    ├── 단위, 답지문
    └── 기타 입력 컨트롤
```

표준 ID 예시:

```text
prompt_area
canvas_area
answer_area
prompt.question
prompt.instruction
canvas.figure.01
canvas.label.01
canvas.number_line.01
answer.choice.01
answer.input.01
answer.unit.01
```

안정적 ID를 기존 Semantic/Layout/Renderer 요소에 연결한다. DOM 생성 순서에만 의존하는 임시 ID는 보정 대상으로 사용하지 않는다.

요소 메타데이터: element_id, semantic_role, component_type, source_reference, parent_id, bounding_box, font_size, visibility, overflow, clipping, z_index, interactive, allowed_overlap.

## 7. Full Screen SVG Capture Engine

### 7.1 목적

기존 SVG 캔버스 미리보기뿐 아니라 실제 학생 앱 화면 전체(문제지문 + Canvas + 답지문)를 추출한다. 스크린샷과 SVG의 표현 차이를 측정하고 최소화한다.

### 7.2 기존 코드 활용

```text
packages/student-renderer/src/
├── StudentProblemView.tsx
├── RendererCanvas.tsx
├── ProblemPromptCard.tsx
├── AnswerInputPanel.tsx
├── problemScreenshot.ts
├── renderSnapshot.ts
└── presentation.ts
```

기존 renderSnapshot.ts에는 세 영역 위치 측정, 주요 DOM 좌표, 글자 크기, 도형 SVG 추출, 겹침·잘림·overflow 검출 기능이 존재한다. reviewRenderSnapshot.ts는 DB 저장에 활용된다. 기존 기능을 재사용하며 중복 구현하지 않는다.

### 7.3 요구사항

- 실제 브라우저 계산 좌표, 크기, 줄바꿈, 글꼴, 색상, 테두리, 여백 반영
- 도형·수식 벡터 정보와 요소 ID 유지
- 세 영역 그룹화 및 원본 요소와 매핑
- viewport·언어·초기 입력 상태 반영
- 폰트 및 이미지 로딩 완료를 확인하고 렌더링 오류를 기록
- 동적 입력과 애니메이션은 고정된 검증 상태로 캡처

### 7.4 두 가지 SVG 제공

**Screen Fidelity SVG:** 실제 브라우저의 렌더링을 최대한 잘 보존한다. 필요에 따라 DOM 스타일, 폰트 및 foreignObject를 사용할 수 있으나 브라우저 호환성과 안전성을 검증한다.

**Structured SVG:** AI 및 규칙 엔진이 분석하기 쉬운 순수 SVG 요소와 식별 가능한 그룹을 제공한다. 표현이 어려운 입력 위젯 등은 제한 사항을 기록한다.

```xml
<svg xmlns="http://www.w3.org/2000/svg" width="390" height="640" viewBox="0 0 390 640">
  <g id="prompt_area">
    <text id="prompt.question" x="20" y="40">다음 직사각형의 넓이를 구하세요.</text>
  </g>
  <g id="canvas_area">
    <rect id="canvas.figure.01" x="70" y="100" width="240" height="150" fill="none" stroke="black"/>
  </g>
  <g id="answer_area">
    <rect id="answer.input.01" x="20" y="350" width="160" height="48" fill="none" stroke="black"/>
    <text id="answer.unit.01" x="190" y="380">cm²</text>
  </g>
</svg>
```

위 SVG는 구조 예시이며 실제 좌표와 수식은 브라우저 캡처 결과에서 생성한다.

### 7.5 함께 저장할 파일

| 파일 | 역할 |
|---|---|
| screenshot.png | 실제 학생 화면의 시각적 증거 |
| screen.svg | 화면 표현 보존 |
| structured.svg | 구조 및 요소 분석 |
| snapshot.json | 정량적 검증·MCP 보정 |
| issues.json | 검출 오류 |
| correction.json | 수정안 |

SVG와 스크린샷의 완전한 픽셀 동일성을 가정하지 않는다. SVG를 단순 PNG 이미지로 감싸는 것은 구조 추출 성공으로 인정하지 않는다.

### 7.6 SVG 보안

스크립트, 이벤트 핸들러, 위험한 외부 리소스 참조를 제거한다. 비신뢰 SVG를 직접 DOM에 삽입하지 않고 적절히 격리한다. 민감한 인증 정보 및 학생 개인정보는 저장하지 않는다. 파일 및 노드 수 제한을 두고 제한으로 인해 누락된 경우 검증 결과에 명시한다.

## 8. Render Snapshot 데이터 계약

기존 render_snapshot.v1 호환성을 유지하고 필요한 경우 버전을 명시한 확장 계약을 개발한다.

```json
{
  "schema_version": "render_snapshot.v2",
  "problem_id": "S3_초등_3_008540",
  "revision_id": "rev_018",
  "language": "ko",
  "viewport": {
    "width": 390,
    "height": 844,
    "device_pixel_ratio": 1,
    "layout_type": "mobile"
  },
  "areas": [
    {"id":"prompt_area","bbox":{"x":16,"y":16,"w":358,"h":100}},
    {"id":"canvas_area","bbox":{"x":16,"y":130,"w":358,"h":260}},
    {"id":"answer_area","bbox":{"x":16,"y":410,"w":358,"h":100}}
  ],
  "elements": [
    {
      "id": "canvas.figure.01",
      "source_id": "figure_01",
      "type": "rectangle",
      "bbox": {"x":60,"y":150,"w":240,"h":150},
      "visible": true,
      "clipped": false
    }
  ],
  "metrics": {
    "overlap_count": 0,
    "clipped_count": 0,
    "overflow_count": 0
  }
}
```

추가 메타데이터: 원본 이미지/DSL/Renderer JSON 해시, 렌더러·브라우저·폰트 버전, 화면 해상도, 언어, 리비전 ID, 캡처 시각, 계약 버전, 캡처 상태. 변경이 없으면 캡처를 재사용하고 버전 변경 시 재검증한다.

## 9. Headless Browser Batch Capture Engine

기술: Playwright, Chromium, TypeScript, Python CLI, JSON Schema, 기존 Student Renderer.

```text
문제 ID 목록 → 리비전 조회 → Playwright 브라우저
→ 실제 Student Renderer → 폰트/이미지 로딩 및 안정화
→ PNG 캡처 → SVG 추출 → Snapshot JSON → Contract 검사
→ 결과 저장 → 다음 문제
```

| 환경 | 초기 기준 viewport 너비 |
|---|---:|
| 소형 모바일 | 360px |
| 표준 모바일 | 390px |
| 대형 모바일 | 430px |
| 태블릿 | 768px |
| PC | 1280px |

최종 기준 해상도는 실제 앱 레이아웃을 검토하여 확정한다.

최적화: 브라우저 재사용, Worker Pool, 동시 작업 제한, 실패 재시도, 중단 후 재개, 진행률 저장, 변경 문항만 실행, 문제 ID 범위/학년/단원/언어 필터, 렌더러 변경 시 관련 문항 재검증. 초기 로컬 환경(RTX 3080 Laptop 8GB, RAM 32GB)은 Worker 2~4개로 시작해 측정 후 조정한다.

## 10. Verification Engine

| 검증 계층 | 검사 항목 |
|---|---|
| Schema | 필수 필드, 자료형, 참조, 스키마 및 버전 |
| Semantic | 지문·단위·조건·선택지 의미와 원본 문제 일치 |
| Solvable | 정답 존재, 풀이 가능성, 채점 규칙, 답 참조 |
| Layout | 불필요한 겹침, 영역 이탈, 좌표, 라벨, 여백, 도형 비율 |
| Render | 지문·수식·폰트·이미지·입력란 잘림, 모바일/다국어 가독성 |
| Interaction | 답 입력, 객관식, 터치, 드래그 교구, 세로셈, 채점 |
| Visual Regression | PNG·SVG·좌표 비교, 승인 기준 화면과 예상 밖 변경 |

원본 문제 이미지와 학생 화면은 레이아웃 규격이 다를 수 있으므로 픽셀 유사도만으로 합격 여부를 판단하지 않는다. 수학적 구조, 요소 및 상대적 관계를 함께 검증한다. 의도한 화면 개선은 회귀와 구분한다.

## 11. Contract First 규격

| 계약 ID | 검증 내용 |
|---|---|
| SCH-001 | JSON Schema 유효성 |
| SEM-001 | 문제지문 존재 |
| SEM-002 | 수학적 의미 유지 |
| SEM-003 | 설명 및 단위 누락 방지 |
| SOL-001 | 정답 존재 |
| SOL-002 | 정답 참조 일치 |
| SOL-003 | 보정 전후 정답 동일성 |
| LAY-001 | 캔버스 영역 이탈 없음 |
| LAY-002 | 의도하지 않은 요소 겹침 없음 |
| LAY-003 | 필수 영역 간 배치 정상 |
| LAY-004 | 도형과 라벨 위치 정상 |
| REN-001 | 문제지문 표시 정상 |
| REN-002 | 답지문 표시 정상 |
| REN-003 | 텍스트 잘림 없음 |
| REN-004 | 수식 렌더링 정상 |
| REN-005 | 이미지 로딩 정상 |
| REN-006 | 모바일 레이아웃 정상 |
| REN-007 | 다국어 레이아웃 정상 |
| INT-001 | 답 입력 동작 정상 |
| INT-002 | 선택지 상호작용 정상 |
| INT-003 | 채점 결과 정상 |
| REG-001 | 의도하지 않은 렌더링 회귀 없음 |
| REG-002 | 수정 대상 외 요소 유지 |
| SEC-001 | 비승인 문제·정답 노출 방지 |

```python
# 목표 인터페이스(의사 코드)
require(schema.is_valid())
require(prompt.is_visible())
require(prompt.has_no_clipping())
require(canvas.has_valid_bounds())
require(canvas.has_no_unintended_overlap())
require(answer.is_visible())
require(answer.is_interactive())
require(problem.is_solvable())
require(answer.semantics_unchanged())
require(render.has_no_unexpected_regression())
```

실패 결과 예:

```json
{
  "contract_id": "LAY-002",
  "status": "failed",
  "severity": "error",
  "problem_id": "S3_초등_3_008540",
  "elements": ["canvas.figure.01", "answer.input.01"],
  "message": "도형과 답 입력 영역이 겹칩니다.",
  "auto_repair_allowed": true
}
```

정상적인 중첩(도형 내부 숫자, 분수 표현, 그래프와 좌표축 교차, 화살표 및 라벨, 세로셈 입력 칸)은 Semantic Role, Component Contract, allowed_overlap으로 예외 처리한다. 판정 불가 및 캡처 누락은 통과가 아닌 별도 상태로 기록한다.

## 12. MCP Repair Engine

### 12.1 기존 기능 재사용

packages/problem-bank-mcp/server.ts의 문항 조회, 검토 의견 조회, render_preview, preview_changes, save_problem, studio_list_render_diff_pairs 및 리비전 관리 기능을 조사하여 재사용한다. 기존 render_preview의 Python SVG와 실제 학생 브라우저 화면 캡처는 구분한다.

### 12.2 신규/확장 MCP Tool

| Tool | 역할 |
|---|---|
| capture_student_screen | 실제 학생 화면 캡처 |
| get_render_snapshot | 좌표·크기·오류 정보 조회 |
| get_screen_svg | SVG 조회 |
| detect_layout_issues | 렌더링 오류 검사 |
| get_failed_contracts | 실패 계약 조회 |
| get_element_context | 요소의 DSL/JSON 연결 정보 |
| propose_layout_patch | 최소 수정안 생성 |
| preview_layout_patch | 변경사항 미리보기 |
| apply_layout_patch | 검증된 수정안을 새 초안에 적용 |
| compare_render_versions | 수정 전후 비교 |
| verify_problem_contract | 계약 재검증 |
| record_repair_result | 보정 결과 저장 |
| list_failed_problems | 실패 문항 조회 |
| search_repair_patterns | 유사 성공/실패 사례 조회 |

입력 예:

```json
{
  "problem_id": "S3_초등_3_008540",
  "base_revision": "rev_018",
  "language": "ko",
  "viewport": "mobile",
  "failed_contracts": ["LAY-002", "REN-003"],
  "max_patch_operations": 5,
  "preserve_semantics": true,
  "preserve_answer": true
}
```

수정안 예:

```json
{
  "problem_id": "S3_초등_3_008540",
  "base_revision": "rev_018",
  "operations": [
    {"op":"move","target":"canvas.figure.01","delta_x":0,"delta_y":-20},
    {"op":"resize","target":"canvas.figure.01","scale":0.95}
  ],
  "reason": "도형과 답 입력 영역의 불필요한 겹침 제거",
  "requires_review": true
}
```

CSS 좌표와 Layout 논리 좌표의 변환을 적용한다. 보정 작업 재현성과 안전을 위해 operation 허용 목록, 범위·자료형 검사, 기준 리비전 및 해시 검증을 시행한다. 임의 정답 변경, 의미 변경, 기존 선택지 참조 삭제, 정상 요소 대량 변경, 원본 DSL 전체 재작성, 승인 리비전 덮어쓰기 및 비승인 배포 금지.

### 12.3 수정의 반영 경로

```text
오류 발견 → 원본 요소 ID 확인
→ DSL 또는 Layout Override 수정안 → 재컴파일
→ Renderer JSON 재생성 → 실제 앱 재렌더링
→ SVG 및 PNG 재생성 → Contract 재검증 → 승인 대기
```

SVG 자체의 수정으로 끝내지 않는다. 공통 레이아웃 문제는 개별 문항 패치 대신 공통 렌더러 수정 후보로 분류한다.

## 13. Rule-Based Repair Engine

| 오류 유형 | 규칙 기반 보정 후보 |
|---|---|
| 화면 밖 요소 | 허용 범위 내 좌표 조정 |
| 텍스트 잘림 | 여유 공간 확장 또는 줄바꿈 |
| 영역 간 간격 부족 | 영역 간격 조정 |
| 도형의 경미한 침범 | 의미 있는 비율을 유지한 크기 조정 |
| 선택지 겹침 | 참조와 순서를 유지한 재배치 |
| 이미지 누락 | 정상 연결된 기존 리소스 확인 |
| 모바일 가로 넘침 | 반응형 배치 적용 |
| 과도한 공백 | 콘텐츠 영역 재계산 |

원칙: 문제의 수학적 의미, 정답, 도형의 의미 있는 비율·각도 유지. 최소 수정량 적용. 보정 전후 검증하고 실패 수정안 폐기. 단순 규칙으로 안전성을 확보할 수 없는 경우 MCP 또는 수동 검토로 넘긴다.

## 14. Batch Repair Harness

```text
전체 문항 → 변경 확인 → 캡처 → Contract 검사
  ├─ 정상 → 완료
  └─ 오류 → Rule Repair → 재검증
                  └─ 실패 → MCP AI Repair → 재검증
                             ├─ 성공 → 승인 대기
                             └─ 실패 → 수동 검토
```

초기 정책: 규칙 보정 최대 2회, MCP 보정 최대 3회, 같은 수정안 반복 금지, 검증 악화 시 폐기. 원본 리비전은 보존하고 동시 수정 시 기대 리비전을 검사한다. 반복 횟수는 운영 결과에 따라 조정한다.

작업 상태:
queued, capturing, captured, validating, passed, failed, repairing, revalidating, needs_manual_review, ready_for_approval, approved, published.

단일 문항 실패로 전체 배치를 중단하지 않는다. 작업마다 idempotency key, 로그, 시작/종료 시각 및 오류 원인을 저장한다.

## 15. 통합 CLI 명령어 명세

다음은 **신규 개발 예정 인터페이스**이며 현재 그대로 실행할 수 있는 명령어가 아니다. 기존 modu/mb/mb_all 구조와 충돌하지 않게 구현한다.

```bash
# 단일 문항 캡처
modu capture S3_초등_3_008540
modu capture S3_초등_3_008540 --viewport mobile
modu capture S3_초등_3_008540 --language ko
modu capture S3_초등_3_008540 --language uk

# 전체 및 증분
modu capture --all --workers 4 --resume
modu capture --changed --resume

# 감사
modu audit --all
modu audit --failed
modu audit --all --contract LAY-002

# 보정 미리보기
modu repair S3_초등_3_008540 --dry-run
modu repair --failed --strategy rule --dry-run
modu repair --failed --strategy mcp --dry-run

# 검증된 수정안을 새 초안으로 적용
modu repair --failed --strategy mcp --apply-draft

# 전후 비교
modu compare S3_초등_3_008540 --before rev_018 --after rev_019

# 재검증, 보고
modu verify --all
modu report --format html
modu report --format json
modu report --format markdown

# 전체 파이프라인
modu pipeline --all --capture --audit --repair-failed --verify --workers 4 --resume
```

기본 실행은 읽기 또는 dry-run으로 안전하게 설계한다. --apply-draft는 승인된 문제를 직접 수정하지 않고 새 초안을 생성한다. 재실행 시 중복 리비전과 중복 승인 요청을 방지한다.

## 16. 성공·실패 패턴 데이터셋

```text
quality_dataset/
├── contracts/
├── patterns/
│   ├── overlap/
│   ├── clipping/
│   ├── overflow/
│   ├── missing_elements/
│   ├── answer_layout/
│   └── localization/
├── success_cases/
├── failure_cases/
└── golden_examples/
```

```json
{
  "pattern_id": "PAT-LAY-002-001",
  "problem_type": "geometry",
  "contract_id": "LAY-002",
  "before_revision": "rev_018",
  "after_revision": "rev_019",
  "repair_strategy": "rule",
  "patch": {"target":"canvas.figure.01","operation":"move","delta_y":-20},
  "result": "success",
  "human_verified": true
}
```

오류 발견 → 유사 실패 사례 검색 → 성공 보정안 조회 → 현재 문항 적용 가능성 검증 → 규칙/MCP 수정안 → 재검증 → 결과 저장.

반복 오류는 원인 분석 후 Contract 개선, 보정 규칙 개발, Golden Example 등록, 회귀 테스트 추가로 연결한다. 단일 성공 사례를 검증 없이 모든 문항에 적용하지 않는다. 개인정보 및 검토 메모 내 민감정보는 데이터셋에서 제외한다.

## 17. 저장소 구조 개선안

```text
onswim_edu/
├── apps/mobile/src/
│   ├── screens/{student,review,admin}/
│   ├── services/
│   └── authorization/
├── packages/
│   ├── student-renderer/src/
│   │   ├── problemScreenshot.ts
│   │   ├── renderSnapshot.ts
│   │   ├── screenSvg.ts
│   │   └── structuredSvg.ts
│   ├── problem-bank-mcp/
│   └── render-capture/{browser,capture,batch}/
├── src/
│   ├── modu_math/
│   │   ├── semantic/
│   │   ├── solvable/
│   │   ├── layout/
│   │   ├── renderer/
│   │   └── verification/{contracts,visual,regression,repair}/
│   └── modu_math_web/{problem_bank,editor_next}/
├── schema/
│   ├── render_snapshot.schema.json
│   ├── render_issue.schema.json
│   ├── repair_patch.schema.json
│   └── verification_report.schema.json
├── scripts/
│   ├── batch_capture.py
│   ├── batch_audit.py
│   ├── batch_repair.py
│   └── generate_quality_report.py
├── tests/{contracts,visual_regression,repair,golden}/
└── docs/{architecture,contracts,operations}/
```

이는 목표 배치 예시이다. 기존 코드를 일괄 이동하거나 패키지를 무조건 생성하지 않는다. AGENTS.md 및 기존 엔진 의존성 경계를 우선 준수한다.

## 18. 문제별 검증 산출물 및 저장

```text
review_artifacts/
└── S3_초등_3_008540/
    └── rev_018/
        ├── ko/
        │   ├── mobile/
        │   │   ├── screenshot.png
        │   │   ├── screen.svg
        │   │   ├── structured.svg
        │   │   ├── snapshot.json
        │   │   ├── issues.json
        │   │   └── verification.json
        │   └── tablet/
        └── uk/mobile/
```

20,000개 이상의 모든 산출물을 GitHub에 커밋하지 않는다.

- DSL, 계약, 주요 Golden Example: GitHub
- 검증 상태/작업 이력: DB
- PNG/SVG 상세 검증 산출물: 로컬 또는 비공개 Object Storage
- 승인 문제의 배포 데이터: 기존 공개 배포 체계
- 성공/실패 요약: 품질 데이터셋

해시 기반 중복 제거, 변경 문항만 재캡처, 오류 문항 상세 우선 보존, 정상 문항은 요약 중심, 불필요한 중간 산출물 만료 정책 적용. 승인 근거 및 핵심 보정 이력은 별도 보존한다. 초기에는 로컬 저장을 우선하고 기존 B2/R2 등은 검증된 범위에서 사용한다.

## 19. 관리자 품질 대시보드

전체 문제 수, 검증 완료/정상/오류/자동 보정 완료/실패/수동 검토/승인 대기/공개 문항 수 표시.

필터: 학년, 단원, 유형, 언어, viewport, 오류 유형, Contract ID, 보정 상태, 검토자, 리비전, 승인 여부.

```text
원본 문제 이미지     현재 학생 화면
수정 전 화면         수정 후 화면
실패 Contract        MCP 수정안
Semantic 변경사항    Layout 변경사항
자동 검증 결과       관리자 승인 버튼
```

오류 위치를 클릭하면 관련 요소 ID 및 오류 정보를 표시한다. 승인 대상 버전과 실제 검증 버전이 다르면 재검증을 요청한다.

## 20. 품질 측정 지표

| 지표 | 산식 또는 기준 |
|---|---|
| 캡처 성공률 | 정상 캡처 / 전체 캡처 시도 |
| 최초 검증 통과율 | 최초 통과 / 검사 문항 |
| 규칙 보정률 | 규칙 보정 성공 / 규칙 보정 시도 |
| MCP 보정 성공률 | MCP 보정 성공 / MCP 보정 시도 |
| 최종 검증 통과율 | 전체 보정 후 통과 / 검사 문항 |
| 의미·정답 보존율 | 의미·정답 유지 / 보정 문항 |
| 오탐률 | 실제 오류가 아닌 검출 / 전체 검출 |
| 회귀 오류율 | 보정 또는 업데이트 후 추가 오류 비율 |
| 평균 처리 시간 | 캡처부터 검증까지 평균 시간 |
| AI 호출 절감률 | 모든 문항에 AI를 쓰는 기준 대비 호출 감소 |
| 문항당 AI 비용 | 전체 AI 비용 / 처리 문항 |

초기 목표(실제 측정값 아님):

| 지표 | 목표 |
|---|---|
| 캡처 성공률 | 99% 이상 |
| 예방 가능한 구조 오류 | 0건 지향 |
| 의도하지 않은 정답 변경 | 0건 |
| 검출 계약 위반 보정 성공률 | 90% 이상 지향 |
| 최종 계약 통과율 | 99% 이상 지향 |
| 불필요한 AI 호출 | 최소화 |
| 미승인 문항 자동 공개 | 0건 |

계약 통과율 100%는 정의되지 않은 모든 오류까지 제거되었다는 의미가 아니다. 독립 검증용 문항을 통해 오탐·미탐 및 실제 품질을 검증하고 목표를 조정한다.

## 21. 단계별 개발 로드맵

### Phase 0. 기존 시스템 조사
- [ ] 앱 분기, 인증/RLS, 검토 권한 분석
- [ ] Student Renderer, Render Snapshot 기능 분석
- [ ] MCP Tool 목록·CLI 등록 구조 정리
- [ ] 기존 테스트 기준선 확보
- [ ] 중복 개발 방지 목록 작성

### Phase 1. 통합 관리자 모드
- [ ] 권한 기반 모드 전환
- [ ] Reviewer/Admin 역할, 배정 기능
- [ ] 기존 검토 기록 및 인증 마이그레이션
- [ ] 관리자 Lazy Loading
- [ ] 권한 및 학생·검토 화면 동일성 검증

### Phase 2. Full Screen SVG Engine
- [ ] 문제지문, 캔버스, 답지문 영역 추출
- [ ] Screen SVG 및 Structured SVG
- [ ] 안정적 ID, DSL/Layout 매핑
- [ ] PNG 비교, 수식·폰트 검증
- [ ] SVG 보안 검증

### Phase 3. Batch Capture Engine
- [ ] Playwright 자동 실행
- [ ] 단일 및 전체 문항 캡처
- [ ] viewport 및 언어별 캡처
- [ ] Worker Pool, 중단 후 재개, 증분 수행
- [ ] 결과 저장 및 보고

### Phase 4. Contract Verification Engine
- [ ] Schema/Semantic/Solvable/Layout 검증
- [ ] Render/Interaction/Visual Regression 검증
- [ ] 오류 분류, 오탐 방지

### Phase 5. Rule-Based Repair Engine
- [ ] 좌표, 글자 잘림, 영역 크기, 겹침, 반응형 보정
- [ ] 변경 범위 제한
- [ ] 보정 전후 검증

### Phase 6. MCP Repair Engine
- [ ] Snapshot/SVG/실패 계약/요소 조회 Tool
- [ ] 최소 수정안 및 미리보기
- [ ] 새로운 초안 저장, 재검증
- [ ] 실패 시 수동 검토

### Phase 7. Quality Dataset Engine
- [ ] 성공/실패 사례 수집
- [ ] 유형별 패턴 및 유사 사례 검색
- [ ] Golden Example, Contract 및 회귀 테스트 확장

### Phase 8. 관리자 대시보드
- [ ] 전체 품질 현황, 필터
- [ ] 오류 위치 표시, 수정 전후 비교
- [ ] MCP 결과 표시, 관리자 승인
- [ ] 배포 및 버전 복구

## 22. 단계별 테스트 규모

### Stage 1: 대표 문제 100개

일반 연산, 세로셈, 분수, 소수, 도형, 각도, 수직선, 그래프, 표, 패턴, 객관식, 주관식, 드래그 교구, 다국어 문제를 포함한다.

### Stage 2: 확장 문제 1,000개

주요 학년/단원 포괄, 오류 유형 분포 및 자동 보정 성공률, 오탐률, 처리 시간/용량/AI 토큰 비용 측정.

### Stage 3: 전체 문제 20,000개 이상

배치 안정성, 중단 후 재개, 증분 처리, 저장 용량, 검증 범위, 관리자 승인 작업량 분석.

독립적인 검증용 문항을 유지해 특정 예제에 과도하게 맞춰지지 않도록 한다.

## 23. 필수 테스트 및 완료 기준

### 권한
- [ ] 학생의 관리자 API 접근 거부
- [ ] 검토자의 미배정 문항 접근 거부
- [ ] 권한 제거 후 접근 차단
- [ ] 비승인 문항 및 정답 데이터 공개 방지

### 렌더링
- [ ] 세 영역 PNG 및 SVG 캡처
- [ ] 모바일/PC 화면 캡처
- [ ] 실제 학생 화면과 검토 화면 동일성
- [ ] PNG/SVG 표현 차이 측정
- [ ] 안정적 요소 ID와 원본 연결

### 보정
- [ ] 정상 문항 및 수정 대상 외 요소 보존
- [ ] 정답/채점/수학적 의미 유지
- [ ] 잘못된 수정안 적용 차단
- [ ] 실패 시 기존 리비전 유지
- [ ] 중복 실행 시 중복 리비전 생성 방지

### 대량 작업
- [ ] 일괄 캡처/검증
- [ ] 실패 문항 재처리
- [ ] 중단 후 재개
- [ ] 동일 문항 동시 수정 충돌 방지
- [ ] 작업 이력 보존

### 최종 완료 기준
통합 앱 권한별 모드, 실제 문제 PNG/SVG 추출, 전체 CLI 검사, MCP 수정안, 새 초안 저장, 수정 전후 계약 검증, 관리자 승인 및 배포 연동이 가능해야 한다. 기존 학생 학습 기능에 회귀 오류가 없어야 한다.

## 24. Codex 개발 에이전트 작업 지침

1. 코드 변경 전 AGENTS.md 및 기존 아키텍처 정책을 확인한다.
2. 기존 소스에서 유사 기능을 먼저 조사한다.
3. Student Renderer를 새로운 별도 렌더러로 대체하지 않는다.
4. DSL 및 JSON 계약을 유지한다.
5. 기존 검토/승인 데이터를 삭제하지 않는다.
6. Phase 단위로 개발한다.
7. 기능 개발 전 완료 기준과 테스트를 정의한다.
8. 작은 단위로 변경하고 커밋한다.
9. 기능 개발 후 자동 테스트를 실행한다.
10. 기존 기능 회귀를 검증한다.
11. 일괄 보정 전 Dry Run을 시행한다.
12. 수정 문항 및 변경 사항을 보고한다.
13. 승인 리비전을 직접 덮어쓰지 않는다.
14. 실패 원인을 Contract로 명시한다.
15. 불필요한 AI 호출을 최소화한다.
16. 완료 여부를 테스트 결과로 판단한다.
17. 확인 사실과 개선 제안을 구분한다.
18. 기존 모듈 의존성 경계를 준수한다.

### 첫 번째 개발 작업

```text
1. 현재 학생·검토 앱 구조 조사
2. 기존 Render Snapshot과 MCP 분석
3. 신규 요구사항과 기존 기능 매핑
4. 통합 관리자 모드 상세 설계
5. 실제 학생 화면 SVG 추출 PoC
6. 대표 문항 10개 캡처
7. PNG/SVG 비교
8. 요소 ID 및 원본 Layout 연결 검증
9. Phase 1~3 상세 구현 계획 작성
```

PoC 결과 확인 후 세부 개발 범위를 확정한다. 통합 관리자 모드 브랜치와 SVG/캡처 엔진 브랜치를 각각 개발하여 공통 계약 검증 후 병합하는 것을 권장한다.

## 25. 최종 발전 방향

| 핵심 엔진 | 역할 |
|---|---|
| Semantic Engine | 수학 문제의 의미 구조화 |
| Rendering Engine | 실제 학생 문제 화면 생성 |
| Verification Engine | 수학적·시각적 계약 검증 |
| Repair Engine | 오류 자동 보정 |
| Harness Engine | 대량 작업 및 AI 에이전트 조율 |
| Quality Dataset Engine | 성공·실패 패턴 축적 및 재발 방지 |

기존 엔진을 폐기하는 것이 아니라 현재 코드의 검증 및 보정 역할을 명확하게 확장한다.

```text
문제 생성 → 실제 학생 화면 렌더링
→ PNG + SVG + Snapshot 추출 → Contract 검증
→ Rule 및 MCP 자동 보정 → 수정 전후 검증
→ 관리자 승인 → 학생 공개
→ 성공/실패 사례 축적 → 계약 및 보정 규칙 개선
```

## 26. 결론

온쉼에듀의 경쟁력은 많은 수학 문제를 AI로 생성하는 데만 있지 않다. 실제 학습 환경에서 정확성과 시각적 품질을 검증하고 오류를 구조적으로 분석하며 반복 실패를 계약과 보정 규칙으로 전환하는 것이 핵심이다.

학생 앱과 검토 앱을 통합하고 실제 화면 전체를 SVG 및 Render Snapshot으로 구조화하면 기존 Python DSL, JSON, Student Renderer, MCP의 활용도를 극대화할 수 있다.

최종 목표는 수학 문제 20,000개 이상을 안정적으로 관리하는 검증 중심의 지능형 수학 교육 플랫폼이다.

> 범위 및 검증 상태: 현재 저장소에서 기존 코드의 존재와 구조를 조회한 결과에 기반한 설계 제안이다. 신규 CLI, 스키마, 보정 엔진 및 성능 목표는 구현·실행 검증이 완료된 것이 아니며 기존 코드 분석과 PoC 실행을 통해 확정한다.
