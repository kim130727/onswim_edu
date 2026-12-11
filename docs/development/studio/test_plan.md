# 테스트 범위

- `tests/problem_bank/test_studio_revisions.py`는 실제 수학 문항의 SHA-256, 변경분 복원, 체크포인트, 편집자별 초안, 오래된 저장과 승인 충돌, 참조를 보존하는 정리 미리보기, 승인된 스냅샷의 불변성, 손상된 데이터의 승인 차단을 검증한다.
- 학생 미리보기, 기존 문제은행, 배포용 내보내기, 예제 보호 테스트를 함께 실행한다.
- 에디터 폴더에서 `npm run typecheck`와 `node scripts/studio-workspaces.browser.mjs`를 실행한다. 후자는 로컬 Vite와 모의 API를 사용해 관리자 표시, 데스크톱과 모바일 모드 전환, 저장 전 캔버스 상태 유지 여부를 검증한다.
- PostgreSQL 경쟁 쓰기와 기존 DB의 Dry-run 이관, 승인본만 사용하는 Release, 변조 파일·Rollback, 다국어 권한, 20,000개 및 동시 편집 부하는 운영 연동 전 테스트에 추가한다.
