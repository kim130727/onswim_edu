# 개발 검증과 운영

## 변경 범위별 점검

저장소 루트에서 [모노레포 스크립트](../../scripts/modu_monorepo.ps1)의 `-Task`에 다음 값을 사용한다.

| 변경 범위 | 작업 | 확인 항목 |
| --- | --- | --- |
| Python 엔진과 Django | `python-test` | 계약, 정답, 저장과 재열기 회귀 |
| 학생·검토 모드 | `student-typecheck`, `student-test` | 타입과 학생 앱 테스트 |
| 에디터 | `editor-build` | 에디터 빌드와 공통 렌더러 참조 |
| 공통 렌더러 | 학생 및 에디터 작업 모두 | 양쪽 화면에서 같은 문항을 직접 대조 |
| 문서 | 상대 링크, 제목 앵커, 경로와 `git diff --check` | 이동 전 경로를 사용하는 스크립트와 자동화도 검색 |

[개발 규칙](../../AGENTS.md)에 따라 테스트는 로컬 저장소와 격리된 DB를 사용한다. 운영 DB·B2·R2에 테스트 데이터를 기록하지 않는다.

## 배포와 장애 대응

- 문항이 보이지 않으면 [승인과 릴리스](../applications/studio/approval_release_pipeline.md)에서 승인 ID와 학생 DB 반영 버전을 먼저 대조하고 [자동 반영 경로](problem_bank_auto_publish.md)를 확인한다.
- 저장소 변경 전에는 [B2 설정](b2-setup-guide.md)과 [저장 정책](../infrastructure/b2-storage-architecture.md)을 확인한다. 장애 시 [백업과 복구](b2-setup-guide.md#백업과-장애-복구)를 따른다.
- 용량 경보는 [B2 사용량](b2-setup-guide.md#무료-범위와-알림)과 [Supabase 한도 대응](supabase%20한도가%20됐을%20때%20대응방안.md)을 구분한다. 요금과 한도는 운영 시점에 다시 확인한다.

운영 배포·도메인 변경·DB 마이그레이션·배포 프로젝트 삭제는 관리자 별도 승인 후 진행한다. 개발 방향은 [로드맵](roadmap.md)에 정리한다.
