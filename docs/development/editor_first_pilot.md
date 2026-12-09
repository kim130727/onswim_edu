# Editor First와 SQLite 1차 작업 결과

2026년 12월 9일 로컬 검증을 기준으로 작성했다. 운영 원본은 기존 DSL·JSON 파일이다. SQLite 기준 원본 전환, 원본 파일 정리, GitHub Push, 운영 배포는 각각 계획에서 정한 승인 단계에 있다.

## 기존 구조

- Django 편집기 서비스는 Python DSL에서 Semantic·Solvable·Layout·Renderer와 SVG를 생성한다. Konva 편집기는 레이아웃 변경 명령을 전송하고, Python은 기존 슬롯 오버라이드 규칙을 적용한다. 학생 앱과 편집기의 학생 미리보기는 `packages/student-renderer`를 공유한다.
- 활성 문항은 `examples/problems`에 있고 `locales`와 `overrides`에는 언어별 원문과 배치가 있다. 여러 소문항은 DSL의 원 ID를 공유하므로 기존 편집기 경로, 파일명 기반 소문항 ID와 원본 JSON에 기록된 ID를 모두 보존했다. `examples/storage`는 기존 편집기가 열거하는 활성 카탈로그 외부의 보관 자료다.
- 학생 웹과 Cloudflare 검토 빌드는 기존 정적 데이터 계약을 사용한다. Android와 iOS 프로젝트에는 Capacitor 7이 있지만 SQLite 플러그인과 버전 교체 연동은 후속 작업이다.
- 검토는 기존 Supabase의 `review_build_items`, `review_assignments`, `review_problem_states`에서 버전별로 읽는다. 최신 빌드에서 워크플로가 `open`이고 `improve`가 있으며 `fail`이 없으면 노란색 대상이다. 확인한 빌드에는 20건이 있었다. 첨부는 `review_screenshots`의 메타데이터와 비공개 Storage 객체로 나뉜다. 이 20건의 관련 검토에는 첨부가 0건이었다. 로컬 MCP는 기존 접속 설정으로 읽기 전용 트랜잭션을 사용한다.
- 레지스트리는 실제 DSL 슬롯 13종, 테이블·십진 블록·세로셈·수 카드 등 에디터 구성 요소 및 조합 도구 7종, 공통 학생 렌더러 위젯 4종을 조회한다. DSL 속성은 데이터 클래스에서 가져오고 TypeScript 구성 요소는 실제 타입 선언과 위젯 기본값 함수를 반환한다. 생성기가 일반 슬롯을 조합하는 경우 레지스트리에 생성기가 표시되며, 그 조합은 별도 단일 슬롯으로 집계되지 않는다.

## 이관과 무결성

| 항목 | 결과 |
| --- | --- |
| 활성 후보 및 이관 | 368건, 한국어 358 / 우크라이나어 10 |
| 원본 BLOB | 3,755개, 98,241,496바이트 |
| 원본 분류 | 활성 문항에 연결 2,085개, 보관·초안·공용 자료 등 1,662개, 파싱 오류가 있는 채로 보존 8개 |
| 활성 중복 ID / 이관 충돌 | 0건 / 0건 |
| 독립 스냅샷 | `master.sqlite` 146,927,616바이트, `all-originals.zip` 61,326,095바이트 |
| 기존 산출물 감사 | DSL 재빌드 실패 3건, 기존 산출물과 재빌드 결과 차이 108건, 기존 산출물 계약 검사 실패 95건. 각 집계에는 서로 겹치는 문항이 있을 수 있다 |
| 원본 검증 | 원본, ZIP, SQLite BLOB, 복원한 파일의 바이트가 3,755개 모두 일치 |
| DB 검증 | 무결성, 외래 키, SHA-256, SQLite 온라인 백업 복원, JSONL 왕복 후 9개 테이블 동일성 확인 |
| 20,000건 합성 측정 | 삽입 0.265초, SQLite 8,830,976바이트, 검색 중앙값 9.62ms, p95 10.64ms. 작은 합성 payload를 쓴 로컬 결과 |

Python 표준 `sqlite3`를 사용해 기존 Django 서비스와 Windows 런타임 안에서 쓰기를 처리한다. 키는 기존 편집기 경로이며, 일치 조건은 `expected_revision`과 SHA-256이다. 문제 본문과 이력은 한 트랜잭션에서 반영된다. 정착 전까지 기존 DSL·JSON을 기준으로 이관하고 이관된 초기 revision은 재실행해도 덮어쓰지 않는다. 시험 수정은 계산 소스의 원문과 원본 해시를 보존한 채 새 렌더링 revision으로 저장된다.

로컬 관리 DB는 `data/problem-bank/master.sqlite`에 있다. `reports/full-audited.json`에는 원본 경로·해시·분류와 검사 상세가 있다. 일관된 SQLite 스냅샷은 `backups/master-audited-backup.sqlite`, 독립 원본 ZIP은 `backups/all-originals.zip`이다. `backups/master-audited.jsonl`과 SHA-256 sidecar는 비공개 논리 내보내기다. 검증용 복원 트리는 `restore-sources` 명령으로 새 경로에 다시 생성할 수 있다. JSONL은 UTF-8이며 원본 바이트는 Base64, 날짜는 UTC 문자열, revision JSON은 UTF-8에서 키를 정렬해 직렬화한다. 앞으로 PostgreSQL로 옮길 때 ID·외래 키·해시를 동일하게 확인하고 원문 BLOB은 `bytea`로 보존한다. 현재 구현된 저장 엔진은 SQLite다.

## 첫 검토 문항과 10건 시험

| 항목 | 결과 |
| --- | --- |
| 문항 | `P3_1_01_00040_15621` |
| 검토 요지 | 글자 가독성 개선 |
| 수정 | 안내 글자 18 → 22, 첫째 줄 수식 일부 15 → 16 또는 17, 둘째 줄 16 → 20. 둘째 줄 접두부의 x 좌표는 52 → 44로 조정 |
| 수학 | 265 + 432 = 697. 기존 정답 순서 60, 2, 90, 7, 697을 유지. 모바일 Chromium에서 수정 전후 다섯 답칸에 입력해 정답 처리 확인 |
| 렌더링 | 기존 SVG와 공통 학생 미리보기로 전후 렌더링. 뷰포트 390, 768, 1440px에서 캡처. 390px 화면의 첫째 줄은 기존 캔버스 가로 탐색을 사용 |
| 반영 | `pilot.sqlite` revision 2. 기존 revision을 가진 다른 MCP 클라이언트 저장은 충돌 오류. 별도 `editor-smoke.sqlite`에서 실제 Konva 저장도 확인 |
| 재검수 자료 | `data/problem-bank/reports/`의 `pilot-result.json`, `original.png`, `before.png`, `after.png`, `student-before-*.png`, `student-after-*.png` |

10건의 검토 기록을 읽고 모두 렌더링했다. 이 중 6건은 기존 계약 검사를 통과했고 4건은 Semantic↔Layout 참조가 맞지 않았다. 원본 이미지는 5건에서 확인했다. 실제 수정·저장은 첫 문항에 적용했다. 나머지 문항에는 원본 이미지 확보, 참조 오류 정리, 답칸 입력 설정 및 기존 배포본에서 정오답 재현이 남아 있다. 자세한 결과는 비공개 `representative-review.json`에 있다. MCP 입력 설정, 모바일 수식 가로 이동, 계약 오류에 대한 기능 요청 3건은 별도 `representative.sqlite`에 기록했다.

## 앱과 회귀 시험

- Konva 편집기 타입 검사·빌드, 학생 앱 빌드, 정적 학생·검토 모드 빌드와 학생/검토 Vitest 27건을 통과했다.
- 실제 학생 웹 빌드에서 1개 문항의 호환 JSON 시험 데이터를 읽어 목록에서 문항을 열었다. 로컬 검토 빌드는 브라우저용 Supabase 연결 설정을 요구했다. 운영 검토 URL에 대한 비인증 요청은 HTTP 403을 반환했다. 실서비스 검토자 세션과 Capacitor 직접 SQLite 로딩은 검증 범위에 남아 있다.
- 실제 검토 빌드에 최종 승인된 문항이 0건이어서 공개 후보 스냅샷에는 0건이 포함됐다. 배포 도구의 입력은 버전 해시를 대조한 기존 정적 빌드 payload다. 관리 DB의 승인 revision 매핑은 후속 작업이다. 별도 시험 데이터로 JSON 및 SQLite를 확인했고, 변조된 파일을 설치했을 때 이전 정상 버전을 유지하는 테스트가 통과했다. 기존 앱의 배포 계약은 현재 호환 JSON이다. 클라이언트 채점에 쓰이는 `_answer`는 클라이언트에서 읽을 수 있다.
- 신규 문제은행 테스트 5건과 기존 학생 미리보기 테스트 3건을 통과했다. 전체 Python에서는 480건 통과, 12건 실패, 4건 건너뜀을 확인했다. 동일 조건에서 기존 HEAD의 학생 미리보기 코드를 적용한 대조 실행에서도 같은 12개 테스트가 실패했다. 기존 에디터 브라우저 스크립트 하나는 오래된 버튼 이름에서 멈췄으며, 실데이터 편집·저장·학생 채점은 별도의 Chromium 흐름으로 확인했다.

## 로컬 실행

Docker Desktop과 로컬 웹 이미지가 준비된 경우 `powershell -File scripts/start_problem_bank_docker.ps1`로 시험 편집기를 실행한다. 컨테이너는 `127.0.0.1:8765`에서 접속할 수 있다. 시험 DB 복사본은 `data/problem-bank/docker-trial/pilot.sqlite`에 있으며, 원본 문항 폴더는 읽기 전용으로 연결한다. Docker 검증에서 첫 문항의 revision 2를 열고 모바일 미리보기의 다섯 답칸을 채점했다. 종료 명령은 `docker stop onswim-sqlite-editor-8765`다.

시작할 때 `data/problem-bank/master.sqlite`에서 시험 DB에 빠진 문항을 가져온다. 기존 시험 문항의 수정 이력은 그대로 보존한다.

검토 기록과 검토 관리를 함께 보려면 시작 명령에 `-WithReviews`를 추가한다. 기존 Docker Compose DB의 에디터 계정 권한과 `.env`의 검토 저장소 설정을 사용한다. 교사 또는 관리자 권한이 있는 문항의 기록을 볼 수 있고, 검토 관리에는 관리자 권한이 필요하다. 시험 컨테이너의 검토 저장소 접근은 읽기 전용이다.

저장소 루트에서 실행한다. Python 가상환경과 기존 에디터 npm 의존성이 필요하다.

```powershell
npm --prefix src/modu_math_web/editor_next run build
Push-Location packages/problem-bank-mcp
npm ci
npm run build
Pop-Location
powershell -File scripts/start_problem_bank.ps1
```

서비스가 뜨면 브라우저에서 `http://127.0.0.1:8765/editor-konva/?problemBank=trial`을 연다. 브라우저 시험 모드는 기존 슬롯의 크기·위치·글자 크기와 텍스트 공백을 지원한다. 검토 기록은 MCP 또는 검토 연결을 설정한 Docker 시험 편집기에서 읽을 수 있다. 일반 에디터는 기존 주소로 실행한다. 기본 시험 DB는 `data/problem-bank/pilot.sqlite`이고, `-Database`로 다른 로컬 시험 DB를 지정할 수 있다.

Codex 로컬 MCP에 등록할 때는 체크아웃의 절대 경로를 사용한다. 서비스와 MCP는 `data/problem-bank/runtime/mcp-token.txt`를 읽는다. 문제은행 폴더는 Git과 Docker 이미지 빌드에서 제외된다.

```powershell
codex mcp add onswim-problem-bank -- node C:/projects/onswim_edu/packages/problem-bank-mcp/dist/server.js
```

- 교구 및 문항 조회 `list_components`, `get_component_schema`, `get_component_examples`, `search_problems`, `get_problem`, `get_problem_dsl`, `get_problem_revisions`
- 검토 및 이미지 조회 `list_review_issues`, `get_review_issue`, `get_review_screenshot`, `get_original_image`
- 시험 편집 `open_document`, `update_component`, `move_component`, `resize_component`, `render_preview`, `validate_problem`, `preview_changes`, `save_problem`, `request_feature`

`preview_changes`가 반환하는 receipt와 변경 사유를 `save_problem`에 전달한다. 교구 생성·삭제·그룹화, 정답·인터랙션 편집, 임의 DSL 실행, 승인과 배포는 시험 MCP 도구 범위 밖이다.

## 로컬 데이터 명령

```powershell
$py = '.venv/Scripts/python.exe'
& $py -X utf8 -m modu_math_web.problem_bank migrate --dry-run --report data/problem-bank/new-dry-run.json
& $py -X utf8 -m modu_math_web.problem_bank migrate --audit-builds --report data/problem-bank/new-migration.json
& $py -X utf8 -m modu_math_web.problem_bank verify
& $py -X utf8 -m modu_math_web.problem_bank backup data/problem-bank/new-backup.sqlite
& $py -X utf8 -m modu_math_web.problem_bank restore-sources data/problem-bank/new-restored
& $py -X utf8 -m modu_math_web.problem_bank export-jsonl data/problem-bank/new-master.jsonl
& $py -X utf8 -m modu_math_web.problem_bank --db data/problem-bank/new-roundtrip.sqlite import-jsonl data/problem-bank/new-master.jsonl
& $py -X utf8 -m modu_math_web.problem_bank student-snapshot data/problem-bank/new-student
& $py -X utf8 -m modu_math_web.problem_bank install-student-snapshot data/problem-bank/new-student data/problem-bank/student-cache
```

이관 전 원본 ZIP을 만들 때는 새 출력 경로와 `--source-backup`을 지정한다. 기존 revision으로 돌아가는 작업은 `restore-revision`에 대상, 현재 revision, 현재 해시, 사유를 전달한다. 출력 경로는 새 위치를 사용한다. 실제 백업은 검증 완료 후 별도 보관 위치에 복사해 보존할 수 있다. 학생 스냅샷에 실제 문항을 싣는 경우 `--approved-versions`의 각 행에 `problem_key`, `language`, `version`, `build_id`를 넣는다. 도구는 기존 검토 저장소의 해당 승인과 정적 payload 해시를 대조한다.

다음 검증에서는 기존 산출물과 재빌드 차이 108건 및 계약 실패 95건의 원인을 분류하고, 답칸 크기와 키보드 동작을 시험 편집 범위에 추가한다. 이어 학생·검토 실환경에서 승인본 호환 JSON과 네이티브 읽기 경로를 검증한다. 첫 문항 revision 2는 사용자 재검수 대상으로 남아 있다.
