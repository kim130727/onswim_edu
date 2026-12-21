# MCP 문항 자동 작성 · 검토 · 배포 프로세스 (End-to-End)

> **범위** — 인증된 Studio의 작성과 배포 절차를 설명한다. MCP 작성 호출은 학생에게 배포하지 않는다. 승인과 공개는 [릴리스 절차](../applications/studio/approval_release_pipeline.md)를 따르며 [오프라인 작업](harness.md)은 별도 경로다.

원본 문제 이미지를 Backblaze B2와 Studio DB에 등록한 뒤, MCP(`@onswim/problem-bank-mcp`)가 표준 작성 API와 렌더링 자가 수정 루프를 거쳐 **웹에디터 → 검토앱(Before/After 렌더링 DB 축적) → 교육앱(B2 Published)**까지 연결하는 표준 프로세스입니다.

---

## 오프라인 신규 문항 이관

**Implemented** — [오프라인 MCP](harness.md)로 만든 한국어 문항을 온라인 문제은행에 처음 등록하는 경로다. 등록 뒤에는 온라인 에디터에서 수정한다. 오프라인 파일을 다시 가져와도 온라인 리비전이나 교정본은 갱신되지 않는다.

1. 로컬 에디터에서 수정사항을 저장하고 원본 PNG와 화면을 대조한다. 독립 풀이로 구한 답을 사용해 `validate_offline_problem`으로 재검사한다. 기존 로컬 DB가 준비돼 있으면 `scripts/run_local_editor_offline.ps1 -SkipMigrate`로 실행할 수 있다.
2. **문제 탐색 → 문항 파일 → 초안 내보내기**에서 최대 20개씩 확인한다. 저장된 DSL과 배치 보정을 임시 사본에서 다시 컴파일한다. 검사에 통과한 문항 중 이관할 것만 선택해 JSON 파일로 저장한다. 원본 이미지와 정답이 들어 있으므로 공유 범위를 제한한다.
3. 온라인 문제은행 에디터에 관리자로 로그인한 뒤 **문제 탐색 → 문항 파일 → 오프라인 초안 등록**에서 파일을 선택한다. 서버가 문항별로 재검사한다. 검사 시점에는 원본과 문항을 저장하지 않는다.
4. **신규 등록 가능** 항목을 확인하고 **신규 N개 등록**을 누른다. 등록 전 검사 결과는 같은 관리자와 파일 내용에 대해 1시간 동안 유효하다. 등록 시 연결·선점·중복 상태를 다시 확인한다. 새 문항은 미검토 상태로 원본에 연결한다. 검토 제출·승인·학생 배포는 별도다.
5. **온라인 문항 열기**로 최신본을 확인한다. 등록 중 끊기면 같은 파일을 다시 검사한다. 이미 등록한 한국어 문항 ID는 경로가 달라도 건너뛴다. 원본이 다른 문항에 연결됐거나 선점·배정이 충돌하면 담당자가 온라인 상태를 먼저 확인한다. 문제은행 저장과 원본 연결은 서로 다른 저장소를 사용하므로 장애 후에는 연결도 확인한다.

이관 형식 `onswim.offline.v1`은 원본 PNG와 [기존 문항 산출물](../contracts/README.md)을 묶는다. 서버는 업로드된 Python을 실행하지 않고 검증한 배치와 의미·풀이 데이터로 DSL을 생성한다. 외부 배치 참조, 별도 이미지 슬롯, 기본 변환과 다른 렌더링은 자동 이관에서 제외한다. 파일은 최대 64MB이며 서버의 개별 요청 제한도 적용된다.

### 우크라이나어 번역 함께 등록

- 내보내기 전에 [오프라인 번역 명령](../applications/single_source_localization.md#로컬-google-번역과-교정)으로 번역을 준비한다. 내보내기는 `.tmp/uk-review/locales/uk`를 먼저, 저장소의 `locales/uk`를 다음으로 조회한다. 번역이 있으면 문항의 선택 필드 `uk`에 기존 번역 JSON을 포함한다. 없으면 한국어만 등록한다.
- 한글 원문과 키, 숫자와 기호, 번역 누락을 검사한다. 교정본이 현재 한국어와 맞지 않으면 해당 문항을 중단한다. 우크라이나어 배치 보정 파일은 전송하지 않는다. 한국어 배치와 정답을 유지하고 서버에서 번역된 렌더링을 생성한다.
- 한국어만 먼저 등록했으면 한국어 경로·산출물·DSL이 일치할 때 **우크라이나어만 추가**한다. 기존 번역은 덮어쓰지 않는다. 등록 후 **우크라이나어 열기**에서 [교정을 진행한다](../applications/studio/uk_pilot.md).

## 1. 전체 흐름도

```mermaid
flowchart TD
    S1["1. 원본 이미지 등록<br/>B2 Content + StudioSourceProblem"] --> S2["2. 작업 선점 및 유사 사례 조회<br/>studio_claim_source_task<br/>studio_export_ai_dataset / studio_list_render_diff_pairs"]
    S2 --> S3["3. 표준 작성 API로 초안 생성<br/>studio_create_problem_from_source<br/>studio_author_problem (JSON ProblemAuthorSpec)"]
    S3 --> S4{"4. 자동 채점 & 미리보기 검증<br/>auto_score / deductions / studio_preview_draft"}
    S4 -->|"결함 발견 (최대 2~3회)"| S3
    S4 -->|"기준 통과"| S5["5. 리비전 커밋 및 검토 제출<br/>studio_commit_draft -> studio_submit_revision"]
    S5 --> S6["6. 웹에디터 확인 & 검토앱 검증<br/>Before/After review_render_snapshots 자동 축적"]
    S6 -->|"수정 필요 (fail/improve)"| S2
    S6 -->|"최종 승인 (approved)"| S7["7. 릴리스 반영<br/>B2 Published + 교육앱/학생앱 배포"]
    S7 -->|"승인 골든 셋 + Render Diff DB 환류"| S2
```

---

## 2. 단계별 표준 프로세스

### Stage 1. 원본 이미지 등록 (B2 + Studio DB)
- **경로**: 웹 업로드 `POST /api/editor/studio/sources/import/` 또는 CLI `python manage.py import_source_images`
- **저장 위치**:
  - 원본 WebP + 썸네일: **Backblaze B2 (`B2_CONTENT_BUCKET`)**
  - 메타데이터(학년·학기·단원·해시·상태 `unwritten`): **Django/Studio DB (`StudioSourceProblem`)**

### Stage 2. 작업 선점 및 모범/수정 사례 조회 (RAG / Few-shot)
1. `studio_list_unwritten_problems`: 미작성(`unwritten`) 문항 조회
2. `studio_claim_source_task`: 동시 편집 방지를 위한 작업 임대(lease) 선점
3. `studio_get_source_image`: Vision AI 분석용 원본 WebP 이미지 다운로드
4. **참고 DB 조회**:
   - `studio_export_ai_dataset(only_linked=true, status="done", include_render_pairs=true)`: 동일 학년·유형의 **승인된 골든 셋** 조회
   - `studio_list_render_diff_pairs(layout_type="mobile", same_layout_only=true)`: 과거 검토앱에서 축적된 **Before → After 실측 렌더링 수정 사례** 조회

### Stage 3. 표준 작성 API 호출 (`studio_author_revision` / `studio_author_problem`)
1. **원클릭 웹에디터 새 리비전 자동 업데이트 (권장)**: `studio_author_revision` (`POST /api/editor/studio/author-revision/`)
   - `source_id` 또는 `editor_id`와 선언형 JSON 스펙(`ProblemAuthorSpec`)을 한 번에 전달하면, 서버가 컴파일·계약 검증·B2/DB 새 리비전 저장(`rev 1`, `rev 2`, ...)·원본 연결·자동 채점(`draft_score`, `needs_visual_check`)까지 단일 호출로 처리합니다.
   - **2가지 안전 가드**:
     1. **승인 문항 보호**: 이미 최종 승인(`done` / `published` / Studio 사람 `approved`)된 문항은 자동 덮어쓰기를 차단(`409 Conflict`)하고, `unwritten` / `draft`(`unreviewed`) / `needs_fix` 상태인 문항만 새 리비전으로 업데이트합니다.
     2. **동시 편집 충돌 방지**: `StudioSourceProblem` 작업 선점(`claim`) + `StudioEditLease` + `expected_revision`/`expected_digest` 낙관적 잠금을 적용하며, 기존 리비전(`rev 1`)을 지우지 않고 새 리비전으로 쌓습니다. **실제 학생용 교육앱(`B2_PUBLISHED_BUCKET`)에는 최종 승인 전까지 노출되지 않습니다.**
2. **고수준 수학 교구 프리셋 슬롯 (`compile_author_spec`)**:
   - 기본 슬롯(`text_box`, `text`, `rect`, `polygon`, `line`, `circle`, `choice`, `blank`) 외에 아래 프리셋을 1줄 JSON으로 선언하면 표준 DSL 슬롯으로 자동 전개됩니다.
     - `fraction`: `{"kind": "fraction", "num": "1", "den": "7", "x": 200, "y": 260}`
     - `mixed_fraction`: `{"kind": "mixed_fraction", "whole": "2", "num": "1", "den": "7", "x": 200, "y": 260}`
     - `choice_card`: 둥근 카드 + 번호 라벨 + 중앙 텍스트/분수/대분수 자동 정렬
     - `pattern_block`: 표준 모양 조각(`hexagon`, `trapezoid`, `rhombus`, `thin_rhombus`, `square`, `triangle`) + 회전·자동 라벨 배치(좁은 도형 `triangle`/`thin_rhombus`는 하단 외부 자동 배치)
     - `number_line`: 수직선 축 + 등분 눈금 + 주요 눈금·라벨
   - 입체도형은 에디터의 입체도형 교구를 먼저 확인합니다. 회전·조작이 필요한 문제는 교구를 사용합니다. 정적인 그림에서 투영 방향이나 숨은 모서리 표현 때문에 기본 도형으로 구성해야 한다면 사유를 밝히고 사용자 동의를 받습니다.
   - 기본 도형으로 구성한 경우 `studio_stage_layout`에서 입체도형 하나마다 `op: "group"`을 적용합니다. `target`은 `editor.square_pyramid`처럼 고유하게 지정하고 `value.member_ids`에 해당 면과 모서리만 넣습니다. 문항 기호와 지문은 별도로 둡니다.
   - 저장 후 다시 열어 한 번 클릭으로 도형 전체가 선택되고 더블클릭으로 각 구성 요소를 편집할 수 있는지 확인합니다. 이동·확대·축소·복사는 검증용 사본에서 확인합니다.
3. **교육앱 자동 캔버스 최적화 (Stage 1 & Stage 2)**:
   - **중복 OX/객관식 라디오 제거 (`render_choices_on_canvas: false` 기본값)**: `answer.choices`가 있거나 `ox_choice`/`multiple_choice` 유형이면 정답만들기·채점 계약은 유지하되 캔버스에 중복 라디오 버튼을 그리지 않습니다.
   - **자동 꽉 채우기 & 한 화면 무스크롤 원칙 (`auto_fit: true` 기본값)**:
     - 앱에서 좌우·상하로 밀어서 전체보기(스크롤/패닝)를 하지 않도록 기본 캔버스 상한을 **`900 × 760` 이하**로 강제하며, 모든 요소가 캔버스 규격 안쪽(`padding 24px`)에 꽉 차도록 자동 확대(최대 `1.65x`)합니다.
     - 도형(`pattern_block` 기본 크기 `64px` — 기존 대비 ~1.5배, 5개 이상이면 자동으로 2행 그리드 배치)과 글자(최소 `24px`, 라벨·지문 `28px`, 분수·카드 `32px`)가 교육앱 모바일/태블릿에서도 시원하게 보이도록 기본값을 상향했습니다.
   - **교육앱 레이아웃 프리셋 (`layout_preset`)**:
     - `pattern_block_showcase`: 상단 라운드 모양 조각 카드 + 하단 대형 목표 도형 카드 자동 배치
     - `choice_grid_2x2`: 분수·대분수·텍스트 2×2 대형 카드 그리드 + 선택적 수직선
     - `diagram_stack`: 다단 라운드 카드 수직 스택 자동 배치
4. **조건부 시각 검증 (`needs_visual_check`)**:
   - `auto_score == 100`이고 `overlap_count == 0`이며 복잡한 다각형/경로(`polygon`/`path`)가 없는 단순 유형은 `needs_visual_check: false`를 반환하여 불필요한 렌더링 이미지 재확인을 생략할 수 있습니다.
4. *(기존 분리 호출 방식)* `studio_create_problem_from_source` → `studio_author_problem` (`POST /api/editor/studio/problems/<editor_id>/author/`)도 그대로 지원합니다.

### Stage 4. 렌더링 기반 자가 수정 루프 (Self-Correction)
- `studio_author_problem` 응답에 포함된 `draft_score` (`auto_score`, `deductions`)와 `studio_preview_draft` 결과를 확인합니다.
- 겹침·여백 부족·라벨 쏠림·답안 누락 등 감점 항목이 있으면:
  - 미세 배치 조정: `studio_stage_layout`
  - 구조/도형/선택지 수정: `studio_author_problem` 재호출
- **최대 2~3회 반복**하여 기준 점수를 충족한 뒤 다음 단계로 넘어갑니다.

### Stage 5. 리비전 커밋 · 검토 제출 · Before/After 렌더링 DB 축적
1. `studio_commit_draft`: 검증된 초안을 불변 Studio 리비전으로 커밋 (`actor_type="mcp"` 또는 `"ai"`)
2. `studio_submit_revision`: 사람 검토 대기열에 제출
3. **웹에디터 & 검토앱(`apps/mobile`, `VITE_TEST_REVIEW_MODE=true`) 검증**:
   - 검토자가 실제 기기(PC/태블릿/모바일)에서 문항을 확인합니다.
   - 검토 제출(`before` / `after`) 및 스크린샷 캡처(`manual`) 시 `@modu/student-renderer`의 `captureProblemRenderSnapshot`이 실측 좌표·겹침·넘침·정제된 도형 SVG를 `public.review_render_snapshots`에 자동 저장합니다.
   - 수정 전 검토(`original_review_id`)와 수정 후 확인이 완료되면 `public.review_render_diff_pairs` 뷰에 **Before/After 학습 쌍**이 자동으로 생성됩니다.

### Stage 6. 최종 승인 및 B2 Published · 교육앱 반영
- **승인 가드**: MCP는 최종 승인 권한을 갖지 않으며, 관리자/검토자의 승인(`approved`)을 거쳐야 합니다.
- 승인된 리비전은 릴리스 빌드(`build_studio_release` → `apply_studio_release` → `publish_content`) 또는 `publish-problem-bank.yml`을 통해 **B2 Published(`B2_PUBLISHED_BUCKET`) + 학생 DB + 교육앱/검토앱**에 반영됩니다.
- 승인 완료된 문항과 `review_render_diff_pairs`는 즉시 Stage 2의 참고 DB로 환류되어, 제작이 누적될수록 초안 품질이 향상되는 데이터 플라이휠을 형성합니다.

---

## 3. 품질 및 운영 안전 원칙

- **없는 아이콘·교구는 임의 크롭/억지 작성 금지 → 사람에게 요청 후 반영**:
  - 저작권 안전성과 앱 전체의 시각적 일관성(벡터 품질·그림체·색감 통일)을 위해, 에디터 기본 도형/수학 교구/내장 아이콘에 없는 일러스트나 교구가 필요하면 원본 이미지에서 임의로 크롭하거나 도형으로 억지 구현하지 않습니다.
  - **단일 문항 작업 시**: 필요한 교구/아이콘 명칭, 용도, 파라미터를 정리해 사람에게 즉시 요청하고 대기합니다.
  - **배치 작업 시**: 해당 문항은 `feature_request`에 기록하고 보류(skip)한 뒤 나머지 문항을 계속 진행하며, 작업 종료 시 요청 목록을 일괄 보고합니다. 교구/아이콘이 추가되면 보류 문항을 이어서 완성합니다.
- **학습 데이터 오염 방지**: Stage 2 참고 검색 시 `approved` 또는 높은 `human_score`를 받은 문항을 우선 사용합니다.
- **유형별 골든 셋 우선 구축**: 다각형/모양조각, 분수 모델, 수직선, 표, 그래프, 세로셈 등 핵심 시각 유형당 3~5개의 검증된 골든 샘플을 우선 확보합니다.
- **저장소·보안 가드**:
  - `review_render_snapshots`는 64KB 상한, Base64 이미지(`data:image/`) 차단, `<script>`/`foreignObject` 제거, 해시 기반 중복 제거를 강제합니다.
  - `studio_author_problem`은 선언형 JSON 스펙만 허용하며 서버 내 임의 코드 실행을 허용하지 않습니다.
