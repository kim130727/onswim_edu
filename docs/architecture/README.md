# 시스템 구조

[전체 문서](../README.md) · [DB 아키텍처와 글로벌 문제은행](database.md) · [목표 구조 그림](overview.svg) · [단계별 개편 계획과 조사 기준](monorepo-current.md)

## 현재 구현

문항을 만드는 경로와 학생에게 제공하는 경로는 승인 단계에서 만난다. 아래 화살표는 데이터가 전달되는 방향을 나타낸다.

```mermaid
flowchart TD
  P[원본 PNG] --> O[오프라인 MCP]
  O --> D[로컬 초안]
  P --> E[웹에디터 또는 Studio MCP]
  E --> S[Studio 초안]
  D --> C[Python DSL 컴파일과 검증]
  S --> C
  C --> V[에디터 미리보기]
  S --> R[리비전 제출과 사람의 검토]
  R --> A[승인 스냅샷]
  A --> B[릴리스 빌드]
  B --> T[검토 모드용 데이터]
  B --> L[학생용 데이터]
  L --> API[Django 학습 API]
  L --> F[정적 학생 빌드]
  API --> M[학생앱]
  F --> M
  T --> Q[검토앱]
  X[공통 렌더러] --> V
  X --> M
  X --> Q
```

오프라인 초안은 로컬에서 저장·재검사한다. Studio 제출과 승인, 릴리스, 운영 배포는 각각 별도 작업이다. 기존 문제은행의 [자동 반영](../operations/problem_bank_auto_publish.md)도 별도 경로로 유지된다.

| 경계 | 책임과 변경 기준 |
| --- | --- |
| [앱](../applications/README.md) | 편집은 Konva, 학생 입력과 미리보기는 공통 렌더러가 담당한다. 검토 모드는 학생 앱과 코드를 공유한다. |
| [작성 자동화](../orchestration/README.md) | MCP는 작성 도구를 노출한다. 로컬 작성과 인증된 Studio의 저장 위치를 구분한다. |
| [의미](../core/semantic/README.md) · [표현](../core/rendering/README.md) · [검증](../core/verification/README.md) | Python 패키지와 TypeScript 렌더러에 나뉜 책임이다. 세 엔진을 독립 서비스로 배포하지 않는다. |
| [계약](../contracts/README.md) | JSON 형식은 저장소의 스키마를 기준으로 한다. 앱 간 내부 모듈을 직접 가져오지 않는다. |
| [인프라](../infrastructure/README.md) | Django와 문제은행이 권한·버전·저장소 접근을 관리한다. 학생에게 공개할 데이터는 검토본과 구분한다. |

## 목표와 제약

공통 데이터 계약을 기준으로 의미 계산, 화면 구성, 검증을 독립적으로 테스트하고 작성 도구가 같은 검증 결과를 재사용하도록 한다. 현재 검증 옵션과 결과 형식은 호출 경로마다 다르다. 모듈 분리와 기능 추가는 별도 PR로 진행한다. [우선순위와 완료 조건](../operations/roadmap.md)을 참고한다.
