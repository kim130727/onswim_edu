# 한국어 원본 기반 우크라이나어 현지화

지원 언어는 한국어(`ko`)와 우크라이나어(`uk`)입니다. 한국어 DSL을 유일한 문제
구조 원본으로 사용하고, 번역과 화면 배치는 서로 다른 파일에 저장합니다.

## 저장 구조

```text
examples/problems/ko/
└── <problem>.dsl.py                 # 한국어 문제 원본

locales/uk/
└── <problem>.json                   # 한국어 → 우크라이나어 문장

overrides/
├── ko/<problem>.layout.json         # 한국어 배치 보정
└── uk/<problem>.layout.json         # 우크라이나어 배치 보정

apps/mobile/generated/examples/problems/
├── ko/                              # 재생성 가능한 앱 콘텐츠
└── uk/
```

정답 검토 상태가 필요한 문제만 `overrides/uk/<problem>.review.json`을 사용합니다.
빌드 캐시와 이전 생성 이력은 `.modu-cache/`에 저장되며 저작 원본이 아닙니다.

## 번역 파일

번역자가 다루는 파일은 `locales/uk`뿐입니다.

```json
{
  "version": 1,
  "problem_id": "S3_elem_3_008540",
  "source_language": "ko",
  "target_language": "uk",
  "strings": {
    "template.title": {
      "source": "알맞은 식을 고르세요.",
      "translation": "Виберіть правильний вираз."
    }
  }
}
```

`source`가 바뀌면 에디터가 번역 검토 대상으로 표시합니다. 번역 파일에는 좌표,
폰트 크기, 생성된 SVG, 전체 문제 복사본을 넣지 않습니다.

## 로컬 Google 번역과 교정

저장소 루트에서 실행합니다. 로컬 문제은행 `data/problem-bank/master.sqlite`의 한국어 DSL을 읽기 전용으로 조회합니다. 승인 여부를 판별하지 않으므로 확정본만 처리하려면 `--id`로 지정합니다. 신뢰할 수 있는 DSL만 사용합니다.

```powershell
# 다음 대상만 확인합니다. 네트워크 요청은 없습니다.
.venv\Scripts\python.exe -m tools.translate_uk

# 저장한 MCP 오프라인 초안 중 다음 10문항을 검사하고 번역합니다.
.venv\Scripts\python.exe -m tools.translate_uk --offline --google --limit 10

# 다음 3문항을 자동 번역하고 교정 화면을 엽니다.
.venv\Scripts\python.exe -m tools.translate_uk --google --limit 3 --serve

# 한 문항을 지정하거나 실패한 문항을 다시 시도합니다.
.venv\Scripts\python.exe -m tools.translate_uk --google --id S3_초등_4_008503

# 기존 시범 번역을 가져오거나 이미 만든 초안만 다시 봅니다.
.venv\Scripts\python.exe -m tools.translate_uk --pilot
.venv\Scripts\python.exe -m tools.translate_uk --serve
```

[로컬 교정 목록](http://127.0.0.1:8097/uk-review/)에서 학생 앱 미리보기와 에디터를 엽니다. 로컬 Django DB와 에디터·학생 앱 빌드가 필요합니다. 서버 실행 중에는 다른 터미널에서 번역한 뒤 목록을 새로고침합니다. 서버는 Ctrl+C로 종료합니다. `--files`를 추가하면 문제은행 대신 `examples/problems/ko`를 사용합니다.

- `--google`은 미번역 한국어 문장을 외부 Google 번역 서비스에 전송합니다. 개인정보나 외부 전송이 허용되지 않은 문항에는 사용하지 않습니다. API 키나 결제 설정을 사용하지 않는 비공식 경로이므로 호출 제한이나 중단이 발생할 수 있습니다. 네트워크 오류가 나면 배치를 중단합니다.
- `.tmp/uk-review/` 안에 한국어 원본 사본, `locales/uk/` 번역과 `overrides/` 배치 보정을 둡니다. 이 폴더 전체가 교정 대기 상태입니다. 정리 전에 교정 내용을 백업합니다. 기존 번역과 같은 ID의 초안은 자동 선택에서 제외하며 직접 지정해도 기존 번역을 덮어쓰지 않습니다. 원본 사본이 달라지면 수동 대조가 필요합니다.
- 숫자·수식·기호의 변경이나 순서 차이, 정답 대응 변경 등으로 실패하면 `.tmp/uk-review/failed/`에 사유를 기록합니다. 실패 건은 자동 배치에서 제외합니다. 우크라이나어의 자연스러운 어순 때문에 숫자 순서가 달라져도 검사에 걸릴 수 있습니다.
- 원문과 번역, 단위, 줄바꿈, 선택 기호, 독립 풀이와 채점을 사람이 대조합니다. 풀이 데이터가 없으면 화면만 검토합니다. 앱 자체 안내와 선택 기호는 문장 번역 대상에서 제외될 수 있습니다.
- `--offline`은 오프라인 에디터의 저장본과 배치 보정을 검사한 뒤 이관용 한국어 DSL 사본으로 번역합니다. `--id`로 한 문항을 지정할 수 있습니다. [초안 내보내기](../orchestration/studio.md#오프라인-신규-문항-이관)에서 번역 포함 여부를 확인합니다. 내보내기 자체는 Google에 요청을 보내지 않습니다.
- 로컬 미리보기는 실제 학생 앱의 미리보기 경로를 사용합니다. 온라인 Studio의 교정본은 읽거나 갱신하지 않습니다. [Studio 교정 절차](studio/uk_pilot.md)와 학생 배포는 별도입니다.

## 작업 흐름

1. `examples/problems/ko/<problem>.dsl.py`에서 한국어 문제를 편집합니다.
2. 번역 대상 문장을 갱신합니다.

   ```powershell
   .venv\Scripts\python.exe tools/extract_dsl_localization.py `
     --dsl examples/problems/ko/<problem>.dsl.py `
     --locale uk
   ```

3. `locales/uk/<problem>.json`의 `translation` 값만 번역합니다.
4. 웹에디터 우크라이나어 화면에서 위치를 조정하면
   `overrides/uk/<problem>.layout.json`에 저장됩니다.
5. 모바일 콘텐츠를 내보냅니다.

   ```powershell
   .venv\Scripts\python.exe tools/export_problem_content.py
   ```

앱은 실행 중에 번역하지 않습니다. 한국어 DSL, locale, layout override를 합쳐서
생성한 `generated/examples/problems/{ko,uk}` 콘텐츠를 언어 선택에 맞춰 읽습니다.

## 저장 원칙

- 문제 구조와 계산 논리는 한국어 DSL에 한 번만 저장합니다.
- 우크라이나어 locale에는 원문과 번역문만 저장합니다.
- 언어별 좌표와 글자 크기는 layout override에 저장합니다.
- locale에서 만든 번역을 별도의 `delta`에 중복 저장하지 않습니다.
- 생성 파일과 캐시는 삭제 후 다시 만들 수 있어야 합니다.
- `*.i18n.json`은 사용하지 않습니다.

## 이전 형식 마이그레이션

과거 `*.i18n.json` 자료를 가져올 때만 다음 도구를 사용합니다.

```powershell
.venv\Scripts\python.exe tools/split_i18n_storage.py examples/problems
```

결과를 검증한 뒤 기존 문서까지 제거하려면 `--delete`를 추가합니다.
