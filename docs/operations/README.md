# 개발 검증과 운영

## 변경 범위별 점검

저장소 루트에서 [모노레포 스크립트](../../scripts/modu_monorepo.ps1)의 `-Task`에 다음 값을 사용한다.

| 변경 범위 | 작업 | 확인 항목 |
| --- | --- | --- |
| Python 엔진과 Django | `python-test` | 계약, 정답, 저장과 재열기 회귀 |
| 학생·검토 모드 | `student-typecheck`, `student-test` | 타입과 학생 앱 테스트 |
| 에디터 | `editor-build` | 에디터 빌드와 공통 렌더러 참조 |
| 공통 렌더러 | 학생 및 에디터 작업 모두 | 양쪽 화면에서 같은 문항을 직접 대조 |
| 문서 | 상대 링크, 제목 앵커, 경로와 `git diff --check` | 이동 전 경로를 사용하는 스크립트와 자동화도 검색 |

[개발 규칙](../../AGENTS.md)에 따라 테스트는 로컬 저장소와 격리된 DB를 사용한다. 운영 DB·B2·R2에 테스트 데이터를 기록하지 않는다.

## 리팩터링 0단계 기준선

2026-12-20, 커밋 `45b64cbe`의 Windows 환경에서 측정했다. 아래 결과는 기존 실패를 구분하기 위한 기록이다. 운영 배포 또는 리팩터링을 승인하는 기준으로 기존 실패를 무시하지 않는다.

### 측정 결과

| 범위 | 기존 테스트 결과 | 확인한 내용 |
| --- | --- | --- |
| Python 3.12.12 · Django 4.2.30 · SQLite | 623개 중 609 통과, 6 실패, 8 건너뜀 | DSL·레이아웃·학습 API·저장과 재열기·Studio·오프라인 작성 |
| 임시 PostgreSQL 18 | 7 통과 | 앞에서 건너뛴 동시성·Studio 6개와 중복 실행한 보호 검사 1개. 별도 루프백 인스턴스에서 실행 후 종료 |
| 학생·검토 모드 | 타입 검사 통과, Vitest 45 통과·1 실패 | 검토 상태 집계의 모의 응답 불일치. 실제 기기 및 운영 인증 미검증 |
| 학생 화면 | Chrome 43 통과 | 기존 Storybook 반응형·입력 검사. 320, 390, 768, 1024, 1440px 포함 |
| 에디터 | 타입·빌드·인코딩 통과, Node 55 통과·6 실패 | 브라우저 및 실시간 갱신 스크립트는 이 수치에서 제외 |
| MCP·검토 Worker | 각각 2개·7개 통과 | 임시 문항과 모의 요청 사용 |

### 시작 전에 확인할 실패

1. **정적 내보내기와 반복 릴리스** — [내보내기 코드](../../src/modu_math_web/learning/management/commands/export_static_app_data.py)의 캐시 적중 경로에서 `problem`을 할당하지 않고 승인 리비전을 읽는다. 첫 항목이면 예외가 발생하고, 앞에서 새로 렌더링한 문항이 있으면 그 문항의 리비전을 재사용할 위험이 있다. [캐시 검사](../../tests/backend/test_build_reliability.py)와 [반복 릴리스 검사](../../tests/problem_bank/test_studio_revisions.py)가 같은 지점에서 실패했다. 캐시 적중·미적중을 섞어 문항별 리비전 일치까지 확인해야 한다.
2. **검토 API와 검토 화면** — [백엔드 테스트](../../tests/backend/test_editor_review_bank_source.py)의 순차 모의 응답이 검토자 조회에서 소진됐다. [화면 테스트](../../apps/mobile/src/test/testReviewWorkspace.test.tsx)는 페이지 조회 체인 없이 배열을 반환해 집계가 미확인 상태로 표시됐다. 임시 사본에서 모의 응답에 정렬과 범위 조회를 추가하자 해당 화면 검사가 통과했다. 실제 계정 권한과 저장 흐름은 별도 검증이 필요하다.
3. **Studio 업그레이드** — [기존 테스트](../../tests/backend/test_studio_api.py)가 v3의 점수 테이블을 남긴 채 v1으로 표시해 생성 충돌이 발생했다. [실제 v1·v2 스키마 검사](../../tests/problem_bank/test_phase0_upgrade.py)는 둘 다 백업 보존과 재열기를 통과했다. 부분 업그레이드 상태의 복구는 미확인이다.
4. **에디터 테스트** — [아바타 검사](../../src/modu_math_web/editor_next/scripts/avatar-colors.test.mjs) 5개가 헤어 옵션과 표시 범위 기대값에서 실패했다. [배치 동기화 검사](../../src/modu_math_web/editor_next/scripts/placement-sync.test.mjs)는 독립 번들에서 React와 CSS를 처리하지 못해 본문 실행 전 실패했다.
5. **실행 환경** — Python 실패 중 2개는 각각 짧은 임시 경로와 격리된 `botocore==1.44.23` 환경에서 재실행해 통과했다. B2 실서비스 조회 2개는 실행하지 않았다. 기본 Python 래퍼의 실행 파일 경로 오류로 이번 전체 검사는 가상환경의 `python -m pytest`로 수행했다.

### 새 회귀 검사 실행

저장소 루트에서 실행한다. 학생 앱의 개발 의존성과 Chrome이 필요하다. 시각 검사는 로컬 Storybook 정적 빌드를 사용한다. 운영 설정과 연결하지 않은 작업 복사본에서 빌드하고 `ONSWIM_STORYBOOK_DIR`로 해당 출력 폴더를 지정할 수 있다.

```powershell
.\.venv\Scripts\python.exe -m pytest tests/test_phase0_baseline.py tests/problem_bank/test_phase0_upgrade.py
node --test tests/renderer-boundary.test.cjs
# 기존 정적 빌드가 없다면 작업 복사본에서 생성
npm --prefix apps/mobile run build-storybook
.\apps\mobile\node_modules\.bin\playwright.cmd test -c tests/visual/playwright.config.cjs
```

- [문항 기준값](../../tests/fixtures/phase0.json)은 신뢰하는 한국어 DSL 표본 18개에서 생성했다. [비교 검사](../../tests/test_phase0_baseline.py)는 임시 복사본을 다시 컴파일해 Semantic·Solvable·Layout·Renderer·SVG를 비교한다. JSON 키 순서만 정규화하며 배열 순서는 보존한다. 별도 채점 검사는 4개 문항의 정답·오답·빈 응답을 확인한다. 출력 일치는 수학적 정답을 증명하지 않는다.
- [화면 검사](../../tests/visual/student.spec.cjs)는 [곱셈](../../tests/visual/screens/multiplication-choice-390.png), [분수](../../tests/visual/screens/fraction-bars-768.png), [직선 선택](../../tests/visual/screens/geometry-canvas-select-390.png)을 비교한다. OS·Chrome·한글 글꼴에 따라 차이가 날 수 있다. 기준 이미지는 자동 갱신하지 않는다.
- [의존성 검사](../../tests/renderer-boundary.test.cjs)는 두 앱(`apps/mobile`, `editor_next`)에서 `@modu/student-renderer` 공식 입구 외의 모든 내부 참조를 금지하며, PR CI(`Student App`)에서 자동 실행된다.
- [Python 경계 검사](../../tests/architecture/test_import_boundaries.py)는 Core Engines(`modu_math`, `modu_semantic`)의 웹·Django 역참조를 0건으로 금지하고, 백엔드 내부 기존 역참조(`problem_bank → editor/learning`, `learning → editor`)를 허용 목록으로 동결한다.

### 변경 범위와 복구

| 변경 후보 | 함께 검사할 경로 | 중단·복구 기준 |
| --- | --- | --- |
| DSL·의미·스키마 | 컴파일 → 검증 → 채점 → 에디터 재열기 | 기존 문항 실패, 정답 변경, 객체 ID 누락이 생기면 변경 PR을 되돌리고 같은 입력으로 재검사 |
| 공통 렌더러·교구 | 학생·검토 모드와 에디터 미리보기 | 화면 차이, 입력 누락, 터치 위치 변경 시 해당 표현 변경을 되돌리고 두 화면을 대조 |
| MCP·Studio | 원본 보존 → 초안 → 리비전 → 승인 | 재시도 중 중복 저장, 이전 버전 손실, 권한 우회가 생기면 저장 변경을 중단하고 격리된 복사본에서 복구 확인 |
| 배포·저장소 | 캐시 → 검토 매니페스트 → 학생 공개 데이터 | 리비전 불일치나 검토용 정답 노출 시 배포 중단. 운영 복구는 관리자 승인 후 DB와 파일 버전을 함께 대조 |

단위별로 변경과 복구가 가능하도록 PR을 분리한다. 기존 실패를 건너뛰거나 기준 파일을 새 출력으로 덮어서 통과시키지 않는다. 변경 의도가 확인된 경우에만 이전·이후 산출물을 검토하고 기준값 변경을 별도로 기록한다.

이번 단계에서 앱 구현, 문제 원본, 계약, 잠금 파일, 빌드 환경, 운영 DB·B2·R2와 배포 설정은 변경 대상에서 제외했다. 전체 문항, 우크라이나어 화면, 실제 에디터의 실행 취소·다시 실행과 미리보기 일치, 네이티브 기기 및 운영 배포는 새 표본 검사로 보장되지 않는다.

## 배포와 장애 대응

- 문항이 보이지 않으면 [승인과 릴리스](../applications/studio/approval_release_pipeline.md)에서 승인 ID와 학생 DB 반영 버전을 먼저 대조하고 [자동 반영 경로](problem_bank_auto_publish.md)를 확인한다.
- 저장소 변경 전에는 [B2 설정](b2-setup-guide.md)과 [저장 정책](../architecture/database.md#b2)을 확인한다. 장애 시 [백업과 복구](b2-setup-guide.md#백업과-장애-복구)를 따른다.
- 용량 경보는 [B2 사용량](b2-setup-guide.md#무료-범위와-알림), [Supabase 용량 실측과 개선안](supabase-capacity-2027-01-02.md), [Supabase 한도 대응](supabase%20한도가%20됐을%20때%20대응방안.md)을 구분한다. 요금과 한도는 운영 시점에 다시 확인한다.

운영 배포·도메인 변경·DB 마이그레이션·배포 프로젝트 삭제는 관리자 별도 승인 후 진행한다. 개발 방향은 [로드맵](roadmap.md)에 정리한다.
