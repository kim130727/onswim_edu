# 현행 시스템 감사

기준은 2026년 12월 11일에 확인한 GitHub 및 로컬 HEAD `93225b92`다. 작업 시작 시 워킹 트리는 깨끗했다.

| 영역 | 확인된 구현 | 다음 단계 |
| --- | --- | --- |
| 편집기 | React/TypeScript/Konva의 `EditorKonva`, `ProblemList`, 속성·스타일·정답·힌트·JSON 패널, `EditorPublication`, `EditorSaveFeedback` | 기존 화면을 역할별 작업공간에서 재사용 |
| 인증 | Django/DRF 교사·관리자 인증, 편집기 세션과 문제 소유권, 호스팅 문제은행 관리자 검사 | 과목·언어·배정 단위 RBAC |
| 원본과 Revision | `data/problem-bank/master.sqlite` 문서상 로컬 원본, 설정된 Supabase/PostgreSQL로 호스팅 문제은행 운영, DSL·JSON·SVG 픽스처 및 파일 호환 경로. 두 어댑터 모두 SHA-256, `expected_revision` 및 `expected_digest`, 전체 산출물 스냅샷 사용 | 기존 DB 변환 전에 별도 로컬 저장소로 Delta 검증 |
| 보존 | 기존 어댑터는 최초·현재·최근 리비전을 보존하고, 기존 체크아웃은 현재 포인터 전환을 사용 | 승인·제출·Release 참조 기반 보존과 복원 Commit |
| 렌더러 | 실제 학생 화면과 편집기 미리보기가 `packages/student-renderer`를 재사용. `DESIGN.md`와 공통 토큰 적용 | 기존 계약을 유지하며 로컬 복원 결과 확인 |
| 검토 | `ReviewPanel`, `ReviewTrafficLight`, `ReviewAdminWorkspace`, Django `review_views.py`, 별도 Supabase의 빌드·배정·검토 상태와 스크린샷 | 검토 결과와 불변 승인 Revision의 연결 |
| 학생 앱 | 실제 Vercel 앱은 Render Django API, Cloudflare 검토앱은 빌드별 JSON 사용 | 학생 공개본과 검토 후보본 분리 |
| 배포 승인 | 현행 워크플로는 문제은행 최신 리비전을 동기화하고 Django의 공개 문항을 내보냄. 파일 공개 여부를 검사하는 것과 각 Revision의 승인을 검사하는 것은 별개 | Studio 승인 스냅샷 기반으로 배포 계약 추가 |
| MCP | `packages/problem-bank-mcp`의 기존 JSON-RPC, 교구 레지스트리, 검증·미리보기 receipt·충돌 검사 | 현행 접근 제어를 재사용하는 초안·Commit·제출 API |

데이터 이관 당시의 바이트 검증과 출처는 [Editor First 파일럿](editor_first_pilot.md), 현행 이벤트 및 배포 설정은 [자동 반영 문서](../operations/problem_bank_auto_publish.md)에 있다. `examples/storage` 보관 자료와 운영 원본의 우선순위는 실제 이관 승인 시 DB·파일 인벤토리로 재확인한다.
