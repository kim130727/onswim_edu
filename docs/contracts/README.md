# 문항 데이터 계약

형식과 필수 필드는 [schema](../../schema)와 [계약 묶음](../../schema/contract/README.md)을 기준으로 확인한다. 문서에 스키마 본문을 복제하지 않는다.

| 산출물 | 작성자와 소비자 | 변경 시 확인할 연결 |
| --- | --- | --- |
| [Semantic](../../schema/semantic) | 의미 모델 → 의미 검사와 풀이 처리 | `problem_id`, 의미 객체 ID, 조건과 정답 |
| [Solvable](../../schema/solvable) | 풀이 데이터 → 풀이·채점 처리 | v1, v1.1, v1.2, v1.3 중 입력 버전에 맞는 스키마와 정답 대응 |
| [Layout](../../schema/layout) | 캔버스와 노드 → 렌더러 변환 | 영역·슬롯 ID, 의미 객체를 가리키는 `source_ref`, 배치 패치 |
| [Renderer](../../schema/renderer) | 변환기 → 학생 화면과 미리보기 | 레이아웃 참조, 요소 종류, [TypeScript 타입](../../packages/student-renderer/src/types.ts) |
| [Vision](../../schema/vision) | 이미지 판독 → 작성 보조 | 원본과 대조 후 DSL로 옮길 관찰 결과 |

문항 ID는 같은 문항을 연결한다. 스키마 버전은 데이터 형식, Studio 리비전은 편집 이력, 릴리스 버전은 배포 묶음을 구분한다. 문항 ID만으로 승인된 내용을 판단하지 않는다.

## 변경 순서

1. 대상 버전과 기존 문항 호환 범위를 정하고 [실제 예제](../../tests/fixtures/problems)를 고른다.
2. 스키마, [JSON 어댑터](../../src/modu_math/adapters/json), 소비자 타입을 대조한다. 필드가 선택 사항이면 누락된 예제도 확인한다.
3. [교차 검증](../core/verification/README.md)에서 정상 문항과 잘못된 참조를 각각 확인한다. 편집기 재열기와 학생 표시까지 대조한다.

과거 [DSL 형식 메모](../archive/dsl-format.md)는 작성 당시의 예시다.
