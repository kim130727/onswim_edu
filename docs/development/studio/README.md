# 온쉼에듀 Studio 로컬 개발

Phase 0 현행 조사와 Phase 1 버전 관리 시험 결과를 기록한다. 기존 운영 데이터 경로와 별개로 로컬 SQLite 파일에서 초안, Commit, 승인본을 실험한다.

- [현행 감사](existing_system_audit.md) · [구조](architecture.md) · [DB](database_design.md)
- [Revision과 Delta](delta_revision_design.md) · [협업](collaboration_workflow.md) · [권한](role_permission_model.md)
- [편집 화면](editor_ui_design.md) · [승인과 배포](approval_release_pipeline.md) · [MCP](mcp_integration.md)
- [이관](migration_plan.md) · [용량 측정](performance_benchmark.md) · [테스트](test_plan.md) · [구현 현황](implementation_progress.md)

저장소 루트에서 `python -m modu_math_web.problem_bank.studio_benchmark`를 실행하면 실제 문제 픽스처로 저장과 복원을 비교하고 임시 DB를 정리한다. 로컬 Vite의 Studio 화면은 [편집 화면 실행 방법](editor_ui_design.md)을 참고한다.
