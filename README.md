# 온쉼에듀 (OnSwim Edu)

초등·중등 수학 문제의 저작, 컴파일, 렌더링, 웹 검수 및 모바일 풀이까지 전 과정을 아우르는 멀티모달 수학 학습 플랫폼입니다.

[전체 문서 목록](docs/README.md) · [시스템 구조](docs/architecture/README.md) · [로드맵](docs/operations/roadmap.md) · [Studio 로컬 개발](docs/applications/studio/README.md) · [개발 규칙](AGENTS.md)

## 전체 아키텍처

[![온쉼에듀의 8개 문서 영역과 의미·렌더링·검증 엔진](docs/architecture/overview.svg)](docs/README.md)

그림은 문서를 찾기 위한 **역할별 분류**입니다. 그림을 누르면 [영역별 문서와 코드](docs/README.md)로 이동합니다.

### 아키텍처 영역 ↔ 실제 코드 위치

폴더는 배포 안정성을 위해 기존 경로를 유지하며, 그림의 번호와 실제 코드는 아래처럼 대응됩니다.

| 아키텍처 영역 | 실제 코드 위치 | 자동 경계 검사 |
| --- | --- | --- |
| **01. Architecture** | [시스템 구조](docs/architecture/README.md) · [개발 규칙](AGENTS.md) | – |
| **02. Applications** | 학생앱·검토앱: `apps/mobile`<br>웹에디터: `src/modu_math_web/editor_next` | [renderer-boundary.test.cjs](tests/renderer-boundary.test.cjs) (CI 포함) |
| **03. Orchestration** | MCP 서버: `packages/problem-bank-mcp`<br>에이전트·자동화: `.agents/`, `scripts/`, `tools/` | `npm --prefix packages/problem-bank-mcp test` |
| **04. Core Engines** | **Semantic**: `src/modu_semantic/`, `src/modu_math/dsl/`, `src/modu_math/semantic/`<br>**Rendering**: `src/modu_math/layout/`, `src/modu_math/renderer/`, `packages/student-renderer/`<br>**Verification**: `src/modu_math/solvable/`, `src/modu_math/pipeline/validate_contracts.py` | [test_import_boundaries.py](tests/architecture/test_import_boundaries.py) (웹·Django 역참조 0건 강제) |
| **05. Contracts** | `schema/`, `packages/student-renderer/src/types.ts` | [test_phase0_baseline.py](tests/test_phase0_baseline.py) |
| **06. Infrastructure** | Django·문제은행: `src/modu_math_web/` (`learning`, `editor`, `problem_bank`)<br>DB·배포: `supabase/`, `docker/`, `wrangler*.jsonc`, `Dockerfile`, `.github/workflows/` | [test_import_boundaries.py](tests/architecture/test_import_boundaries.py) (기존 역참조 동결) |
| **07. Operations** | `docs/operations/`, `scripts/modu_monorepo.ps1`, `tests/` | `.github/workflows/ci.yml` |
| **08. Archive** | `docs/archive/` | – |

**문항 한 개가 학생 화면에 표시되기까지**

1. 웹에디터나 MCP로 문항을 작성합니다. [컴파일러](src/modu_math/pipeline/compile_problem.py)는 수학적 의미와 화면 배치를 각각 Semantic과 Layout 데이터로 변환하고, Layout에서 Renderer JSON을 만듭니다.
2. 컴파일러는 각 JSON의 구조를 검사합니다. [데이터 간 참조 검사](docs/core/verification/README.md)는 컴파일 옵션에 따라 실행됩니다. 수학적 정답과 화면 표현은 작성자가 별도로 확인합니다.
3. [공통 렌더러](packages/student-renderer)는 에디터 미리보기와 학생 화면에 같은 문항을 표시합니다. 검토앱과 학생앱은 [같은 코드](apps/mobile)를 서로 다른 모드로 실행합니다.

그림의 Verification은 여러 모듈이 나누어 맡는 검증 역할입니다. [Harness](docs/orchestration/harness.md)의 배치 작성과 재시도는 현재 MCP 서버와 Python 작업자가 처리합니다.

---

## 📌 프로젝트 개요 및 현재 진행 현황 (Current Status)

**온쉼에듀(OnSwim Edu)**는 종이 교재 및 이미지(PNG) 형태의 수학 문제를 정형 데이터(DSL & JSON 계약)로 변환하고, 이를 Konva 웹 에디터(`/editor-konva/`)와 React + TypeScript + Vite + Capacitor 기반 학생 앱(`/student/` 및 모바일 앱)을 통해 전달하는 모노레포 프로젝트입니다.

### 핵심 구성요소 및 진행 현황

| 구성 요소 | 위치 | 기술 스택 | 현재 구현 및 진행 상태 |
| :--- | :--- | :--- | :--- |
| **Core DSL & Compiler** | `src/modu_math/` | Python 3.12, libcst, jsonschema | • Canonical 파이프라인 구축 (`PNG` → `DSL` → `semantic/solvable/layout/renderer JSON`, 선택적 `SVG`)<br>• 빈칸/선택지/연산 세로셈(Columnar)/사다리타기/OX 판정/선택지 그룹 등 다양한 수학 UI 지원<br>• Vision LLM 보조 저작 도구 (`tools/generate_vision_draft.py` 등)<br>• 배치 및 실시간 감시 빌더 (`mb.bat`, `mw.bat`, `mb_all.bat`) |
| **Web Backend & Learning API** | `src/modu_math_web/` | Django 4.2+, DRF, PostgreSQL, SQLite | • 문제 카탈로그 API (`/api/v1/problems/`) 및 다국어 필터링<br>• 학생 풀이 세션, 제출 채점 및 학습 로그 기록 (`/api/v1/attempts/`)<br>• 단원/개념별 숙련도(Mastery) 집계 및 통계<br>• 문제 자동 태깅, 진단 및 추천 서비스 (`ProblemTagging`, Diagnostic & Recommendation)<br>• 에디터 API (`/api/editor/`) 유지, 레거시 `/editor/` UI 제거(404) |
| **Shared Student Renderer** | `packages/student-renderer/` | React 19, TypeScript | • 학생 웹(`/student/`), Capacitor 앱, Konva `앱처럼 풀어보기`가 공유하는 단일 문제 렌더링·입력·채점 표시 계층 및 3단계 디자인 토큰 (`tokens.css`) |
| **Web Editor (Konva)** | `src/modu_math_web/editor_next/` | React 19, Konva, TypeScript, Vite | • 캔버스 기반 시각적 문제 레이아웃 편집기 (`/editor-konva/`)<br>• 드래그 가능한 문제 탐색 패널, 아코디언 속성 패널, 요소 잠금 배지, 라이트/다크 모드 지원<br>• 정답 검수 패널 (`AnswerReviewPanel`) 및 다국어 배치 동기화<br>• `ReactStudentPreview` 기반 `앱처럼 풀어보기` (실제 학습 기록 미생성) |
| **Student App (Web & Capacitor)** | `apps/mobile/` | React 19, TypeScript, Vite, Capacitor 7 | • 학생 웹(`/student/`), 로컬 개발(`http://localhost:3000`), Capacitor Android/iOS가 동일한 소스와 `dist/` 빌드 산출물 공유<br>• 공개 문제 학습, 과제, 토큰 인증/세션 유지, 다국어(`ko`/`uk`), 세로셈 받아올림 및 객관식/주관식 입력, 로딩 스켈레톤·상단 스텝 진행 바·모바일 하단 고정 액션 바 지원 |
| **CI/CD & DevOps** | `scripts/modu_monorepo.ps1`, `Dockerfile`, `compose.yaml` | Docker Compose, Node 20, Python 3.12 | • Node 20 + Python 3.12 기반 단일 운영 빌드<br>• Docker Compose (PostgreSQL 16 + Django Gunicorn + Nginx) 환경 |

---

## 🔄 Core Pipeline & Contracts

수학 문제는 사람이 직접 편집 가능한 `problem.dsl.py`를 단일 진실 공급원(SSOT)으로 삼습니다. 학생 앱과 Konva 미리보기의 기준 시각 계약은 `renderer.json`이며, SVG 미리보기는 필요할 때만 생성하는 파생 산출물입니다.

| 작업 | 기준 문서 |
| --- | --- |
| 문항 조건·정답과 풀이 | [Semantic](docs/core/semantic/README.md) · [데이터 계약](docs/contracts/README.md) |
| 배치와 교구 표현 | [Rendering](docs/core/rendering/README.md) |
| 오류 분석과 원본 대조 | [Verification](docs/core/verification/README.md) |
| 단건·배치 자동 작성 | [MCP와 Harness](docs/orchestration/README.md) |

### 추천 저작 워크플로우 (Vision-Assisted Workflow)

```text
PNG -> vision_draft.md + vision_structured.json -> refined_draft.md -> Python DSL -> Generated Artifacts
```

- `vision_draft.md`: Vision LLM의 원시 시각 관찰 결과
- `vision_structured.json`: 이미지 크기, 대략적인 좌표 박스, 가시 텍스트, 요소 그룹 정보를 담은 보조 JSON
- `refined_draft.md`: DSL 변환에 최적화된 중간 해석 문서
- `problem.dsl.py`: 사람이 편집하고 유지보수하는 공식 저작 원본

---

## 📁 디렉토리 구조 (Directory Structure)

```text
onswim_edu/
├── apps/
│   └── mobile/                  # React + Vite + Capacitor 학생 앱 (웹·Android·iOS 공용)
├── packages/
│   ├── problem-bank-mcp/        # 오프라인 작성 및 Studio MCP 서버
│   └── student-renderer/        # 학생 웹·Capacitor·Konva 미리보기 공용 렌더러 & 3단계 디자인 토큰
├── src/
│   ├── modu_math/               # 핵심 컴파일러, 파이프라인, 어댑터, 렌더러 (하위 호환 패키지명 유지)
│   ├── modu_math_web/           # Django 백엔드
│   │   ├── problem_bank/        # 문제은행과 Studio 리비전 관리
│   │   ├── learning/            # 학습 REST API, 채점, 숙련도, 진단/추천
│   │   ├── editor/              # 에디터 API (/api/editor/) 및 서비스
│   │   └── editor_next/         # React 19 + Konva 웹 에디터 & 교사 화면
│   └── modu_semantic/           # 하위 호환성 래퍼
├── examples/
│   └── problems/
│       └── ko/                  # 한국어 DSL 원본
├── locales/
│   └── uk/                      # 문제별 우크라이나어 문장 번역
├── overrides/
│   ├── ko/                      # 한국어 문제 배치 보정
│   └── uk/                      # 우크라이나어 문제 배치 보정
├── schema/                      # semantic, layout, renderer JSON Schema
├── scripts/                     # 모노레포 관리, 빌드 및 동기화 스크립트
├── tools/                       # Vision 드래프트 생성, DSL 변환 보조 도구
├── docs/                        # 역할별 기준 문서와 과거 기획 아카이브
├── compose.yaml                 # PostgreSQL + Django + Nginx Docker Compose 구성
├── Dockerfile                   # Django 백엔드 컨테이너 빌드 파일
├── pyproject.toml               # Python 의존성 및 프로젝트 메타데이터
└── README.md                    # 본 문서
```

문제 번역은 `locales/uk/<문제>.json`, 언어별 화면 배치는 `overrides/{ko,uk}/<문제>.layout.json`에서 관리합니다. 학생 앱 UI 번역 문자열은 `packages/student-renderer/src/strings.ts`에서 단일 관리합니다. 자세한 작업 흐름은 [현지화 가이드](docs/applications/single_source_localization.md)를 참고하세요.

---

## 🚀 빠른 시작 (Quick Start)

### 1. 사전 요구사항
- **Python**: 3.10 이상 (3.12 권장, `uv` 패키지 관리자 권장)
- **Node.js**: 20 이상 (npm 포함)
- **Docker & Docker Compose** (선택 사항)
- **Android Studio / JDK 17+** (Android 네이티브 빌드 시), **macOS + Xcode + CocoaPods** (iOS 네이티브 빌드 시)

### 2. Python 환경 구축 및 핵심 컴파일러 테스트

```bash
# 의존성 설치
uv sync --extra dev

# Python 핵심 테스트 실행
uv run pytest
```

### 3. DSL 빌드 도구 사용법

문제 ID 또는 DSL 파일 경로를 지정하여 빌드할 수 있습니다:

```bash
# 단일 문제 빌드 (Windows)
mb 0001
# 또는
mb examples\problems\0001\problem.dsl.py

# 파일 변경 감시(Watch) 자동 빌드
mw 0001

# 폴더 내 문제 일괄 빌드
mb_all examples\problems
```

### 4. Django 백엔드 & 학습 API 실행

#### 로컬 SQLite 환경:
```bash
uv run python manage.py migrate
uv run python manage.py sync_problems   # JSON 문제를 DB로 동기화
uv run python manage.py runserver 127.0.0.1:8000
```

#### Docker Compose 환경 (Docker Desktop & PostgreSQL 16):

1. **Docker Desktop 실행**: 시작 메뉴에서 Docker Desktop을 실행하거나 PowerShell에서 `docker desktop start`를 입력한 뒤 `Engine running` 상태가 될 때까지 대기합니다.
2. **컨테이너 빌드 및 실행**:
   ```powershell
   docker compose up --build -d
   docker compose ps
   ```
3. **문제 데이터베이스 동기화**:
   ```powershell
   docker compose exec web python manage.py sync_problems
   ```
4. **브라우저 접속**:
   - **온쉼에듀 학생 앱 (Nginx)**: [http://localhost:3000/](http://localhost:3000/)
   - **온쉼에듀 학생 화면 (Django)**: [http://localhost:8000/student/](http://localhost:8000/student/)
   - **교사 학습관리 화면**: [http://localhost:8000/teacher/](http://localhost:8000/teacher/)
   - **Konva 웹 에디터**: [http://localhost:8000/editor-konva/](http://localhost:8000/editor-konva/) (기존 레거시 `/editor/`는 제거되어 404 반환)
   - **학습 REST API**: [http://localhost:8000/api/v1/](http://localhost:8000/api/v1/)

> **Tip (엔진 오류 시 재시작)**:
> Docker Desktop 실행 후 엔진이 멈춰있다면 `wsl --shutdown` 후 `docker desktop restart`를 수행합니다.

### 5. Web Editor (Konva) 개발

```bash
cd src/modu_math_web/editor_next
npm install
npm run dev        # 로컬 Vite 개발 서버 (포트 5174)
npm run typecheck  # TypeScript 타입 검사
npm run build      # 정적 번들 빌드 -> static/editor_next/konva_assets/
```

### 6. 온쉼에듀 React 학생 앱 및 Capacitor 실행

```bash
cd apps/mobile
npm install
npm run dev        # 로컬 Vite 개발 서버 (http://localhost:3000, /api -> Django 프록시)
npm run typecheck  # TypeScript 타입 검사
npm run test       # Vitest 단위·통합 테스트
npm run build      # 프로덕션 빌드 -> dist/ (웹 & Capacitor 공용 산출물)
npm run cap:sync   # Android / iOS Capacitor 프로젝트 동기화
```

Django `/student/` 정적 번들 동기화:
```bash
python apps/mobile/scripts/build_student_web.py
```

네이티브 빌드:
- **Android**: `cd apps/mobile && npm run build && npx cap sync android && cd android && ./gradlew assembleDebug` (JDK 17+ 및 Android SDK 필요)
- **iOS (macOS 전용)**: `cd apps/mobile && npm run build && npx cap sync ios && cd ios/App && pod install && xcodebuild -workspace App.xcworkspace -scheme App -configuration Debug -sdk iphonesimulator build`

---

## 🛠️ 모노레포 관리

Windows PowerShell 환경에서 전체 모노레포 검사를 일괄 수행할 수 있습니다:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\modu_monorepo.ps1 -Task check
```

지원 태스크: `setup`, `python-test`, `student-typecheck`, `student-test`, `editor-build`, `check`

---

## 📚 추가 참고 문서 (Documentation)

- [DB 아키텍처와 글로벌 문제은행](docs/architecture/database.md)
- [Django 학습 API와 로컬 실행](docs/infrastructure/backend.md)
- [문제 진단 분류 및 추천 체계](docs/core/semantic/taxonomy_and_diagnostics.md)
- [수채화 아바타 사양서](docs/applications/WATERCOLOR_AVATARS.md)
- [Web Editor Konva 안내](src/modu_math_web/editor_next/README.md)
- [이전 학습 플랫폼 기획안](docs/archive/learning_platform_architecture.md)

## 학생 과제 웹 실행

저장소 루트에서 학생 전용 번들을 빌드한 후 Django를 실행합니다.

```bash
python apps/mobile/scripts/build_student_web.py
python manage.py migrate
python manage.py runserver
```

교사는 `/teacher/`, 학생은 `/student/`에서 로그인합니다. 학생 번들은 정답이 포함된 저작용 아티팩트와 `.env`를 포함하지 않도록 빌드 시 자동 검증합니다.
