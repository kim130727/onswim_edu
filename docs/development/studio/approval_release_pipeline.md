# 승인과 Release

로컬 승인은 제출된 특정 Revision만 읽고, 이전 승인 기준과 현재 헤드가 일치하는지 검사한 뒤 검증된 산출물을 스냅샷으로 남긴다. 승인 전에는 `get_approved`가 계속 기존 승인본을 반환한다. 손상된 Delta는 승인을 차단한다.

## 승인 릴리스 시험

`build_studio_release`는 한 SQLite 읽기 트랜잭션에서 승인 번호와 SHA-256을 고정한다. 이미 공개되어 있고 에디터 원본 경로와 정확히 연결된 Django 문항만 선택한다. 실제 사용앱이 쓰는 학생 레코드의 ID와 공개 설정을 유지하며, 같은 내용으로 기존 Cloudflare 검토앱 형식의 `static-data`를 만든다. 외부에는 검토앱 형식의 산출물만 배포할 수 있다. 상위 `manifest.json`은 승인 리비전과 파일 해시를 기록하는 배포 검증 자료다.

분리해 둔 로컬 Django SQLite에서 마이그레이션과 학생 문항 경로 등록을 마친 뒤 아래 명령으로 산출물을 확인한다. `--editor-id`를 여러 번 지정하면 선택한 문항만 포함된다.

```powershell
$env:DATABASE_URL = 'sqlite:///data/studio/student-pilot.sqlite3'
python manage.py build_studio_release --studio-db data/studio/revisions.sqlite3 --output .tmp/studio/review-001 --build-id studio-review-001
```

기본 실행은 DB를 되돌리고 산출물만 남긴다. `--apply-to-local-db`를 추가하면 파일 검증 후 로컬 학생 DB에도 승인된 내용을 반영한다. 검증이 실패하면 학생 DB 갱신을 되돌린다. `--from-release .tmp/studio/review-001`과 새 빌드 ID를 사용하면 기존 파일 해시 및 승인 기록을 재확인한 뒤 승인됐던 리비전을 복원한다.

## 운영 연결 전 확인 사항

현행 운영 워크플로의 공개 필터는 Django의 `published/public`이며 원본의 최신 수정과 개별 Studio 승인을 연결하지 않는다. 로컬 명령은 PostgreSQL 운영 DB를 거부한다. 운영 전환에는 승인 데이터의 PostgreSQL 이관과 실제 배포 파이프라인에서의 승인 검증이 필요하다. 미승인 검토 후보 릴리스는 공개 학생 릴리스와 분리해야 한다. 선택한 일부 문제로 만든 시험 산출물을 운영의 전체 정적 데이터 대신 사용할 수 없다.
