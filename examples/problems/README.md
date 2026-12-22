# 오프라인 웹에디터 저장·편집 폴더 및 문제 PNG·우크라이나어 정리 구조

오프라인 웹에디터와 `onswim_offline` MCP가 **문제 원본 PNG(단일 원본) + DSL/JSON 편집 초안 + 우크라이나어 번역·배치 보정**을 충돌 없이 함께 관리하기 위한 표준 구조입니다.

```text
examples/problems/
├── ko/                                 # 문제 원본 PNG (단일 원본, 보존 전용, 학년/단원별)
│   └── TS_01.초등학교 3학년_01.객관식/1학기_01단원_.../<문항ID>.png
├── drafts/
│   └── offline/                        # 오프라인 웹에디터 저장·편집 작업 폴더
│       ├── workspace_index.json        # 작업 중인 문항의 PNG·DSL·JSON·우크라이나어 상태 요약
│       └── <문항ID>/<16자리해시>/       # 문항 ID당 최신 1개 버전만 유지
│           ├── input.png               # 원본 문제 PNG 사본 (에디터 원본 비교 패널 즉시 표시)
│           ├── problem.dsl.py          # 문항 DSL 소스
│           ├── problem.editor_overrides.json
│           ├── problem.layout.json
│           ├── problem.renderer.json
│           ├── problem.semantic.json
│           ├── problem.solvable.v1.2.json
│           └── author.json
└── .modu-cache/
    └── source-index.sqlite3            # ko/ 원본 PNG 인덱스 (scripts/build_source_index.py)

locales/
└── uk/<문항ID>.json                     # 우크라이나어 번역 문자열 (한국어 DSL과 동일 문항 ID로 연결)

overrides/
├── ko/<문항ID>.layout.json              # 한국어 배치 보정
└── uk/<문항ID>.layout.json              # 우크라이나어 배치 보정 (.review.json 포함)
```

## 작업 폴더 정리 명령

오프라인 초안 폴더에 원본 문제 PNG(`input.png`)를 나란히 배치하고, 각 문항의 DSL·JSON·우크라이나어 번역/배치 연결 상태를 한눈에 정리하려면 저장소 루트에서 실행합니다.

```powershell
# 미리보기 (변경 없이 상태만 점검)
.\.venv\Scripts\python.exe scripts/organize_offline_drafts.py

# 적용 (각 오프라인 초안 폴더에 원본 문제 input.png 배치 + workspace_index.json 갱신)
.\.venv\Scripts\python.exe scripts/organize_offline_drafts.py --apply
```

## 원칙

1. **원본 문제 PNG 보존**: `examples/problems/ko/`의 원본 PNG는 수정·삭제하지 않습니다. 한국어·우크라이나어가 같은 문제 PNG 원본을 공유합니다.
2. **문항당 최신 초안 1본 유지**: `examples/problems/drafts/offline/<문항ID>/` 아래에는 최신 16자리 해시 폴더 하나만 유지합니다.
3. **우크라이나어 분리 관리**: 번역문은 `locales/uk/<문항ID>.json`, 우크라이나어 전용 배치 보정은 `overrides/uk/<문항ID>.layout.json`에 두어 한국어 DSL·원본 PNG와 충돌하지 않게 관리합니다.
