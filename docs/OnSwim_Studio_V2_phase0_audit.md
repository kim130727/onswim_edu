# 온쉼에듀 Studio V2 — 0단계 사전 감사 및 아키텍처 설계서

- 작성일: 2026-12-15
- 기준 브랜치: `feat/studio-v2` (기준 커밋 `910504b8`)
- 상위 기획서: [OnSwim_Studio_V2_plan.md](./OnSwim_Studio_V2_plan.md)
- UI 기준: [DESIGN.md](../DESIGN.md)

---

## 1. 감사 요약 및 핵심 발견

현재 V1(`src/modu_math_web/editor_next/`)은 단순 프로토타입이 아니라 이미 다수의 운영·저작 기능을 갖춘 상태이며, 특히 최근 커밋(`aa0797b1`, `f6793e40`, `910504b8`)을 통해 **로컬 즉시 학생 미리보기**, **WebP 원본 이미지 관리 시스템**, **원본 기반 MCP 자동 제작 도구(총 39개 툴)**까지 구축되어 있다.

다만 프론트엔드 구조가 단일 파일에 과도하게 집중되어 있다:
- `src/konva_editor/EditorKonva.tsx`: **3,772줄** (문항 상태, Undo/Redo, 저장/빌드, 패널 전환, Studio 허브 상태 혼재)
- `src/konva_editor/KonvaStage.tsx`: **3,255줄** (캔버스 렌더링, 변환, 스냅, 인라인 편집, 3D/2D 위젯 오버레이 혼재)
- `src/styles.css`: **5,153줄**
- `src/api/editorApi.ts`: **1,599줄**
- `src/konva_editor/ReviewPanel.tsx`: **1,329줄**
- `src/konva_editor/converters.ts`: **1,096줄**

따라서 V2는 **기존 백엔드 API, 저장 계약, 공용 렌더러(`@modu/student-renderer`), 순수 캔버스 유틸(`editor_ux/*`)을 재사용**하면서, 프론트엔드 편집기 셸·명령 엔진·위젯 레지스트리·상태 경계를 독립 모듈로 재구성하는 것이 최적이다.

---

## 2. 경로 및 빌드/배포 확정 (모노레포 규칙 검증 결과)

[Dockerfile](../Dockerfile)의 `editor-builder` 스테이지는 `src/modu_math_web/editor_next/`만 복사하여 `npm run build`를 실행하며, [vite.config.ts](../src/modu_math_web/editor_next/vite.config.ts)는 이미 `editor`(`index.html`) + `teacher`(`teacher.html`) 멀티 엔트리 패턴으로 `static/editor_next/konva_assets/`를 출력한다.

- **확정 소스 경로**: `src/modu_math_web/editor_next/src/editor_v2/` (`teacher/`와 동일한 모노레포 규칙 준수)
- **엔트리 파일**: `src/modu_math_web/editor_next/editor-v2.html` → 출력 `editor-v2.js` / `editor-v2.css`
- **시험 URL**: `/editor-v2/` (Django `editor_next.views.editor_v2`, `templates/editor_next/editor_v2.html`)
- **장점**:
  1. `Dockerfile` 및 `wrangler.editor.jsonc` (`docker/editor-worker.mjs` 리버스 프록시) 변경 없이 운영 빌드·배포 파이프라인과 호환
  2. `node_modules` 및 `mathjax` 자산 중복 없음
  3. `npm run check:text`(인코딩 검사) 및 `tsc --noEmit` 자동 포함
  4. V1(`/editor-konva/`, `editor-konva.js`)과 완전히 독립된 엔트리로 V1 무영향 보장

---

## 3. V1 기능 매트릭스 및 범위 경계

### 3.1 1차 V2 포함 범위 (문항 편집기 코어)

| 영역 | V1 위치 | V2 대응 모듈 | 검증 기준 / 테스트 |
|---|---|---|---|
| 인증/세션 | `src/App.tsx`, `src/auth/session.ts` | `editor_v2/app/V2App.tsx` (V1 `session.ts` 공유) | 관리자/교사 세션 로드, 학생 차단 |
| 문항 탐색 | `components/ProblemList.tsx`, `StudioCatalogPanel.tsx` | `editor_v2/features/catalog/` | 검색/필터/페이지네이션/문제 전환 |
| 원본 이미지 | `StudioSourceExplorer.tsx`, `SourceImageComparePanel.tsx` | `editor_v2/features/source-image/` | 원본 조회/확대/비교/접기, WebP 보존 |
| 캔버스(`640×640`) | `KonvaStage.tsx`, `ShapeRenderer.tsx`, `editor_ux/*` | `editor_v2/canvas/` + V1 `ShapeRenderer`/`editor_ux` 공유 | 1:1 정사각형, 선택/이동/리사이즈/스냅/정렬/그룹 |
| 도형/교구 11종 | `types/editorShape.ts`, `InsertPanel.tsx`, `PropertyPanel.tsx` | `editor_v2/widgets/registry.ts` + 위젯별 정의 | 11개 `EditorShape` + 4개 `InteractiveWidgetKind` 무손실 |
| 레이어/그룹 | `editor_ux/layerOrder.ts`, `editor_ux/editorGroups.ts` | `editor_v2/features/layers/` + `core/commands` | 순서/그룹/잠금/숨김, 저장 시 에디터 메타 무누출 |
| 명령/Undo·Redo | `EditorKonva.tsx` 내 50단계 스냅샷 | `editor_v2/core/commands/` + `core/history.ts` | atomic command, Undo/Redo, 드래그 단일 커밋 |
| 학생 미리보기 | `ReactStudentPreview.tsx`, `localStudentPreview.ts` | `editor_v2/features/preview/` (`@modu/student-renderer`) | 유형 1/2/3 반응형, 채점, 학습 기록 미생성 |
| 정답/검토 | `AnswerReviewPanel.tsx`, `ReviewPanel.tsx`, `ReviewVerdictPicker.tsx` | `editor_v2/features/review/` | 정답 설정/검수, 검토 의견/스크린샷/판정 |
| 다국어/배치 | `PlacementSyncPanel.tsx`, `StudioLocalePanel.tsx`, `StudioTranslationPanel.tsx` | `editor_v2/features/i18n/` | 한국어/우크라이나어 원문 및 배치 override 보존 |
| 저장/충돌/빌드 | `api/editorApi.ts`, `api/studioApi.ts`, `StudioEditLock.tsx`, `converters.ts` | `editor_v2/adapters/` + `features/persistence/` | 레이아웃 패치/빌드, ETag·버전·EditLease 409 충돌 보호 |
| 고급 DSL/JSON | `JsonImportExport.tsx` | `editor_v2/features/advanced/` | 기본 숨김, 고급 모드 전환 시 조회/진단 |

### 3.2 1차 V2 범위 밖 (기존 V1 경로 유지, 링크 연동)

- `StudioHubWorkspace.tsx`, `StudioAdminPanels.tsx`, `StudioAssignmentsPanel.tsx`, `StudioProblemGroupsPanel.tsx`, `StudioStoragePanel.tsx`, `StudioEditorActivityPanel.tsx`, `StudioSettingsPanel.tsx`, `StudioAuditLogPanel.tsx`, `StudioReleaseHistoryPanel.tsx`
- `src/teacher/*` (`/teacher/` 교사 워크스페이스)
- 위 기능들은 `/editor-konva/?studio=1` 및 `/teacher/`에서 그대로 유지하고 V2 상단바에서 바로 이동 링크를 제공한다.

---

## 4. 정식 편집 모델(Canonical Editor Model) 및 위젯 계약

### 4.1 11개 `EditorShape` 및 미지원 `ProblemObject` 보존

- **편집 대상(`EditorShape`)**: `rect`, `circle`, `line`, `connector`, `path`, `text`, `image`, `math`, `baseTenBlock`, `interactiveWidget`(`voxel_3d`, `solid_3d`, `graph_2d`, `protractor_2d`), `table`
- **무손실 보존(`ProblemObject`)**: `converters.ts`가 변환하지 않는 `fraction_bar`, `number_line`, `group_objects` 및 알 수 없는 필드는 `baseProblemJson` 원본에서 삭제/변형 없이 보존하고 V2 레이어 목록에서 읽기 전용 배지로 표시한다.
- **저장 변환 파이프라인**: `EditorShapeDocument` → `editorDocumentToProblemJson(doc, baseProblemJson)` → `problemJsonToLayoutPatches(baseProblemJson, nextProblem)` → Django `/api/editor/` (또는 Studio `PATCH draft/`).

### 4.2 UI · MCP 명령 실행 경계

- **브라우저(UI)**: 순수 TypeScript 명령 엔진(`editor_v2/core/commands/`)이 `EditorShapeDocument`에 대해 `widget.insert`, `widget.update`, `widget.move`, `widget.resize`, `widget.remove`, `widget.reorder`, `widget.group`, `widget.ungroup`, `widget.toggleLock`, `widget.toggleVisible`을 atomic transaction으로 실행하고 Undo/Redo 스택에 기록한다.
- **MCP([packages/problem-bank-mcp/server.ts](../../packages/problem-bank-mcp/server.ts))**: 현재 이미 39개 툴(Trial Bank 20 + Studio 19)이 구축되어 있으며, Studio 모드에서 `PATCH /api/editor/studio/problems/<id>/draft/` (`patches: [{ op, target, value }]`, `parent_revision`, `expected_version`) 경로로 서버 측 검증과 낙관적 잠금을 통과한다.
- **V2 연동 방식**: V2의 `adapters/mcpCommandBridge.ts`가 V2 내부 명령(`StudioCommand`)과 서버/MCP `LayoutPatch[]` 계약 간의 결정론적 변환 및 스키마 검증을 제공하여, UI와 MCP가 동일한 패치 계약·충돌 규칙(`expected_version`, `parent_revision`, `X-Studio-Edit-Session`)을 공유하도록 통일한다.

---

## 5. 백엔드·저장소·보안·충돌 경계

- **인증**: `EditorAccessMiddleware` + `EditorTokenAuthentication` (`/editor-v2/`도 `/editor-konva/`와 동일한 관리자/교사 인증 규칙 적용).
- **편집 잠금 및 충돌 방지**:
  - `GET/PUT/DELETE /api/editor/studio/problems/<editor_id>/edit-lease/` (`X-Studio-Edit-Session`)
  - `PATCH draft/`의 `parent_revision` + `expected_version` 불일치 시 HTTP `409 Conflict` 반환 → V2는 편집 내용을 유지한 채 충돌 안내 및 리베이스/재로드 선택지를 제공한다.
- **Hybrid / B2 저장 경계**: `STORAGE_BACKEND` (`local` / `hybrid` / `b2`) 처리는 전적으로 Django 서버(`PostgresRepository`, `studio_revisions.py`, `object_storage.py`)가 담당하며 브라우저에는 어떠한 저장소 키도 노출하지 않는다.

---

## 6. 라이선스 및 기준선 측정

### 6.1 현재 의존성 라이선스 (전체 15종 검증 완료)
- **MIT**: `react`, `react-dom`, `konva`, `react-konva`, `three`, `html-to-image`, `vite`, `@vitejs/plugin-react`, `@napi-rs/canvas`, `@types/*`
- **Apache-2.0**: `mathjax`, `typescript`, `playwright`
- 외부 참고 프로젝트(React Image Editor, Khan Perseus, Polypad)의 소스는 복사하지 않고 설계 패턴(셸 레이아웃, 위젯 레지스트리, 교구 카탈로그 UX)만 자체 구현한다.

### 6.2 V1 테스트 기준선 (2026-12-15 실측, 전부 통과)
- `npm run check:text`: PASS
- `npm run typecheck`: PASS (`tsc --noEmit`)
- `npm run test:editor-ux`: PASS (13/13, `SpatialSnapIndex` 150-shape 쿼리 < 2ms)
- `npm run test:review`: PASS (10/10)
- `npm run test:anchors`: PASS (16/16)
- `npm run test:text`: PASS (4/4)

---

## 7. 단계별 구현 계획 (브랜치 `feat/studio-v2`)

1. **0단계 (현재)**: 기획서 보완 + 사전 감사·설계서 확정 + 기준선 검증 (완료)
2. **1단계**: 독립 V2 셸(`/editor-v2/`, `editor-v2.html`, Django 뷰/라우트), 4영역 스튜디오 레이아웃, 문항 탐색(페이지네이션/필터), `640×640` 읽기 전용 캔버스, 공용 `@modu/student-renderer` 반응형 미리보기(유형 1/2/3)
3. **2단계**: 순수 명령 엔진(`core/commands`), Undo/Redo 히스토리, 위젯 레지스트리(`widgets/registry.ts`), 대표 위젯(도형/텍스트/수식/분수/세로셈/표) 삽입·편집·저장·재로드 및 단위 테스트
4. **3단계**: 나머지 위젯(`baseTenBlock`, `interactiveWidget` 4종, `connector`, `image`, 시각 보조), 레이어/그룹 패널, 다국어/배치, 정답·검토 패널, 고급 DSL/JSON 진단 모드
5. **4단계**: 원본 이미지 비교 UX, EditLease·409 충돌 보호, UI↔MCP 패치 브리지 및 계약 검증 테스트
6. **5~6단계 (운영 승인 필요)**: 실사용 파일럿, Playwright 회귀 비교, 기본 URL 전환 및 V1 롤백 검증 (본 브랜치에서는 코드 준비 후 운영 승인 대기)
