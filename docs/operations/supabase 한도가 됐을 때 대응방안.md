# Supabase 한도가 됐을 때 대응방안

[DB 통합 기준](../architecture/database.md)에 따라 복구 대상을 확인한다. 아래 한도 수치와 백업 경로는 작성 당시의 사례다. 실제 적용 전 현재 요금제, 백업 위치와 복원 가능 여부를 확인한다.

이 문서는 온쉼에듀(OnSwim Edu / OnSwim Edu Studio) 운영 중 **Supabase Free Plan의 월간 Egress(5GB) 또는 DB 한도에 도달했을 때** 서비스를 안전하게 보호하고, 로컬에서 개발·문항 편집을 이어간 뒤 **추후 Supabase에 변경분만 다시 반영하는 절차**를 정리한 운영 가이드입니다.

---

## 1. 한도 도달 시 먼저 확인할 사항

1. **집계 기준 확인**
   - Supabase Usage 차트는 **UTC 날짜 기준 누적치**이며 **1시간마다 갱신**됩니다.
   - 차트는 개별 프로젝트가 아니라 **Organization 전체 프로젝트 합산**입니다.
     - 운영 DB (`DATABASE_URL`)
     - 문제은행 DB (`PROBLEM_BANK_DATABASE_URL`)
     - 검토 DB (`REVIEW_DATABASE_URL`)
   - Free Plan 결제 주기 종료일(예: 매월 29일)이 지나면 월간 Egress 한도가 자동 초기화됩니다.

2. **추가 Egress 즉시 차단 체크리스트**
   - **GitHub 저장소**: `Settings → Secrets and variables → Actions → Variables`에 `STUDIO_APPROVED_RELEASE_ONLY=true` 설정 여부 확인 (15분 주기 레거시 `sync_problems` 차단)
   - **Render (운영 Django)**: `Environment`에 `MODU_STUDIO_APPROVED_RELEASE_ONLY=true` 설정 및 최신 커밋 배포 여부 확인 (문제 목록 API 대용량 JSON `.defer()` 최적화 적용)
   - **로컬 테스트 (`pytest`)**: `.env`에 Supabase `DATABASE_URL`이 들어 있으므로 로컬 테스트 실행 시 반드시 인메모리 SQLite를 지정합니다.
     ```powershell
     $env:DATABASE_URL="sqlite:///:memory:"
     .venv\Scripts\python.exe -m pytest tests/backend/test_studio_api.py
     ```

---

## 2. 한도 초과·중단 기간 동안 로컬에서 개발 및 테스트하기

Supabase 프로젝트가 일시 제한되더라도, 로컬 Docker PostgreSQL과 로컬 Studio 저장소를 사용해 **Supabase Egress 0바이트**로 개발과 문항 편집을 계속할 수 있습니다.

### 2.1 보유 중인 로컬 백업 및 기준본 위치
- **운영 DB 사전 백업**: `.tmp/backups/prod-before-0009-0020.json`
  - 342개 문항, 공개 설정, 사용자, 학생 프로필, 학습 기록, 숙련도 포함
- **Studio 승인 기준본 DB**: `.tmp/studio/revisions.sqlite`
- **Studio 승인 기준본 검증 백업**: `.tmp/studio/revisions-baseline-backup.sqlite`

> 백업 파일과 `.tmp/studio/` 폴더는 `.gitignore` 대상이므로 GitHub에 올라가지 않고 로컬 PC에만 보관됩니다. 중요 작업 전에는 외부 드라이브나 안전한 개인 저장소에 복사본을 보관하는 것을 권장합니다.

### 2.2 Docker로 완전 오프라인 로컬 테스트 실행
`compose.yaml`은 기본적으로 로컬 PostgreSQL(`db` 컨테이너)을 사용하지만, `.env`의 `PROBLEM_BANK_DATABASE_URL`이 남아 있으면 시작 시 Supabase 문제은행 동기화를 시도할 수 있습니다. 아래처럼 두 변수를 비우고 실행하면 Supabase에 전혀 접속하지 않습니다.

```powershell
$env:PROBLEM_BANK_DATABASE_URL=""
$env:REVIEW_DATABASE_URL=""
docker compose up
```

- 로컬 Django 웹 / 에디터: `http://localhost:8080`
- 로컬 학생 앱(모바일): `http://localhost:3000`

### 2.3 로컬 Studio에서 문항 편집·승인 이어가기
나중에 Supabase 운영 DB에 **변경된 문항만 깔끔하게 증분 반영**하려면, 운영에 올릴 문항 수정은 반드시 **Studio 저장소(`.tmp/studio/revisions.sqlite`)** 에서 진행해 **Commit → 승인(Approve)** 상태로 남겨야 합니다.

```powershell
$env:DATABASE_URL="sqlite:///data/studio/local-student.sqlite3"
$env:MODU_STUDIO_DB=".tmp/studio/revisions.sqlite"
.venv\Scripts\python.exe manage.py migrate
.venv\Scripts\python.exe manage.py runserver 127.0.0.1:8000
```

- 브라우저에서 `http://127.0.0.1:8000/editor-konva/?studio=1` 접속
- 문항 편집 → 초안 저장 → Commit → 관리자 작업공간에서 **승인(Approve)**

---

## 3. 추후 Supabase 복구/초기화 후 다시 반영하는 절차

Supabase 한도가 초기화되거나 정상 복구되면 아래 순서대로 **코드 → 스키마 → 변경된 승인 문항 → 웹앱** 순으로 반영합니다.

### Step 1. 사전 백업 및 코드·마이그레이션 반영
1. 작업 전 Studio 저장소 백업 생성 및 무결성 검증:
   ```powershell
   .venv\Scripts\python.exe manage.py backup_studio_store `
     --studio-db .tmp/studio/revisions.sqlite `
     --output .tmp/studio/revisions-before-sync.sqlite
   ```
2. 로컬에서 테스트를 마친 코드를 GitHub에 Push하여 Render/Vercel 배포를 트리거합니다:
   ```powershell
   git push origin main
   ```
3. 신규 마이그레이션이 있다면 운영 DB에 적용하고 검토 DB 권한 함수를 확인합니다:
   ```powershell
   .venv\Scripts\python.exe manage.py migrate
   .venv\Scripts\python.exe manage.py check_review_detail_access
   ```

### Step 2. 변경된 승인 문항만 증분 릴리스 패키징
로컬 복제 학생 DB를 기준으로 `build_studio_release`를 실행해 **승인 리비전이 바뀐 문항의 스냅샷만** 추출합니다. (기존 342문항 중 변경되지 않은 문항은 제외됩니다.)

```powershell
$buildId = "studio-" + (Get-Date -Format "yyyyMMdd-HHmm")
$releaseDir = ".tmp/studio/release-$buildId"

$env:DATABASE_URL="sqlite:///data/studio/local-student.sqlite3"
.venv\Scripts\python.exe manage.py build_studio_release `
  --studio-db .tmp/studio/revisions.sqlite `
  --output $releaseDir `
  --build-id $buildId `
  --require-complete `
  --package-student-changes
```

- 명령이 출력하는 `manifest`의 `version` 값을 기록해 둡니다 (`$releaseVersion`).

### Step 3. 로컬 복제 DB에서 Dry-run 및 적용 검증
운영 Supabase에 쓰기 전에 로컬 DB에서 변경 대상과 해시 일치를 먼저 검증합니다.

```powershell
.venv\Scripts\python.exe manage.py apply_studio_release $releaseDir --expected-version $releaseVersion
.venv\Scripts\python.exe manage.py apply_studio_release $releaseDir --expected-version $releaseVersion --apply-to-local-db
.venv\Scripts\python.exe manage.py studio_release_readiness --check --release $releaseDir
```

### Step 4. 운영 Supabase DB에 변경된 승인 문항만 반영
1. `.env`의 운영 `DATABASE_URL`을 사용하도록 환경변수를 정리합니다 (`Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue`).
2. `releaseDir/manifest.json`의 `student_changes`에 포함된 **변경 문항만** SHA-256 해시를 검증한 뒤 한 트랜잭션으로 `project_studio_approval`을 실행해 운영 `learning_problem`에 반영합니다. (변경 없는 문항은 읽거나 쓰지 않아 Egress를 최소화합니다.)
3. 반영 직후 운영 DB 준비 상태를 재검증합니다:
   ```powershell
   .venv\Scripts\python.exe manage.py studio_release_readiness --check --release $releaseDir
   ```
   - `{"approved": ..., "eligible": ..., "mode_enabled": true, "pending": 0, "ready": true, "release_match": true}` 확인

### Step 5. 학생앱·검토앱 정적 배포 및 라이브 실측 확인
1. 학생앱(`student-public`)과 검토앱(`static-data`) 번들을 준비하고 검증합니다:
   ```powershell
   .venv\Scripts\python.exe manage.py prepare_studio_web_release $releaseDir `
     --expected-version $releaseVersion `
     --output ".tmp/studio/web-$buildId" `
     --student-api-base-url "https://onswim-edu.onrender.com"
   ```
2. 검토앱 배포 후 검토 DB에 빌드를 등록합니다:
   ```powershell
   .venv\Scripts\python.exe manage.py register_review_build $buildId `
     --studio-release $releaseDir `
     --expected-version $releaseVersion
   ```
3. 운영 API 헬스체크 및 공개 문항 확인:
   - `https://onswim-edu.onrender.com/api/v1/health/` → `{"status": "ok", "database": "postgresql"}`
   - `https://onswim-edu.onrender.com/api/v1/problems/catalog/?scope=public&language=ko` → 승인 문항 수 일치 확인

### Step 6. 이상 발생 시 롤백
- 직전 정상 릴리스 디렉터리(`.tmp/studio/release-<이전빌드>`)를 지정해 이전 승인본으로 즉시 롤백 묶음을 생성할 수 있습니다:
  ```powershell
  .venv\Scripts\python.exe manage.py build_studio_release `
    --studio-db .tmp/studio/revisions.sqlite `
    --from-release .tmp/studio/release-<이전빌드> `
    --output .tmp/studio/rollback-$buildId `
    --build-id "rollback-$buildId" `
    --require-complete `
    --package-student-changes
  ```
- DB 전체 복구가 필요할 경우 `.tmp/backups/prod-before-0009-0020.json` 백업 파일을 사용합니다.

---

## 4. 장기적인 Egress 재발 방지 수칙

1. **로컬 `pytest` 실행 시 항상 인메모리 SQLite 사용** (`$env:DATABASE_URL="sqlite:///:memory:"`)
2. **승인 전용 모드 유지** (`MODU_STUDIO_APPROVED_RELEASE_ONLY=true`, `STUDIO_APPROVED_RELEASE_ONLY=true`)로 레거시 15분 주기 전체 동기화 차단
3. **공개 문항 정적 파일(`student-public`) 우선 서빙**으로 학생 앱의 반복 DB 조회 최소화 (상세: `docs/applications/studio/approval_release_pipeline.md`)
4. **지속적으로 월 5GB를 초과할 경우**:
   - 공개 문항 JSON/이미지를 Vercel·Cloudflare 정적 에셋/R2로 분리하거나
   - Supabase Pro 플랜 또는 대안 PostgreSQL(로컬/자체 호스팅, Neon 등) 전환을 검토합니다.
