# Windows 설정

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
