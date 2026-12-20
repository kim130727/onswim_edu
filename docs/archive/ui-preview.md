# 온쉼에듀 UI 개선 보고서

## 적용 내용

학생 UI에 따뜻한 기본 배경, 흰 카드, 얇은 구분선과 녹색 제출 버튼을 적용했다. 진행률·선택·정오답 상태에는 기존 문구와 아이콘을 유지하고, 표면과 테두리의 색으로 상태를 강조했다. 패널 입력과 키패드의 표면, 포커스, 누름 상태를 정리했다. 위젯은 기존 버튼의 포커스와 호버 표시를 보강했다.

Konva 에디터는 도구 모음, 탐색기, 속성 패널과 선택 표시를 중립 표면에 맞췄다. 다크 모드에는 별도의 어두운 표면과 밝은 보조 텍스트를 적용했다. 교사 화면은 카드와 표의 구분선, 입력 경계, 상태 표시, 대비가 낮은 보조 글자를 정돈했다.

Brilliant의 공개 사례에서 키패드와 입력 대상이 시각적으로 구분되고, 입력 포커스와 정답 피드백에 명확한 상태 표시가 사용되는 점을 참고했다. UI/UX Pro Max의 디자인 시스템 생성 및 Minimalism·키보드 포커스 검색 결과를 활용했다. UI Design과 Lucian UX/UI의 테마, 키보드 및 동작 줄이기 기준으로 기존 컴포넌트를 검수했다. [Brilliant](https://brilliant.org/) · [Brilliant 인터랙티브 도움말](https://brilliant.org/help/features/how-do-i-use-interactives-on-brilliant/) · [확정 디자인 기준](../../design-system/onswim-edu/MASTER.md)

## 주요 디자인 토큰

| 유효한 기존 토큰 또는 역할 | 변경 전 | 변경 후 |
| --- | --- | --- |
| 라이트 앱 배경 | #F8FAFC → #EEF2F6 그라데이션 | #FAF9F6 |
| 라이트 보조 표면 | #EEF2F8 | #F1F4F0 |
| 라이트 기본·보조·약한 텍스트 | #0F172A / #334155 / #64748B | #27372E / #56665D / #627067 |
| 라이트 기본 버튼·호버·누름 | #2563EB / #1D4ED8 / #1E40AF | #34785C / #28654C / #20533E |
| 라이트 선택 표면·포커스 | #EFF6FF / #3B82F6 | #E4EFE7 / #34785C |
| 라이트 구분선·입력 경계 | #E2E8F0 / #CBD5E1 | #DFE5E0 / #829086 |
| 라이트 정답 글자·표면 | #065F46 / #ECFDF5 | #287A50 / #E5F3EA |
| 라이트 오답 글자·표면 | #991B1B / #FEF2F2 | #A43C3A / #FCECEB |
| 라이트 일반 카드 | 백색·청색 그라데이션, 24px 모서리, 그림자 | 흰색, 12px 모서리, 그림자 없음 |
| 다크 에디터 배경·표면·포커스 | #0F172A / #1E293B / #60A5FA | #151D19 / #222D27 / #8AC7A8 |
| 다크 에디터 본문·보조·약한 텍스트 | #F1F5F9 / #CBD5E1 / #94A3B8 | #F2F5F0 / #CCD8CF / #A6B5AB |
| 교사 화면 배경·주요 행동·구분선 | #F5F6F3 / #176C5A / #E2E8E1 | #FAF9F6 / #34785C / #DFE5E0 |

기존 클래스, 폰트, 텍스트 크기, 테두리 폭, 패널·버튼 치수를 유지했다. 문제 지문 색과 캔버스 슬롯·기호에 사용되는 기존 색상은 별도로 고정했다.

## 변경 전후 화면

| 화면 | 변경 전 | 변경 후 |
| --- | --- | --- |
| 학생 과제 목록, 390px | [보기](../ui-preview/before/home-390.png) | [보기](../ui-preview/after/home-390.png) |
| 한국어 문제 풀이, 390px | [보기](../ui-preview/before/student-ko-390.png) | [보기](../ui-preview/after/student-ko-390.png) |
| 학생 키패드 열림, 390px | [보기](../ui-preview/before/keypad-390.png) | [보기](../ui-preview/after/keypad-390.png) |
| 우크라이나어 UI로 문제 풀이, 768px | [보기](../ui-preview/before/student-uk-768.png) | [보기](../ui-preview/after/student-uk-768.png) |
| 키보드 객관식 선택·정답 상태, 768px | [보기](../ui-preview/before/choice-768.png) | [보기](../ui-preview/after/choice-768.png) |
| 각도기 위젯, 768px | [보기](../ui-preview/before/protractor-768.png) | [보기](../ui-preview/after/protractor-768.png) |
| Konva 에디터 라이트, 1440px | [보기](../ui-preview/before/editor-light-1440.png) | [보기](../ui-preview/after/editor-light-1440.png) |
| Konva 에디터 다크, 1440px | [보기](../ui-preview/before/editor-dark-1440.png) | [보기](../ui-preview/after/editor-dark-1440.png) |
| 교사 대시보드, 1440px | [보기](../ui-preview/before/teacher-1440.png) | [보기](../ui-preview/after/teacher-1440.png) |

동일한 React 빌드에 기준 커밋의 CSS와 수정 CSS를 각각 적용했다. Chromium, 동일 화면 너비, 테스트 계정·문제·학습 상태, 동작 줄이기 설정을 사용했다. 외부 글꼴 요청을 차단해 동일한 로컬 폴백으로 비교했다. 우크라이나어 행은 학생 UI를 전환한 상태이며, 배정 문제에는 저장된 한국어 원문이 사용됐다.

## 구조와 렌더링 보존

| 비교 항목 | 결과 |
| --- | --- |
| 한국어 풀이 | 360·390·768·1280·1440px에서 화면별 DOM 요소 60개의 순서, 문구, 좌표 및 치수 일치 |
| 우크라이나어 UI 풀이 | 768px에서 DOM 요소 60개 일치 |
| 과제 목록과 키패드 | 390px에서 목록 요소 34개와 키패드 열린 화면 요소 80개 일치 |
| Konva 작업 화면 | 라이트 1280·1440px, 다크 1440px에서 요소 279개 일치 |
| 교사 대시보드 | 1440px에서 요소 129개 일치 |
| 캔버스 픽셀 | 학생 풀이 6개, Konva 3개, 각도기 SVG 1개 비교에서 변경 픽셀 0개 |

학생 캔버스 비교 이미지에는 문제와 입력 슬롯이 포함된다. [한국어 전](../ui-preview/before/student-ko-390-canvas.png) · [한국어 후](../ui-preview/after/student-ko-390-canvas.png) · [우크라이나어 UI 전](../ui-preview/before/student-uk-768-canvas.png) · [우크라이나어 UI 후](../ui-preview/after/student-uk-768-canvas.png)

## 대비와 상태

WCAG 상대 휘도를 사용해 수정된 대표 색상 조합을 측정했다. 기존 선택 속성, 정오답 문구와 아이콘을 유지한다. [WCAG 2.2](https://www.w3.org/TR/WCAG22/)

| 조합 | 대비 |
| --- | ---: |
| 라이트 본문 / 앱 배경 | 11.93:1 |
| 라이트 약한 텍스트 / 보조 표면 | 4.70:1 |
| 흰 글자 / 주요 버튼 | 5.27:1 |
| 정답·오답 텍스트 / 피드백 표면 | 4.60:1 / 5.58:1 |
| 라이트 입력 경계 / 기본 표면 | 3.34:1 |
| 다크 본문 / 기본 표면 | 12.97:1 |
| 다크 약한 텍스트 / 보조 표면 | 5.90:1 |
| 다크 포커스 / 보조 표면 | 6.50:1 |

## 테스트와 빌드

- 학생 앱과 에디터 TypeScript 타입 검사 통과. 학생 Vitest 17개와 교사 API 테스트 6개 통과.
- 학생 Vite 빌드와 Django 학생 웹 번들 동기화, Konva·교사 Vite 빌드와 인코딩 검사 통과. Vite는 기존 대형 청크 경고를 출력했다.
- Konva 도구 모음, 42개 도형 프리셋, 요소 편집, JSON·힌트·정답 검수, 학생 미리보기의 입력·채점·복귀 테스트 통과.
- 받아올림 숫자칸의 자동 포커스 이동, 모바일 키패드, 붙여넣기, 정오답 및 에디터 테마 전환을 브라우저에서 확인했다.
- 키보드로 객관식 선택·제출과 정답 피드백을 확인했다. 각도기 위젯의 그리기·초기화도 양쪽 CSS에서 동작했다.
- 동일 Django 테스트 DB를 사용한 React 학생 브라우저 검증에서 로그인, 키패드 입력, 10문항 답안 제출, 과제 제출과 교사 측 채점 기록을 확인했다.
- 렌더러, 답안 입력, 위젯, 다국어 레이아웃 및 학생·에디터 계약을 대상으로 한 Python 회귀 46개 통과.
- 전체 Python 회귀는 변경 전 시작한 실행에서 467개 통과, 4개 건너뜀, 10개 실패. 실패는 콘텐츠 아티팩트 조회·빌드·저장 관련 기존 테스트에서 발생했다.
- 기존 학생 브라우저 테스트 두 건은 변경 전후 모두 Flutter 시절 로그인·학년 선택 셀렉터에서 중단됐다. 기존 교사 브라우저 테스트도 변경 전후 모두 교사 CRUD·결과 확인 뒤 편집기 파일 선택 셀렉터에서 중단됐다.
- 기존 긴 답안 붙여넣기 테스트에서는 변경 전후 모두 입력값이 4자리로 잘려 동일한 단언이 실패했다. 학생·에디터 동등성 테스트는 세 객관식 문제의 선택·채점을 통과한 뒤, 긴 선택지 문제의 데스크톱 측면 키패드 위치 대기에서 변경 전후 모두 중단됐다.

## 검증 범위와 후속 확인

시각 비교는 보고서의 표본 화면과 문제를 대상으로 했다. 3D 컨트롤은 Vitest로 확인했고 브라우저 GPU 기반 3D 픽셀 비교와 iOS·Android 실기기 검증은 남아 있다. 모든 보조 화면과 상태 조합에 대한 WCAG 전수 감사도 별도 확인이 필요하다. 다음 회귀 작업에서 기존 학생·교사 브라우저 셀렉터를 현재 화면에 맞추고 실제 기기와 더 많은 위젯 문항을 비교 대상에 포함할 수 있다.

## 수정 파일

- [학생 앱 CSS](../../apps/mobile/src/styles.css)
- [학생 렌더러 공통 토큰 및 CSS](../../packages/student-renderer/src/tokens.css)
- [Konva 에디터 CSS](../../src/modu_math_web/editor_next/src/styles.css)
- [교사 화면 CSS](../../src/modu_math_web/editor_next/src/teacher/teacher.css)
- Django가 직접 제공하는 빌드 CSS [Konva](../../src/modu_math_web/editor_next/static/editor_next/konva_assets/editor-konva.css) · [교사](../../src/modu_math_web/editor_next/static/editor_next/konva_assets/teacher.css)
- [디자인 기준](../../design-system/onswim-edu/MASTER.md), 이 보고서와 전후 스크린샷
