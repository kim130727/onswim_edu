# 비공개 콘텐츠 저장소

기본값은 STORAGE_BACKEND=local이다. 이 상태에서는 Studio가 기존 DB JSON을 저장하고 B2를 초기화하지 않는다. hybrid와 b2에서는 Django가 Content 객체에 기록하고 읽어서 검증한 다음 DB에 키·길이·SHA-256을 저장한다. 기존 인라인 행은 어느 모드에서든 읽는다. hybrid는 객체 조회 장애 때 검증된 로컬 사본을 사용한다. b2에서는 조회 실패를 반환한다. 두 모드 모두 쓰기 실패를 성공으로 처리하지 않는다.

- problem_bank/object_storage.py의 LocalStorageAdapter, MockStorageAdapter, BackblazeB2StorageAdapter가 get, put, exists, list_objects, delete를 제공한다. 원격 삭제는 차단한다. 서명 링크는 발급하지 않는다.
- Django Content Gateway가 현재 공개 여부와 채점 버전을 매번 대조한다. 직접 서명 링크는 전송 부하가 작지만 만료 전 권한 회수와 URL 로그 관리가 어렵다. Gateway는 API 가용성과 왕복 지연에 의존한다.
- 공개 배포는 별도 관리 명령이다. 기존 Studio 릴리스의 전체 목록과 학생 DB 반영 기록을 확인하고 학생용 JSON과 manifests/{version}/root.json, 학년, 학기·단원 파일을 검증한다. DB에서 active를 한 번에 바꾼다. 앱은 DB에서 다시 권한을 확인하는 /api/v1/content/manifest/에 grade, semester, unit 또는 id를 지정한다. 개별 문제 요청은 버전과 해시를 확인한다.
- 기존 정적 검토, Cloudflare 배포와 Django 학습 경로를 유지한다. 일반 문제은행 저장, 검토 스크린샷과 의견을 일괄 전환하지 않는다. 객체 백엔드 초기 적용 대상은 Studio, 별도 이관 아카이브와 공개 배포다.
