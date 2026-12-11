# 로컬 Studio DB

`studio_revisions`는 기존 editor ID에 연결된 불변 Revision과 부모·승인 기준·작성자·이유·SHA-256을 기록한다. `studio_drafts`는 editor ID와 작성자마다 한 건을 저장한다. `studio_submissions`는 검토 대상을 불변 Revision 번호로 고정한다. `studio_approvals`는 검증된 스냅샷을 보존한다.

SQLite의 외래 키를 활성화하고 쓰기 트랜잭션을 직렬화한다. 별도 application ID와 스키마 버전으로 기존 SQLite 문제은행과 구분한다. PostgreSQL에는 기존 문제 식별자와 무결성 제약을 유지하고, 편집자별 초안과 승인 헤드 잠금이 동시 쓰기에서도 같은 동작을 하는지 검증한 뒤 옮긴다.
