# 승인과 Release

로컬 승인은 제출된 특정 Revision만 읽고, 이전 승인 기준과 현재 헤드가 일치하는지 검사한 뒤 검증된 산출물을 스냅샷으로 남긴다. 승인 전에는 `get_approved`가 계속 기존 승인본을 반환한다. 손상된 Delta는 승인을 차단한다.

## 승인 릴리스 시험

`build_studio_release`는 SQLite 또는 로컬 PostgreSQL Studio에서 승인 번호와 SHA-256을 고정한다. 실제 사용앱이 쓰는 학생 레코드의 ID와 공개 설정을 유지하고, 모두에게 공개할 문항만 기존 Cloudflare 검토앱 형식의 `static-data`에 포함한다. 승인된 클래스 전용 문항은 Django DB에만 반영한다. 상위 `manifest.json`은 생성 시각, 앱 데이터 계약, 과목과 언어, 승인 리비전, 공개 첨부파일과 각 파일의 해시를 기록하는 내부 배포 검증 자료다. 기존 형식의 매니페스트도 롤백 입력으로 읽을 수 있다.

분리해 둔 로컬 Django SQLite에서 마이그레이션과 학생 문항 경로 등록을 마친 뒤 아래 명령으로 산출물을 확인한다. `--editor-id`를 여러 번 지정하면 선택한 문항만 포함된다.

```powershell
$env:DATABASE_URL = 'sqlite:///data/studio/student-pilot.sqlite3'
python manage.py build_studio_release --studio-db data/studio/revisions.sqlite3 --output .tmp/studio/review-001 --build-id studio-review-001 --require-complete
```

기본 실행은 DB를 되돌리고 산출물만 남긴다. `--apply-to-local-db`를 추가하면 파일 검증 후 로컬 학생 DB에도 승인된 내용을 반영한다. `--cache-dir .tmp/studio/review-cache`를 함께 지정하면 이전 빌드의 공개 문항 JSON을 재사용한다. 같은 리비전과 해시가 이미 반영된 문항은 승인 스냅샷을 다시 읽거나 학생 행을 갱신하지 않는다. `--studio-postgres`는 `--studio-db` 대신 사용하며 `MODU_STUDIO_POSTGRES_URL`에 지정한 루프백 DB를 읽는다.

`--require-complete`는 공개 및 클래스 공개 문항을 빠짐없이 포함하도록 강제한다. 공개 대상이 아닌 승인본은 빌드에서 제외하며, 승인본이 없는 공개 문항이 있으면 DB 반영과 검토앱 파일 생성을 시작하기 전에 중단한다. 일부 문항만 시험할 때는 이 옵션을 빼고 `--editor-id`를 지정한다.

검증이 실패하면 학생 DB 갱신을 되돌린다. `--from-release .tmp/studio/review-001`과 새 빌드 ID로 기존 파일 해시 및 승인 기록을 재확인한 뒤 이전 승인본을 복원한다. 롤백도 현재 공개 범위를 지킨다.

## 별도 학생 DB와 검토앱으로 전달

학생 DB와 동일한 승인 기준본을 복제한 시험 DB에서 `--require-complete --package-student-changes`를 지정해 빌드한다. 명령이 출력한 릴리스 버전을 작업 기록에 남긴다. 새 승인본을 반영해야 하는 문항의 스냅샷만 비공개 `student-changes` 폴더에 담는다. 클래스 전용 문항의 파일과 내부 `manifest.json`을 비공개 경로로 전달한다. 검토앱의 정적 루트에는 `static-data` 폴더만 복사한다.

```powershell
python manage.py apply_studio_release .tmp/studio/review-001 --expected-version $releaseVersion
python manage.py apply_studio_release .tmp/studio/review-001 --expected-version $releaseVersion --apply-to-local-db
python manage.py studio_release_readiness --check --release .tmp/studio/review-001
```

첫 명령은 쓰기 없이 학생 기준본과 파일의 일치를 확인한다. 적용 명령은 대상 전체의 문항 ID, 공개 범위, 승인 번호와 해시를 비교하고 일치하는 변경만 한 트랜잭션에서 반영한다. 같은 묶음을 재시도해도 이미 반영된 문항은 다시 쓰지 않는다. 롤백 묶음은 최신 적용 상태의 복제본에서 `--from-release`로 새로 생성한다.

## 두 웹앱의 배포 파일 준비

한 번 실습용 모바일 앱 의존성을 설치한 뒤 승인 릴리스의 버전을 지정해 배포 파일을 준비한다.

```powershell
python manage.py prepare_studio_web_release .tmp/studio/review-001 --expected-version $releaseVersion --output .tmp/studio/web-001 --student-api-base-url 'http://127.0.0.1:8000'
```

이 명령은 기존 모바일 앱 소스의 두 모드를 빌드한다. `web-001/student`에는 학생앱과 `student-public`을, `web-001/review`에는 검토앱과 `static-data`를 넣는다. 다른 대상의 파일이나 비공개 `student-changes`가 섞이면 실패한다. 파일 해시를 재검증한 뒤 준비된 두 디렉터리를 함께 저장한다. 결과 루트의 `release.json`은 두 배포 디렉터리와 승인 버전을 연결하는 운영 기록이다. 학생앱에는 `student` 디렉터리를, 검토앱에는 함께 생성된 `wrangler.review.jsonc`와 Worker 파일을 사용한다.

학생앱의 API 기본 주소는 `same-origin`이다. 다른 호스트에 Django가 있으면 `--student-api-base-url`로 지정한다. 검토앱 인증을 동작시키려면 `VITE_REVIEW_SUPABASE_URL`과 `VITE_REVIEW_SUPABASE_PUBLISHABLE_KEY`를 검토 환경의 공개 설정으로 제공한다. 로컬에서 두 값 없이도 파일을 검증할 수 있으며, 해당 검토앱은 로그인 설정이 필요하다는 메시지를 표시한다.

검토앱 Worker는 정적 파일보다 먼저 요청을 처리한다. 정답이 들어 있는 문항 상세는 현재 로그인한 활성 검토자의 배정 또는 전체 검토 권한을 기존 Supabase 검토 DB에서 확인한 뒤 제공한다. 검토앱은 상세 요청에 세션 토큰과 승인 빌드·문항 버전을 전달한다. 권한 확인의 응답은 허용 여부 한 값이며, 문항 본문은 Cloudflare 파일에서 읽는다. 성공과 실패 응답에 모두 `private, no-store`를 적용한다. 공개 검토 매니페스트는 기존 빌드 등록 명령에서 계속 읽을 수 있다. [Cloudflare 정적 파일 바인딩](https://developers.cloudflare.com/workers/static-assets/binding/) · [Supabase 인증과 RLS](https://supabase.com/docs/guides/database/secure-data)

검토앱을 배포할 때는 검토 DB에 `supabase/migrations/202612110001_review_detail_access.sql`을 먼저 반영한다. `python manage.py check_review_detail_access`가 함수와 실행 권한을 확인하며, 기존 GitHub 작업도 이 검사를 통과한 뒤 검토 Worker를 배포한다. 배포 뒤 빌드 등록을 마치고 비로그인 직접 요청과 배정 범위 밖 요청이 차단되는지 확인한다. 등록 전에는 새 빌드의 보호된 문항을 열 수 없다. 검토 폴더만 일반 정적 호스팅에 올리면 권한 검사가 실행되지 않는다.

검토앱 등록에 `register_review_build <build-id> --studio-release <release-dir> --expected-version <version>`을 사용하면 공개 URL의 검토 매니페스트를 승인 빌드에서 확인한 해시와 비교한다. 일치하는 경우에만 검토 DB에 빌드를 등록한다. 두 앱의 반영은 각 서비스에서 확인해야 한다.

## 실제 사용앱의 공개 문항 파일

전체 승인 릴리스는 `student-public` 폴더를 생성한다. `prepare_studio_web_release`가 생성하는 학생앱에는 이 폴더와 공개 상세 우선 조회 옵션이 포함된다. 정답과 검토 식별자, 클래스 전용 문항은 이 폴더에 들어가지 않는다. 공개 목록, 로그인, 학습 기록, 클래스 전용 문항, 채점은 계속 Django API를 사용한다.

앱은 정적 파일을 사용할 수 없으면 기존 API로 연결한다. 승인 번호와 해시로 만든 문항 버전은 정적 파일과 Django에서 동일하다. 제출 시 서버의 승인 버전이 달라지면 앱은 최신 문항을 API에서 다시 열 수 있게 한다. 이 옵션을 켠 공개 연습의 자동 버전 확인은 한 시간마다 실행한다.

공개 범위를 철회하거나 되돌릴 때는 학생 DB와 정적 호스팅 양쪽에 새 릴리스를 반영하고 이전 공개 파일을 제거한다. 이미 다운로드된 공개 파일은 회수할 수 없다. 운영에서 이 옵션을 켜기 전 삭제와 캐시 갱신, 실제 학생 API와의 버전 일치를 확인한다.

## 운영 연결 전 확인 사항

- Django DB를 백업하고 승인 리비전·해시의 전체 기준본을 시험 환경에 투영한다. `manage.py studio_release_readiness --check --release .tmp/studio/review-001`로 기준본과 학생 DB의 ID, 원본 경로, 공개 범위, 승인 리비전과 해시가 모두 일치하는지 확인한다. 이 검사는 학생 문항 본문을 읽거나 DB를 변경하지 않는다.
- `MODU_STUDIO_APPROVED_RELEASE_ONLY=true`는 승인 기록이 있는 문제만 학생에게 제공하고 기존 동기화 실행을 막는다. GitHub에서 기존 자동 배포를 끌 때는 `STUDIO_APPROVED_RELEASE_ONLY=true` 저장소 변수를 사용한다. 이 단계는 운영 적용 승인을 받은 뒤 수행한다.
- 미승인 후보는 권한이 있는 Studio 검토자가 공통 학생 미리보기에서 본다. 승인 릴리스의 일부 문항만 선택해 만든 시험 산출물을 운영 전체 정적 데이터로 교체하지 않는다.
- 현재 학생 묶음 빌드와 적용 명령은 루프백 데이터베이스에서 실행한다. 운영 배포는 사용자의 별도 승인 뒤 실제 검토 페이지와 학생 API에서 확인한다.
