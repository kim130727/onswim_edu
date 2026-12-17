# B2 도입 전 조사 · 9ff112b4

2026-12-13 작업 트리 기준. 용량은 바이트이며 평균은 반올림했다.

|범위|개수|합계|평균|최대|
|---|---:|---:|---:|---:|
|examples/problems DSL|18|137444|7636|7653|
|같은 위치 JSON|47|379300|8070|224749|
|locales JSON|10|34325|3432|5697|
|overrides JSON|22|136109|6187|36042|
|master.sqlite source_files DSL|358|8733164|24394|882648|
|같은 테이블 JSON|1728|30011171|17368|1558331|
|revisions.artifacts|368|21476066|58359|3119241|
|apps/mobile/dist JSON|373|11161079|29922|1559358|

examples/problems에는 PNG 15204개 및 캐시 gz 20개도 있다. dist에는 기타 파일 14개(합계 5854036)로 총 387개다. public과 dist, runtime 복제본을 합산하면 과대 추정한다. publish-problem-bank.yml은 Python 릴리스 준비, npm 빌드, 검토 빌드 등록, Wrangler Workers 및 Vercel 배포를 수행한다. Pages 운영 계정은 조회하지 않았다.

migration.editor_id는 examples/problems 접두어와 /problem.dsl.py 접미어를 처리한다. 언어별 DSL 경로와 locales·overrides 연결은 problem_store가 담당한다. 로컬 문제은행은 problems.current_revision → revisions, problem_files → source_files, assets 및 reviews를 사용한다. 문항 368개와 원본 연결 2106개가 있어 파일명만으로 일대일 추정할 수 없다. 구조 분석은 로컬 SQLite와 저장소 스키마를 기준으로 했다. 초기 동기화 테스트는 환경변수에 지정된 PostgreSQL 문제은행을 읽었으며 운영 DB에 스키마를 적용하지 않았다. schema_pg.sql, schema_studio_pg.sql 및 learning 모델 기준으로 Studio는 별도 스키마의 초안·리비전·제출·승인, Django는 Problem, ProblemPublication, 학습 기록과 승인 ID·해시를 관리한다.

Studio API는 교사 권한과 초안 버전 검사 후 레이아웃 패치를 저장한다. studio_revisions와 studio_postgres는 같은 복원 로직을 쓴다. components.py와 packages/problem-bank-mcp/server.ts의 교구·Studio API를 유지한다. 기존 앱은 api.ts의 Django 조회 또는 student-public 정적 파일, 검토는 static-data와 별도 정답·버전 및 의견을 쓴다. 검토 파일의 학생용 복사, 승인 버전과 채점 DB 불일치, 정적 캐시 잔존이 핵심 위험이다.

## 구현 범위

- boto3 선택 의존성과 서버 환경변수를 추가했다. object_storage.py와 studio_revisions.py, studio_assets.py에서 객체를 저장·복원한다. 임시 초안과 승인본을 포함하며 기존 인라인 JSON과 원본을 보존한다.
- content_inventory, audit_content_storage, publish_content 관리 명령을 추가했다. 원격 삭제, 자동 결제 및 전체 이관 작업은 실행하지 않았다.
- learning 0022 마이그레이션은 PublishedObject와 인덱스를 추가한다. 기존 StudioReleaseRecord를 다시 사용한다. 공개 자료만 학생용 변환 후 저장한다. Gateway와 api.ts의 VITE_CONTENT_GATEWAY 플래그를 추가했다.
- Studio 기존 관리자 패널에서 용량·실패·최근 검사·다운로드 추정치를 표시한다. 로컬 Studio 관리자 경로의 기존 권한을 유지했다. MCP studio_get_revision은 교사 권한의 comparison API를 사용한다.
- packages/student-renderer/src/tokens.css는 모바일 미리보기 오답 피드백 때 제출 버튼이 두 줄로 바뀌며 12px 위로 이동했던 문제를 줄이도록 가로 여백을 조정했다. Konva, 교구, 채점 엔진을 변경하지 않았다.

## 검증과 한계

[파일럿 상세](../migration/b2-migration-report.md)와 [운영 설정](../operations/b2-setup-guide.md)을 함께 확인한다. Content에만 100개를 복제했다. Published에 대한 실제 쓰기·학생 배포·운영 롤백은 검증하지 않았다. 학생용 실제 승인 빌드의 모의 저장소 게시, SHA-256 대조, 게시 실패 후 기존 버전 유지, 비공개 전환 차단을 확인했다. GET 시간은 B2 객체 한 개에 대한 측정이다. 사용자가 보는 전체 화면의 배포 환경 지연은 미측정이다.

초기 pytest가 환경변수의 PostgreSQL test_postgres 데이터베이스 중복과 종료 시 다른 연결을 보고했다. 테스트 DB의 실행 전후 동일성은 확인하지 못했다. 추가 실행은 메모리 SQLite와 별도 문제은행 복제본에서 수행했다. 테스트용 로컬 설정에서 원격 문제은행 자동 선택을 해제했다. 원격 운영 데이터 마이그레이션·삭제 명령을 실행하지 않았다.

초기 5건의 실패 중 2건은 DB 접근 fixture, 1건은 디스크 원본 전용 테스트의 은행 자동 병합을 정정했다. 선택형 2건은 기존 HEAD에서도 실패했다. 최신 예제가 해당 선택 도형을 deleted_slots로 제거해, 같은 DSL 본문을 쓰는 커밋 0ee8bcef의 검토·레이아웃 스냅샷을 별도 테스트 자료로 추가했다. 기존 원본은 유지했다. 브라우저 검사는 분리된 두 텍스트 상자의 전체 문구와 36rem 기준 키패드 배치 모두를 확인한다.

- 메모리 SQLite에서 tests/backend, tests/problem_bank, tests/web 합계 384개 통과, 7개 건너뜀. 이후 추가한 전체 Studio 릴리스 모의 발행 테스트와 서버 local 복귀 검증을 포함해 문제은행·Studio API를 다시 실행한 결과 53개 통과, 3개 건너뜀이다. 두 집계는 중복된다. 별도 PostgreSQL 전용 테스트 환경이 없어 해당 검사를 건너뛰었다. 선택 실행인 100개 원격 파일럿 재조회는 별도 실행에서 통과했다.
- 학생·검토 Vitest 40개, Storybook Playwright 43개, 에디터 UX·검토 23개, MCP 1개 통과. 에디터 교구 브라우저에서 4종과 직렬화를 확인했다. 새 에디터 번들과 저장소 학생 앱으로 미리보기·키패드·채점 비교 통과. 모바일 및 에디터 타입 검사와 Django check, makemigrations --check, uv lock --check 통과. Vite는 500kB가 넘는 청크를 경고했다.
- 프론트 소스·번들 등 2,073개 파일에서 당시 두 키 ID와 비밀값의 평문 일치를 검사해 0건을 확인했다. 마지막 변경 파일과 새 에디터 번들 등 68개에 대한 재검사도 0건이다. 키는 단일 버킷별로 제한되지만 deleteFiles, writeBuckets 등 초과 권한이 있다. 학생 제공용 전용 읽기 키는 확인되지 않았다.
- 사용량은 17,142,372바이트로 무료 저장 범위 이내다. [무료 범위와 비용](../operations/b2-free-tier-management.md) 참고. 별도 관리 키 축소, 전용 읽기 키, 공급자 상한 점검, PostgreSQL 동시성·다중 서버 복제 검증, 실제 승인 릴리스의 사전 환경 검증이 남아 있다. 그 전에는 로컬 기본값을 유지한다.
