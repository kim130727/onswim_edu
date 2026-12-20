# Verification Engine · 문항 검증

## 1. 목적

오류가 생긴 단계와 문항을 찾아 작성자가 수정하고 같은 조건으로 재검사할 수 있게 한다.

## 2. 담당 범위와 책임

형식 오류, 객체 연결 오류, 정답 불일치, 화면 품질을 구분한다. 수학적 타당성과 원본 재현 여부는 독립 풀이와 시각 검토로 확인한다.

## 3. 현재 구현

**Implemented** — 컴파일러는 출력하는 Semantic·Layout·Renderer JSON을 각각 검사한다. `cross_layer_validate`가 지정되면 그 값이 우선하며, 생략하면 `validate`를 따른다. 기본값은 꺼짐이다. Semantic 출력이 없으면 해당 컴파일 경로의 묶음 검사는 실행되지 않는다.\n\n**Partial** — 오프라인 작성은 정답 동기화와 채점, 품질 점수, 경계 이탈을 검사한다. 화면 전체의 가독성이나 모든 수식의 진위를 자동 판정하지 않는다.

## 4. 데이터 흐름

DSL 작성 → 개별 JSON 검사 → 설정에 따른 참조 검사 → 작성 경로별 채점과 품질 판정 → 원본 대조 → 수정 후 재검사. 실패 시 문항 ID, 단계, 재현 입력과 사유를 남긴다.

## 5. 입출력 인터페이스

`validate_contract_bundle`은 Semantic·Layout·Renderer를 대조한다. `validate_semantic_solvable_answer_match`는 별도로 정답을 비교한다. 오프라인 `check`는 산출물과 학생 답을 받아 `auto_score`, 최대 4개 감점 사유, 채점·시각 검토 상태를 반환하거나 오류를 발생시킨다.

## 6. 관련 코드

[참조 검사](../../../src/modu_math/pipeline/validate_contracts.py) · [컴파일 옵션](../../../src/modu_math/pipeline/compile_problem.py) · [작성 검증](../../../src/modu_math_web/problem_bank/editor_core.py) · [품질 점수](../../../src/modu_math_web/problem_bank/scoring.py) · [오프라인 검사](../../../scripts/offline_author.py)

## 7. 테스트와 검증 기준

| 오류 유형 | 재현과 기대 결과 |\n| --- | --- |\n| 참조 | 없는 의미 ID 또는 배치 ID를 연결하면 [묶음 검사](../../../tests/test_core_pipeline.py)가 실패한다. |\n| 정답 | 서로 다른 정답 또는 독립 풀이와 다른 응답을 거부한다. [v1.2 오류 사례](dsl_solvable_v1_2_error_checklist.md)를 참고한다. |\n| 품질 | 오프라인 검사에서 점수 판정이 실패하거나 경계 이탈이 있으면 저장 성공으로 처리하지 않는다. [작성 회귀 테스트](../../../tests/tools/test_offline_author.py)로 확인한다. |\n| 화면 | 정답이 맞아도 도형과 눈금, 선택지 순서, 입력 위치가 원본과 다르면 수정한다. |

## 8. 알려진 제약

검증 책임이 여러 모듈에 분산되어 있다. 자동 점수는 시각 검토 완료나 배포 승인을 뜻하지 않는다.

## 9. 목표와 개선 방향

**Planned** — Rattle의 명세 중심 접근을 참고해 규칙별 전제, 정상 사례, 반례, 실패 위치를 먼저 정의한다. Rust·WASM 적용과 형식 검증은 검토 대상이다. 현재 실행 경로에서의 도입은 확인되지 않았다.
