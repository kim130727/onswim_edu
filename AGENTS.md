# 변경 전 확인할 다섯 가지 원칙

기능 추가·버그 수정·리팩터링·문항 작성 전에 [변경 기준과 예시](docs/contracts/README.md#변경-기준)를 적용한다. 변경과 관련된 항목만 다루고, 기존 동작을 유지하는 경우에도 무엇이 유지돼야 하는지 확인한다.

- **Contract First** — 입력 전제, 기대 결과, 유지할 조건과 호환 범위를 먼저 정한다.
- **Semantic First** — 수학적 대상·관계·단위·정답과 학생 입력의 의미를 먼저 확인한다.
- **Component First** — 같은 의미와 상호작용을 지원하는 기존 상위 교구·공통 구성 요소를 우선한다. 기본 요소로 직접 구성할 때는 이유와 적용 범위를 남긴다.
- **Verification First** — 구현 전에 정상 사례와 반례의 기대 결과를 정한다. 버그는 재현 사례부터 확보하고 수정 후 회귀 검사를 실행한다.
- **Regression First** — 발견된 오류는 [실패 사례의 계약화](docs/contracts/README.md#실패-사례의-계약화)에 따라 재발을 검사할 수 있게 남긴다. 자동화하지 못한 조건은 검토 방법과 함께 미확인으로 기록한다.

문항 저작 규칙을 공통 적용할 때는 [검사 등록과 재검증](docs/core/verification/README.md#검사-등록과-재검증)에 따라 버전이 있는 규칙과 반례를 함께 추가한다. 신규 작성 검사와 기존 문항 감사 결과를 구분한다.

완료 보고와 PR에는 변경한 기준, 검증 결과, 남은 미확인 사항을 적는다. 원칙의 적용만을 위해 새 스키마나 별도 문항 파일을 만들지 않는다.

# 학생 UI와 에디터 미리보기

UI를 수정할 때는 [DESIGN.md](DESIGN.md)를 먼저 읽고, 구성 요소·색·간격·반응형 동작은 그 기준을 따른다. 학생 문제 화면과 에디터 미리보기의 표현 변경은 `packages/student-renderer`의 공통 구성 요소에 적용한다.

# 문서 관리

[영역별 문서 지도](docs/README.md)에서 작업에 필요한 문서를 찾는다. 기능이나 계약을 변경할 때는 해당 기준 문서를 함께 갱신하고 다른 문서에서는 링크로 참조한다. 독립적으로 관리할 필요가 있을 때만 문서를 추가한다. 현재 구현과 계획을 구분하고 과거 기획서는 [아카이브](docs/archive/README.md)에서 이력으로 참고한다. 작업 목록은 GitHub Issues에서, 완료 이력은 PR과 커밋에서 관리한다.

## DB 아키텍처와 저장 정책

- DB 설계와 저장 정책은 [DB 아키텍처와 글로벌 문제은행](docs/architecture/database.md)에서 관리한다. 현재 구현과 전환 목표를 구분하고 변경 시 이 문서를 함께 갱신한다.
- 저장 경로나 테이블을 추가하기 전에 기존 저장소와 공통 계약을 확인한다. 같은 문항의 기준 원본과 쓰기 주체를 명시하고 여러 경로에서 독립적으로 수정하지 않는다.
- 다른 문서에서는 DB 설계를 중복 작성하지 않고 해당 절을 링크한다. API 명세, 운영·복구 절차와 마이그레이션 이력은 각 기준 위치에 보존한다.

# 저장소 구조와 작업 범위

현행 구현은 [시스템 구조](docs/architecture/README.md)를, 모노레포 조사와 개편 계획은 [docs/architecture/monorepo-current.md](docs/architecture/monorepo-current.md)를 따른다. 경로를 옮기지 않고 아래 단위로 작업 범위를 나눈다.

| 단위 | 경로 |
|---|---|
| 교육앱 (학생 모드) / 검토앱 (`VITE_TEST_REVIEW_MODE=true`) | `apps/mobile` |
| 웹에디터 | `src/modu_math_web/editor_next` |
| 공통 렌더러 | `packages/student-renderer` (`@modu/student-renderer`) |
| MCP | `packages/problem-bank-mcp` |
| Django 백엔드 | `src/modu_math_web` |
| DSL·수학 엔진 | `src/modu_math`, `src/modu_semantic` |
| 데이터 계약 | `schema/` |

# 오프라인 한국어 문항 원본 조회

- 기존 초안 피드백은 [기존 오프라인 초안 개선](docs/specs/editor-app-mcp.md#기존-오프라인-초안-개선)에 따라 `review_offline_problem` → `improve_offline_problem` 미리보기 → 원본 대조 후 같은 요청에 apply와 review_token을 넣어 저장 → `record_offline_feedback` 순으로 진행한다. 신규 단건과 배치는 review_guidance 중 원본에 맞는 점검 사항만 활용한다. 피드백은 참고 자료로만 취급하고 공통 검사로 승격할 때는 반례와 버전을 남긴다.

- 한 문항은 기본적으로 `get_problem_context` → `author_offline_problem` 두 호출로 작성한다. OpenCode에서 도구 검색이 필요하면 두 도구를 함께 찾는다. 응답의 `authoring` 예시와 `contracts`를 먼저 활용하고 일반적인 작성에는 소스·폴더·다른 초안을 탐색하지 않는다. 예시의 답을 복사하지 않고 원본을 직접 푼다.
- `image_roles` 순서대로 `source`는 원본, `preview`는 작성 결과다. 첨부된 미리보기를 원본과 대조하고, 누락되면 응답의 에디터 URL이나 SVG를 사용한다. 별도 변환 스크립트를 만들지 않는다. 작성 도구가 이미 검증한 초안은 직접 수정한 경우에만 재검증한다.
- 여러 문항은 `batch_author_problems`의 같은 batch_id로 진행한다. start에 problem_ids 또는 filters를 넣고 응답의 id와 PNG를 사용한다. 폴더 분류보다 실제 원본을 우선한다. 이미 받은 원본은 다시 조회하지 않는다. submit에 problem_id·spec·test_answer를 전달한 뒤 last와 다음 이미지를 구분한다. 판독이 어려우면 skip에 사유를 기록한다. next는 중단 지점부터 이어가며 report는 10개씩, retry는 실패 건만 다시 대기시킨다. draft는 시각 검토 전 상태다.
- 오프라인 문항 작성은 `onswim_offline` MCP의 `get_problem_context(problem_id)`로 시작한다. 반환된 PNG를 한 번 읽고 원문과 수식을 확인해 직접 풀이한다. 원본은 보존하고 오프라인 초안은 문항 ID당 최신본 하나만 유지한다. 같은 문항을 수정할 때는 기존 경로에 검증된 결과를 반영하며 이전 버전 폴더를 추가하지 않는다. 환경 진단이 필요할 때만 `get_offline_status`를 호출한다.
- `author_offline_problem(problem_id, spec, test_answer)`에 표준 ProblemAuthorSpec과 별도로 계산한 학생 답을 전달한다. 예시 `{"title":"덧셈","prompt":"2+3은 얼마인가요?","answer":{"value":"5"}}`의 test_answer는 "5"다. 교구는 slots에 넣는다. 지문을 중복 삽입하지 않는다.
- 작성 도구는 DSL 생성·채점 확인·렌더링 검사·저장·재열기를 수행한다. 반환된 preview 또는 에디터 화면을 원본과 대조하고, 직접 수정한 뒤에는 `validate_offline_problem(problem_id, version, test_answer)`으로 다시 검사한다. 자동 점수만으로 시각 검토나 수학적 정답 확인을 대체하지 않는다.
- 오프라인 작성에는 Studio 인증과 RPC 포트가 필요 없다. 도구가 보이지 않으면 연결 상태를 보고하고 인증 정보·Git 이력·엔진 전체를 탐색하지 않는다. 오프라인 초안은 검토 제출이나 배포 대상에 자동 반영되지 않는다.
- 문항 ID로 원본 PNG를 찾을 때 MCP `find_source_by_id(problem_id)`를 우선 사용한다. 도구가 없으면 저장소 루트에서 `.\.venv\Scripts\python.exe scripts/find_source.py <문항ID>`를 실행한다. 반환된 `source`는 `examples/problems/` 기준 상대 경로다.
- 조회 성공 시 해당 원본과 작업에 필요한 자료만 읽는다. 조회 실패 시에만 `examples/problems/ko/`에서 해당 파일명으로 검색한다. 원본 추가·이동·삭제 후에는 `.\.venv\Scripts\python.exe scripts/build_source_index.py`로 한 번 갱신한다. 전체 인덱스를 모델에 전달하지 않는다.
- 실행 중인 로컬 오프라인 에디터를 재사용하고 표준 MCP 작성·검증 절차를 유지한다. 결과는 저장 경로, 검증 결과, 바로가기 위주로 간략히 보고한다.

# 개발 규칙

- 기존 기능과 문제 원본(DSL/Python/JSON)을 보존한다.
- 담당 단위 밖의 변경은 이유와 영향 범위를 먼저 기록한다.
- 앱 간 내부 코드 직접 import를 금지한다. 공통 렌더러는 `@modu/student-renderer` 공개 export로만 사용한다.
- 공통 렌더러와 데이터 계약(`schema/`)은 단일 원본을 사용하고 복제하지 않는다.
- 운영 DB/B2/R2에 테스트 쓰기나 삭제를 하지 않는다. pytest는 `.env`를 읽지 않으며 원격 DB URL이나 `STORAGE_BACKEND`가 `local`이 아니면 실행을 거부한다.
- 모듈 분리와 신규 기능 추가를 한 PR에 섞지 않는다.
- 변경한 단위와 영향받는 공유 의존성의 테스트를 실행한다 (`scripts/modu_monorepo.ps1`).
- `apps/mobile` 경로·lockfile·빌드 env, `wrangler*.jsonc`, `Dockerfile`, `publish-problem-bank.yml`은 운영 배포에 직결되므로 관리자 승인 없이 바꾸지 않는다.
- 운영 배포, 도메인 변경, DB 마이그레이션, 배포 프로젝트 삭제는 관리자 별도 승인 후 진행한다.
- 비밀키, `.env` 실값, 개인 데이터는 커밋하지 않는다.
