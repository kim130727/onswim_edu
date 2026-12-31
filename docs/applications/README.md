# 웹에디터와 학습 앱

[시스템 구조](../architecture/README.md) · [학생 UI 기준](../../DESIGN.md)

[Open Peeps 디자인 콘셉트와 디자인 시스템](open-peeps-design-system.md)에서 학생 홈·문제 풀이·웹에디터의 흑백 시안과 검토 기준을 확인할 수 있다.

| 사용자 | 진입점 | 확인할 동작 |
| --- | --- | --- |
| 작성자 | [웹에디터](../../src/modu_math_web/editor_next/README.md) | Konva에서 배치를 수정하고 ‘앱처럼 풀어보기’로 입력·표시를 대조한다. |
| 검토자 | [모바일 앱](../../apps/mobile)의 `VITE_TEST_REVIEW_MODE=true` 빌드 | 배정된 리비전과 정답을 확인한다. 검토용 정적 파일과 학생용 산출물을 분리한다. |
| 학생 | [학생 모드](../../apps/mobile) | 공개 문항 또는 권한이 있는 과제를 열고 응답을 제출한다. 학습 기록은 [학습 API](../infrastructure/backend.md)가 처리한다. |

## 변경 위치

- 편집기 전용 도구와 캔버스 조작은 [editor_next](../../src/modu_math_web/editor_next)에서 변경한다. 계약·API·합격 기준(`ED-01`~`ED-10`)은 [웹 에디터 기술명세](editor-next-spec.md)를 따른다.
- 문항 표현과 입력은 [공통 렌더러](../../packages/student-renderer/src/index.ts)의 공개 API를 사용한다. [렌더링 검증 기준](../core/rendering/README.md)에 따라 학생 화면과 에디터를 함께 확인한다.
- [Studio 로컬 개발](studio/README.md)에서 초안·권한·승인 절차를 확인한다. 챕터별 운영 절차는 [릴리스 문서](studio/approval_release_pipeline.md)를 따른다.
- [현지화](single_source_localization.md)는 원문과 번역을 분리한다. [교재 일러스트](design.md)와 [수채화 아바타](WATERCOLOR_AVATARS.md)는 각 제작 기준을 따른다.
