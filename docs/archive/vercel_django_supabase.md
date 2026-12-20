# 온쉼에듀: Vercel + Django + Supabase 연동 가이드

이 문서는 정적 데모(Cloudflare Pages, `VITE_STATIC_MODE=true`)에서 벗어나 **회원가입·로그인·학습 기록·과제 관리**가 동작하는 **Vercel(프론트엔드) + Django(백엔드 API) + Supabase(PostgreSQL)** 구조로 개발·운영하기 위한 설정 가이드입니다.

## 진행 상태

- 로컬 Django에서 Supabase Session Pooler(`5432`) 연결과 마이그레이션 상태를 확인했습니다.
- 로컬 학생 웹앱의 Vite 프록시를 통해 헬스체크와 공개 문제 목록(342개)이 응답하는 것을 확인했습니다. Supabase를 연결한 Django에서 회원가입, 로그인, 풀이 제출과 기록 저장을 확인했고 테스트 계정과 풀이 기록은 트랜잭션을 롤백했습니다.
- 학생 웹앱의 운영 빌드를 로컬에서 완료했습니다. 다음 단계는 운영 Django API의 HTTPS 주소를 확보한 뒤 Vercel에 연결하는 것입니다.

---

## 1. 아키텍처 개요

| 계층 | 역할 | 위치 / 서비스 |
| :--- | :--- | :--- |
| **Frontend** | React + Vite 학생 웹 앱 (로그인/회원가입/문제 풀이/과제) | `apps/mobile/` → **Vercel** |
| **Backend API** | Django 4.2 + DRF (회원가입/로그인 토큰 인증, 문제/시도/숙련도/진단 API) | `src/modu_math_web/` → 로컬 실행 후 추후 PaaS/컨테이너 배포 |
| **Database** | PostgreSQL (회원, 반, 과제, 풀이 기록, 문제 메타데이터) | **Supabase PostgreSQL** |

---

## 2. Supabase PostgreSQL 준비

1. [Supabase](https://supabase.com/)에서 새 프로젝트를 생성합니다. (리전: `Northeast Asia (Seoul)` 권장)
2. 대시보드 상단 **Connect** 버튼 → **Connection String (URI)** 탭으로 이동합니다.
3. **Session Pooler (포트 `5432`)** URI를 복사합니다. (IPv4 네트워크에서도 안정적으로 연결되며 `manage.py migrate` 실행에 적합합니다.)
   ```text
   postgresql://postgres.<project-ref>:<DB_PASSWORD>@aws-0-ap-northeast-2.pooler.supabase.com:5432/postgres?sslmode=require
   ```
   > **참고**: 추후 동시 접속자가 많아져 **Transaction Pooler (포트 `6543`)**를 `DATABASE_URL`에 사용할 경우, `src/modu_math_web/settings.py`가 `:6543`을 자동 감지해 `CONN_MAX_AGE=0` 및 `DISABLE_SERVER_SIDE_CURSORS=True`를 적용합니다. 단, `manage.py migrate`는 Session Pooler(`:5432`)로 실행하는 것을 권장합니다.

---

## 3. 로컬 Django + Supabase 연동

1. 저장소 루트에 `.env` 파일을 생성합니다. (`.env.example` 참고)
   ```env
   MODU_MATH_WEB_SECRET_KEY=your-long-random-secret-key
   DJANGO_DEBUG=true
   DJANGO_ALLOWED_HOSTS=localhost,127.0.0.1
   DJANGO_CORS_ALLOWED_ORIGINS=http://localhost:3000,http://127.0.0.1:3000
   DATABASE_URL=postgresql://postgres.<project-ref>:<DB_PASSWORD>@aws-0-ap-northeast-2.pooler.supabase.com:5432/postgres?sslmode=require
   ```
   > 비밀번호에 `@`, `#`, `?`, `%` 등 특수문자가 포함되면 URL 인코딩해서 입력해야 합니다.

2. 마이그레이션 및 문제 데이터 동기화를 실행합니다.
   ```powershell
   uv run python manage.py migrate
   uv run python manage.py sync_problems --new-status published --new-visibility public
   ```

3. Django 개발 서버를 실행합니다.
   ```powershell
   uv run python manage.py runserver 127.0.0.1:8000
   ```

   Windows가 8000번 포트를 예약했다면 `uv run python manage.py runserver 127.0.0.1:8081`을 실행하고, 아래의 헬스체크 주소와 Vite 프록시 대상도 8081번으로 맞춥니다.

4. 헬스체크 API로 Supabase PostgreSQL 연결을 확인합니다.
   - 브라우저 또는 curl에서 `http://127.0.0.1:8000/api/v1/health/` 호출
   - 정상 응답: `{"status": "ok", "database": "postgresql"}`

---

## 4. 로컬 프론트엔드(`apps/mobile`) 로그인·회원가입 테스트

1. `apps/mobile/.env.local` 파일을 확인하거나 생성합니다. (`VITE_STATIC_MODE`가 `true`로 남아있지 않아야 합니다.)
   ```env
   VITE_STATIC_MODE=false
   VITE_API_PROXY_TARGET=http://127.0.0.1:8000
   VITE_API_BASE_URL=same-origin
   ```

2. 개발 서버를 실행합니다.
   ```powershell
   cd apps/mobile
   npm install
   npm run dev
   ```

   Django를 8081번에서 실행 중이면 `npm run dev`를 실행할 PowerShell 창에서 먼저 `$env:VITE_API_PROXY_TARGET = 'http://127.0.0.1:8081'`을 설정합니다. Vite 설정의 프록시 대상은 실행 프로세스의 환경 변수에서 읽습니다.

3. `http://127.0.0.1:3000`에 접속해 **회원가입 → 로그인 → 공개 문제 풀이**를 테스트합니다.
   - 가입된 계정은 Supabase Table Editor의 `auth_user`, `authtoken_token`, `learning_studentprofile` 테이블에서 확인할 수 있습니다.

---

## 5. Vercel 프론트엔드 배포 설정

1. Vercel 대시보드에서 **Import Project → Import**를 누르고 GitHub 저장소 `kim130727/onswim_edu`를 선택합니다. 로그인과 과제가 동작하는 운영 배포에는 6절의 Django HTTPS 주소가 필요합니다.
2. 프로젝트 설정에서 **Root Directory**를 `apps/mobile`로 지정합니다.
   - `apps/mobile/vercel.json`이 Vite 빌드(`npm run build`), 출력 디렉터리(`dist`), SPA 라우팅(`/(.*) -> /index.html`)을 자동 구성합니다.
   - Vercel 기본 설정인 *"Include source files outside of the Root Directory"*가 켜져 있어야 `../../packages/student-renderer` 공유 패키지가 함께 빌드됩니다.
3. **Environment Variables**에 아래 변수를 추가합니다.
   | 변수명 | 값 예시 | 설명 |
   | :--- | :--- | :--- |
   | `VITE_STATIC_MODE` | `false` | 정적 모드 해제 (로그인/회원가입 활성화) |
   | `VITE_API_BASE_URL` | `https://api.your-domain.com` | 배포된 Django 백엔드 HTTPS 주소 |
   | `VITE_BASE_PATH` | `/` | Vercel 루트 도메인 서빙용 기본 경로 |

4. **Deploy**를 누른 뒤 실제 Vercel 주소를 Django의 `DJANGO_CORS_ALLOWED_ORIGINS`에 추가합니다. Vercel 주소에서 회원가입, 로그인, 공개 문제 조회를 확인합니다.

---

## 6. 추후 Django 백엔드 배포 시 환경변수 체크리스트

Railway, Render, Fly.io 등 컨테이너/PaaS에 루트 `Dockerfile`로 Django를 배포할 때 아래 환경변수를 설정합니다.

```env
MODU_MATH_WEB_SECRET_KEY=<충분히 긴 랜덤 문자열>
DJANGO_DEBUG=false
DJANGO_ALLOWED_HOSTS=api.your-domain.com
DJANGO_CORS_ALLOWED_ORIGINS=https://your-app.vercel.app,https://your-custom-domain.com
DJANGO_CSRF_TRUSTED_ORIGINS=https://api.your-domain.com,https://your-app.vercel.app
DATABASE_URL=postgresql://postgres.<project-ref>:<DB_PASSWORD>@aws-0-ap-northeast-2.pooler.supabase.com:5432/postgres?sslmode=require
```

루트 `Dockerfile`을 사용하는 서비스의 내부 포트를 `8000`으로 설정합니다. 운영 서비스에서 `python manage.py migrate --check`로 스키마 상태를 확인하고, 미적용 마이그레이션이 있으면 `python manage.py migrate`를 실행합니다. 발급된 HTTPS 주소의 `/api/v1/health/`가 `200`과 `database: postgresql`을 반환하면 해당 주소를 Vercel의 `VITE_API_BASE_URL`에 입력합니다.
