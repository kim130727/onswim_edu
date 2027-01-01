# B2 설정과 운영

저장 대상과 공개 조건은 [B2 저장 정책](../architecture/database.md#b2)을 따른다. 이 문서는 설정과 장애 대응을 다룬다.

## Windows 설정

### Docker Compose로 테스트하기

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

#### 학생용 B2 직접 조회 확인

게시를 검증한 로컬 학생 SQLite 사본에 활성 PublishedObject가 있어야 한다. 아래 예시는 운영 학생 DB와 분리되어 있으며 테스트 서버 재생성 시 학생용 임시 DB는 초기화된다. B2 조회가 실패하면 503을 반환하므로 DB 대체 응답과 구별할 수 있다.

```powershell
$env:B2_STUDENT_DATABASE = './.tmp/problem-bank/b2full/student.sqlite'
docker compose -p onswim-student-b2 -f compose.student-b2.yaml up -d --build
```

http://127.0.0.1:8082/student/ 에서 학생 화면을 열고 `/api/v1/content/manifest/?id=1`에서 조회한 해시로 `/api/v1/content/problems/1/?hash=...`를 확인한다. 이 서버에는 운영 학생 계정과 학습 이력이 없다.

### 버킷과 키 설정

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

## 무료 범위와 알림

[Backblaze 가격표](https://www.backblaze.com/cloud-storage/pricing) 기준 첫 10GB는 계정 합계다. 평균 월 저장량 3배까지 무료 반출이고 일반 경로의 초과 반출은 GB당 USD 0.01이다. 무료 범위 안의 월 저장료 예상은 USD 0이다. 파일럿 저장량은 약 0.0171GB(0.1714%)다. 같은 평균으로 2만 개 아카이브는 약 3.43GB다. 별도 이미지와 리비전 수가 늘면 선형 추정이 맞지 않는다. Django를 거친 전송은 Cloudflare 파트너 무료 전송으로 계산하지 않는다. 첫 달 평균 저장량은 업로드 직후 용량보다 낮을 수 있다.

두 버킷의 [S3 객체 버전 목록](https://www.backblaze.com/apidocs/s3-list-object-versions)을 최대 5분 간격으로 집계한다. 동일 B2_STATE_DIR의 SQLite 잠금으로 쓰기를 직렬화하고 확인한 증가량을 추가한다. 8GB부터 경고하며 9GB를 넘길 요청을 거절한다. 다른 계정 내 버킷, 동시 외부 업로드, 집계 지연, 미완성 멀티파트, 여러 서버의 독립 원장은 반영되지 않을 수 있다. 한 서버에서만 기록하고 다중 서버 전환 전 공용 예약 원장이 필요하다. 업로드 직후 읽기 검증도 반출에 포함해 예산을 잡는다.

[Caps & Alerts](https://help.backblaze.com/hc/en-us/articles/217931138-How-to-use-B2-data-caps-alerts)에서 저장량과 일일 다운로드 등 계정의 가용 상한·알림을 확인한다. 콘솔 과금 상태와 카드 필요 여부는 확인하지 않았다. 결제 설정과 유료 기능을 변경하지 않았다.

[Cloudflare Pages 무료 제한](https://developers.cloudflare.com/pages/platform/limits/)은 사이트당 20,000파일이다. 현재 저장소의 워크플로는 Workers 경로도 사용한다. [Private B2와 Cloudflare Workers 연동](https://help.backblaze.com/hc/en-us/articles/360010017893-Delivering-Private-Backblaze-B2-Content-Through-Cloudflare-CDN)은 별도 대안이다. [Workers 요청 한도](https://developers.cloudflare.com/workers/platform/limits/)와 인증·캐싱 정책을 확인한 후 검토한다. 이 작업에서 Worker를 배포하지 않았다.

## 백업과 장애 복구

1. Studio 쓰기를 멈추고 기존 DB 백업, Studio 첨부 루트, B2_STATE_DIR/CONTENT, 공개 릴리스 목록과 해시를 같은 시점에 보관한다. Git만으로는 원격 참조를 복구할 수 없다. 백업에는 정답이 있어 공개 폴더를 사용하지 않는다.
2. hybrid에서 manage.py audit_content_storage --studio-db <복제본경로>로 참조와 목록을 비교한다. 로컬 PostgreSQL은 --studio-postgres를 쓴다. --verify-bytes는 전체 참조를 다운로드하므로 비용과 범위를 먼저 확인한다. Studio 리비전·초안·승인 및 Published 문제 객체가 대상이다. 자산, 인덱스, imports는 별도로 확인한다.
3. 누락·손상은 신뢰할 수 있는 백업과 원본 SHA-256으로 확인한다. 미참조 후보에는 다른 DB가 참조하는 객체도 있을 수 있다. 삭제는 자동으로 수행하지 않는다. 배포 실패 후 같은 버전으로 재시도하고 verified 비교가 실패하면 기존 파일을 덮어쓰지 않는다.
4. 학생 배포를 되돌릴 때 기존 build_studio_release --from-release로 이전 승인본을 새 build ID로 생성한다. 채점 DB와 이전 공개 권한을 대조하고 적용한 뒤 해당 빌드를 publish_content로 활성화한다. DB 적용과 객체 발행 사이에는 버전 불일치로 요청이 차단될 수 있어 별도 환경에서 전환을 검증한다.
5. B2 비활성화는 서버 STORAGE_BACKEND=local로 재시작한다. 이미 활성화된 배포는 Gateway가 로컬 객체 또는 같은 해시의 공개 승인 DB 데이터로 제공한다. 기존 API로 완전히 돌아갈 때는 VITE_CONTENT_GATEWAY 미설정 학생 빌드를 사용한다. 로컬 미러가 없는 서버에서 전환하기 전에 미러를 복원한다. 운영 DB를 과거 백업으로 통째로 교체하면 최신 학습 이력을 잃을 수 있어 피한다.
