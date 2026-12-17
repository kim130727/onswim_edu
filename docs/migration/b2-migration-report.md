# 파일럿 실측 · 2026-12-13

문제은행 368개 중 semantic ID 차이 21개, 원본 검증 오류 1개, 디스크와 같은 경로의 바이트 차이 10개를 분리했다. 최종 적격 336개다. 초기 dry run에서는 디스크 차이를 파일 단위로만 표시해 346개였다. 제외 조건을 보강한 뒤 같은 100개가 선택되는지 확인했다. 파일 목록은 기존 migration.inventory의 예제, 번역, 재정의, 템플릿 등 98개다. 88개는 읽기 검사 통과, 10개는 DB와 상이하다. 원본·현재 산출물의 해시 중복 68건을 뺀 크기는 60,566,756바이트다. 별도 PNG, 이전 버전, Base64 포장과 향후 배포본은 제외했다.

|검사|결과|
|---|---|
|실제 키 인증과 버킷|버킷별 단일 범위, 양쪽 모두 allPrivate|
|파일럿|서로 다른 problem_type 100개. image 요소 포함 9개, geometry 유형 12개, chart 유형 3개|
|Content|100개 업로드와 GET 대조 성공. 스캔 포함 139.66초, 17,142,372바이트|
|GET 100회|중앙값 179.225ms, p95 270.33ms. 동일 지역 보장 없음|
|재검증|원격 아카이브 100개 재조회. 원본 바이트와 산출물 해시 100개 일치|
|격리된 편집 실험|임시 SQLite와 Mock에 제목 수정, 제출, 테스트 승인, 이전 버전 복원 100개 성공|
|서버 미리보기|preview_from_artifacts와 학생용 prompt, renderer_data, input_schema, choices, layout_data 100개 일치|
|Published|0바이트. 실제 학생 배포와 운영 승인 없음|

파일럿은 실제 교사 편집·운영 승인이나 100개 브라우저 렌더링을 의미하지 않는다. 결과 상세 목록은 이 PC의 .tmp/problem-bank/pilot.transfer.json에 있고 Git에서 제외했다. 아카이브에는 민감한 정답과 원본이 있어 Content 전용으로 보존한다.

### 원격 재검증

다음 테스트는 지정한 보고서의 Content 객체를 다시 다운로드한다. 배포와 운영 DB 접근은 필요 없다. 별도 PowerShell 세션에서 실행한다.

```powershell
$env:DATABASE_URL = "sqlite:///:memory:"
$env:B2_LIVE_READ_TEST = "1"
$env:B2_PILOT_REPORT = ".tmp/problem-bank/pilot.transfer.json"
.\.venv\Scripts\python.exe -m pytest tests/problem_bank/test_object_storage.py
```
