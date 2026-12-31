# 문항 작성 자동화

오프라인 작성 시 [문제지문·캔버스·답지문 안내](../specs/editor-app-mcp.md#오프라인-작성-안내)를 먼저 확인한다. [웹에디터 기술명세](../applications/editor-next-spec.md)에서 교구별 설정과 정답 검수 절차를 확인할 수 있다.

[작성 도구 구현](../../packages/problem-bank-mcp/server.ts) · [Harness 명세](harness.md) · [DSL 저작 규칙](DSL_AGENT_GUIDE.md)

| 목적 | 시작점 | 결과와 권한 |
| --- | --- | --- |
| 오프라인 한 문항 | `get_problem_context` | 로컬 PNG를 읽고 초안을 저장한다. Studio 인증 없이 동작한다. |
| 오프라인 여러 문항 | `batch_author_problems` | 같은 배치에서 문항별 결과와 재시도 상태를 유지한다. |
| Studio 작성 | [Studio 작업 흐름](studio.md) | 인증과 작업 배정, 기존 리비전을 확인한다. 저장한 초안 또는 리비전은 사람이 검토한다. |

에이전트는 원문 판독, 독립 풀이, 작성 명세 구성, 미리보기 대조를 맡는다. MCP는 입력을 검사하고 저장·재검사 도구를 호출한다. 승인과 학생 배포 권한은 [Studio 협업 규칙](../applications/studio/collaboration_workflow.md)을 따른다. 모델별 고정 역할이나 자동 승인 정책은 두지 않는다.
