---
mathmd_version: "0.2"
id: "S3_초등_6_005588"
source_png: "../source.png"
base_revision: "1"
expected_version: "rev1_demo_token"
mode: "patch"
target_api: "studio_draft"
answer_mode: "multi_select"
canvas_mode: "hybrid"
---

# 대표 예제 1 · 각뿔 찾기 (복수 선택 + Studio 부분 패치)

## 1. 에디터 실행 분류

| 항목 | 값 | 설명 |
| --- | --- | --- |
| 작업 모드 (`mode`) | `patch` | 승인 리비전 1 기반 부분 패치 (전체 덮어쓰기 금지) |
| 저장 경로 (`target_api`) | `studio_draft` | `PATCH /api/editor/studio/problems/{id}/draft/` |
| 문항 유형 (`answer_mode`) | `multi_select` | 6개 입체도형 중 각뿔 2개(`다`, `마`) 복수 선택 |
| 배치 구조 (`canvas_mode`) | `hybrid` | 지문 + 640×640 2×3 입체도형 캔버스 |
| 핵심 교구 (`components`) | `polygon`, `line`, `text_box` | 기존 36개 도형 조각을 6개 논리 그룹으로 구조화 |
| 보호 규칙 (`guards`) | `zero_diff`, `lock_answer`, `expected_version` | 수동 편집 보호(`ED-10`) 및 선택지 바인딩 불변(`ED-08`) |

## 2. 문제 및 캔버스 구성

> 각뿔을 모두 찾아 기호를 써 보세요.

| 요소 ID | 에디터 종류 | 역할 | 핵심 속성 / 파라미터 | 편집·잠금 |
| --- | --- | --- | --- | --- |
| `group.solid_1` | `group(polygon/line)` | 원기둥 (`가`) | `slot.cylinder_*` 12개 + `slot.label_1` | 그룹 이동·잠금 |
| `group.solid_2` | `group(polygon/line)` | 정육면체 (`나`) | `slot.cube_*` 6개 + `slot.label_2` | 그룹 이동·잠금 |
| `group.solid_3` | `group(polygon/line)` | 사각뿔 (`다`) | `slot.square_pyramid_*` 5개 + `slot.label_3` | 그룹 이동·잠금 |
| `group.solid_4` | `group(polygon/line)` | 사각뿔대 (`라`) | `slot.frustum_*` 6개 + `slot.label_4` | 그룹 이동·잠금 |
| `group.solid_5` | `group(polygon/line)` | 삼각뿔 (`마`) | `slot.triangular_pyramid_*` 3개 + `slot.label_5` | 그룹 이동·잠금 |
| `group.solid_6` | `group(polygon/line)` | 삼각기둥 (`바`) | `slot.triangular_prism_*` 4개 + `slot.label_6` | 그룹 이동·잠금 |

## 3. 응답·채점 계약

| 보기 ID | 표시 라벨 | 연결 캔버스 대상 | 정답 여부 |
| --- | --- | --- | --- |
| `choice.1` | `가` | `group.solid_1` | 오답 |
| `choice.2` | `나` | `group.solid_2` | 오답 |
| `choice.3` | `다` | `group.solid_3` | **정답** |
| `choice.4` | `라` | `group.solid_4` | 오답 |
| `choice.5` | `마` | `group.solid_5` | **정답** |
| `choice.6` | `바` | `group.solid_6` | 오답 |

## 4. 에디터 실행 명령

| # | 명령 (`op`) | 대상 (`target`) | 변경 내용 (`value`) | 의도 (사람/AI 메모) |
| ---: | --- | --- | --- | --- |
| 1 | `group` | `group.solid_1` | `member_ids: [slot.cylinder_side, slot.cylinder_top, slot.label_1]` | 흩어진 원기둥 조각을 한 덩어리로 묶기 |
| 2 | `update` | `slot.label_1` | `x: 40, y: 50` | 기호 '가' 위치 미세 정렬 |
| 3 | `layer` | `slot.label_1` | `direction: front` | 기호 라벨이 면에 가리지 않도록 맨 앞으로 |
| 4 | `lock` | `group.solid_1` | `locked: true` | 정렬 완료된 도형 실수 드래그 방지 |
| 5 | `verify` | `S3_초등_6_005588` | `test_answer: ["choice.3", "choice.5"]` | 패치 후 복수 선택 채점 정상 동작 확인 |

## 5. 검증 사례

| 구분 | 제출 답안 | 기대 판정 | 검증 사유 |
| --- | --- | --- | --- |
| 정답 | `["choice.3", "choice.5"]` | `PASS` | 다(사각뿔), 마(삼각뿔) 정확 선택 |
| 정답 | `["choice.5", "choice.3"]` | `PASS` | 순서 무관 집합 동치 인정 |
| 오답 반례 | `["choice.3"]` | `FAIL` | 마(삼각뿔) 누락 |
| 오답 반례 | `["choice.3", "choice.4", "choice.5"]` | `FAIL` | 라(사각뿔대)는 옆면이 사다리꼴이라 각뿔 아님 |

## 6. 해설 및 튜터 흐름 (학생 화면 격리)

- **해설**: 각뿔은 밑면이 다각형이고 옆면이 모두 한 꼭짓점에서 만나는 삼각형인 입체도형입니다. 따라서 **다, 마**입니다.
