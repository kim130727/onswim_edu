# 학생 UI와 에디터 미리보기

UI를 수정할 때는 [DESIGN.md](DESIGN.md)를 먼저 읽고, 구성 요소·색·간격·반응형 동작은 그 기준을 따른다. 학생 문제 화면과 에디터 미리보기의 표현 변경은 `packages/student-renderer`의 공통 구성 요소에 적용한다.

# 저장소 구조와 작업 범위

현행 구조와 개편 계획은 [docs/architecture/monorepo-current.md](docs/architecture/monorepo-current.md)를 따른다. 경로를 옮기지 않고 아래 단위로 작업 범위를 나눈다.

| 단위 | 경로 |
|---|---|
| 교육앱 (학생 모드) / 검토앱 (`VITE_TEST_REVIEW_MODE=true`) | `apps/mobile` |
| 웹에디터 | `src/modu_math_web/editor_next` |
| 공통 렌더러 | `packages/student-renderer` (`@modu/student-renderer`) |
| MCP | `packages/problem-bank-mcp` |
| Django 백엔드 | `src/modu_math_web` |
| DSL·수학 엔진 | `src/modu_math`, `src/modu_semantic` |
| 데이터 계약 | `schema/` |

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
