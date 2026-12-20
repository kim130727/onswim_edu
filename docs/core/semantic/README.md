# Semantic Engine · 문항의 의미

## 1. 목적

같은 문항을 다른 언어나 화면 크기로 보여 주더라도 수식, 조건, 정답의 대응을 유지한다.

## 2. 담당 범위와 책임

문항 ID와 유형, 수학 객체의 관계, 입력 대상과 정답을 관리한다. 학년별 분류와 추천은 [진단 분류 체계](taxonomy_and_diagnostics.md), 좌표는 [렌더링](../rendering/README.md)에서 다룬다.

## 3. 현재 구현

**Implemented** — `SemanticProblem`은 `metadata`, `domain`, `answer`를 모델로 변환한다. `DomainObject`는 ID·유형·속성·참조·배치 필요 여부를 가진다. `set_answer`는 빈칸, 선택지, 정답 키를 받는다.\n\n**Partial** — [풀이 작성 기준](문제해결4단계_작성기준.md)은 사람이 풀이와 힌트를 검토하는 데 사용한다. 모든 문항에서 풀이 단계의 논리적 타당성을 자동으로 확인하는지는 검증되지 않았다.

## 4. 데이터 흐름

DSL에서 의미 객체를 구성하고 JSON으로 직렬화한다. 조건에 쓰인 수식과 변수가 어떤 객체를 가리키는지 확인한 뒤 풀이 데이터와 정답을 대조한다. 분류 태그는 진단에 사용한다.

## 5. 입출력 인터페이스

입력은 `problem_id`, `problem_type`과 모델 필드다. 출력은 [Semantic JSON](../../../schema/semantic)이다. [Solvable](../../../schema/solvable)은 별도 계약이며 자체 버전을 갖는다.

## 6. 관련 코드

[문항 모델](../../../src/modu_math/semantic/models/problem.py) · [객체와 참조](../../../src/modu_math/semantic/models/domain.py) · [JSON 변환](../../../src/modu_math/adapters/json/semantic_json.py) · [분류 태거](../../../src/modu_math/taxonomy/tagger.py)

## 7. 테스트와 검증 기준

[핵심 회귀 테스트](../../../tests/test_core_pipeline.py)에서 동일한 정답과 불일치하는 정답을 모두 확인한다. 예를 들어 `2+3`의 빈칸은 독립 풀이 결과 5와 대응해야 한다. 두 JSON이 모두 6을 담으면 서로 일치해도 오답이다.

## 8. 알려진 제약

필드와 참조가 유효해도 수학적 진위는 보장되지 않는다. 지식맵의 학년별 범위와 문항별 힌트 품질은 별도로 검토한다.

## 9. 목표와 개선 방향

**Planned** — 동적 문항은 변수의 허용 범위, 제외 조건, 정답 계산 규칙, 생성 사례를 함께 기록하고 경계값에서 재현 가능한지 검사한다.
