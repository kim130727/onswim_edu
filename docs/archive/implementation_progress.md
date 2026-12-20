# Studio 구현 및 테스트

## 구현 현황

| 단계 | 결과 |
| --- | --- |
| Phase 0 | 현행 DB·에디터·검토·배포·MCP 감사, 실제 픽스처 용량 측정, 회귀 테스트 실행 |
| Phase 1 | SQLite와 로컬 PostgreSQL, 편집자별 초안, 컴포넌트 Delta 및 승인 스냅샷, 해시 확인, 보존 정책의 정리 미리보기 |
| Phase 2 | 기존 Konva와 검토 패널을 재사용하는 로컬 Studio 화면, 초안 복원과 저장 |
| Phase 3 | 개별 문항과 과목·학년·언어·단원·그룹의 편집·검토 배정, 버전 충돌, 임시 편집 잠금, 승인 대기열 |
| Phase 4 | 승인본의 학생 DB 반영, 승인·클래스 공개 범위 확인, 비공개 변경분 검증·재시도·롤백, 학생앱과 검토앱 별도 배포 빌드 준비와 해시 확인 |
| Phase 5 | 로컬 저장 현황, 읽기 전용 보존 후보, 운영 설정(`StudioSettings` 정책 API·관리자 UI·자동저장/잠금/체크포인트/자체승인 제어·용량 경고), 편집자별 활동 집계, 감사 로그(`StudioAuditLog`), 관리자 패널 Lazy Loading, 검증된 SQLite 백업과 로컬 PostgreSQL 이관 |
| Phase 6 | 독립 시각 속성의 병합 후보, 정답·소스·구조 충돌은 수동 처리, MCP 초안과 검토 요청 |
| Phase 7 기반 | 과목·언어·학년 독립 검색, 원본과 번역 승인본 연결 및 재검토 표시, 해시 기반 이미지·음원 첨부 |
| 운영 연동 | 현재 운영 DB의 마이그레이션·승인 기준본 확보, 배포 권한 및 설정, 승인 전용 경로 적용과 학생·검토앱 실측이 남음 |

구현 파일은 `problem_bank/revision_delta.py`, `studio_revisions.py`, `schema_studio.sql`, `studio_benchmark.py`와 에디터의 `EditorKonva.tsx`, `StudioWorkspaceNav.tsx`, `studio-workspace.css`다. `pyproject.toml`에 로컬 스키마를 패키지 데이터로 등록했다. Python 버전 관리 테스트와 브라우저 작업공간 테스트를 추가했다.

Python, TypeScript, MCP 표준입출력, 1440px·390px Studio 작업공간 브라우저와 기존 학생 미리보기를 검사했다. 실제 로컬 PostgreSQL의 학생 API에서 승인 리비전 반영 전후 상태를 확인했다. 확장 회귀에서 선택지 렌더링 두 실패는 변경 전 커밋에서도 재현됐다. 두 테스트의 고정 예제 오버라이드는 그 테스트가 기대하는 캔버스 요소를 삭제 상태로 기록하고 있다. 통합 소스 테스트는 로컬 Supabase 문제은행 연결 설정을 제외하자 통과했다.

시험은 별도 SQLite와 루프백 PostgreSQL에서 실행했다. 운영 데이터는 읽기 전용으로 현황을 확인했다. 운영에서는 에디터 본문 조회, 학생·검토 조회, 변경분 배포 및 캐시가 비었을 때의 초기 내보내기 데이터가 전송될 수 있다. 승인본을 유지한 채 반복한 로컬 릴리스에서는 승인 스냅샷과 검토앱 상세를 다시 읽지 않았다. 운영 DB와 배포 설정은 별도 승인 후 검증한다.

로컬 릴리스 검사는 미승인 수정 제외, 실제 수학 문항의 승인 후 반영, 기존 학생 ID 유지, 비공개 문항 차단, 실패 시 DB 변경 롤백, 변조 파일 거부, 이전 승인본 복원을 포함한다. 실행 방법은 [승인과 Release](../applications/studio/approval_release_pipeline.md)에 있다.

전문 과목 교구(영어·국어·화학)와 자동 승인 릴리스의 운영 연동은 남아 있다. 새로운 기능을 켜기 전 운영의 기존 승인본을 확보하고 별도 승인 절차에 따라 전환한다.

## 테스트 범위

- `tests/problem_bank/test_studio_revisions.py`는 실제 수학 문항의 SHA-256, 변경분 복원, 체크포인트, 편집자별 초안, 오래된 저장과 승인 충돌, 참조를 보존하는 정리 미리보기, 승인된 스냅샷의 불변성, 손상된 데이터의 승인 차단을 검증한다.
- 학생 미리보기, 기존 문제은행, 배포용 내보내기, 예제 보호 테스트를 함께 실행한다.
- 에디터 폴더에서 `npm run typecheck`를 실행한다. 로컬 Vite를 연 상태에서 `node scripts/studio-workspaces.browser.mjs`로 관리자 화면의 범위별 배정과 해제, 데스크톱과 모바일 모드 전환, 저장 전 캔버스 보존, 저장부터 승인까지의 화면 흐름을 확인한다. 브라우저 검사는 모의 API를 사용한다.
- `tests/backend/test_studio_api.py`는 Django에서 배정과 해제, 범위 밖 접근 차단, 초안·승인본의 격리를 검증한다. 문항 그룹 검사는 그룹 보관과 복원, 문항 제외 시 접근 회수, 그룹·학년을 함께 배정했을 때의 검토 범위를 포함한다. `tests/problem_bank/test_studio_revisions.py`는 승인 릴리스와 파일 해시, 롤백, 승인본 비교, 변경분만 읽는지 확인한다.
- `prepare_studio_web_release`의 회귀 검사는 학생 결과물에 검토 데이터가 섞이는 상황, 기존 출력 덮어쓰기, 비공개 리뷰 키 입력을 차단한다. 로컬 Chrome으로 실제 Vite 빌드와 Django 로그인, 공개 정적 상세 조회, 검토자 로그인 화면, 학생·검토 폴더의 비공개 파일 누락 여부를 확인했다.
- `node --test docker/review-worker.test.mjs`는 정답 파일 요청의 로그인 요구, 빌드·버전 고정, 권한 확인 장애 시 차단, 공개 매니페스트 조회를 검증한다. 로컬 Wrangler에서 비로그인 직접 요청을 확인하고, 루프백 PostgreSQL에서 익명·학생·미배정·비활성·배정·전체 권한의 접근 결과를 확인했다.
- `tests/problem_bank/test_studio_postgres.py`의 동시 저장과 승인 경합에는 `MODU_STUDIO_TEST_POSTGRES_URL`을 사용한다. 검증 이관은 `MODU_STUDIO_TEST_TRANSFER_URL`에 매 실행마다 비어 있는 별도 루프백 DB를 지정한다. 20,000개 성능 측정과 한계는 [성능 측정](performance_benchmark.md)에 기록한다.
