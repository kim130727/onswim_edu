# 온쉼에듀 AI 선생님 튜터 에이전트 기획안

> 상태: **Planned** (Phase 1 대화형 UI·규칙 기반 조언은 **Implemented**, Phase 2~3 AI 에이전트 연동은 **Planned**)  
> 대상: 학생앱(`apps/mobile` · `ChatQuizSession`), Supabase Edge Functions, 문항 은행(`published_problems` / `problem_answer_keys`)

---

## 1. 비전과 목표

학생이 자신의 고정 Open Peeps 캐릭터로 다양한 선생님 캐릭터들과 5~10문제씩 대화하며 풀고, 막히거나 틀렸을 때 **진짜 옆에서 지켜보는 선생님처럼 핀포인트 풀이 조언과 맞춤형 학습 피드백을 제공하는 AI 수학 튜터 에이전트**를 구축한다.

- **경험 목표**: 딱딱한 문제집이 아닌 1:1 튜터링 대화 경험
- **교육 목표**: 정답을 바로 알려주지 않고 스스로 답을 도출하도록 유도하는 스캐폴딩(Scaffolding)
- **운영 목표**: 결정론적 수학 채점으로 오류 0% 유지 + 경량 하이브리드 호출로 저비용·고속 응답

---

## 2. 현재 구현 상태 vs 향후 계획

| 구분 | 내용 | 상태 |
| --- | --- | --- |
| 대화형 UI & 캐릭터 | 회원 고정 Open Peeps 캐릭터, 8명의 오른쪽 시선 선생님, 대면 표정 리액션, 전체 폭 컬러 대화창 | **Implemented** |
| 학생 직접 입력 풀이판 | 캔버스 직접 입력·비교 기호·객관식 자동 복구 및 학생 쪽(오른쪽) 풀이판 배치 | **Implemented** |
| 규칙 기반 풀이 조언 | 유형별 2단계 풀이 전략 조언(`buildTutorAdviceList`) 및 종료 후 점수·강/약점 리포트 | **Implemented** |
| 오답 핀포인트 AI 코칭 | Supabase Edge Function + LLM이 학생 오답·빈칸별 입력값·`semantic`을 분석해 맞춤 힌트 생성 | **Planned (Phase 2)** |
| 종료 후 AI 학습 리포트 | 5~10문제 풀이 이력을 종합해 선생님 페르소나로 따뜻한 피드백 편지 작성 | **Planned (Phase 2)** |
| 적응형(Adaptive) 출제 | 연속 오답 시 보충 개념 문항 자동 제시, 우수 성취 시 심화 문항 추천 | **Planned (Phase 3)** |

---

## 3. 핵심 설계 원칙 4가지

### 3.1 채점은 100% 결정론적 엔진, AI는 코칭만 담당 (Hybrid)
- LLM은 단순 산수나 자리값 계산에서도 환각(hallucination)을 일으킬 수 있다.
- **정오답 판정**은 기존처럼 Supabase Edge Function(`grade-practice`)과 비공개 `problem_answer_keys`가 100% 담당한다.
- **AI 에이전트**는 서버 측에서만 비공개 정답/해설·문항 `semantic`·학생의 실제 오답을 받아 **힌트와 격려 문장만 생성**한다. (정답 원문은 클라이언트에 절대 노출하지 않는다.)

### 3.2 빈칸별 오답 분석 + 정답 스포일러 방지 (3단계 스캐폴딩)
- 다중 빈칸 문항(예: `217 + 542` 세로셈에서 학생이 `[9, 50, 700, 750]` 입력)의 경우, **어느 칸은 맞았고 어느 칸에서 실수했는지**를 에이전트에 전달해 정확히 짚어준다.
- 학생이 직접 *"정답 알려줘"*를 요청해도 답을 바로 노출하지 않고 3단계로 유도한다:
  1. **1단계 (조건 짚기)**: 문제의 핵심 조건·자리·단위 확인
  2. **2단계 (오답 원인 진단)**: 학생이 쓴 답과 정답 사이의 구체적 차이(받아올림 누락, 부호 반전 등)를 암시
  3. **3단계 (유사 예시 유도)**: 숫자를 더 작게 바꾼 유사 예시로 풀이 원리를 스스로 깨닫게 유도

### 3.3 비용과 속도 최적화 (선택적 LLM 호출)
- 매 턴마다 LLM을 부르면 응답 지연(2~3초)과 API 비용이 커진다.
- **로컬 0원 처리**: 인사, 정답 칭찬, 다음 문제 전환, 기본 UI 리액션
- **AI 에이전트 호출 시점 (3가지로 한정)**:
  1. 학생이 **오답**을 제출하고 `풀이 조언 듣기`를 눌렀을 때
  2. 풀이 중 막혀서 `선생님 조언 듣기`를 눌렀을 때
  3. 5~10문제 세트 종료 후 **종합 피드백 편지** 생성 시
- 모델 선택: 응답 속도와 비용 효율이 뛰어난 경량 모델(예: Gemini Flash 계열) 우선 적용.

### 3.4 선생님별 페르소나 & 초·중등 안전 가드레일
- 현재 8명의 Open Peeps 선생님 캐릭터에 각자 말투와 성격을 부여해 선택의 재미를 제공한다:
  - 예: `민지 쌤`(차분하고 꼼꼼한 설명형), `준호 쌤`(유쾌한 응원형), `서연 쌤`(질문 유도형), `도윤 쌤`(핵심 요약형) 등
- **안전 가드레일**:
  - 초·중등 수학 학습 외 주제(일상 잡담, 부적절한 질문 등)는 정중히 수학 풀이로 되돌리는 시스템 프롬프트 적용
  - 사용자 자유 텍스트 입력 도입 시 입력 길이 제한 및 호출 횟수 제한(Rate Limit: 문항당 최대 3회, 세션당 최대 10회)

---

## 4. 시스템 아키텍처 및 데이터 흐름

```mermaid
sequenceDiagram
    participant Student as 학생앱 (ChatQuizSession)
    participant Grade as Supabase Edge (grade-practice)
    participant Tutor as Supabase Edge (tutor-coach)
    participant DB as Supabase DB (published_problems / problem_answer_keys)
    participant LLM as LLM API (Gemini Flash)

    Student->>Grade: 답안 제출 (problem_id, submitted_answer)
    Grade->>DB: 비공개 정답 조회 및 채점
    Grade-->>Student: is_correct (true/false)

    alt 오답 또는 "선생님 조언 듣기" 클릭
        Student->>Tutor: 조언 요청 (problem_id, submitted_answer, hint_level, tutor_id)
        Tutor->>DB: 문항 prompt/semantic + 비공개 answer_spec 조회
        Tutor->>LLM: 시스템 프롬프트(페르소나+스포일러 금지) + 오답 비교 컨텍스트
        LLM-->>Tutor: 1~2문장 맞춤 조언 + 추천 표정(mood)
        Tutor-->>Student: { message, mood, next_hint_available }
        Student->>Student: 선생님 조언 말풍선 + Open Peeps 표정 업데이트
    end
```

---

## 5. Edge Function API 계약 초안 (`tutor-coach`)

### 요청 (`POST /functions/v1/tutor-coach`)
```json
{
  "mode": "hint",
  "problem_numeric_id": 12,
  "revision": "r1",
  "tutor_id": "tutor-minji",
  "student_name": "하린",
  "locale": "ko",
  "hint_level": 1,
  "submitted_answer": ["9", "50", "700", "750"],
  "previous_hints": []
}
```

### 응답 (`200 OK`)
```json
{
  "message": "하린아, 일의 자리 9와 십의 자리 50, 백의 자리 700은 정말 잘 구했어! 마지막 전체 합계에서 일의 자리 9를 다시 더해 볼까?",
  "mood": "ask",
  "hint_level": 1,
  "has_more_hints": true,
  "fallback": false
}
```

- **장애 폴백 계약**: LLM API 타임아웃(예: 4초 초과) 또는 오류 발생 시, 에러 화면 대신 기존 로컬 규칙 기반 `buildTutorAdviceList()` 응답으로 매끄럽게 폴백한다(`fallback: true`).

---

## 6. 단계별 실행 로드맵

### Phase 1 — 대화형 기반 완성 (**Implemented**)
- Open Peeps 회원 고정 캐릭터 + 8명 선생님 대면 UI
- 캔버스 직접 입력/객관식 자동 복구 및 학생 쪽 풀이판 배치
- 유형별 규칙 기반 2단계 조언 + 종료 후 점수·강/약점 리포트

### Phase 2 — 오답 핀포인트 AI 튜터 & 종합 피드백 (**Planned · 최우선**)
- Supabase Edge Function `tutor-coach` 구현 및 비밀키(`GEMINI_API_KEY` 등) 서버 환경변수 등록
- `ChatQuizSession`의 `선생님 조언 듣기`를 `tutor-coach` 호출로 연결 (실패 시 로컬 규칙 폴백)
- 세션 종료 시 5~10문제 오답 패턴을 요약하는 **선생님의 AI 학습 편지** 말풍선 추가
- **검증 기준**:
  - 정답 노출 금지 테스트 (힌트 1~2단계에서 최종 정답 숫자 직접 출력 여부 자동 점검)
  - 다중 빈칸 오답(세로셈·분수·비교 기호) 10종 샘플에서 오답 지점 정확도 검토
  - Edge Function 실패 시 로컬 힌트 폴백 동작 회귀 테스트

### Phase 3 — 적응형(Adaptive) 출제 에이전트 (**Planned · 장기**)
- 학생별 유형 숙달도(최근 20문항 정답률·첫 시도율·힌트 사용 횟수)를 Supabase DB에 누적
- 세션 도중 연속 오답 감지 시: 에이전트가 *"잠깐! 비슷한 조금 더 쉬운 문제로 연습하고 다시 도전해 볼까?"* 제안 후 동적 보충 문항 삽입
- 연속 1차 정답 시: *"너무 잘한다! 살짝 더 도전적인 문제도 풀어볼래?"* 제안 후 응용 문항 추천
- 학부모·교사용 주간 취약 유형 리포트 연동

---

## 7. 리스크 및 대응

| 리스크 | 영향 | 대응 방안 |
| --- | --- | --- |
| AI가 정답을 직접 말해버림 | 학습 효과 저하 | 시스템 프롬프트 금지 규칙 + 응답 텍스트에 최종 정답 문자열 포함 여부 후처리 필터 |
| LLM 응답 지연 또는 장애 | 학생 풀이 흐름 끊김 | 4초 타임아웃 + 즉시 로컬 규칙 기반 조언(`buildTutorAdviceList`) 폴백 |
| API 호출 비용 증가 | 운영비 부담 | 정답 턴은 로컬 처리, 힌트/리포트만 경량 모델 호출 + 문항·일일 Rate Limit 적용 |
| 초등학생의 주제 이탈 질문 | 안전/품질 이슈 | Phase 2까지는 버튼 기반 요청(자유 채팅 비활성화)으로 안전성 100% 확보, 자유 질문은 가드레일 검증 후 Phase 3에서 도입 |
