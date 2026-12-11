# 로컬 Studio DB

`studio_revisions`는 기존 editor ID에 연결된 불변 Revision과 부모·승인 기준·작성자·이유·SHA-256을 기록한다. `studio_drafts`는 editor ID와 작성자마다 한 건을 저장한다. `studio_submissions`는 검토 대상을 불변 Revision 번호로 고정한다. `studio_approvals`는 검증된 스냅샷을 보존한다.

SQLite의 외래 키를 활성화하고 쓰기 트랜잭션을 직렬화한다. 별도 application ID와 스키마 버전으로 기존 SQLite 문제은행과 구분한다. 로컬 PostgreSQL의 전용 `onswim_studio` 스키마에서는 같은 저장 로직을 재사용한다. 읽기는 동일 스냅샷을 사용하고, 쓰기는 문항 ID 단위 트랜잭션 잠금을 잡는다. 여러 문항을 초기 이관할 때만 공통 쓰기 잠금을 잡는다.

Django의 Studio 배정, 번역 연결, 임시 편집 잠금, 운영 정책(`StudioSettings`: 보존 개수·스냅샷 간격·자동 저장·편집 잠금 시간·자체 승인 허용·용량 경고 기준)은 학생 문항 ID와 권한 정보를 참조한다. 학생 DB에는 적용된 승인 리비전과 SHA-256, 첨부 메타데이터를 기록한다. 이 정보로 다음 빌드에서 변경된 스냅샷만 가져올 수 있다.

SQLite에서 PostgreSQL로 이관할 때 원본을 읽기 전용으로 열고, 대상이 비어 있는지 확인한다. 테이블별 개수·해시, 외래 키, 스냅샷과 Delta 복원 결과를 검증한 뒤 커밋한다. [로컬 이관 절차](migration_plan.md)에 실행 명령이 있다.
