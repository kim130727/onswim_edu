# Windows 설정

## Docker Compose로 테스트하기

아래의 버킷과 키를 준비한 뒤 루트 `.env`에 `STORAGE_BACKEND=hybrid`를 지정한다. 기본값은 `local`이다. 두 Compose 구성 모두 로컬 사본과 사용량 기록을 호스트의 `data/problem-bank/objects`에 유지한다.

```powershell
docker compose up -d --build
docker compose exec web python manage.py audit_content_storage
```

기본 8080 서버의 PostgreSQL 구성에서는 로컬 Studio가 비활성화된다. 브라우저 테스트에는 위에서 빌드한 `onswim_edu-web:latest` 이미지와 아래 별도 구성을 사용한다. 최초 실행 전에 `data/problem-bank/b2-test/`에 문항 은행과 Studio DB의 SQLite 백업을 각각 `master.sqlite`, `revisions.sqlite`로 준비하고 `.env`에 `MODU_LOCAL_EDITOR_USERNAME`과 `MODU_LOCAL_EDITOR_PASSWORD`를 지정한다.

```powershell
docker compose -p onswim-b2 -f compose.yaml -f compose.b2-test.yaml up -d --no-deps --no-build web
```

http://127.0.0.1:8081/editor-konva/?studio=1 에서 초안을 저장하고 다시 열어 확인한다. 이 서버는 로컬 관리자 자동 로그인을 사용하므로 외부에 공개하지 않는다. DB는 처음 실행할 때 Docker 볼륨으로 복사되며 이후에는 볼륨의 데이터를 유지한다. 이 구성은 hybrid로 고정되어 실제 Content 버킷에 새 초안을 기록한다. 기존 인라인 문항은 자동 이관되지 않는다. 테스트를 마치면 같은 Compose 명령의 `up -d --no-deps --no-build web`을 `stop web`으로 바꿔 실행한다.

8081 에디터에서 검토 현황을 조회하려면 루트 `.env`에 `REVIEW_DATABASE_URL`을 설정하고 위 테스트 서버 실행 명령을 다시 실행한다. 검토 기록은 Supabase에서 읽기 전용으로 조회한다. Studio 초안 저장은 별도로 동작한다.

### 학생용 B2 직접 조회 확인

게시를 검증한 로컬 학생 SQLite 사본에 활성 PublishedObject가 있어야 한다. 아래 예시는 운영 학생 DB와 분리되어 있으며 테스트 서버 재생성 시 학생용 임시 DB는 초기화된다. B2 조회가 실패하면 503을 반환하므로 DB 대체 응답과 구별할 수 있다.

```powershell
$env:B2_STUDENT_DATABASE = './.tmp/problem-bank/b2full/student.sqlite'
docker compose -p onswim-student-b2 -f compose.student-b2.yaml up -d --build
```

http://127.0.0.1:8082/student/ 에서 학생 화면을 열고 `/api/v1/content/manifest/?id=1`에서 조회한 해시로 `/api/v1/content/problems/1/?hash=...`를 확인한다. 이 서버에는 운영 학생 계정과 학습 이력이 없다.

## 버킷과 키 설정

Backblaze 콘솔의 Buckets에서 두 버킷의 Private 표시와 정확한 이름을 확인한다. Endpoint에서 S3 주소와 s3. 다음의 Region을 확인한다. 주소는 호스트명 또는 https://가 붙은 형식으로 입력한다. Application Keys에서 각 버킷에만 접근하는 키를 만든다. 키 이름 대신 keyID와 발급 직후 표시되는 applicationKey를 사용한다. [공식 키 가이드](https://www.backblaze.com/docs/en/cloud-storage-application-keys)를 참조한다.

루트 .env.example의 B2 항목만 기존 .env에 합친다. 실제 값은 # 주석을 붙이지 않는다. .env 전체를 다시 복사하면 기존 설정을 잃을 수 있다. 서버용 CONTENT와 PUBLISHED 키에 해당 버킷 조회, 파일 목록·읽기·쓰기만 허용하고 삭제·버킷 관리 권한은 제외한다. B2_READER_KEY_ID와 B2_READER_APPLICATION_KEY에는 Published 전용 읽기 키를 넣는다. 버킷 정보 조회도 가능해야 한다. 미설정 시 Django가 배포 키를 읽기에 사용한다. B2_SIGNED_URL_TTL_SECONDS는 예약 설정이다.

```powershell
uv sync --extra b2 --extra dev --group dev
$py = ".\.venv\Scripts\python.exe"
& $py manage.py check
$env:STORAGE_BACKEND = "hybrid"
& $py manage.py audit_content_storage
Remove-Item Env:STORAGE_BACKEND
```

운영 DB에는 자동 적용하지 않는다. 먼저 별도 개발 DB에서 manage.py migrate --plan으로 0022_published_object를 검토하고 migrate를 적용한다. B2_STATE_DIR은 서버 전용 영구 디스크를 지정한다. 기본 위치는 data/problem-bank/objects다. 기존 Studio 워크플로와 이관 명령은 별개다.

기존 build_studio_release --require-complete로 생성한 릴리스가 검토·승인되고 동일 학생 DB에 적용된 후에만 manage.py publish_content <릴리스폴더> --expected-version <검증해둔버전>을 실행한다. 공개 문항 100개 초과에는 별도 승인 후 --approved-batch가 필요하다. 현재 원본 릴리스 빌드·적용 명령은 로컬 DB로 제한된다. 운영용 릴리스 경로는 별도 검증해야 한다.

학생 앱은 최초 전환 때만 빌드 환경에 VITE_CONTENT_GATEWAY=true를 넣는다. Django API 주소와 CORS를 확인한다. 콘텐츠 변경 시 재빌드할 필요가 없다. 모든 공개 문항이 준비되기 전에 켜면 미배포 문항은 404가 된다. 검토용 정적 앱과 교실 콘텐츠에는 적용하지 않는다.
