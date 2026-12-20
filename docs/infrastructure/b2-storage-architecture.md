# B2 콘텐츠 저장과 공개 정책

## 비공개 콘텐츠 저장소

기본값은 STORAGE_BACKEND=local이다. 이 상태에서는 Studio가 기존 DB JSON을 저장하고 B2를 초기화하지 않는다. hybrid와 b2에서는 Django가 Content 객체에 기록하고 읽어서 검증한 다음 DB에 키·길이·SHA-256을 저장한다. 기존 인라인 행은 어느 모드에서든 읽는다. hybrid는 객체 조회 장애 때 검증된 로컬 사본을 사용한다. b2에서는 조회 실패를 반환한다. 두 모드 모두 쓰기 실패를 성공으로 처리하지 않는다.

- problem_bank/object_storage.py의 LocalStorageAdapter, MockStorageAdapter, BackblazeB2StorageAdapter가 get, put, exists, list_objects, delete를 제공한다. 원격 삭제는 차단한다. 서명 링크는 발급하지 않는다.
- Django Content Gateway가 현재 공개 여부와 채점 버전을 매번 대조한다. 직접 서명 링크는 전송 부하가 작지만 만료 전 권한 회수와 URL 로그 관리가 어렵다. Gateway는 API 가용성과 왕복 지연에 의존한다.
- 공개 배포는 별도 관리 명령이다. 기존 Studio 릴리스의 전체 목록과 학생 DB 반영 기록을 확인하고 학생용 JSON과 manifests/{version}/root.json, 학년, 학기·단원 파일을 검증한다. DB에서 active를 한 번에 바꾼다. 앱은 DB에서 다시 권한을 확인하는 /api/v1/content/manifest/에 grade, semester, unit 또는 id를 지정한다. 개별 문제 요청은 버전과 해시를 확인한다.
- 기존 정적 검토, Cloudflare 배포와 Django 학습 경로를 유지한다. 일반 문제은행 저장, 검토 스크린샷과 의견을 일괄 전환하지 않는다. 객체 백엔드 초기 적용 대상은 Studio, 별도 이관 아카이브와 공개 배포다.

## 저장 위치와 실패 경계

|자료|경로와 정책|
|---|---|
|문항 원본|Git, 문제은행 source_files와 revisions 보존. imports/pilot/{sha}.json은 메타데이터와 원문 바이트를 묶은 복제본|
|Studio|기존 SQLite 또는 PostgreSQL의 editor_id, parent_id, 승인·검토 행 유지. problems/{editor_id의 해시}/drafts 또는 revisions 아래 내용 해시별 JSON|
|첨부|Studio 로컬 파일과 Content의 studio/assets/{sha}. 기존 로컬 첨부는 유지|
|학생|기존 Problem, ProblemPublication, StudioReleaseRecord와 추가 PublishedObject 사용. 학생 PK와 승인 리비전으로 게시 객체를 조회|
|검색·학습|기존 DB 검색, 교실 권한, 채점 및 이력 사용. B2 목록은 관리·감사 용도|

학생용 DB의 기존 본문 필드는 채점과 호환성을 위해 유지한다. editor_id 경로가 바뀌면 새 네임스페이스에 쓰며 이전 참조는 유지된다. 언어와 원본 파일 경로를 별도로 기록한다.

Django가 중단되면 원격 Studio, MCP의 Studio 도구, Gateway, 로그인·채점·의견 제출이 중단된다. 기존 정적 검토 데이터와 정적 학생 빌드는 해당 빌드가 포함한 기능만 가능하다. 오프라인 개발은 독립 SQLite 복제본, local, 기존 정적 빌드로 진행한다. 사용자별 비공개 파일을 서비스 워커나 IndexedDB에 추가하지 않았다. 공개 파일도 권한 변경을 위해 no-store로 처리한다.

## 리비전과 복원

기존 Studio 전용 make_delta/apply_delta 형식을 유지한다. 최초 전체 스냅샷, 이후 패치, 패치가 전체 이상이거나 체크포인트 간격에 도달하면 전체 JSON을 저장한다. 기존 depth 0~4 제약에 맞춰 기본 간격은 5다. 승인 때 전체를 다시 만들어 SHA-256으로 검증한다. 학생에게 패치를 보내지 않는다.

초안 expected_version과 approved_base_id를 검사하고 승인 시 expected_approved와 제출 상태 및 본인 승인 금지를 검사한다. PostgreSQL은 문항별 advisory lock, SQLite는 BEGIN IMMEDIATE를 사용한다. 원격 PUT과 확인 GET이 잠금 시간에 포함되므로 다중 편집 성능 확인 전 운영 전환을 보류한다.

새 참조는 object:v1: 뒤에 key, sha256, size를 기록한다. JSON 자체의 해시와 원격 패치 바이트 해시를 별도로 검증한다. DB 커밋이 실패한 객체는 그대로 남고 재시도 시 내용이 같은 파일은 재사용한다. 지운 초안의 과거 객체도 감사 후보로 나타날 수 있다. 승인과 배포는 독립 작업이다. 과거 공개 버전 복구 시 채점 DB도 같은 리비전으로 되돌려야 한다.

## 공개 경계

인증은 서버 환경변수만 사용한다. [B2 인증 v4](https://www.backblaze.com/apidocs/b2-authorize-account)의 단일 버킷 범위와 Private 상태를 확인하고 공식 HTTPS S3 주소만 사용한다. 인증 결과는 최대 5분 단위로 재사용한다. 키 교체·버킷 정책 변경 때 프로세스를 재시작한다. DEBUG와 SDK 디버그 로깅은 운영에서 끈다.

학생 경로는 공개·published·승인 ID와 해시·활성 배포·현재 리비전이 모두 일치할 때만 열린다. 클래스와 비공개 자료는 기존 인증 API를 쓴다. 원본 DSL, 검토용 정답 파일이나 전체 serializer를 복사하지 않는다. student_problem과 freeze_images를 사용하고 작성자명을 제외하며 금지 필드를 재귀 검사한다. 자유 텍스트·이미지 자체에 답을 써둔 경우는 사람의 검토가 필수다.

MCP는 기존 studio_stage_layout, studio_preview_draft, studio_commit_draft, studio_submit_revision, studio_compare_revision에 studio_get_revision을 추가했다. 기존 교구 레지스트리와 인증·제출 API를 통과한다. MCP에 키·버킷·승인·배포 도구를 제공하지 않는다. 임의 도형 조합으로 표를 흉내 내는 모든 경우를 자동 판정하지는 않는다.

기존 review 빌드에는 정답이 있다. 해당 파일은 학생 호스트로 배포하지 말고 기존 접근 제어를 유지한다. 기존 정적 호스트나 이미 다운로드된 사본은 Gateway에서 회수할 수 없다.
