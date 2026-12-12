# 우크라이나어 번역 초안 운영

한국어 DSL을 공유하는 초등 3학년 10문항이 대상이다. 한국어 원본 경로에서 학년·학기·단원 번호를 읽는다. 우크라이나어 단원명은 표시용이다. 우크라이나 현지 교육과정과의 대응 관계는 별도 검토가 필요하다.

## 저장과 검토

- 한국어 DSL과 기존 레이아웃 보정은 문제은행에 있다. 빌드할 때는 신뢰할 수 있는 로컬 master.sqlite의 DSL을 실행하고, Supabase의 원본 파일 해시와 대조한다.
- 기본 번역과 기존 기호·정답 표기 대응은 locales/uk에 둔다. 편집할 수 있는 문구는 Supabase 문제은행 DB의 onswim_studio.locale_drafts에 문항별 JSONB로 저장한다. 저장할 때마다 새 버전이 생긴다.
- Hosted Studio 관리자 화면에서 우크라이나어 문항을 선택한 뒤 검토 패널의 **번역 열기**를 누른다. 원문과 번역을 비교하고 **번역 초안 저장**을 누른다. 저장 전에 패널을 닫으면 입력한 내용이 사라진다.
- 저장해도 기존 에디터 캔버스와 학생용 승인본은 바뀌지 않는다. 빌드는 아래 명령으로 따로 실행한다. 생성물은 검토용이며 학생 배포 패키지가 아니다.

## 빌드

저장소 루트에서 실행한다. seed와 fetch는 PROBLEM_BANK_DATABASE_URL을 사용한다.

```powershell
$env:DATABASE_URL = "sqlite:///:memory:"
.venv/Scripts/python.exe -m tools.studio_uk_catalog --mode local
.venv/Scripts/python.exe -m tools.studio_uk_catalog --mode seed
.venv/Scripts/python.exe -m tools.studio_uk_catalog --mode fetch
```

local은 로컬 번역만 시험한다. seed는 비공개 초안 테이블을 만들고 누락된 문항이나 새 키를 추가한다. 기존 번역을 보존한다. fetch는 최신 초안을 읽고 .tmp/uk-preview에 문항별 JSON을 생성한다. 각 파일의 locale에는 합쳐진 번역이, artifacts에는 빌드 결과가 있다.

원본 해시, 문제은행 리비전 또는 한국어 승인본이 달라지면 충돌로 처리한다. 이 경우 새 원본과 번역을 대조해 기준본을 갱신해야 한다. 자동 덮어쓰기나 자동 승인은 하지 않는다. 공개 전에는 문장과 줄바꿈, 선택지 순서, 실제 정답 채점을 검토한다.
