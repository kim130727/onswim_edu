# 온쉼에듀 모듈형 모노레포 전환 기획안

**OnSwim Edu — Modular Monorepo Architecture v1.0**  
작성일: 2026-12-16  
대상 저장소: https://github.com/kim130727/onswim_edu  
문서 성격: 설계 제안 및 Codex 실행 지침 (현행 소스의 정밀 감사 결과는 아님)

## 1. 추진 배경 및 목표

온쉼에듀는 문제 제작, 검토·승인, 학생 학습, 수학 처리 엔진, AI 자동화 및 Hybrid 저장 시스템을 포함하는 교육 플랫폼으로 성장하고 있다. 기능 간 결합과 AI 코딩 에이전트의 분석 범위를 줄이면서, 기존 공통 렌더러와 데이터 규격을 함께 발전시킬 필요가 있다.

완전한 멀티레포 전환 대신 **모듈형 모노레포(Modular Monorepo)**를 우선 채택한다. 이미 앱별 독립 배포를 운영하고 있으므로 저장소와 배포 인프라를 유지하면서 내부 경계를 정리한다.

- 하나의 GitHub 저장소 유지
- 에디터·검토앱·교육앱의 독립 개발, 빌드, 테스트, 버전 및 배포
- 공통 Django 백엔드 및 PostgreSQL + Backblaze B2 Hybrid 저장 유지
- 공통 렌더러, JSON Schema, API 규격의 단일 원본 유지
- 기존 DSL·Python·JSON 문제 원본, 데이터, 기능 및 개발 이력 보존
- 2만 개 이상 문항, 다과목 및 다국어 확장 지원
- 필요한 경우에만 향후 개별 저장소로 분리할 수 있는 구조 확보

**리포지토리는 하나로, 개발은 독립적으로, 배포는 개별적으로, 데이터는 공통으로.**

## 2. 목표 아키텍처

```mermaid
flowchart TD
    E[Editor: 웹에디터] --> P[공통 프론트엔드 패키지]
    R[Review: 검토앱] --> P
    S[Student: 교육앱] --> P
    E -->|HTTPS API| B[Django Backend]
    R -->|HTTPS API| B
    S -->|HTTPS API| B
    B --> M[Python DSL / Math Engine]
    B --> H[Hybrid Storage]
    H --> D[(PostgreSQL)]
    H --> O[(Backblaze B2)]
```

모든 구성 요소는 기존 `onswim_edu` 저장소에 존재하되 실행 및 배포 단위는 분리한다. 공통 프론트엔드 패키지는 빌드 시 연결되는 라이브러리이며 별도의 실행 서버가 아니다. 백엔드는 하나의 Django 배포 단위를 유지한다.

## 3. 목표 디렉터리 구조

아래는 논리적 목표 구조이다. 실제 경로는 현행 코드 분석 후 확정하며, 단순한 이름 변경이나 대규모 이동을 개편의 목표로 삼지 않는다.

```text
onswim_edu/
├── apps/
│   ├── editor/               # 웹에디터
│   │   ├── src/
│   │   │   ├── features/
│   │   │   └── components/
│   │   ├── tests/
│   │   ├── package.json
│   │   ├── AGENTS.md
│   │   └── CHANGELOG.md
│   ├── review/               # 검토앱
│   │   ├── src/
│   │   ├── tests/
│   │   ├── package.json
│   │   ├── AGENTS.md
│   │   └── CHANGELOG.md
│   └── student/              # 교육앱 (현행 mobile 경로 유지 가능)
│       ├── src/
│       ├── tests/
│       ├── package.json
│       ├── capacitor.config.ts
│       ├── AGENTS.md
│       └── CHANGELOG.md
├── packages/
│   ├── student-renderer/
│   ├── schema/
│   ├── api-client/
│   ├── math-components/      # 실제 공유 수요가 있을 때 추출
│   ├── math-types/           # 필요시 추출
│   └── design-tokens/        # 필요시 추출
├── backend/                  # 현행 Django 경로 유지 가능
│   ├── accounts/
│   ├── problems/
│   ├── reviews/
│   ├── publishing/
│   ├── learning/
│   ├── api/
│   ├── storage/
│   └── AGENTS.md
├── engine/                   # 현행 Python 엔진 경로 유지 가능
│   ├── dsl/
│   ├── compiler/
│   ├── validator/
│   └── AGENTS.md
├── tools/
│   ├── mcp/
│   ├── migration/
│   ├── backup/
│   └── content-generation/
├── tests/
│   ├── integration/
│   ├── e2e/
│   └── compatibility/
├── docs/
│   ├── architecture/
│   ├── api/
│   └── development/
├── .github/workflows/
├── AGENTS.md
├── package.json
├── package-lock.json         # npm을 유지하는 경우
└── README.md
```

## 4. 앱별 책임과 모듈

| 앱 | 기능별 모듈 | 책임 |
|---|---|---|
| Editor | canvas, toolbar, inspector, manipulatives, problem-editor, source-image, preview, mcp, publishing | 콘텐츠 제작·편집·검토 요청 |
| Review | dashboard, problem-list, image-viewer, review-comments, scoring, comparison, approval, statistics | 품질 검토·수정 의견·승인 |
| Student | learning, problem-player, curriculum, character, mini-games, rewards, progress, explanation, profile | 승인 콘텐츠 학습 및 학습 기록 |
| Backend | accounts, problems, reviews, publishing, learning, api, storage | 인증·권한·업무 규칙·데이터 관리 |
| Engine | dsl, compiler, validator, geometry | 문제 변환·수학 처리·검증 |

### 4.1 웹에디터

React·TypeScript·Konva 기반의 현행 기능을 유지한다. Editor First 및 Component First 원칙을 적용한다. 도형·분수·표·그래프·좌표 등 교구, 속성 패널, 원본 WebP, 앱처럼 풀어보기, MCP 제작 기능을 책임별로 분리한다. DSL은 고급 수학 표현, 동적 생성 및 검증에 활용한다. Mafs Modern 시각화, tldraw 편집 UX, MathLive 등은 후속 기능 개선으로 구분하며 이번 리팩터링과 섞지 않는다.

### 4.2 검토앱

과목·학년·단원별 목록, 원본 이미지·스크린샷 조회, 수정 의견·점수화, 수정 전후 비교 및 승인 기능을 담당한다. 화면 상태는 미작성·미검토·수정·완료를 기본으로 하되 실제 백엔드의 상태 전이와 매핑한다. 향후 MCP 개선에 활용할 수정 전후 데이터와 의견을 보존한다. 특정 문제 버전의 승인 및 발행은 백엔드가 권한과 버전을 검증한다.

### 4.3 교육앱

React·Vite·Capacitor/PWA 기반의 현행 구조를 보존한다. 공통 렌더러를 사용하며 에디터의 편집 기능은 가져오지 않는다. Brilliant와 Duolingo 스타일의 상호작용, 캐릭터 및 미니게임은 별도 모듈로 개발한다. 학생용 API 또는 기존 발행 JSON 전달 경로를 통해 승인된 콘텐츠만 읽는다.

## 5. 공통 패키지와 의존성 경계

| 패키지 | 책임 |
|---|---|
| student-renderer | 문제 표현·학생용 인터랙션·공통 미리보기 |
| schema | JSON 데이터 계약과 검증 규칙 |
| api-client | API 요청, 타입, 인증 오류 처리 |
| math-components | 실제 공유되는 교구의 표현 로직 |
| math-types | 공통 수학 타입 |
| design-tokens | 필요시 공유되는 디자인 토큰 |

초기에는 렌더러·스키마·API 클라이언트부터 정리하고 나머지는 실제 공유 수요가 있을 때 추출한다. 에디터 전용 Konva 도구와 학생용 게임 로직을 공통 패키지에 넣지 않는다.

### 의존성 규칙

| 관계 | 허용 여부 |
|---|---|
| 앱 → 공통 패키지의 공개 인터페이스 | 허용 |
| 앱 → Django HTTPS API | 허용 |
| 앱 → 다른 앱의 내부 코드 | 금지 |
| 공통 패키지 → 앱 내부 코드 | 금지 |
| 브라우저 → PostgreSQL 직접 접속 | 금지 |
| 브라우저 → B2 비밀키 사용 | 금지 |
| Django → Engine 및 Storage | 허용 |
| Engine → Django UI 및 앱 내부 코드 | 원칙적으로 금지 |

패키지별 공개 export를 정의하고 ESLint import 규칙 또는 동등한 정적 검사로 앱 간 직접 import와 순환 의존성을 검출한다. Python 모듈의 경계도 테스트로 검증한다.

### Workspace 구성 예시

현행 패키지 매니저를 확인한 뒤 npm을 사용 중이라면 npm Workspaces를 우선 검토한다. 초기에는 Turborepo 등 추가 도구를 의무화하지 않는다.

```json
{
  "name": "onswim-edu",
  "private": true,
  "workspaces": ["apps/*", "packages/*"]
}
```

```typescript
import { ProblemRenderer } from "@onswim/student-renderer";
```

패키지 이름과 export는 예시다. 외부 npm 레지스트리 발행 없이 동일 저장소 안에서 워크스페이스를 연결할 수 있다. 현행 lockfile과 빌드 방식은 조사 후 전환한다.

## 6. 백엔드 연결 및 Hybrid 저장

각 프론트엔드는 기존 Django 서버의 HTTPS API를 이용하며 백엔드 소스나 저장 엔진을 복제하지 않는다.

```dotenv
# 예시: 실제 기존 운영 API 주소를 사용
VITE_API_BASE_URL=https://api.example.com
```

- PostgreSQL: 사용자, 권한, 문제 ID, 메타데이터, 검토·승인 정보, 학습 기록
- Backblaze B2: DSL, JSON, WebP, 스크린샷, 콘텐츠 및 필요한 수정 이력
- 실제 데이터별 저장 위치와 키 규칙은 현행 구현을 확인하고 보존한다.
- 기존 B2 버킷, DB, Render 서버 및 Hybrid 저장 어댑터를 유지한다.
- 파일 전송은 기존 API 또는 권한 검증 후 발급한 제한적 서명 URL을 활용한다. 학생 콘텐츠는 기존 발행 방식과 권한에 맞게 제공한다.
- DB 비밀번호, B2 비밀키 등은 서버 환경변수로만 보관한다. VITE_* 변수에는 비밀키를 넣지 않는다.
- CORS, CSRF, 인증 및 역할별 접근 권한을 검증하고 테스트 환경에서 운영 데이터 쓰기를 금지한다.
- 학생앱에서 미승인·비공개 콘텐츠를 조회할 수 없어야 한다.
- DB와 객체 저장소 사이의 실패를 고려하여 기존 정합성 관리 로직을 유지하고 재시도·복구 동작을 검증한다.

## 7. 문제 제작·검토·발행 흐름

```mermaid
flowchart TD
    A[원본 이미지 / 미작성] --> B[Editor: 문제 제작]
    B --> C[Hybrid 저장 / 초안 버전]
    C --> D[검토 요청 / 미검토]
    D --> E[Review: 특정 버전 검토]
    E --> F{승인 여부}
    F -->|수정 요청| G[수정 의견 / 수정]
    G --> B
    F -->|승인| H[완료 / 특정 버전 승인]
    H --> I[Backend: 학생용 콘텐츠 발행]
    I --> J[Student: 문제 풀이]
```

기존 승인본은 새 초안 작업과 분리한다. 승인 대상 버전과 실제 발행 버전이 일치해야 한다. 발행 실패 시 기존 정상 발행본을 유지한다. 동시 편집 및 승인 경합은 버전 확인을 통해 방지하며, 현행 정책을 확인한 후 필요한 개선만 적용한다.

## 8. 독립 빌드·테스트·개발

각 앱은 별도의 package.json과 개발·빌드·테스트 명령을 가진다. 루트에서 실행할 수 있는 명령 예시는 다음과 같다. 실제 workspace 이름 및 스크립트는 조사 후 확정한다.

```bash
npm ci
npm run dev --workspace=@onswim/editor
npm run build --workspace=@onswim/editor
npm run test --workspace=@onswim/editor
npm run build --workspace=@onswim/review
npm run build --workspace=@onswim/student
```

공통 패키지에 사전 빌드가 필요하면 의존 순서에 따라 빌드하도록 스크립트를 구성한다. Python 백엔드는 현행 가상환경 및 의존성 관리 방식을 유지한다.

개발 시 각 앱만 실행하고 기존 테스트 API 또는 로컬 Django에 연결할 수 있도록 한다. 공통 패키지는 필요한 범위에서 함께 로딩한다. 교구·미니게임 등 무거운 모듈은 필요시 lazy loading을 검토한다. 모노레포 자체가 앱 번들 크기를 증가시키는 것은 아니며 실제 번들 의존성과 로딩 성능을 측정한다.

## 9. 앱별 버전 관리 및 배포

GitHub 저장소는 하나지만 앱별 버전을 독립적으로 관리한다. 별도의 통합 버전 관리센터나 외부 패키지 발행 시스템은 구축하지 않는다.

| 모듈 | Git Tag 예시 | 배포 단위 |
|---|---|---|
| Editor | editor/v1.2.0 | 기존 에디터 프로젝트 |
| Review | review/v1.1.0 | 기존 검토앱 프로젝트 |
| Student | student/v2.0.1 | 기존 교육앱 프로젝트 |
| Backend | backend/v1.3.0 | 기존 Render 서비스 |
| Renderer | renderer/v1.1.0 | 사용하는 앱의 빌드에 포함 |

버전 번호는 예시다. SemVer 원칙에 따라 호환 불가 변경은 Major, 호환 기능 추가는 Minor, 버그 수정은 Patch로 관리한다. 앱별 CHANGELOG와 빌드 결과의 Git SHA를 기록한다. 공통 패키지는 동일 커밋에서 함께 수정할 수 있으며 실제 운영 앱이 포함한 패키지 버전/커밋도 추적한다.

### 기존 Cloudflare 및 Render 유지

- 기존 GitHub 리포지토리 연결, 프로젝트 이름 및 배포 주소를 유지한다.
- 필요한 경우에만 Cloudflare Pages의 루트 디렉터리, 빌드 명령, 결과물 경로, 환경변수를 수정한다.
- Workspace 공통 의존성을 설치할 수 있도록 루트 기준 빌드가 필요한지 확인한다.
- 기존 배포 서비스의 경로 필터 또는 GitHub Actions로 변경된 앱과 영향받는 앱만 배포한다.
- 경로 필터만으로 공통 의존성의 영향이 누락되지 않도록 한다. 공통 lockfile, 공유 패키지, 루트 설정 변경은 관련 앱 테스트를 실행한다.
- 신규 GitHub Actions 도입 시 기존 호스팅 자동 배포와 중복되지 않게 구성한다.
- Preview 배포 검증 후 관리자 승인으로 운영 반영한다. 기존 프로젝트 삭제 및 도메인 변경은 기본적으로 금지한다.
- Render 배포 설정도 실제 경로 변경이 필요한 경우에만 수정한다.

### 변경별 검증 및 배포 범위

| 변경 | 검증·배포 범위 |
|---|---|
| 에디터 전용 UI | Editor |
| 검토앱 전용 검색 UI | Review |
| 캐릭터·미니게임 | Student |
| 공통 렌더러·교구 표현 | 해당 패키지를 사용하는 앱 |
| JSON Schema·API 계약 | Backend 및 관련 앱 |
| Python DSL 엔진 | Engine, Backend, 관련 콘텐츠 회귀 테스트 |
| Hybrid 저장 변경 | Backend 및 저장·조회 E2E |
| DB 마이그레이션 | Backend 및 관련 앱, 이전 버전 호환성 |

호환 불가 변경은 확장 → 전환 → 기존 규격 제거의 순서로 진행한다. 프론트엔드 롤백은 이전 배포 결과 또는 해당 릴리스 SHA를 사용한다. DB 변경이 포함된 경우 코드 롤백만으로 데이터가 복구되지 않으므로 별도 마이그레이션·복구 계획을 준비한다.

## 10. Codex 작업 범위 및 AGENTS.md

루트 AGENTS.md에는 공통 정책을, 앱별 AGENTS.md에는 책임·허용 경로·테스트 명령·공통 계약을 명시한다. AGENTS.md는 작업 지침이며 기술적 접근 차단 자체는 아니므로 CI와 코드 리뷰로 보완한다.

| 작업 | 기본 작업 범위 |
|---|---|
| 에디터 교구·편집 UX | Editor |
| 검토앱 이미지 및 의견 | Review |
| 학습 UI 및 캐릭터 | Student |
| 데이터 저장·인증 | Backend |
| 수학 변환 및 검증 | Engine |
| 공통 문제 표현 | student-renderer |

앱별 Codex 작업은 담당 폴더에서 시작한다. 공유 패키지나 다른 앱 수정이 필요한 경우 영향 범위와 이유를 먼저 설명하고 별도 승인 또는 명시적 작업 범위로 진행한다. 병렬 작업이 필요하면 별도 Git 브랜치 또는 worktree를 사용한다.

### 루트 AGENTS.md 예시

```markdown
# OnSwim Edu 개발 규칙
- 기존 기능과 문제 원본(DSL/Python/JSON)을 보존한다.
- 담당 앱 외 변경은 이유와 영향 범위를 기록한다.
- 앱 간 내부 코드 직접 import를 금지한다.
- 공통 렌더러 및 데이터 계약은 단일 원본을 사용한다.
- 운영 DB/B2에 테스트 쓰기 또는 삭제를 수행하지 않는다.
- 모듈 분리와 신규 기능 추가를 한 PR에 섞지 않는다.
- 변경 앱 및 영향을 받는 공유 의존성의 테스트를 실행한다.
- 운영 배포는 관리자 별도 승인 후 진행한다.
- 비밀키, .env 실값 및 개인 데이터는 커밋하지 않는다.
```

## 11. 단계별 마이그레이션 계획

| 단계 | 작업 | 통과 기준 |
|---|---|---|
| 0 | 현행 구조 감사: 앱 진입점, import, Python 모듈, API, 스키마, 저장 경로, CI·배포 설정 파악 | 실제 경로 및 의존성 목록 작성 |
| 1 | 정상 기준 커밋/Tag, 테스트 기준선, DB·B2 백업 및 복구 절차 확인 | 기준 빌드·테스트 결과 및 복구 지점 확보 |
| 2 | 앱별 AGENTS.md 및 독립 명령 정리, 공통 계약과 렌더러 공개 인터페이스 정의 | 기존 기능 유지, 모듈별 실행 가능 |
| 3 | 교육앱 경계 정리 | 기존 승인 문항 조회·풀이·학습 기록 정상 |
| 4 | 검토앱 경계 정리 | 목록·이미지·검토·승인 정상 |
| 5 | 웹에디터 경계 정리 | 교구·저장·DSL·MCP·미리보기 정상 |
| 6 | Backend/Engine 경계 및 공유 패키지 정리 | API·저장·인증·검증 회귀 테스트 통과 |
| 7 | CI 경로 필터, 독립 버전 및 기존 배포 연결 검증 | Preview 및 영향 기반 배포 테스트 통과 |
| 8 | 통합 E2E 및 성능 비교 후 운영 승인 | 기존 기능 보존, 관리자 승인 및 롤백 확인 |

순서는 제안이며 실제 의존성에 따라 조정한다. 기존 경로에서 모듈 경계를 먼저 확보하고 불가피할 때만 이동한다. 단계마다 작은 PR과 테스트를 진행하며 모든 파일을 한 번에 복제하거나 삭제하지 않는다. 미사용으로 판단한 코드도 참조 및 테스트 확인 후 제거한다.

## 12. 검증 및 완료 체크리스트

### 기능 및 데이터

- [ ] 기존 DSL·Python·JSON 문제 원본과 이미지 보존
- [ ] PostgreSQL 및 B2 데이터 백업과 복구 검증
- [ ] 현행 문제 제작·수정·미리보기·검토·승인·학습 기능 목록과 회귀 테스트 확보
- [ ] 승인된 버전과 학생 발행본 일치
- [ ] 미승인 문제의 학생 접근 차단
- [ ] 기존 로그인, 권한, CORS/CSRF 동작 유지

### 아키텍처 및 개발

- [ ] 앱별 독립 실행·빌드·테스트 가능
- [ ] 앱 간 직접 import와 순환 의존성 제거 또는 명시적 예외 기록
- [ ] 공통 렌더러와 Schema 단일 원본 유지
- [ ] 앱별 AGENTS.md 및 CHANGELOG 구축
- [ ] 공통 패키지 변경 시 영향받는 앱 테스트 실행
- [ ] 기존 배포 프로젝트 및 주소 유지 확인
- [ ] 앱별 운영 버전, 커밋 SHA 및 롤백 방법 확인

### 성능 및 확장

- [ ] 개편 전후 앱별 빌드 시간, 번들 크기, 초기 로딩 비교
- [ ] 문항 2만 개 규모에서 페이지네이션, 목록 검색 및 이미지 지연 로딩 검증
- [ ] 전체 문제 파일 일괄 다운로드·번들 포함 방지
- [ ] 수정 전후 데이터 및 검토 의견 보존 정책 검증
- [ ] 운영 환경과 테스트 환경 분리

## 13. 위험 요소와 대응

| 위험 | 대응 |
|---|---|
| 대규모 파일 이동으로 빌드 실패 | 기존 경로 최대한 유지, 작은 커밋 단위 전환 |
| 공통 렌더러와 앱 버전 불일치 | 계약 테스트, 배포 SHA 기록, 호환 버전 유지 |
| DB/B2 데이터 손실 | 백업 및 복구 검증, 운영 삭제 금지 |
| 기존 배포 주소 변경 | 기존 프로젝트 유지, Preview 선검증 |
| 불필요한 공통화로 새로운 결합 발생 | 실제 재사용이 있는 코드만 공유 |
| Codex의 범위 외 변경 | AGENTS.md, 변경 경로 검사, PR 리뷰 |
| 공통 패키지 변경 누락 | 의존성 기반 테스트 및 배포 영향 분석 |
| 모노레포 도구 도입 부담 | 현행 도구 우선, 추가 도구는 필요성 검증 후 도입 |

## 14. 이번 개편에서 제외할 작업

- 신규 GitHub 리포지토리 3개 생성 및 전체 코드 복제
- 별도 통합 버전 관리센터, 복잡한 자동 Merge 및 Submodule 체계
- 새로운 Django 서버, DB, B2 버킷 구축을 위한 인프라 재설계
- 기존 문제 원본 삭제 또는 불필요한 데이터 마이그레이션
- 전체 UI 재설계, 신규 교구·미니게임 등 기능 추가
- 필요성이 검증되지 않은 마이크로서비스 및 도구 도입
- 관리자 승인 없는 운영 배포 및 기존 서비스 삭제

## 15. Codex 실행 프롬프트

아래 지침을 현행 저장소에서 실행한다.

> `onswim_edu`를 모듈형 모노레포로 점진적으로 개선하라. 기존 GitHub 저장소, Cloudflare 앱별 배포, Render Django, PostgreSQL, Backblaze B2 및 Hybrid 저장 구조를 유지한다. 신규 저장소 생성이나 전체 복제는 하지 않는다.
>
> 먼저 실제 디렉터리, 앱 진입점, 빌드 명령, 패키지 매니저, 공통 렌더러, DSL/Python 엔진, JSON Schema, API, 저장 어댑터, 인증, 배포 워크플로 및 앱 간 의존성을 조사하라. 실제 경로와 확인된 사실을 기준으로 현행 구조도, 목표 구조도, 위험 목록, 테스트 기준선, 파일별 변경 계획을 작성하라. 제안된 폴더 이름과 실제 구조가 다르면 기존 구조를 우선하라.
>
> 앱별 독립 실행·빌드·테스트, 공통 패키지 경계, 앱 간 직접 import 금지, 앱별 AGENTS.md 및 독립 버전 관리 방안을 설계하라. 공통 렌더러와 데이터 규격을 복제하지 말고 기존 단일 원본을 유지하라. 현재 정상 동작하는 기능을 변경하거나 신규 기능을 추가하지 말라.
>
> 1차 결과는 분석 보고서와 단계별 PR 계획으로 제출하라. 실제 구현은 승인된 단계별 작업 범위에서 진행하라. 기존 DSL·Python·JSON 원본과 DB/B2 데이터 삭제를 금지한다. 운영 배포, 도메인 변경, DB 마이그레이션 및 배포 프로젝트 삭제는 별도 관리자 승인 없이 수행하지 말라. 각 변경의 테스트 결과, 잔존 위험, 롤백 방법을 보고하라.

## 16. 최종 권고

온쉼에듀는 아직 교구, DSL, 공통 렌더러 및 데이터 규격이 함께 발전하는 단계다. 현재는 모듈형 모노레포가 코드 공유의 편의성과 앱별 독립 개발을 동시에 확보하기에 적합하다. 향후 앱별 개발팀, 릴리스 주기, 접근 권한 또는 기술 스택이 크게 달라지고 공통 계약이 안정화되면 멀티레포 전환을 재검토한다.

이번 개편의 성공 기준은 폴더의 개수가 아니라 **기존 기능을 보존하면서 변경 영향 범위와 개발 부담을 줄이는 것**이다. 현행 소스 의존성 및 운영 배포 설정은 구현 전 별도로 확인해야 하며, 본 문서의 경로·패키지명·명령·버전은 설계 예시이다.
