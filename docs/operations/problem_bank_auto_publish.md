# Supabase 문제은행 자동 반영

Supabase 문제은행을 쓰는 웹에디터는 새 문제 저장, 리비전 변경, 공개 범위 변경이 완료되면 GitHub Actions에 반영을 요청한다. 워크플로는 먼저 실제 사용앱의 Django 운영 DB를 동기화하고, 이어서 검토앱 데이터를 Cloudflare에 배포한다. 저장 요청은 배포가 끝날 때까지 기다리지 않는다. GitHub 요청이 실패하거나 배포가 중단되면 예약 실행이 마지막으로 반영한 상태와 현재 상태를 비교해 다시 처리한다.

Docker Compose는 Supabase 설정이 있으면 시작할 때 한 번 동기화한다. 운영 배포와 별도의 로컬 공개 DB도 주기적으로 업데이트하려면 `PROBLEM_BANK_SYNC_INTERVAL`에 초 단위 값을 설정한다. 웹에디터의 문제 목록은 활성 탭에서 30초 간격으로 갱신되며, 탭으로 돌아올 때도 확인한다. 에디터에서 작성 중인 문제는 다른 탭의 저장으로 덮어쓰지 않는다.

Compose와 GitHub 자동 배포는 동기화할 때 원본의 리비전 목록을 비교하고, 새로 추가되거나 바뀐 문제의 산출물만 내려받는다. 기존 설치는 Django 운영 DB에 마이그레이션을 적용한 뒤 처음 동기화할 때 반영 기록을 생성한다. 이 첫 실행은 전체 산출물을 한 번 읽는다. 이후 변경이 없는 실행은 `Problem bank artifacts fetched: 0`을 기록한다.

새 문제는 초안으로 등록된다. 학생 앱에 표시하려면 에디터의 공개 범위 설정에서 상태를 **사용 가능**으로, 범위를 **모두에게 공개**로 저장한다. 이미 공개된 문제의 수정은 다음 동기화에 반영된다. 동기화로 추적하기 시작한 원본이 Supabase에서 삭제되면 학생용 목록과 상세에서 숨겨지며, 학습 기록과 공개 설정은 보존된다.

## 공개 사이트 설정

1. 자동 배포가 읽는 Django 데이터베이스에 운영 백엔드와 같은 출시 버전의 코드와 마이그레이션을 적용한다. 공개 설정을 하는 에디터와 자동 배포는 같은 공개 설정 데이터베이스를 사용해야 한다. 기본 로컬 Compose의 공개 설정은 로컬 PostgreSQL에 저장된다.
2. GitHub 저장소 Secrets에 `PROBLEM_BANK_DATABASE_URL`(Supabase 원본), `PROBLEM_PUBLICATION_DATABASE_URL`(Django 운영 DB), `CLOUDFLARE_API_TOKEN`, `VERCEL_TOKEN`을 등록한다. Cloudflare 검토 모드가 켜져 있으면 `REVIEW_DATABASE_URL`도 등록한다.
3. 저장소 Variables에 `CLOUDFLARE_ACCOUNT_ID`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`, `VERCEL_STATIC_MODE`, `WORKERS_REVIEW_MODE`를 등록한다. Vercel에서 로그인과 학습 기록을 사용하려면 `VERCEL_STATIC_MODE=false` 및 `VERCEL_API_BASE_URL`(운영 Django HTTPS 주소)을 설정한다. Cloudflare의 검토 모드를 켜려면 `WORKERS_REVIEW_MODE=true`, `VITE_REVIEW_SUPABASE_URL`, `VITE_REVIEW_SUPABASE_PUBLISHABLE_KEY`를 지정한다.
4. 에디터 서버의 `PROBLEM_BANK_PUBLISH_TOKEN`에 이 저장소에 대한 **Actions 쓰기** 권한이 있는 GitHub 세분화 토큰을 설정한다. 토큰은 에디터 서버 환경 변수에 보관한다. 워크플로는 `main`에 있는 버전을 실행한다.
5. 기본 브랜치에 워크플로를 반영한 뒤 `AUTO_PUBLISH_PROBLEMS=true`로 활성화한다. Actions에서 **Publish problem bank**를 수동 실행해 첫 배포를 확인한다. 15분 간격 예약 작업은 작은 변경 확인 값만 조회하며, 변경이나 이전 실패가 있을 때 동기화·배포를 수행한다. 정적 데이터가 포함된 별도 Git 배포가 같은 운영 주소를 덮어쓰지 않도록 기존 자동 배포 설정을 확인한다.

워크플로는 성공한 배포의 공개 문제 JSON을 재사용하고, 바뀐 문제의 본문만 운영 DB에서 다시 읽는다. 매번 새 공개 디렉터리를 만들기 때문에 비공개로 전환된 문제는 다음 검토 빌드에서 빠진다. 캐시가 없거나 워크플로 코드를 새로 배포하면 공개 문제 본문을 한 번 다시 읽는다. Cloudflare 검토 모드에서는 실제 배포된 매니페스트를 확인한 뒤 새 검토 빌드를 등록한다. API를 사용하는 Vercel 앱은 운영 DB 동기화만으로 문제 내용이 반영된다.
