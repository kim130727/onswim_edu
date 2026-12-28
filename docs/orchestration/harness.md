# Harness · 오프라인 작성 제어

작성이 끝난 한국어 문항은 [오프라인 신규 문항 이관](studio.md#오프라인-신규-문항-이관)으로 등록한다. 등록 이후 수정은 온라인 에디터에서 진행한다.

## 1. 목적

여러 문항을 중단 후 이어서 작성하고 실패한 문항을 개별적으로 추적한다.

## 2. 담당 범위와 책임

에이전트는 원본을 판독하고 독립적으로 풀이한다. 도구는 대기열, 저장, 재열기, 검사를 담당한다. 사람이 최종 화면과 정답을 확인한다.

## 3. 현재 구현

**Implemented** — MCP 서버와 Python 작업자가 단건·배치 작성을 처리한다. **Partial** — 공통 Harness 역할이 여러 도구에 나뉘어 있다.

승인본 대조는 [로컬 Studio 동기화 절차](<../core/온쉼에듀 수학 Markdown 및 양방향 MCP 설계 검토서.md#5-양방향-변환과-동시-편집>)를 따른다. `sync_mathmd`는 MCP 서버의 `MODU_STUDIO_DB`가 지정한 SQLite 승인본을 읽는다. 기본 호출은 미리보기이며 로컬 초안에 적용하려면 검토 후 `apply=true`와 `review_token`을 함께 전달한다.

## 4. 데이터 흐름

1. 단건은 `get_problem_context`로 시작한다. 배치는 `batch_author_problems`의 `start`에 `batch_id`와 ID 목록 또는 필터를 전달한다.
2. 응답의 PNG를 한 번 읽고 문항을 풀어 `spec`과 별도로 `test_answer`를 정한다. 단건은 `author_offline_problem`, 배치는 `submit`을 사용한다. 정사각형·직사각형·직각삼각형·원의 넓이 단건은 `spec` 대신 [MathMD 입력과 역변환](<../core/온쉼에듀 수학 Markdown 및 양방향 MCP 설계 검토서.md#7-mcp와-이미지-인식>)을 사용할 수 있다.
3. `last`는 방금 처리한 문항이다. 다음 이미지의 ID와 구분한다. 중단 후 같은 배치의 `next`로 재개한다.
4. 판독이 어려우면 `skip`에 사유를 기록한다. `skip`도 `failed`로 저장되므로 `retry` 전에 사유를 확인한다.
5. 미리보기를 원본과 대조하고 직접 수정한 뒤 `validate_offline_problem`으로 다시 검사한다.

## 5. 입출력 인터페이스

단건의 기본 경로는 원본 조회와 작성 두 번이다. 원본과 함께 받는 `authoring.choice_example`은 분수 객관식 제출 예시다. `authoring.layout`과 `contracts`를 참고해 실제 원본에 맞춰 구성한다. 제출 성공 시 채점과 재열기가 끝나므로 직접 수정하지 않은 초안은 미리보기 대조로 마무리한다.

MCP 텍스트의 `image_roles`는 뒤따르는 PNG 순서다. 배치에서 `source`는 최상위 `id`의 다음 원본이고 `preview`는 `last.problem_id`의 미리보기다. 마지막 제출에는 미리보기만 올 수 있다. 시각 비교용 PNG를 만들 수 없거나 768 KiB를 초과하면 기존 `preview` SVG 경로나 `url`로 확인한다. PNG는 배치 이력과 보고서에 저장하지 않는다.

제출에는 `problem_id`, `spec`, `test_answer`가 필요하다. `report`는 `offset`부터 최대 10건의 상태와 시도 횟수를 반환한다. `draft`는 시각 검토 전 상태다.

## 6. 관련 코드

[MCP 도구](../../packages/problem-bank-mcp/server.ts) · [배치 상태와 저장](../../scripts/offline_author.py) · [세션 사용량](../../scripts/offline_metrics.py)

## 7. 테스트와 검증 기준

[오프라인 작성 테스트](../../tests/tools/test_offline_author.py)에서 원본 보존과 재열기를, [사용량 테스트](../../tests/tools/test_offline_metrics.py)에서 집계 결과를 확인한다. [검증 기준](../core/verification/README.md)에 따라 감점 사유를 수정하고 같은 답으로 재검사한다.

## 8. 알려진 제약

대기열 첫 ID와 다른 제출은 거부된다. `next`로 현재 ID를 확인한다. 세션 제목으로 찾는 토큰 통계는 배치별 청구액을 확정하지 않는다.

## 9. 목표와 개선 방향

**Planned** — 모델별 작업 배정과 토큰 예산을 적용하기 전에 배치별 실패율, 재시도 횟수, 시각 검토 결과와 사용량을 연결한다.
