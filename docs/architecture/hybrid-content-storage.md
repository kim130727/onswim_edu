# 저장 위치와 실패 경계

|자료|경로와 정책|
|---|---|
|문항 원본|Git, 문제은행 source_files와 revisions 보존. imports/pilot/{sha}.json은 메타데이터와 원문 바이트를 묶은 복제본|
|Studio|기존 SQLite 또는 PostgreSQL의 editor_id, parent_id, 승인·검토 행 유지. problems/{editor_id의 해시}/drafts 또는 revisions 아래 내용 해시별 JSON|
|첨부|Studio 로컬 파일과 Content의 studio/assets/{sha}. 기존 로컬 첨부는 유지|
|학생|기존 Problem, ProblemPublication, StudioReleaseRecord와 추가 PublishedObject 사용. 학생 PK와 승인 리비전으로 게시 객체를 조회|
|검색·학습|기존 DB 검색, 교실 권한, 채점 및 이력 사용. B2 목록은 관리·감사 용도|

학생용 DB의 기존 본문 필드는 채점과 호환성을 위해 유지한다. editor_id 경로가 바뀌면 새 네임스페이스에 쓰며 이전 참조는 유지된다. 언어와 원본 파일 경로를 별도로 기록한다.

Django가 중단되면 원격 Studio, MCP의 Studio 도구, Gateway, 로그인·채점·의견 제출이 중단된다. 기존 정적 검토 데이터와 정적 학생 빌드는 해당 빌드가 포함한 기능만 가능하다. 오프라인 개발은 독립 SQLite 복제본, local, 기존 정적 빌드로 진행한다. 사용자별 비공개 파일을 서비스 워커나 IndexedDB에 추가하지 않았다. 공개 파일도 권한 변경을 위해 no-store로 처리한다.
