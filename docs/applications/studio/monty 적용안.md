# 온쉼에듀 Monty 도입 및 성능 최적화 기획안 v1.0 검토

## 1. 종합 평가

**기획 방향에 동의합니다. 다만 Monty 도입 여부를 결정하기 전에 현재 온쉼에듀의 성능 병목과 DSL 실행 구조를 먼저 분석하는 단계가 필요합니다.**

현재 저장소의 구현과 Monty 공식 문서를 대조해 검토했습니다.

| 평가 항목 | 평가 | 검토 의견 |
|---|---|---|
| 기술 도입 방향 | ✅ 적절 | 자체 Python 인터프리터 개발 부담 감소 |
| 기존 아키텍처 정합성 | ✅ 적절 | Semantic·Rendering·Verification 책임 유지 |
| Contract First | ✅ 적절 | 기존 저장소 개발 원칙과 일치 |
| 보안 강화 | 🟡 보완 필요 | 외부 함수와 기존 실행 경로까지 통제 필요 |
| Python DSL 호환성 | 🔴 핵심 위험 | 기존 DSL의 Python 객체 의존성 확인 필요 |
| 웹 에디터 성능 개선 | 🟡 검증 필요 | 현재도 일부 편집은 브라우저에서 처리 |
| Benchmark Harness | ✅ 적극 권장 | Monty 도입 여부와 무관하게 필요 |
| 단계별 로드맵 | 🟡 순서 조정 | 호환성 조사와 검증 기준 수립을 앞당길 필요 |
| 2만 문항 확장성 | 🟡 보완 필요 | 증분 빌드·캐시·병렬 처리 전략 추가 필요 |

**최종 의견은 Benchmark Harness 개발 승인, Monty 운영 도입 판단 보류입니다.**

---

## 2. 실제 저장소에서 확인한 중요한 사항

### 2.1 Monty 도입의 가장 큰 과제는 DSL 호환성입니다

현재 온쉼에듀의 DSL 실행 구조를 확인했습니다.

[build.py — DSL 실행 및 컴파일](src/modu_math_web/editor/services/build.py#L68)

```python
code = compile(
    dsl_path.read_text(encoding="utf-8"),
    str(dsl_path),
    "exec"
)
exec(code, module.__dict__)
```

이후 다음 조건으로 문항 객체를 가져옵니다.

```python
isinstance(module.PROBLEM_TEMPLATE, ProblemTemplate)
```

또는 다음 함수를 호출합니다.

```python
module.build_problem_template()
```

즉, 현재 Python DSL은 실제 Python 모듈과 클래스 객체를 사용합니다.

```text
problem.dsl.py
    ↓
CPython 실행
    ↓
ProblemTemplate 객체
    ├── Semantic 컴파일
    ├── Layout 컴파일
    └── Solvable 처리
           ↓
    Renderer JSON / SVG
```

여기에서 Monty를 적용하려면 다음 항목을 해결해야 합니다.

| 기존 기능 | 확인해야 할 내용 |
|---|---|
| `from modu_math... import ...` | 외부 모듈 등록 및 노출 범위 |
| `ProblemTemplate` | 객체 생성과 호스트 전달 |
| 수학교구 클래스 | 생성자·메서드·속성 지원 |
| `build_problem_template()` | 함수 실행과 반환값 변환 |
| 공통 레이아웃 | 외부 DSL 참조 처리 |
| 파생 문항 | 원본과 변경분 결합 |
| 수학 라이브러리 | 지원 모듈과 연산 결과 일치 |

Monty는 Python 부분집합을 지원하고 외부 함수와 모듈을 연결할 수 있지만, 기존 Python 패키지가 그대로 동작한다는 보장은 없습니다.

[Monty 공식 호환성 제한](https://pydantic.dev/docs/monty/limitations/) · [외부 함수 및 모듈 연결](https://pydantic.dev/docs/monty/quickstart/javascript/)

**이 부분이 전체 프로젝트의 기술적 성패를 결정할 가능성이 가장 높습니다.**

따라서 100개 문항 성능 비교에 앞서 대표 문항 10개로 호환성 실험을 진행하는 것을 권장합니다.

---

### 2.2 웹 에디터 성능 개선 효과는 다시 정의해야 합니다

기획안에서는 다음 효과를 기대하고 있습니다.

> 좌표, 크기, 각도 등을 변경할 때마다 서버에 요청하지 않고 브라우저에서 처리

현재 저장소를 확인한 결과, 이미 Konva 기반의 브라우저 편집 기능이 존재합니다.

- [KonvaStage.tsx — 드래그 처리](src/modu_math_web/editor_next/src/konva_editor/KonvaStage.tsx#L1303)
- [EditorKonva.tsx — 저장 문항 빌드](src/modu_math_web/editor_next/src/konva_editor/EditorKonva.tsx#L1914)
- [editorApi.ts — 서버 빌드 요청](src/modu_math_web/editor_next/src/api/editorApi.ts#L516)

따라서 편집 동작별로 성능을 구분해야 합니다.

| 작업 | Monty WASM 기대 효과 |
|---|---|
| 도형 드래그 | 낮을 가능성 |
| 도형 크기·회전 변경 | 낮을 가능성 |
| Python DSL 코드 수정 | 높을 가능성 |
| DSL 기반 동적 문항 생성 | 높을 가능성 |
| 수학적 조건 변경 후 재계산 | 검증 필요 |
| Semantic JSON 재생성 | 컴파일러 연결 방식에 따라 다름 |
| React-Konva 렌더링 | 직접적인 개선 효과 제한적 |
| 서버 저장·불러오기 | 직접적인 개선 효과 제한적 |

Monty WASM이 브라우저에서 DSL을 실행하더라도 Python으로 구현된 Semantic 컴파일러와 Layout 컴파일러가 자동으로 브라우저에서 실행되지는 않습니다.

이 점을 기획안에 반드시 추가해야 합니다.

공식 문서상 브라우저용 `@pydantic/monty/wasm`과 Web Worker 실행은 지원됩니다. 따라서 기술 실험 자체는 타당합니다. [Monty JavaScript 공식 문서](https://pydantic.dev/docs/monty/quickstart/javascript/)

---

### 2.3 보안 강화는 실제로 가치가 있습니다

현재 저장소에는 DSL을 직접 실행하는 경로가 여러 곳에 존재합니다.

| 파일 | 역할 |
|---|---|
| [build.py](src/modu_math_web/editor/services/build.py#L78) | 에디터 DSL 실행 |
| [variants.py](src/modu_math/dsl/variants.py#L100) | 파생 문항 실행 |
| [shared_layout.py](src/modu_math/layout/shared_layout.py#L106) | 공통 레이아웃 실행 |

AI가 생성한 코드를 처리하는 시스템에서 실행 격리는 중요한 개선 과제입니다.

다만 Monty를 적용할 때 다음 정책까지 설계해야 합니다.

- 허용된 수학교구 함수만 노출
- 파일·네트워크·환경변수 접근 기본 차단
- 실행 시간 및 메모리 제한
- 외부 함수 호출 횟수와 반환 데이터 크기 제한
- 호스트 함수의 입력값 검증
- 전체 작업의 시간 제한
- 문항 간 실행 상태 초기화
- 미지원 코드의 자동 CPython 재실행 금지

특히 마지막 항목이 중요합니다.

```text
Monty 실행 실패
    ↓
자동으로 CPython 실행
```

이 구조를 사용하면 격리 정책이 무력화될 수 있습니다.

기존 CPython은 신뢰할 수 있는 기존 문항의 호환 실행 경로로 유지하고, 신규 AI 생성 코드의 실행 정책은 별도로 정의하는 것이 좋습니다.

또한 Monty의 실행 시간 제한에는 초기 파싱·컴파일과 호스트 함수 대기 시간이 포함되지 않으므로 전체 작업에 대한 별도 제한이 필요합니다. [Monty 자원 제한 공식 문서](https://pydantic.dev/docs/monty/concepts/resource-limits/)

---

## 3. 기획안에서 가장 보완해야 할 부분 — 2만 문항 성능 전략

현재 기획안은 실행 엔진 개선에 비중이 높습니다.

하지만 문항 수가 2만 개로 증가하면 다음 영역도 함께 중요해집니다.

| 최적화 영역 | 우선순위 | 기대 효과 |
|---|---|---|
| 변경 문항만 재빌드 | P0 | 전체 빌드 시간 절감 |
| 컴파일 결과 캐싱 | P0 | 중복 실행 제거 |
| 단계별 성능 측정 | P0 | 실제 병목 확인 |
| 독립 문항 병렬 처리 | P1 | 일괄 처리 시간 단축 |
| Contract 증분 검증 | P1 | 재검증 비용 절감 |
| Semantic·Layout 재사용 | P1 | 불필요한 변환 감소 |
| Monty Native | P1 | 실행 격리 및 성능 개선 가능성 |
| Monty WASM | P2 | 브라우저 DSL 미리보기 개선 가능성 |

### 예시로 보는 성능 개선 효과

다음은 실제 측정값이 아닌 가정입니다.

문항 1개를 빌드하는 데 100ms가 걸린다고 가정하겠습니다.

| 처리 단계 | 소요 시간 |
|---|---:|
| Python DSL 실행 | 10ms |
| Semantic 변환 | 15ms |
| Layout 계산 | 25ms |
| Contract 검증 | 20ms |
| Renderer JSON 및 SVG | 25ms |
| 파일 처리 | 5ms |
| **합계** | **100ms** |

여기에서 Monty가 DSL 실행을 10배 빠르게 처리하더라도 전체 시간은 91ms입니다.

| 조건 | 2만 문항 순차 처리 시간 |
|---|---:|
| 기존 방식 | 33분 20초 |
| DSL 실행 10배 개선 | 30분 20초 |
| 변경된 100문항만 재빌드 | 10초 |

위 계산은 의존성 조사, 캐시 조회 등의 부가 비용을 제외한 단순 예시입니다.

**대규모 문항 처리에서는 불필요한 실행 자체를 줄이는 전략이 더 큰 효과를 낼 수 있습니다.**

특히 공통 레이아웃이나 파생 문항이 있으므로 캐시 키에는 DSL 내용 외에도 의존 파일, 엔진 버전, 스키마 버전, 검증 규칙 버전 등을 반영해야 합니다.

---

## 4. 추천 아키텍처 수정안

기존 기획안에 실행 정책과 캐시 계층을 추가하는 것을 권장합니다.

```mermaid
flowchart TD
    A[원본 수학 문제 이미지] --> B[Harness · MCP · AI 작성]
    B --> C[Python DSL 원본]

    C --> D[정적 검사 · 실행 정책]
    D --> E{유효한 캐시 존재}

    E -->|있음| J[기존 빌드 결과 재사용]
    E -->|없음| F[DSL Runtime Adapter]

    F --> G[CPython]
    F --> H[Monty Native]
    F --> I[Monty WASM 실험]

    G --> K[ProblemTemplate 및 데이터 변환]
    H --> K
    I --> L[브라우저 미리보기]

    K --> M[Semantic · Solvable]
    K --> N[Layout]

    M --> O[Verification Engine]
    N --> O

    O --> P[Rendering Engine]
    P --> Q[빌드 결과 캐시]

    Q --> R[Editor · Review · Student]
    J --> R

    S[Benchmark Harness] -.-> F
    S -.-> K
    S -.-> O
    S -.-> P
```

브라우저에서 생성한 결과는 저장·승인 과정에서 서버의 정식 빌드와 검증을 거치도록 유지합니다.

학생앱은 기존처럼 승인된 결과물을 소비하는 구조를 유지하는 것이 적절합니다.

현재 [시스템 구조 문서](docs/architecture/README.md)에서도 문항 작성 경로와 학생 제공 경로가 분리되어 있습니다.

---

## 5. Contract First 적용 방식 보완

기획안의 정사각형 예시는 개념적으로 좋습니다.

다만 다음 조건은 실제 적용할 때 주의해야 합니다.

```python
require(component == "Square")
```

현재 저장소에서 `Square`라는 공개 DSL 클래스는 확인되지 않았습니다. 또한 문항의 학습 목적에 따라 선분 네 개를 사용하는 것이 적절할 수도 있습니다.

예를 들어 다음과 같습니다.

- 정사각형의 둘레를 구하는 문항
- 정사각형의 각 변을 선택하는 문항
- 선분을 이동하여 정사각형을 완성하는 문항
- 정사각형의 일부를 지우거나 색칠하는 문항

각각 필요한 상호작용이 다릅니다.

따라서 계약을 다음과 같이 구분하는 것을 권장합니다.

| 계약 | 검증 내용 |
|---|---|
| Semantic Contract | 수학적 대상이 정사각형인가 |
| Geometry Contract | 네 변의 길이가 같고 모든 내각이 직각인가 |
| Component Contract | 요구되는 상호작용을 지원하는 상위 교구를 사용했는가 |
| Interaction Contract | 학생이 의도한 방식으로 조작할 수 있는가 |
| Answer Contract | 학생 입력과 정답의 수학적 의미가 일치하는가 |
| Rendering Contract | 겹침·잘림·누락이 없는가 |

기존 저장소의 [변경 기준](docs/contracts/README.md)과 [검증 기준](docs/core/verification/README.md)을 확장하는 형태가 적절합니다.

새로운 `require()` 프레임워크 개발은 기존 검사 체계로 해결하기 어려운 요구가 확인된 후 검토해도 충분합니다.

---

## 6. Benchmark Harness 개선안

기획안의 100개 문항 구성은 초기 비교 대상으로 적절합니다.

다만 문항 유형에 더해 **DSL 구현 특성**도 표본 선정 기준에 포함해야 합니다.

### 6.1 테스트 데이터 구성

| 유형 | 수량 |
|---|---:|
| 사칙연산 | 20 |
| 분수·소수 | 20 |
| 평면도형 | 20 |
| 입체도형 | 20 |
| 그래프·복합 교구 | 20 |
| **합계** | **100** |

위 100문항에 다음 특성이 포함되도록 선정합니다.

- 단순 선언형 DSL
- 반복문과 조건문
- 사용자 정의 함수
- 외부 Python 모듈 사용
- 복합 수학교구
- 공통 레이아웃 사용
- 파생 문항
- 복수 정답 및 복합 입력
- 동적 문항 생성

추가로 잘못된 DSL, 자원 제한 위반, 계약 위반 사례는 정상 문항과 분리하여 회귀 테스트로 관리합니다.

### 6.2 비교 대상 확대

| 구분 | 실행 환경 | 목적 |
|---|---|---|
| A | 기존 CPython | 기준 성능 |
| B | CPython + 캐시 | 중복 실행 제거 효과 |
| C | CPython + 병렬 처리 | 일괄 처리 개선 효과 |
| D | Monty Native | 호환성·격리·실행 성능 |
| E | Monty WASM | 브라우저 실행 가능성 |

이렇게 해야 Monty 도입에 따른 순수한 개선 효과와 기존 엔진 최적화 효과를 구분할 수 있습니다.

### 6.3 정확성 검증 범위 확대

Semantic JSON 일치율만으로는 부족합니다.

| 검증 항목 | 기준 |
|---|---|
| Semantic JSON | 의미상 동일 |
| Solvable JSON | 풀이와 정답 동일 |
| Layout JSON | 좌표·크기·참조 관계 동일 |
| Renderer JSON | 동일한 렌더링 동작 |
| SVG | 허용 범위 내 시각적 동일성 |
| 정답 채점 | 동일한 정답 처리 |
| 오답 채점 | 동일한 오답 처리 |
| Contract 결과 | 동일한 검증 판정 |
| 원본 이미지 대조 | 문항 내용 및 수학적 정확성 확인 |

CPython과 Monty가 동일한 오류를 생성하는 경우도 고려해야 합니다. 독립적으로 확인한 정답과 원본 대조 결과를 기준 데이터로 함께 사용해야 합니다.

### 6.4 도입 판단 기준 제안

아래 수치는 실측 후 조정할 초기 제안값입니다.

| 지표 | 제안 기준 |
|---|---:|
| 선정된 지원 대상 실행 성공률 | 100% |
| 수학적 의미 일치율 | 100% |
| 정답·오답 채점 일치율 | 100% |
| 필수 Contract 통과율 | 100% |
| 허용되지 않은 외부 접근 | 0건 |
| 실행 제한 회귀 테스트 | 전부 통과 |
| 성능 목적 도입 시 전체 P95 개선 | 20% 이상 |
| 성능 목적 도입 시 일괄 처리 시간 개선 | 20% 이상 |

호환되지 않는 문항은 전체 표본을 기준으로 별도 집계해야 합니다. 지원 문항만 선별하여 성공률을 높이는 방식은 피해야 합니다.

보안을 목적으로 도입하는 경우에는 허용 가능한 성능 비용을 별도로 정하는 것이 적절합니다.

---

## 7. 추천 프로젝트 구조

기획안에서는 `benchmarks/monty/`를 제안했는데, 향후 다른 최적화 기술과도 비교할 수 있도록 범용 구조를 권장합니다.

```text
onswim_edu/
├── benchmarks/
│   └── problem_pipeline/
│       ├── adapters/
│       │   ├── cpython_runner.py
│       │   ├── monty_native_runner.py
│       │   └── monty_wasm_runner.ts
│       ├── fixtures/
│       │   └── manifest.json
│       ├── metrics/
│       │   ├── timing.py
│       │   ├── memory.py
│       │   └── compatibility.py
│       ├── comparisons/
│       │   ├── semantic.py
│       │   ├── layout.py
│       │   └── grading.py
│       ├── tests/
│       ├── reports/
│       └── benchmark_runner.py
│
└── docs/
    └── architecture/
        └── monty_evaluation.md
```

기존 문항은 복제하지 않고 `manifest.json`에서 문항 ID와 테스트 조건을 참조하도록 구성합니다.

저장소에는 다음 벤치마크 관련 구현도 이미 존재합니다.

- [mcp_eval_benchmark.py](tools/mcp_eval_benchmark.py)
- [studio_benchmark.py](src/modu_math_web/problem_bank/studio_benchmark.py)
- [studio_scale_benchmark.py](src/modu_math_web/problem_bank/studio_scale_benchmark.py)

기존 측정 기능과 중복되는 부분은 재사용 가능성을 먼저 확인하는 것이 좋습니다.

---

## 8. 추천 개발 로드맵 v1.1

기존 6단계를 다음 7단계로 조정하는 것을 제안합니다.

| 단계 | 개발 과제 | 완료 조건 |
|---|---|---|
| **Phase 0** | 현재 구조 및 DSL 의존성 조사 | 실행 경로와 호환성 목록 확보 |
| **Phase 1** | CPython Benchmark Harness | 100문항 기준 성능 및 정확성 확보 |
| **Phase 2** | Monty Native 호환성 실험 | 대표 10문항 실행과 객체 변환 가능성 확인 |
| **Phase 3** | 기존 엔진 성능 최적화 | 캐시·증분 빌드·병렬 처리 효과 측정 |
| **Phase 4** | Monty Native 비교 평가 | 100문항 정확성·보안·성능 비교 |
| **Phase 5** | Monty WASM 독립 실험 | 브라우저 미리보기 실효성 확인 |
| **Phase 6** | 선택적 통합 | 도입 기준을 충족한 경로만 적용 |

Contract 검증은 Phase 0부터 모든 단계에 포함합니다.

각 단계에서 Monty 도입을 중단해도 Benchmark Harness와 기존 엔진의 최적화 결과가 남도록 설계합니다.

---

## 9. 전략적으로 추가 검토할 사항

장기적으로는 **Python DSL에서 허용하는 기능의 범위**를 정리하는 것도 권장합니다.

```text
Python DSL
    │
    ├── 선언형 문항
    │   ├── 고정 지문
    │   ├── 고정 교구
    │   └── 고정 정답
    │
    └── 동적 문항
        ├── 조건문
        ├── 반복문
        ├── 수학적 계산
        └── 문항 변형 생성
```

만약 기존 문항 대부분이 선언형 구조라면 제한적인 정적 해석으로 처리할 수 있는 범위도 조사할 가치가 있습니다.

| 기술 | 주요 적용 후보 |
|---|---|
| Python AST | 정적 검사와 지원 문법 분류 |
| Monty | 제한된 동적 Python 실행 |
| CPython | 기존 복잡한 문항과 호환성 유지 |
| 기존 Semantic Engine | 수학적 의미 및 정답 계산 |
| 기존 Verification Engine | 계약 및 정확성 검증 |

실제 문항 분포를 조사한 후 판단해야 하며, 현 단계에서 별도 DSL 언어나 신규 스키마를 만들 필요는 없습니다.

---

## 10. 최종 권고

기획안의 제목도 다음과 같이 변경하는 것을 추천합니다.

> **온쉼에듀 문항 실행 환경 고도화 및 성능 최적화 기획안 v1.1**  
> Benchmark Harness 구축과 Monty 적용 가능성 평가

### 즉시 추진 권장

- 기존 DSL 실행 경로 및 의존성 조사
- Benchmark Harness 구축
- 대표 문항 100개 선정
- 기존 CPython 성능 기준선 확보
- Contract 기반 결과 비교 체계 구축

### 실험 후 판단

- Monty Native 도입
- Monty WASM 웹 에디터 연동
- 공통 DSL Runtime Adapter
- 증분 빌드 및 컴파일 캐시 적용 범위

### 현재 보류 권장

- 자체 Rust Python 인터프리터 개발
- 전체 DSL 구조 변경
- 기존 CPython 실행 환경 제거
- 학생앱에 Python 실행 환경 추가

---

**결론적으로 저는 Monty의 보안 격리 가능성에 높은 가치를 두고 있습니다.** 반면 실행 속도와 웹 에디터 반응성 개선 효과는 실제 측정 결과에 따라 판단해야 합니다.

온쉼에듀에 가장 먼저 필요한 것은 문항의 정확성과 처리 성능을 지속적으로 측정할 수 있는 기반입니다. 이 기반이 구축되면 Monty뿐만 아니라 향후 다른 실행 기술도 객관적으로 평가할 수 있습니다.

이번 검토에서는 저장소 코드와 공식 기술 문서를 확인했습니다. 파일 변경이나 Monty 설치, 실제 문항 실행 및 성능 측정은 진행하지 않았으므로 호환성과 성능 개선 수치는 아직 미확인 상태입니다.