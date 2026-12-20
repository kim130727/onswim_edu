# 온쉼에듀 모듈형 모노레포 — 0단계 분석 보고서 및 PR 계획

기준 커밋: `31573176` (main) · 조사일: 2026-12-16 · **이번 단계에서 소스 코드는 바꾸지 않았음**

> **문서 범위** — 아래는 조사일 기준 기록이다. PR 표의 경로는 당시 제안이며 일부 파일은 아직 없다. 현재 [Django 설정](../../src/modu_math_web/settings.py)은 테스트에서 로컬 리소스 검사를 호출하고 로컬 환경 파일 로드를 건너뛴다. 과거 원격 테스트 DB의 정리 여부는 이 변경으로 확인할 수 없다. 현행 구조는 [시스템 안내](README.md)를 참고한다.

> [!CAUTION]
> **테스트 격리 문제 발견.** 로컬 `.env`의 `DATABASE_URL`은 Supabase 원격 풀러(`aws-0-ap-southeast-2.pooler.supabase.com`)를 가리키고, `STORAGE_BACKEND=hybrid`로 설정되어 있습니다. 기준선을 확인하려고 `pytest`를 돌렸을 때 원격 클러스터에 `test_postgres` DB가 생성됐습니다. 13번째 테스트에서 실패해 실행을 멈췄고, teardown 단계에서 DB 삭제도 실패했습니다. 운영 테이블에 직접 쓰지는 않았지만, 기획안 §6의 "테스트 환경에서 운영 데이터 쓰기 금지"를 위반하는 구성입니다. **PR 1에서 가장 먼저 처리할 항목**입니다. 원격에 남아 있을 수 있는 `test_postgres` DB는 관리자가 확인해 주세요.

---

## 1. 현행 구조 (확인된 사실)

| 기획안의 단위 | 실제 위치 | 스택 / 명령 | 배포 |
|---|---|---|---|
| Student 교육앱 | `apps/mobile` (`modu-math-student-app` 1.0.0) | Vite 6, React 19, Capacitor 7, vitest, Playwright, Storybook · `npm run dev/build/test/typecheck` | ① Vercel `onswim-edu.vercel.app` (워크플로의 `vercel deploy --prebuilt`) ② Cloudflare Worker `onswim-edu` (`wrangler.jsonc`, 정적 모드) ③ Docker 이미지 안의 Django 정적 파일 `student_app` |
| **Review 검토앱** | **별도 코드 없음.** `apps/mobile`을 `VITE_TEST_REVIEW_MODE=true` + `VITE_STATIC_MODE=true`로 빌드하면 `main.tsx`가 `TestReviewWorkspace`를 lazy 로딩 | 학생앱과 같은 package.json과 lockfile 사용 | Cloudflare Worker `onswim-edu` (`wrangler.review.jsonc` + `docker/review-worker.mjs`, R2 `review-screenshots`, Supabase 인증) |
| Editor 웹에디터 | `src/modu_math_web/editor_next` (`modu-math-editor-konva` 0.1.0) | Vite, Konva, MathJax, 진입점 2개(editor, teacher) · `typecheck`, `build`, `test:*` 스크립트 약 30개(node 브라우저 스크립트) | Render Django가 `static/editor_next/konva_assets`를 제공하고, Cloudflare Worker `onswimeditor`가 `onswim-edu.onrender.com`으로 프록시 |
| 공통 렌더러 | `packages/student-renderer` | **package.json 없음.** 두 앱이 Vite/tsconfig alias `@modu/student-renderer`로 `packages/student-renderer/src/index.ts`를 직접 참조하고, react·three는 사용하는 앱의 node_modules에 의존 | 각 앱 번들에 포함 |
| MCP | `packages/problem-bank-mcp` (`@onswim/problem-bank-mcp`) | tsc, `node --test` · 자체 lockfile | – |
| Backend | `src/modu_math_web` (Django 4.2, DRF) — INSTALLED_APPS: `editor`, `editor_next`, `learning`. `problem_bank`는 앱으로 등록되지 않은 라이브러리 | `uv`(uv.lock), CI와 Docker에서는 `pip install .` | Render (Dockerfile 다단계 빌드, `render.yaml` 없음 → 설정은 대시보드에서 관리) |
| Engine | `src/modu_math` (dsl, layout, renderer, semantic, solvable, pipeline…), `src/modu_semantic` | 같은 `pyproject.toml` 사용 | Backend 이미지에 포함 |
| Schema | `schema/` (layout, renderer, semantic, solvable v1–v1.3, vision, contract) | Python jsonschema가 사용. TS 타입은 `student-renderer/src/types.ts`에 손으로 작성 | – |
| Storage | `problem_bank/object_storage.py` (`STORAGE_BACKEND` local/B2/hybrid, B2 역할별 키), Supabase Postgres(`supabase/migrations` 8개), 검토 스크린샷은 Cloudflare R2와 B2 WebP를 혼용 | – | – |
| CI | `.github/workflows/publish-problem-bank.yml` 하나뿐. 15분마다 cron 실행 → export → Workers와 Vercel에 **운영 배포** | **PR 테스트 CI 없음** | – |
| 기존 보조 스크립트 | `scripts/modu_monorepo.ps1` (setup, python-test, student-test, editor-build, check) | – | – |

패키지 매니저는 **npm이며, 루트 package.json이나 workspaces 없이 lockfile이 3개**(`apps/mobile`, `editor_next`, `problem-bank-mcp`)로 나뉘어 있습니다.

```mermaid
flowchart TD
    subgraph Frontend
      M["apps/mobile (student + review mode)"]
      E["src/modu_math_web/editor_next"]
      R["packages/student-renderer (alias, no package.json)"]
      MCP["packages/problem-bank-mcp"]
    end
    M -->|alias| R
    E -->|alias + 8 deep imports| R
    subgraph Django["src/modu_math_web (Render)"]
      ED[editor] <--> LE[learning]
      LE <--> PB[problem_bank]
      ED <--> PB
    end
    PB --> ENG["src/modu_math engine"]
    PB --> ST[("Supabase PG / B2")]
    M -->|/api/v1| LE
    E -->|/api/editor| ED
    M -.review mode.-> W["Worker onswim-edu (R2)"]
```

## 2. 경계 위반 및 위험 목록

| # | 내용 | 근거 | 영향 |
|---|---|---|---|
| R1 | **Worker 이름 충돌**: `wrangler.jsonc`(학생 정적)와 `wrangler.review.jsonc`(검토)가 같은 이름 `onswim-edu`를 씀. `WORKERS_REVIEW_MODE` 값에 따라 둘 중 하나만 운영됨 | wrangler 파일 2개, 워크플로 | 검토앱과 학생앱의 독립 배포가 구조적으로 불가능. 바꾸려면 관리자 결정 필요 |
| R2 | 15분 cron 워크플로가 main 기준으로 `apps/mobile` 경로·lockfile·빌드 env를 하드코딩하고 운영에 배포함 | publish workflow | `apps/mobile`의 경로, lockfile, 스크립트를 바꾸면 **최대 15분 안에 운영이 깨질 수 있음** |
| R3 | 에디터가 공개 index를 거치지 않고 렌더러 내부 파일을 직접 import (6개 파일, 8곳: `inlineMathParser`, `inlineMath`, `mathTokens`, `ProgressButton`, `AuthField`) | `konva_editor/*`, `teacher/*` | 공개 인터페이스가 깨져 있음 |
| R4 | Python 순환 의존: `editor ↔ learning ↔ problem_bank` (예: `problem_bank/views.py` → `editor.views._canvas_presentation`, `learning.*` → `problem_bank.*`) | grep 결과 | 백엔드 모듈 경계를 테스트로 강제하기 어려움 |
| R5 | 빌드 산출물이 git에 커밋되어 있음: `editor_next/static/.../konva_assets` 1,257개, `apps/mobile/public` 373개 | `git ls-files` | 빌드 설정을 바꾸면 diff가 대량으로 생기고, 리뷰와 롤백 판단이 어려워짐 |
| R6 | 렌더러가 소비 앱의 node_modules에 암묵적으로 의존(alias로 react·three 고정) | vite configs | workspaces로 호이스팅하면 alias 경로가 깨지고 React 중복 위험 |
| R7 | Dockerfile이 앱별 lockfile을 개별로 COPY함 | Dockerfile | workspaces로 전환하면 Render 이미지 빌드 수정이 필수 |
| R8 | 학생 빌드와 검토 빌드가 같은 소스이고 env 플래그와 lazy import로만 갈림 | `main.tsx` | 학생 번들에 검토 코드가 섞이지 않는지 자동 검증이 없음 |
| R9 | `apps/mobile/.env.local`이 추적되고 있음(현재는 비밀이 아닌 `VITE_*` 3개) | git ls-files | 정책상 위험. 비밀 값이 실수로 커밋될 수 있음 |
| R10 | 로컬 테스트가 원격 Supabase와 hybrid 저장소를 사용 | 상단 경고 | 운영 데이터 오염 위험 |
| R11 | PR CI, CHANGELOG, 앱별 AGENTS.md, 버전 태그가 모두 없음 | – | 기획안 §8–10 미충족 |

## 3. 테스트 기준선 (2026-12-16, 로컬)

| 대상 | 명령 | 결과 |
|---|---|---|
| Student 타입 검사 | `npm run typecheck` (apps/mobile) | ✅ 통과 |
| Student 단위 테스트 | `npm run test` | ✅ 테스트 파일 6개, 테스트 42개 통과 (10s) |
| Editor 타입 검사 | `npm run typecheck` (editor_next) | ✅ 통과 |
| Editor 빌드 | – | ⏸ 실행하지 않음. 커밋된 `konva_assets`를 덮어쓰기 때문 |
| Python | `pytest -x` | ❌ 12개 통과 후 `tests/backend/test_build_reliability.py::test_static_review_export_only_renders_changed_public_problems` 실패 (`export_static_app_data.py:179` `UnboundLocalError: problem`). 원격 DB 문제 때문에 **나머지는 실행하지 않음** |
| MCP, review-worker, 브라우저 스크립트, Playwright | – | 미실행 |

> [!IMPORTANT]
> Python 기준선은 테스트 DB와 저장소를 로컬로 격리한 뒤(PR 1) 다시 측정해야 합니다. 위의 실패는 기존 버그일 가능성이 높지만, 이번 범위에서는 수정하지 않았습니다.

## 4. 목표 구조 (기존 경로 유지)

폴더 이동은 하지 않고 **논리적 역할만 연결**합니다.

| 기획안 이름 | 유지할 실제 경로 | 메모 |
|---|---|---|
| apps/student | `apps/mobile` | 경로 유지(Capacitor, Vercel, 워크플로 의존) |
| apps/review | `apps/mobile` 안의 review 빌드 타깃 | 1차에서는 `build:review` 스크립트와 번들 분리 검증. 물리적으로 나누는 작업은 R1 결정 뒤 별도 검토 |
| apps/editor | `src/modu_math_web/editor_next` | 경로 유지(Django 템플릿, Docker, static 경로 의존) |
| packages/student-renderer | 그대로 | package.json과 exports 추가. 이름은 **기존 `@modu/student-renderer` 유지** |
| packages/schema | `schema/` 그대로 | 단일 원본 유지. TS 타입 생성이나 계약 테스트는 나중에 |
| packages/api-client | 보류 | 학생 `services/api.ts`와 에디터 `api/*`의 실제 중복을 확인한 뒤 결정 |
| backend | `src/modu_math_web` | 계층: `engine ← problem_bank ← (editor, learning)` 방향을 목표로 함 |
| engine | `src/modu_math`, `src/modu_semantic` | 웹 의존성 없음(✅ 확인됨). 테스트로 고정 |

## 5. 단계별 PR 계획

각 PR은 작은 범위로 나누고 기능 변경 없이 진행합니다. 운영 배포 경로(`publish-problem-bank.yml`, wrangler, Dockerfile)를 건드리는 PR은 ⚠ 표시가 있으며 관리자 승인이 필요합니다.

| PR | 범위 / 파일 | 통과 기준 | 롤백 |
|---|---|---|---|
| **PR 0** 문서 | `docs/architecture/monorepo-current.md`(이 보고서), 루트 `AGENTS.md`에 기획안 §10 정책 추가(기존 DESIGN 규칙 유지) | 코드 변경 0 | revert |
| **PR 1** 기준선·격리 | `tests/conftest.py`·settings에서 테스트 시 원격 `DATABASE_URL`과 `STORAGE_BACKEND≠local`이면 **실패하도록 가드**, 로컬 PG(compose) 또는 SQLite 사용 안내. 신규 `.github/workflows/ci.yml`(pull_request 전용, **배포 없음**): pytest, student typecheck/test, editor typecheck, mcp test, `node --test docker/review-worker.test.mjs`. 기준 태그 `baseline/2026-12-16` | CI 녹색(기존 실패는 xfail이 아니라 목록으로 기록), 원격 접속 0 | 워크플로 삭제 |
| **PR 2** 지침·명령 | 각 영역의 `AGENTS.md`와 `CHANGELOG.md`(apps/mobile, editor_next, student-renderer, problem-bank-mcp, src/modu_math_web, src/modu_math). `apps/mobile`에 `build:student`·`build:review` 스크립트를 **추가**(기존 `build` 유지, 워크플로 env와 동일하게). `modu_monorepo.ps1`에 review/mcp 작업 추가 | 기존 명령 동작 동일 | revert |
| **PR 3** 렌더러 공개 인터페이스 | `packages/student-renderer/package.json`(private, `exports`, `peerDependencies` react/three). 에디터의 deep import 8곳을 `@modu/student-renderer`로 교체(`inlineMathParser` 등 필요한 심볼은 index에 export 추가). 의존성 없는 Node 경계 검사 스크립트 `scripts/check-boundaries.mjs`(앱 간 import, 렌더러 deep import, 렌더러 → 앱 import 금지)를 CI에 추가 | 타입 검사 통과, 에디터 번들의 CSS·크기 차이 기록, 미리보기 parity 스크립트 통과 | revert |
| **PR 4** 학생/검토 경계 | 경계 검사에 "TestReviewWorkspace는 `main.tsx`에서만 import" 규칙 추가. 학생 빌드 산출물에 review 청크가 포함되지 않는지 검사 | 학생과 검토 빌드 각각 통과, 번들 비교표 | revert |
| **PR 5** 에디터 경계 | `editor_next/src`의 기능별 경계(konva_editor, teacher, api)를 문서화하고 검사. 파일 이동 없음 | 타입 검사와 기존 `test:*` 통과 | revert |
| **PR 6** Python 경계 | AST 기반 `tests/architecture/test_import_boundaries.py`: engine → web 금지(강제), 웹 앱 사이 순환은 **현재 목록을 허용 목록으로 동결**(새 순환 금지). 순환 해소는 이후 별도 PR에서 하나씩 | pytest 통과 | revert |
| **PR 7 ⚠** 배포·버전 | (a) R1 결정 반영: 검토 Worker 이름 분리 여부 (b) 워크플로에 `paths`와 영향 규칙 정리(공통 lockfile, renderer, schema 변경 시 관련 앱 모두 테스트) (c) 태그 규칙 `editor/v*`, `student/v*`, `review/v*`, `backend/v*`, `renderer/v*` (d) 빌드 시 `VITE_BUILD_SHA` 주입 | Preview 배포 검증 뒤 관리자 승인 | 이전 SHA로 재배포 |
| **PR 8 ⚠ (선택)** npm workspaces | 루트 `package.json` workspaces = `apps/mobile`, `src/modu_math_web/editor_next`, `packages/*`. lockfile 3개를 1개로 통합하고 vite alias, Dockerfile, 워크플로 캐시 경로 수정 | React 중복 없음, Docker·Vercel·Workers 빌드 동일, 번들 크기 ±1% | lockfile·설정 revert |
| **PR 9** 통합 검증 | E2E(Playwright), 개편 전후 빌드 시간·번들·초기 로딩 비교, 2만 문항 목록과 페이지네이션 점검 | 기능 보존 확인과 관리자 운영 승인 | – |

## 6. 관리자 결정이 필요한 항목

1. **R1**: 검토앱과 학생앱 Worker를 분리할지(예: `onswim-edu-review` 신설), 지금처럼 모드 전환 방식을 유지할지.
2. **R5**: 커밋된 빌드 산출물(`konva_assets`, `apps/mobile/public`)을 계속 git에서 관리할지. 이번 개편에서는 **유지**를 권장합니다.
3. **PR 8**: workspaces 전환을 할지. alias 방식으로도 경계 목표를 대부분 달성할 수 있으므로 **보류**를 권장합니다.
4. 원격 Supabase에 남았을 수 있는 `test_postgres` DB 확인과 정리.
