# 온쉼에듀 Studio 로컬 개발

기존 운영 데이터 경로와 별개로 로컬 SQLite 파일에서 초안, Commit, 승인본을 실험한다.

| 작업 | 참고 문서 |
| --- | --- |
| 시스템 파악 | [초기 시스템 감사](../../archive/existing_system_audit.md) · [구조와 버전 관리](architecture.md) · [구현 및 테스트 이력](../../archive/implementation_progress.md) |
| 로컬 편집 | [미리보기 실행](collaboration_workflow.md#편집기-로컬-미리보기) · [협업 흐름](collaboration_workflow.md) · [권한 모델](collaboration_workflow.md#권한-모델) |
| 문항 작성 | [MCP 연동](collaboration_workflow.md#mcp-연동) · [자동 작성과 검토](../../orchestration/studio.md) · [우크라이나어 번역 초안](uk_pilot.md) |
| 승인과 배포 | [릴리스 시험과 학생 DB 반영](approval_release_pipeline.md) |
| 저장소 관리 | [로컬 이관](migration_plan.md) · [저장량 측정](../../archive/performance_benchmark.md) |

저장소 루트에서 `python -m modu_math_web.problem_bank.studio_benchmark`를 실행하면 실제 문제 픽스처로 저장과 복원을 비교하고 임시 DB를 정리한다.

[전체 문서 목록](../../README.md)
