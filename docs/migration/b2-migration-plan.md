# 단계별 전환

1. Git 커밋, 문제은행 읽기 전용 사본, Studio DB와 공유 미디어를 백업한다. 아래 명령은 저장소 루트에서 실행한다. 기본 검사는 업로드하지 않는다.
2. inventory.json에서 파일 해시, 원본 경로, editor_id·problem_id·언어 매핑과 issues를 검토한다. 불일치 원본을 디스크나 DB로 자동 덮어쓰지 않는다. 변환 가능성은 별도 DSL 빌드와 편집자 확인이 필요하다.
3. 100개까지 Content에 복제한다. 매번 같은 DB 스냅샷과 커밋, 동일한 필터를 사용한다. 유형별 순차 선발 후 오류가 있는 항목을 제외한다. 이관 아카이브는 승인본이 아니다.
4. 계정 한도·불일치·렌더링·채점·복구·읽기 권한을 확인하고 별도 승인 후에만 batch로 넘어간다. 1,000개 이하로 offset과 limit을 지정한다. batch에는 --approved-batch가 필요하다. 첫 실행부터 전체 이관을 예약하지 않는다. 현재 368개에서는 1,000개가 전체 범위이므로 주의한다.
5. 각 배치에 별도 --output 파일을 두고 .transfer.json의 성공·실패와 다운로드 시간을 보관한다. 중단 시 같은 범위를 재실행한다. 존재하는 동일 키는 검증만 한다. 연속 여부와 관계없이 실패 세 건에서 중단한다. pilot과 batch의 접두어가 다르므로 파일럿 재복제 비용을 계획에 포함한다.

```powershell
.\.venv\Scripts\python.exe manage.py content_inventory
.\.venv\Scripts\python.exe manage.py content_inventory --transfer mock
# 다음 두 줄은 실제 파일럿을 다시 검증할 때만 사용
$env:STORAGE_BACKEND = "hybrid"
.\.venv\Scripts\python.exe manage.py content_inventory --transfer pilot --limit 100 --output .tmp/problem-bank/pilot.json
Remove-Item Env:STORAGE_BACKEND
```

대상은 로컬 master.sqlite의 현재 리비전과 연결 원본이다. 디스크 전용 보조 파일은 목록에만 포함한다. 기존 전체 이력, 별도 이미지 트리와 운영 PostgreSQL의 직접 이관은 후속 범위다. 새 리비전과 승인·배포 전환은 운영 검증 완료 후 별도로 진행한다.
