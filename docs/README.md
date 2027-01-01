# 온쉼에듀 문서 지도

[프로젝트 소개](../README.md) → [시스템 구조와 데이터 흐름](architecture/README.md) → [개선 우선순위](operations/roadmap.md)

기능별 명세를 작성할 때는 [기술명세 설계 및 작성 기준](specs/README.md)에서 공통 양식, 수직선 예시와 완료 조건을 확인한다.

DB 설계와 저장 정책은 [DB 아키텍처와 글로벌 문제은행](architecture/database.md)에서 관리한다.

## 영역별 기준 문서

[아키텍처 그림](architecture/overview.svg)의 번호를 따른다. 구현을 바꿀 때는 해당 영역의 코드와 테스트를 함께 확인한다.

| 영역 | 먼저 읽을 문서 | 실제 코드 위치 | 함께 확인할 내용 |
| --- | --- | --- | --- |
| 01. Architecture | [현재 구조](architecture/README.md) | `docs/architecture/` | [개발 규칙](../AGENTS.md) · [모노레포 조사와 계획](architecture/monorepo-current.md) |
| 02. Applications | [웹에디터·검토앱·학생앱](applications/README.md) | `apps/mobile`, `src/modu_math_web/editor_next` | [Studio](applications/studio/README.md) · [UI 기준](../DESIGN.md) |
| 03. Orchestration | [MCP와 에이전트](orchestration/README.md) | `packages/problem-bank-mcp`, `.agents/`, `scripts/`, `tools/` | [배치 작성과 재시도](orchestration/harness.md) · [Studio 작성](orchestration/studio.md) |
| 04. Core Engines | [의미와 정답](core/semantic/README.md) · [화면과 교구](core/rendering/README.md) · [품질 검증](core/verification/README.md) | `src/modu_math/`, `src/modu_semantic/`, `packages/student-renderer/` | [진단 분류](core/semantic/taxonomy_and_diagnostics.md) · [DSL 작성](orchestration/DSL_AGENT_GUIDE.md) |
| 05. Contracts | [문항 데이터 계약](contracts/README.md) | `schema/`, `packages/student-renderer/src/types.ts` | [원본 스키마](../schema) |
| 06. Infrastructure | [서버와 저장소](infrastructure/README.md) | `src/modu_math_web/`, `supabase/`, `docker/`, `wrangler*.jsonc` | [Django 학습 API](infrastructure/backend.md) |
| 07. Operations | [테스트·배포·복구](operations/README.md) | `docs/operations/`, `.github/workflows/`, `scripts/modu_monorepo.ps1` | [로드맵](operations/roadmap.md) |
| 08. Archive | [이전 기획과 검증 기록](archive/README.md) | `docs/archive/` | 작성 당시의 범위와 결과를 확인할 때 사용한다. |

문서 엔진의 장기 계획은 [수학 Markdown 및 양방향 MCP 설계 검토서](<core/온쉼에듀 수학 Markdown 및 양방향 MCP 설계 검토서.md>)에서 확인한다.

## 상태 표기

**Implemented**는 코드에서 확인한 동작, **Partial**은 일부 경로에서만 제공하는 기능, **Planned**는 개선 목표다. **Unverified**는 추가 확인이 필요한 내용, **Deprecated**는 대체 또는 폐기 예정인 기능을 가리킨다. 구현 표기는 운영 배포나 이번 작업에서의 실행 테스트 완료를 뜻하지 않는다.
