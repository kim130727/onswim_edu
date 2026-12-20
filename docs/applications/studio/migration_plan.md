# 이관 계획

로컬에서는 새 SQLite 파일 또는 루프백 PostgreSQL의 전용 Studio 스키마를 사용한다. 기존 원문과 운영 DB는 그대로 둔다. 아래 명령은 별도 승인된 원본이 있는 로컬 시험용이다.

```powershell
python manage.py setup_studio_store --studio-db .tmp/studio/revisions.sqlite
python manage.py backup_studio_store --studio-db .tmp/studio/revisions.sqlite --output .tmp/studio/revisions-backup.sqlite
python manage.py setup_studio_store --studio-postgres
python manage.py transfer_studio_store --from-sqlite .tmp/studio/revisions.sqlite
python manage.py transfer_studio_store --from-sqlite .tmp/studio/revisions.sqlite --apply
```

PostgreSQL은 `MODU_STUDIO_POSTGRES_URL`에 빈 로컬 DB를 지정한다. 기본 이관은 쓰기 없이 개수와 해시를 확인한다. 실제 로컬 이관은 대상 내용이 있는 경우 중단하고, 승인본·제출·반려·초안과 시간 정보를 비교한다.

운영 반영 전 기존 DB와 원본의 독립 백업을 확보하고 복원한다. 승인 기록과 실제 확인된 콘텐츠 해시를 대조하며 기존 검토 상태 문자열만으로 승인 여부를 추론하지 않는다. 운영 DB 전환·GitHub Push·배포는 각각 승인 후 실행한다.
