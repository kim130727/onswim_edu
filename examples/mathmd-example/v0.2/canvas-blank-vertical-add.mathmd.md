---
mathmd_version: "0.2"
id: "P3_1_01_00040_02135"
source_png: "../../problems/ko/TS_01.초등학교 3학년_01.객관식/1학기_01단원_덧셈과 뺄셈/P3_1_01_00040_02135.png"
base_revision: null
expected_version: null
mode: "author"
target_api: "offline"
answer_mode: "canvas_blank"
canvas_mode: "hybrid"
---

# 대표 예제 2 · 세로셈 664 + 257 (캔버스 빈칸 직접 입력)

## 1. 에디터 실행 분류

| 항목 | 값 | 설명 |
| --- | --- | --- |
| 작업 모드 (`mode`) | `author` | 세로셈 작성 모달 계약 기반 신규 생성 |
| 저장 경로 (`target_api`) | `offline` | `drafts/offline/P3_1_01_00040_02135` |
| 문항 유형 (`answer_mode`) | `canvas_blank` | 캔버스 위 세로셈 받아올림 2칸 + 결과 3칸 직접 입력 |
| 배치 구조 (`canvas_mode`) | `hybrid` | 지문 + 640×360 세로셈 캔버스 |
| 핵심 교구 (`components`) | `vertical_arithmetic`, `blank` | 자리값 정렬 세로셈과 공간 입력 슬롯 5개 |
| 보호 규칙 (`guards`) | `zero_diff`, `lock_answer`, `exclude_solution` | 장식 □ 제외 및 빈칸 5개 1:1 제출 바인딩 |

## 2. 문제 및 캔버스 구성

> □ 안에 알맞은 수를 써넣으시오.

| 요소 ID | 에디터 종류 | 역할 | 핵심 속성 / 파라미터 | 편집·잠금 |
| --- | --- | --- | --- | --- |
| `slot.question` | `text_box` | 발문 (`stem`) | `text: "□ 안에 알맞은 수를 써넣으시오.", decorative_box: true` | 이동 |
| `slot.vadd_body` | `vertical_arithmetic` | 세로셈 본체 | `op: "+", operands: [664, 257], align: "place_value", x: 180, y: 110` | 이동 |
| `blank.carry_10` | `blank` | 십의 자리 받아올림 | `include_in_submission: true, max_digits: 1, x: 245, y: 95` | 슬롯 이동 |
| `blank.carry_100` | `blank` | 백의 자리 받아올림 | `include_in_submission: true, max_digits: 1, x: 205, y: 95` | 슬롯 이동 |
| `blank.sum_1` | `blank` | 일의 자리 합 | `include_in_submission: true, max_digits: 1, x: 285, y: 245` | 슬롯 이동 |
| `blank.sum_10` | `blank` | 십의 자리 합 | `include_in_submission: true, max_digits: 1, x: 245, y: 245` | 슬롯 이동 |
| `blank.sum_100` | `blank` | 백의 자리 합 | `include_in_submission: true, max_digits: 1, x: 205, y: 245` | 슬롯 이동 |

## 3. 응답·채점 계약

| 슬롯 ID | 위치/역할 | 입력 방식 | Tab 순서 | 정답 | 채점 규칙 |
| --- | --- | --- | ---: | --- | --- |
| `blank.sum_1` | 일의 자리 합 (`4+7=11`) | 1자리 숫자 (`canvas`) | 1 | `1` | 정확 일치 |
| `blank.carry_10` | 십의 자리 받아올림 | 1자리 숫자 (`canvas`) | 2 | `1` | 정확 일치 |
| `blank.sum_10` | 십의 자리 합 (`1+6+5=12`) | 1자리 숫자 (`canvas`) | 3 | `2` | 정확 일치 |
| `blank.carry_100` | 백의 자리 받아올림 | 1자리 숫자 (`canvas`) | 4 | `1` | 정확 일치 |
| `blank.sum_100` | 백의 자리 합 (`1+6+2=9`) | 1자리 숫자 (`canvas`) | 5 | `9` | 정확 일치 |

## 4. 에디터 실행 명령

| # | 명령 (`op`) | 대상 (`target`) | 변경 내용 (`value`) | 의도 (사람/AI 메모) |
| ---: | --- | --- | --- | --- |
| 1 | `add` | `slot.vadd_body` | `kind: vertical_arithmetic, operands: [664, 257]` | 자리값 정렬 세로셈 생성 |
| 2 | `group` | `group.vadd_all` | `member_ids: [slot.vadd_body, blank.carry_10, blank.carry_100, blank.sum_1, blank.sum_10, blank.sum_100]` | 세로셈 이동 시 5개 빈칸이 어긋나지 않게 묶기 |
| 3 | `verify` | `P3_1_01_00040_02135` | `test_answer: {"blank.sum_1":"1","blank.carry_10":"1","blank.sum_10":"2","blank.carry_100":"1","blank.sum_100":"9"}` | 5개 공간 슬롯 개별 채점 통과 확인 |

## 5. 검증 사례

| 구분 | 제출 답안 | 기대 판정 | 검증 사유 |
| --- | --- | --- | --- |
| 정답 | `{"blank.sum_1":"1","blank.carry_10":"1","blank.sum_10":"2","blank.carry_100":"1","blank.sum_100":"9"}` | `PASS` | 받아올림 2칸과 합 921 모두 일치 |
| 오답 반례 | `{"blank.sum_1":"1","blank.carry_10":"0","blank.sum_10":"2","blank.carry_100":"1","blank.sum_100":"9"}` | `FAIL` | 십의 자리 받아올림 오입력 |

## 6. 해설 및 튜터 흐름 (학생 화면 격리)

- **해설**: 일의 자리 `4 + 7 = 11`에서 1을 받아올리고, 십의 자리 `1 + 6 + 5 = 12`에서 1을 받아올려 백의 자리 `1 + 6 + 2 = 9`이므로 **921**입니다.
