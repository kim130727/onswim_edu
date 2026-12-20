# Rendering Engine · 문항 표현

## 1. 목적

편집한 수학 문항을 학생과 검토자가 같은 배치와 입력 의미로 볼 수 있게 한다.

## 2. 담당 범위와 책임

Python은 캔버스·노드와 배치 변경을 출력 계약으로 변환한다. Konva는 편집 조작을 제공한다. React 공통 렌더러는 학생 화면과 에디터 미리보기의 표시·입력을 담당한다.

## 3. 현재 구현

**Implemented** — `compile_problem_pipeline`은 배치 패치를 적용한 뒤 Layout JSON과 Renderer JSON을 생성한다. `emit_svg=True`이면 SVG도 출력한다. 편집 상태를 전달하면 별도로 저장한다.

## 4. 데이터 흐름

DSL → 캔버스와 노드 → 패치 적용 → Layout JSON → Renderer 모델 → Renderer JSON과 선택적 SVG. 학생 화면은 Renderer 데이터를 사용한다.

## 5. 입출력 인터페이스

입력은 `SemanticProblem`, `LayoutCanvas`, `LayoutNode` 목록, 출력 경로와 선택적 패치다. 출력 파일의 접미사는 `.layout.json`, `.renderer.json`, `.svg`다. 교구와 도형은 [계약](../../contracts/README.md)의 요소·좌표·참조를 유지한다.

## 6. 관련 코드

[컴파일러](../../../src/modu_math/pipeline/compile_problem.py) · [레이아웃 변환](../../../src/modu_math/adapters/json/renderer_json.py) · [SVG](../../../src/modu_math/renderer/svg/render.py) · [공통 API](../../../packages/student-renderer/src/index.ts) · [편집기](../../../src/modu_math_web/editor_next)

## 7. 테스트와 검증 기준

[배치 검사](../../../tests/layout/test_validate_layout.py)와 [변환 테스트](../../../tests/test_renderer_compiler_from_layout.py)를 확인한다. [UI 기준](../../../DESIGN.md)에 따라 좁은 화면과 태블릿에서 수식 잘림, 도형 겹침, 교구 조작, 빈칸 터치 위치, 번역 후 줄바꿈을 비교한다.

## 8. 알려진 제약

SVG만으로는 터치 입력과 반응형 동작을 확인할 수 없다. 같은 출력 경로에서 SVG 출력을 끄면 컴파일러가 기존 파생 SVG를 제거한다.

## 9. 목표와 개선 방향

**Planned** — 같은 문항의 입력 대상과 표시 위치를 학생 모드와 미리보기에서 비교하는 회귀 사례를 늘린다.
