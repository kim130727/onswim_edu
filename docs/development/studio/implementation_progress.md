# 구현 현황

| 단계 | 결과 |
| --- | --- |
| Phase 0 | 현행 DB·에디터·검토·배포·MCP 감사, 실제 픽스처 용량 측정, 회귀 테스트 실행 |
| Phase 1 | 별도 SQLite 저장소, 독립 초안, 체크포인트와 컴포넌트 Delta, 해시 확인, 승인 스냅샷, 정리 미리보기 |
| Phase 2 시험 | Vite 개발 모드에서 기존 편집·검토·관리 화면을 여는 Studio 탐색, 기존 컴포넌트 재사용 |
| Phase 4 로컬 시험 | 승인 번호와 해시가 고정된 릴리스, 기존 학생 레코드 반영, Cloudflare 검토용 정적 산출물, 해시 검증 및 이전 승인본 복원 |
| 운영 연동 | 역할별 API·PostgreSQL 이관·승인 Release·관리자 운영 지표·MCP 확장은 후속 범위 |

구현 파일은 `problem_bank/revision_delta.py`, `studio_revisions.py`, `schema_studio.sql`, `studio_benchmark.py`와 에디터의 `EditorKonva.tsx`, `StudioWorkspaceNav.tsx`, `studio-workspace.css`다. `pyproject.toml`에 로컬 스키마를 패키지 데이터로 등록했다. Python 버전 관리 테스트와 브라우저 작업공간 테스트를 추가했다.

관련 Python 검사 31개와 TypeScript 타입 검사, 1440px·390px Studio 작업공간 브라우저 검사, 기존 학생 미리보기 브라우저 검사가 통과했다. 확장 회귀 검사는 세 번째 실패 시 중단했다. 선택지 렌더링 두 실패는 변경 전 커밋에서도 재현됐다. 통합 소스 테스트는 현재 작업환경의 Supabase 문제은행 설정을 제외한 로컬 조건에서 통과했다.

이번 버전 관리 시험은 SQLite에서만 실행한다. 별도로 Supabase의 현재 문제 크기와 누적 조회수를 읽기 전용으로 확인했다. 운영에서는 에디터 본문 조회, 학생·검토 조회, 변경분 배포 및 캐시가 비었을 때의 초기 내보내기 데이터가 전송될 수 있다. 운영 DB와 배포 설정은 별도 승인 후 검증한다.

로컬 릴리스 검사는 미승인 수정 제외, 실제 수학 문항의 승인 후 반영, 기존 학생 ID 유지, 비공개 문항 차단, 실패 시 DB 변경 롤백, 변조 파일 거부, 이전 승인본 복원을 포함한다. 실행 방법은 [승인과 Release](approval_release_pipeline.md)에 있다.
