---
mathmd_version: "0.2"
id: "UPLOAD_VOXEL_8_MULTI"
source_png: "voxel-source.png"
base_revision: null
expected_version: null
mode: "author"
target_api: "offline"
answer_mode: "multi_select"
canvas_mode: "hybrid"
---

# 쌓기나무 8개 위·앞·옆 모양 판별 (업로드 원본)

![원본 문항: 쌓기나무 8개 투영도와 가·나·다 입체 보기](voxel-source.png)

## 1. 에디터 실행 분류

| 항목 | 값 | 설명 |
| --- | --- | --- |
| 작업 모드 (`mode`) | `author` | 원본 PNG 기반 신규 선언형 작성 |
| 저장 경로 (`target_api`) | `offline` | `drafts/offline/UPLOAD_VOXEL_8_MULTI` |
| 문항 유형 (`answer_mode`) | `multi_select` | 가능한 쌓기나무 모양 2개 복수 선택 (`가`, `다`) |
| 배치 구조 (`canvas_mode`) | `hybrid` | 지문(문서 흐름) + 900×560 캔버스(2D 투영 3개 + 3D 위젯 3개) |
| 핵심 교구 (`components`) | `voxel_3d`, `table`, `choice_card` | `voxel_3d` 3개로 가·나·다를 선언형 생성 |
| 보호 규칙 (`guards`) | `zero_diff`, `lock_answer`, `exclude_solution` | 하단 파란 풀이·`( 가, 다 )` 정답 본문 제외 |

## 2. 문제 및 캔버스 구성

> 쌓기나무 8개로 쌓은 모양을 위, 앞, 옆에서 본 모양입니다. 쌓은 모양으로 가능한 모양을 모두 찾아 기호를 써 보세요.

| 요소 ID | 에디터 종류 | 역할 | 핵심 속성 / 파라미터 | 편집·잠금 |
| --- | --- | --- | --- | --- |
| `slot.question` | `text_box` | 발문 (`stem`) | `x: 40, y: 20, width: 820, height: 64` | 이동·폭 조절 |
| `slot.view_top` | `table` | 위에서 본 모양 | `title: "위", grid: [[1,1,1],[1,1,1]], x: 220, y: 110` | 이동 |
| `slot.view_front` | `table` | 앞에서 본 모양 | `title: "앞", heights: [2,1,2], x: 400, y: 110` | 이동 |
| `slot.view_side` | `table` | 옆에서 본 모양 | `title: "옆", heights: [2,2], x: 580, y: 110` | 이동 |
| `slot.voxel_ga` | `interactiveWidget(voxel_3d)` | 보기 가 (8개) | `matrix: [[1,1,2],[2,1,1]], front_arrow: true, x: 70, y: 270` | 등비 크기·이동 |
| `slot.voxel_na` | `interactiveWidget(voxel_3d)` | 보기 나 (8개) | `matrix: [[1,1,1],[2,1,2]], front_arrow: true, x: 340, y: 270` | 등비 크기·이동 |
| `slot.voxel_da` | `interactiveWidget(voxel_3d)` | 보기 다 (8개) | `matrix: [[2,1,1],[1,1,2]], front_arrow: true, x: 610, y: 270` | 등비 크기·이동 |
| `slot.label_ga` | `text_box` | 기호 가 | `text: "가", x: 55, y: 265` | 이동 |
| `slot.label_na` | `text_box` | 기호 나 | `text: "나", x: 325, y: 265` | 이동 |
| `slot.label_da` | `text_box` | 기호 다 | `text: "다", x: 595, y: 265` | 이동 |

## 3. 응답·채점 계약

| 보기 ID | 표시 라벨 | 연결 캔버스 대상 | 정답 여부 |
| --- | --- | --- | --- |
| `choice.1` | `가` | `slot.voxel_ga` | **정답** |
| `choice.2` | `나` | `slot.voxel_na` | 오답 |
| `choice.3` | `다` | `slot.voxel_da` | **정답** |

- **채점 규칙**: 순서 무관 집합 일치 (`["choice.1", "choice.3"]` ≡ `["choice.3", "choice.1"]`)
- **독립 검산**:
  - `가` (`[[1,1,2],[2,1,1]]`): 총 8개, 위 2×3, 앞 `[2,1,2]`, 옆 `[2,2]` → **가능**
  - `나` (`[[1,1,1],[2,1,2]]`): 총 8개, 위 2×3, 앞 `[2,1,2]`, 옆 `[2,1]` ≠ `[2,2]` → **불가능**
  - `다` (`[[2,1,1],[1,1,2]]`): 총 8개, 위 2×3, 앞 `[2,1,2]`, 옆 `[2,2]` → **가능**

## 4. 에디터 실행 명령

| # | 명령 (`op`) | 대상 (`target`) | 변경 내용 (`value`) | 의도 (사람/AI 메모) |
| ---: | --- | --- | --- | --- |
| 1 | `add` | `slot.view_top` | `kind: table, x: 220, y: 110` | 상단 위·앞·옆 투영도 3종 배치 |
| 2 | `add` | `slot.voxel_ga` | `kind: interactive_widget, widget: voxel_3d` | 가·나·다 3D 쌓기나무 위젯 생성 |
| 3 | `group` | `group.choice_ga` | `member_ids: [slot.voxel_ga, slot.label_ga]` | 기호와 쌓기나무를 한 선택 카드로 묶기 |
| 4 | `group` | `group.choice_na` | `member_ids: [slot.voxel_na, slot.label_na]` | 나 묶음 정렬 유지 |
| 5 | `group` | `group.choice_da` | `member_ids: [slot.voxel_da, slot.label_da]` | 다 묶음 정렬 유지 |
| 6 | `layer` | `slot.label_ga` | `direction: front` | 기호 라벨이 3D 위젯에 가리지 않게 앞으로 |
| 7 | `verify` | `UPLOAD_VOXEL_8_MULTI` | `test_answer: ["choice.1", "choice.3"]` | 저장 후 학생 미리보기 복수 선택 채점 확인 |

## 5. 검증 사례

| 구분 | 제출 답안 | 기대 판정 | 검증 사유 |
| --- | --- | --- | --- |
| 정답 | `["choice.1", "choice.3"]` | `PASS` | 가, 다 모두 위·앞·옆 투영과 8개 조건 충족 |
| 정답 | `["choice.3", "choice.1"]` | `PASS` | 복수 선택 순서 무관 동치 인정 |
| 오답 반례 | `["choice.1"]` | `FAIL` | 가능한 모양 중 '다' 누락 |
| 오답 반례 | `["choice.1", "choice.2", "choice.3"]` | `FAIL` | '나'는 옆에서 본 모양이 `[2, 1]`로 불일치 |

## 6. 해설 및 튜터 흐름 (학생 화면 격리)

- **해설**: 나를 옆에서 본 모양은 왼쪽 2칸, 오른쪽 1칸(`[2, 1]`)이므로 주어진 옆 모양(`[2, 2]`)과 다릅니다. 따라서 가능한 모양은 **가, 다**입니다.
- **튜터 단계 1**: `slot.view_side` 강조 — "옆에서 본 모양은 앞줄과 뒷줄의 가장 높은 층을 보여줍니다."
- **튜터 단계 2**: `slot.voxel_na` 강조 — "나는 앞줄에만 2층이 2개 있고 뒷줄은 모두 1층이라 옆 모양이 다릅니다."
