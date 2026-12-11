# 테스트 범위

- `tests/problem_bank/test_studio_revisions.py`는 실제 수학 문항의 SHA-256, 변경분 복원, 체크포인트, 편집자별 초안, 오래된 저장과 승인 충돌, 참조를 보존하는 정리 미리보기, 승인된 스냅샷의 불변성, 손상된 데이터의 승인 차단을 검증한다.
- 학생 미리보기, 기존 문제은행, 배포용 내보내기, 예제 보호 테스트를 함께 실행한다.
- 에디터 폴더에서 `npm run typecheck`를 실행한다. 로컬 Vite를 연 상태에서 `node scripts/studio-workspaces.browser.mjs`로 관리자 화면의 범위별 배정과 해제, 데스크톱과 모바일 모드 전환, 저장 전 캔버스 보존, 저장부터 승인까지의 화면 흐름을 확인한다. 브라우저 검사는 모의 API를 사용한다.
- `tests/backend/test_studio_api.py`는 Django에서 배정과 해제, 범위 밖 접근 차단, 초안·승인본의 격리를 검증한다. 문항 그룹 검사는 그룹 보관과 복원, 문항 제외 시 접근 회수, 그룹·학년을 함께 배정했을 때의 검토 범위를 포함한다. `tests/problem_bank/test_studio_revisions.py`는 승인 릴리스와 파일 해시, 롤백, 승인본 비교, 변경분만 읽는지 확인한다.
- `prepare_studio_web_release`의 회귀 검사는 학생 결과물에 검토 데이터가 섞이는 상황, 기존 출력 덮어쓰기, 비공개 리뷰 키 입력을 차단한다. 로컬 Chrome으로 실제 Vite 빌드와 Django 로그인, 공개 정적 상세 조회, 검토자 로그인 화면, 학생·검토 폴더의 비공개 파일 누락 여부를 확인했다.
- `node --test docker/review-worker.test.mjs`는 정답 파일 요청의 로그인 요구, 빌드·버전 고정, 권한 확인 장애 시 차단, 공개 매니페스트 조회를 검증한다. 로컬 Wrangler에서 비로그인 직접 요청을 확인하고, 루프백 PostgreSQL에서 익명·학생·미배정·비활성·배정·전체 권한의 접근 결과를 확인했다.
- `tests/problem_bank/test_studio_postgres.py`의 동시 저장과 승인 경합에는 `MODU_STUDIO_TEST_POSTGRES_URL`을 사용한다. 검증 이관은 `MODU_STUDIO_TEST_TRANSFER_URL`에 매 실행마다 비어 있는 별도 루프백 DB를 지정한다. 20,000개 성능 측정과 한계는 [성능 측정](performance_benchmark.md)에 기록한다.
