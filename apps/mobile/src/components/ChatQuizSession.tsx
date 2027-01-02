import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AnswerInputPanel,
  InlineMathText,
  RendererCanvas,
  YuseongMark,
  isAnswerComplete,
  normalizeProblemContent,
  normalizeSubmissionAnswer,
  prepareCanvasRenderer,
  translateStudent,
  type NormalizedStudentItem,
  type StudentLocale,
  type StudentProblemContent,
} from "@modu/student-renderer";
import {
  OPEN_PEEP_TUTORS,
  peepSvgToDataUri,
  pickRandomPeepPair,
  type OpenPeepCharacter,
  type PeepMood,
} from "../assets/openPeepsPresets";
import { ProblemSkeleton } from "./LoadingSkeleton";
import { ProblemLoadError } from "./ProblemLoadError";
import type { ProblemListItem, StudentApiClient } from "../services/api";
import "./ChatQuizSession.css";

export interface ChatQuizSessionProps {
  api: StudentApiClient;
  locale: StudentLocale;
  problemLanguage?: StudentLocale;
  list: ProblemListItem[];
  startIndex: number;
  scope: "public" | "class";
  classroomId: number | null;
  sessionSize?: number;
  characterSeed?: number;
  tutorId?: string;
  onBack: () => void;
  onSwitchToClassic?: (listIndex: number) => void;
  onCorrectSolved?: () => void;
}

interface ChatAttempt {
  displayAnswer: string;
  correct: boolean;
}

interface ChatTurnState {
  listIndex: number;
  meta: ProblemListItem;
  loadState: "loading" | "loaded" | "error";
  content: StudentProblemContent | null;
  attempts: ChatAttempt[];
  hintsShown: number;
  status: "active" | "correct" | "skipped";
  canvasExpanded: boolean;
}

export interface ChatSessionReport {
  total: number;
  correctCount: number;
  firstTryCount: number;
  score: number;
  strengths: string[];
  weaknesses: string[];
}

function problemTopicLabel(meta: ProblemListItem, locale: StudentLocale): string {
  const candidate =
    meta.problem_type ||
    meta.topic ||
    meta.sub_unit ||
    meta.unit_category ||
    meta.category ||
    meta.title;
  if (candidate && candidate.trim()) return candidate.trim();
  return locale === "uk" ? "Математика" : "기본 유형";
}

function formatAnswerDisplay(value: unknown, item: NormalizedStudentItem): string {
  const values = Array.isArray(value) ? value : [value];
  const labels = values
    .map((entry, idx) => {
      const raw = entry == null ? "" : String(entry).trim();
      if (!raw) return "";
      const field = item.fields[idx] ?? item.fields[0];
      const matched = field?.choices.find((c) => c.value === raw || c.choice_id === raw);
      if (matched) return matched.label;
      if (item.canvasSelect) {
        const canvasChoice = item.canvasChoices.find(
          (c) => c.value === raw || c.choice_id === raw,
        );
        if (canvasChoice?.label) return canvasChoice.label;
      }
      return raw;
    })
    .filter(Boolean);
  return labels.join(", ");
}

export function buildChatSessionReport(
  turns: ChatTurnState[],
  locale: StudentLocale,
): ChatSessionReport {
  const total = turns.length;
  const correctCount = turns.filter((t) => t.status === "correct").length;
  const firstTryCount = turns.filter(
    (t) => t.status === "correct" && t.attempts.length === 1 && t.attempts[0]?.correct,
  ).length;
  const score = total > 0 ? Math.round((correctCount / total) * 100) : 0;

  const byTopic = new Map<string, { total: number; correct: number; firstTry: number }>();
  for (const turn of turns) {
    const topic = problemTopicLabel(turn.meta, locale);
    const stat = byTopic.get(topic) ?? { total: 0, correct: 0, firstTry: 0 };
    stat.total += 1;
    if (turn.status === "correct") stat.correct += 1;
    if (turn.status === "correct" && turn.attempts.length === 1) stat.firstTry += 1;
    byTopic.set(topic, stat);
  }

  const strengths: string[] = [];
  const weaknesses: string[] = [];

  for (const [topic, stat] of byTopic.entries()) {
    const rate = stat.correct / stat.total;
    if (stat.correct > 0 && rate >= 0.7) {
      strengths.push(`${topic} (${stat.correct}/${stat.total})`);
    }
    if (stat.correct < stat.total || stat.firstTry < stat.total) {
      const missed = stat.total - stat.correct;
      const retried = stat.correct - stat.firstTry;
      if (missed > 0) {
        weaknesses.push(
          locale === "uk"
            ? `${topic} (помилок: ${missed})`
            : `${topic} (오답 ${missed}문항)`,
        );
      } else if (retried > 0) {
        weaknesses.push(
          locale === "uk"
            ? `${topic} (повторні спроби: ${retried})`
            : `${topic} (재시도 ${retried}문항)`,
        );
      }
    }
  }

  return { total, correctCount, firstTryCount, score, strengths, weaknesses };
}

function getCharacterName(character: OpenPeepCharacter, locale: StudentLocale): string {
  return locale === "uk" ? character.nameUk : character.nameKo;
}

export function buildTutorAdviceList(
  item: NormalizedStudentItem | null,
  meta: ProblemListItem,
  locale: StudentLocale,
): string[] {
  const ko = locale !== "uk";
  const raw = (item?.rawContent ?? {}) as Record<string, unknown>;
  const explicitHints: string[] = [];
  if (typeof raw.hint === "string" && raw.hint.trim()) {
    explicitHints.push(raw.hint.trim());
  }
  if (Array.isArray(raw.hints)) {
    for (const h of raw.hints) {
      if (typeof h === "string" && h.trim()) explicitHints.push(h.trim());
    }
  }
  if (explicitHints.length > 0) return explicitHints;

  const corpus = [
    item?.problemType ?? "",
    meta.problem_type ?? "",
    meta.category ?? "",
    meta.topic ?? "",
    item?.prompt ?? "",
    meta.title ?? "",
  ]
    .join(" ")
    .toLowerCase();

  if (/vertical_addition|부분합|덧셈|addition/.test(corpus)) {
    return ko
      ? [
          "일의 자리, 십의 자리, 백의 자리를 각각 맞추어 계산해 보세요. 받아올림이 생기는지 꼭 확인해 봐요!",
          "부분합을 차례대로 적은 뒤 마지막에 모두 더해 검산하면 실수를 줄일 수 있어요.",
        ]
      : [
          "Вирівняй розряди одиниць, десятків і сотень та обчислюй по черзі.",
          "Перевір, чи є перехід через десяток, і ще раз перерахуй підсумкову суму.",
        ];
  }
  if (/subtraction|뺄셈/.test(corpus)) {
    return ko
      ? [
          "같은 자리 숫자끼리 맞추어 빼 보세요. 위 숫자가 작으면 앞 자리에서 10을 받아내림해야 해요.",
          "구한 답에 뺀 수를 다시 더해 원래 수가 나오는지 검산해 보세요!",
        ]
      : [
          "Віднімай по розрядах, починаючи з одиниць. Якщо потрібно, позич десяток.",
          "Перевір результат додаванням: різниця плюс від’ємник має дати зменшуване.",
        ];
  }
  if (/multiplication|곱셈|나눗셈|division/.test(corpus)) {
    return ko
      ? [
          "먼저 식에서 어떤 수와 어떤 수를 곱하거나 나누는지 정리해 보세요.",
          "어림짐작으로 답의 크기가 대략 얼마쯤 될지 먼저 생각해 보면 실수를 쉽게 찾을 수 있어요!",
        ]
      : [
          "Визнач, які числа потрібно помножити або поділити за умовою.",
          "Спочатку оціни приблизний результат, щоб легко перевірити відповідь.",
        ];
  }
  if (/comparison|크기 비교|부등호/.test(corpus)) {
    return ko
      ? [
          "양쪽의 값을 각각 먼저 계산하거나 가장 큰 자리 숫자부터 차례대로 비교해 보세요.",
          "왼쪽이 크면 >, 같으면 =, 오른쪽이 크면 < 기호를 골라 넣으면 돼요!",
        ]
      : [
          "Спочатку обчисли значення з обох сторін або порівняй цифри зі старшого розряду.",
          "Обери > якщо ліворуч більше, = якщо рівні, або < якщо більше праворуч.",
        ];
  }
  if (/number_line|수직선/.test(corpus)) {
    return ko
      ? [
          "수직선에서 큰 눈금 사이가 몇 칸으로 나누어져 있는지 먼저 세어 보세요.",
          "한 칸의 크기를 구한 뒤, 시작 눈금에서 몇 칸 이동했는지 세면 정확한 수를 찾을 수 있어요!",
        ]
      : [
          "Порахуй, на скільки рівних частин поділено відрізок між великими поділками.",
          "Визнач ціну однієї поділки й відрахуй потрібну кількість кроків.",
        ];
  }
  if (/fraction|분수|decimal|소수/.test(corpus)) {
    return ko
      ? [
          "전체가 몇 등분 되어 있는지(분모)와 색칠되거나 선택된 부분(분자), 또는 소수점 자리를 먼저 확인해 보세요.",
          "단위 크기와 소수점 위치를 한 번 더 점검하면 정확하게 답을 찾을 수 있어요!",
        ]
      : [
          "Перевір, на скільки рівних частин поділено ціле або де стоїть десяткова кома.",
          "Ще раз звір чисельник, знаменник та одиниці вимірювання.",
        ];
  }
  if (/perimeter|area|도형|둘레|넓이|각도/.test(corpus)) {
    return ko
      ? [
          "그림에 표시된 변의 길이와 조건을 먼저 모두 찾아 적어 보세요.",
          "둘레는 모든 변의 합, 넓이는 가로×세로처럼 도형의 성질을 차근차근 적용해 보세요!",
        ]
      : [
          "Спочатку знайди на малюнку всі задані довжини сторін та кути.",
          "Застосуй формулу периметра чи площі крок за кроком і перевір одиниці.",
        ];
  }
  if (item?.canvasInputs && item.fields.length > 1) {
    return ko
      ? [
          `빈칸이 모두 ${item.fields.length}개예요. 위에서부터 한 칸씩 차근차근 채워 보세요.`,
          "각 빈칸이 어떤 자리나 조건을 뜻하는지 그림과 함께 다시 확인해 보면 답이 보여요!",
        ]
      : [
          `У завданні ${item.fields.length} порожніх клітинок — заповнюй їх по черзі.`,
          "Перевір за малюнком, що саме означає кожна клітинка.",
        ];
  }
  return ko
    ? [
        "문제에서 주어진 숫자와 조건에 밑줄 긋듯 핵심을 먼저 찾아보세요.",
        "구하려는 것이 무엇인지 다시 읽고, 한 단계씩 식을 세워 계산해 보면 답을 찾을 수 있어요!",
      ]
    : [
        "Виділи в умові всі відомі числа та головне запитання задачі.",
        "Розв’язуй крок за кроком і перевір, чи відповідає число запитанню.",
      ];
}

export const ChatQuizSession: React.FC<ChatQuizSessionProps> = ({
  api,
  locale,
  list,
  startIndex,
  scope,
  sessionSize,
  characterSeed,
  tutorId,
  onBack,
  onSwitchToClassic,
  onCorrectSolved,
}) => {
  const remainingCount = Math.max(1, list.length - startIndex);
  const defaultTargetCount = sessionSize
    ? Math.min(remainingCount, Math.max(1, sessionSize))
    : Math.min(remainingCount, remainingCount >= 5 ? 5 : remainingCount);

  const [targetCount, setTargetCount] = useState<number>(defaultTargetCount);
  const [pairSeed, setPairSeed] = useState<number | undefined>(characterSeed);
  const [pair, setPair] = useState(() => pickRandomPeepPair(characterSeed, tutorId));
  const [turns, setTurns] = useState<ChatTurnState[]>([]);
  const [activeAnswer, setActiveAnswer] = useState<unknown>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [sessionDone, setSessionDone] = useState(false);

  const feedEndRef = useRef<HTMLDivElement>(null);
  const loadSeqRef = useRef(0);
  const submissionRef = useRef(false);

  const sessionSlice = useMemo(
    () => list.slice(startIndex, startIndex + Math.min(remainingCount, targetCount)),
    [list, remainingCount, startIndex, targetCount],
  );

  const usesSnapshot = scope === "public" && api.usesPublicProblemSnapshot;

  const loadTurnProblem = useCallback(
    async (turnIdx: number, meta: ProblemListItem, listIndex: number) => {
      const seq = ++loadSeqRef.current;
      setTurns((prev) => {
        const next = prev.map((t, idx) =>
          idx < turnIdx ? { ...t, canvasExpanded: false } : t,
        );
        const entry: ChatTurnState = {
          listIndex,
          meta,
          loadState: "loading",
          content: null,
          attempts: [],
          hintsShown: 0,
          status: "active",
          canvasExpanded: true,
        };
        if (next[turnIdx]) {
          next[turnIdx] = entry;
          return next;
        }
        return [...next, entry];
      });
      setActiveAnswer(null);
      setErrorMessage(null);
      try {
        const content =
          usesSnapshot || (scope === "public" && api.usesContentGateway)
            ? await api.getStudentProblem(meta.id, { scope, live: false })
            : await api.getStudentProblem(meta.id);
        if (loadSeqRef.current !== seq) return;
        setTurns((prev) =>
          prev.map((t, idx) =>
            idx === turnIdx ? { ...t, loadState: "loaded", content } : t,
          ),
        );
      } catch {
        if (loadSeqRef.current !== seq) return;
        setTurns((prev) =>
          prev.map((t, idx) =>
            idx === turnIdx ? { ...t, loadState: "error" } : t,
          ),
        );
      }
    },
    [api, scope, usesSnapshot],
  );

  const rerollTutorOnly = useCallback(() => {
    setPair((prev) => {
      const currentIdx = OPEN_PEEP_TUTORS.findIndex((t) => t.id === prev.tutor.id);
      const nextTutor = OPEN_PEEP_TUTORS[(currentIdx + 1) % OPEN_PEEP_TUTORS.length];
      return { tutor: nextTutor, student: prev.student };
    });
  }, []);

  const startSession = useCallback(
    (rerollCharacters = false) => {
      if (rerollCharacters) {
        const nextSeed = (pairSeed ?? Math.floor(Math.random() * 1000)) + 1;
        setPairSeed(nextSeed);
        rerollTutorOnly();
      }
      setSessionDone(false);
      setTurns([]);
      setActiveAnswer(null);
      setErrorMessage(null);
      const first = sessionSlice[0];
      if (first) {
        void loadTurnProblem(0, first, startIndex);
      }
    },
    [loadTurnProblem, pairSeed, sessionSlice, startIndex],
  );

  useEffect(() => {
    const first = sessionSlice[0];
    setSessionDone(false);
    setTurns([]);
    setActiveAnswer(null);
    setErrorMessage(null);
    if (first) {
      void loadTurnProblem(0, first, startIndex);
    }
    return () => {
      loadSeqRef.current += 1;
    };
  }, [loadTurnProblem, sessionSlice, startIndex]);

  const activeTurnIndex = turns.length - 1;
  const activeTurn = turns[activeTurnIndex] ?? null;

  const normalizedItems = useMemo(
    () =>
      turns.map((turn) =>
        turn.loadState === "loaded" && turn.content
          ? normalizeProblemContent(turn.content, turn.meta.id)
          : null,
      ),
    [turns],
  );

  const preparedRenderers = useMemo(
    () => normalizedItems.map((item) => (item ? prepareCanvasRenderer(item) : null)),
    [normalizedItems],
  );

  const activeItem = activeTurnIndex >= 0 ? normalizedItems[activeTurnIndex] : null;
  const activeTurnSolvedOrSkipped =
    activeTurn != null && activeTurn.status !== "active";
  const lastAttempt = activeTurn?.attempts[activeTurn.attempts.length - 1] ?? null;

  useEffect(() => {
    if (typeof feedEndRef.current?.scrollIntoView === "function") {
      feedEndRef.current.scrollIntoView({ behavior: "smooth", block: "end" });
    }
  }, [turns.length, activeTurn?.attempts.length, sessionDone]);

  const advanceToNext = useCallback(
    (markSkipped = false) => {
      if (submissionRef.current) return;
      if (markSkipped && activeTurnIndex >= 0) {
        setTurns((prev) =>
          prev.map((t, idx) =>
            idx === activeTurnIndex ? { ...t, status: "skipped", canvasExpanded: false } : t,
          ),
        );
      }
      const nextTurnIdx = activeTurnIndex + 1;
      const nextMeta = sessionSlice[nextTurnIdx];
      if (!nextMeta) {
        setTurns((prev) => prev.map((t) => ({ ...t, canvasExpanded: false })));
        setSessionDone(true);
        return;
      }
      void loadTurnProblem(nextTurnIdx, nextMeta, startIndex + nextTurnIdx);
    },
    [activeTurnIndex, loadTurnProblem, sessionSlice, startIndex],
  );

  const handleSubmit = async (submittedValue = activeAnswer) => {
    if (
      !activeTurn ||
      !activeItem ||
      submissionRef.current ||
      activeTurn.status !== "active" ||
      !isAnswerComplete(submittedValue, activeItem.fields)
    ) {
      return;
    }
    submissionRef.current = true;
    setSubmitting(true);
    setErrorMessage(null);
    const displayAnswer = formatAnswerDisplay(submittedValue, activeItem);
    try {
      const normalized = normalizeSubmissionAnswer(submittedValue, activeItem.fields.length);
      const res = await api.submitPracticeAttempt({
        problem: activeTurn.meta.id,
        submitted_answer: normalized,
        content_revision: activeItem.revision || undefined,
      });
      const isCorrect = Boolean(res.is_correct);
      setTurns((prev) =>
        prev.map((t, idx) =>
          idx === activeTurnIndex
            ? {
                ...t,
                attempts: [...t.attempts, { displayAnswer, correct: isCorrect }],
                status: isCorrect ? "correct" : "active",
              }
            : t,
        ),
      );
      if (isCorrect) {
        onCorrectSolved?.();
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : translateStudent(locale, "error"),
      );
    } finally {
      submissionRef.current = false;
      setSubmitting(false);
    }
  };

  const report = useMemo(
    () => (sessionDone ? buildChatSessionReport(turns, locale) : null),
    [locale, sessionDone, turns],
  );

  // Determine character moods so both avatars react live while facing each other
  const { tutorMood, studentMood } = useMemo<{
    tutorMood: PeepMood;
    studentMood: PeepMood;
  }>(() => {
    if (sessionDone && report) {
      return report.score >= 70
        ? { tutorMood: "happy", studentMood: "happy" }
        : { tutorMood: "ask", studentMood: "neutral" };
    }
    if (activeTurn?.status === "correct") {
      return { tutorMood: "happy", studentMood: "happy" };
    }
    if (lastAttempt && !lastAttempt.correct) {
      return { tutorMood: "neutral", studentMood: "oops" };
    }
    return { tutorMood: "ask", studentMood: "neutral" };
  }, [activeTurn?.status, lastAttempt, report, sessionDone]);

  const tutorName = getCharacterName(pair.tutor, locale);
  const studentName = getCharacterName(pair.student, locale);

  const canSubmit = Boolean(
    !sessionDone &&
      activeTurn &&
      activeTurn.status === "active" &&
      activeItem &&
      !submitting &&
      isAnswerComplete(activeAnswer, activeItem.fields),
  );

  const activeFieldValues = useMemo(() => {
    if (!activeItem?.canvasInputs) return null;
    return Array.from({ length: activeItem.fields.length }, (_, i) => {
      if (activeItem.fields.length === 1) {
        return activeAnswer != null ? String(activeAnswer) : "";
      }
      return Array.isArray(activeAnswer) && activeAnswer[i] != null
        ? String(activeAnswer[i])
        : "";
    });
  }, [activeAnswer, activeItem]);

  const activeSelectedChoices = useMemo(() => {
    const set = new Set<string>();
    if (Array.isArray(activeAnswer)) {
      for (const entry of activeAnswer) {
        if (entry != null && String(entry) !== "") set.add(String(entry));
      }
    } else if (activeAnswer != null && String(activeAnswer) !== "") {
      set.add(String(activeAnswer));
    }
    return set;
  }, [activeAnswer]);

  const handleCanvasChoiceTap = (choiceValue: string) => {
    if (!activeItem || submitting || activeTurn?.status !== "active") return;
    if (activeItem.canvasSelectMulti) {
      const next = new Set(activeSelectedChoices);
      if (next.has(choiceValue)) next.delete(choiceValue);
      else next.add(choiceValue);
      setActiveAnswer(next.size === 0 ? null : Array.from(next));
    } else {
      setActiveAnswer(choiceValue);
      void handleSubmit(choiceValue);
    }
  };

  const toggleCanvasExpand = (turnIdx: number) => {
    setTurns((prev) =>
      prev.map((t, idx) =>
        idx === turnIdx ? { ...t, canvasExpanded: !t.canvasExpanded } : t,
      ),
    );
  };

  const requestTutorHint = (turnIdx: number) => {
    const turn = turns[turnIdx];
    const item = normalizedItems[turnIdx];
    if (!turn) return;
    const advices = buildTutorAdviceList(item, turn.meta, locale);
    if (turn.hintsShown >= advices.length) return;
    setTurns((prev) =>
      prev.map((t, idx) =>
        idx === turnIdx ? { ...t, hintsShown: Math.min(advices.length, t.hintsShown + 1) } : t,
      ),
    );
  };

  const canOfferTen = remainingCount >= 10;

  return (
    <div className="chat-quiz-root" data-testid="chat-quiz-session">
      {/* Face-to-face Open Peeps character stage */}
      <header className="chat-quiz-stage" aria-label={locale === "uk" ? "Діалогова вікторина" : "대화형 문제 풀이"}>
        <div className="chat-quiz-actor is-tutor" data-testid="chat-tutor-actor">
          <div className="chat-quiz-actor-avatar" style={{ borderColor: pair.tutor.accent }}>
            <img
              src={peepSvgToDataUri(pair.tutor.faces[tutorMood])}
              alt={tutorName}
              data-facing="right"
              data-mood={tutorMood}
            />
          </div>
          <div className="chat-quiz-actor-meta">
            <span className="chat-quiz-actor-name">{tutorName}</span>
            <span className="chat-quiz-actor-role">
              {locale === "uk" ? "Ведучий" : "문제 출제"}
            </span>
          </div>
        </div>

        <div className="chat-quiz-stage-center">
          <span className="chat-quiz-progress-pill" data-testid="chat-quiz-progress">
            {Math.min(turns.length, sessionSlice.length)} / {sessionSlice.length}
          </span>
          <div className="chat-quiz-stage-actions">
            {canOfferTen && turns.length <= 1 && !sessionDone && (
              <button
                type="button"
                className="chat-quiz-mini-btn"
                onClick={() => setTargetCount((c) => (c === 5 ? 10 : 5))}
              >
                {targetCount === 5
                  ? locale === "uk"
                    ? "10 завдань"
                    : "10문제로 풀기"
                  : locale === "uk"
                    ? "5 завдань"
                    : "5문제로 풀기"}
              </button>
            )}
            <button
              type="button"
              className="chat-quiz-mini-btn"
              data-testid="chat-reroll-characters"
              onClick={rerollTutorOnly}
            >
              {locale === "uk" ? "Інший ведучий" : "선생님 바꾸기"}
            </button>
          </div>
        </div>

        <div className="chat-quiz-actor is-student" data-testid="chat-student-actor">
          <div className="chat-quiz-actor-avatar" style={{ borderColor: pair.student.accent }}>
            <img
              src={peepSvgToDataUri(pair.student.faces[studentMood])}
              alt={studentName}
              data-facing="left"
              data-mood={studentMood}
            />
          </div>
          <div className="chat-quiz-actor-meta">
            <span className="chat-quiz-actor-name">{studentName}</span>
            <span className="chat-quiz-actor-role">
              {locale === "uk" ? "Учень" : "답변"}
            </span>
          </div>
        </div>
      </header>

      {/* Scrollable chat feed */}
      <div className="chat-quiz-feed" role="log" aria-live="polite">
        {/* Greeting message from tutor */}
        <div className="chat-msg-row is-tutor">
          <div className="chat-msg-avatar">
            <img src={peepSvgToDataUri(pair.tutor.faces.neutral)} alt="" aria-hidden="true" />
          </div>
          <div className="chat-msg-body">
            <span className="chat-msg-sender">{tutorName}</span>
            <div className="chat-bubble">
              {locale === "uk"
                ? `Привіт, ${studentName}! Розв'яжемо разом ${sessionSlice.length} завдань?`
                : `안녕 ${studentName}! 오늘 ${sessionSlice.length}문제 같이 풀어볼까?`}
            </div>
          </div>
        </div>

        {turns.map((turn, turnIdx) => {
          const item = normalizedItems[turnIdx];
          const prepared = preparedRenderers[turnIdx];
          const isCurrent = turnIdx === activeTurnIndex && !sessionDone;
          const hasCanvas = Boolean(
            item &&
              item.showCanvas &&
              prepared &&
              Array.isArray(prepared.elements) &&
              prepared.elements.length > 0,
          );
          const isInteractiveCanvas = Boolean(item && (item.canvasInputs || item.canvasSelect));
          const advices = buildTutorAdviceList(item, turn.meta, locale);
          const shownAdvices = advices.slice(0, turn.hintsShown);
          const headingText = item ? item.prompt || item.title : turn.meta.title;
          const isLastTurn = turnIdx === sessionSlice.length - 1;

          const renderCanvasBlock = () => {
            if (!hasCanvas || !prepared || !item) return null;
            if (turn.canvasExpanded || isCurrent) {
              return (
                <div className="chat-problem-canvas-wrap">
                  <RendererCanvas
                    key={`chat-canvas-${item.id}-${item.revision}-${turnIdx}`}
                    renderer={prepared}
                    fieldValues={isCurrent ? activeFieldValues : null}
                    fields={item.fields}
                    locale={locale}
                    inputsEnabled={isCurrent && !submitting && turn.status === "active"}
                    onFieldsChanged={(nextValues, selected) => {
                      if (!isCurrent) return;
                      const nextVal = nextValues.length === 1 ? nextValues[0] : nextValues;
                      setActiveAnswer(nextVal);
                      if (selected) void handleSubmit(nextVal);
                    }}
                    canvasChoices={item.canvasSelect ? item.canvasChoices : []}
                    selectedChoices={isCurrent ? activeSelectedChoices : new Set()}
                    onChoiceTap={
                      isCurrent && item.canvasSelect ? handleCanvasChoiceTap : undefined
                    }
                    assetBaseUrl={api.apiBaseUrl}
                    maxCanvasHeight={360}
                    fitMode="natural"
                  />
                  {!isCurrent && (
                    <button
                      type="button"
                      className="chat-problem-canvas-toggle"
                      onClick={() => toggleCanvasExpand(turnIdx)}
                    >
                      {locale === "uk" ? "Сховати малюнок" : "그림 접기"}
                    </button>
                  )}
                </div>
              );
            }
            return (
              <button
                type="button"
                className="chat-problem-canvas-toggle"
                data-testid={`chat-expand-canvas-${turnIdx}`}
                onClick={() => toggleCanvasExpand(turnIdx)}
              >
                {locale === "uk" ? "Показати малюнок знову" : "그림 다시 보기"}
              </button>
            );
          };

          return (
            <React.Fragment key={`turn-${turn.meta.id}-${turnIdx}`}>
              {/* Tutor presents problem */}
              <div className="chat-msg-row is-tutor is-problem-turn" data-testid={`chat-problem-turn-${turnIdx}`}>
                <div className="chat-msg-avatar">
                  <img src={peepSvgToDataUri(pair.tutor.faces.ask)} alt="" aria-hidden="true" />
                </div>
                <div className="chat-msg-body">
                  <span className="chat-msg-sender">{tutorName}</span>
                  <div className="chat-bubble chat-problem-bubble">
                    <div className="chat-problem-header">
                      <span className="chat-problem-badge">
                        {locale === "uk" ? `Завдання ${turnIdx + 1}` : `문제 ${turnIdx + 1}`}
                      </span>
                      <span className="chat-problem-category">
                        {turn.meta.problem_id?.trim() ||
                          turn.content?.problem_id?.trim() ||
                          problemTopicLabel(turn.meta, locale)}
                      </span>
                    </div>

                    {turn.loadState === "loading" ? (
                      <ProblemSkeleton label={translateStudent(locale, "loading")} />
                    ) : turn.loadState === "error" || !item ? (
                      <ProblemLoadError
                        locale={locale}
                        onRetry={() => void loadTurnProblem(turnIdx, turn.meta, turn.listIndex)}
                      />
                    ) : (
                      <>
                        {headingText && (
                          <div className="chat-problem-prompt">
                            <InlineMathText text={headingText} />
                          </div>
                        )}
                        {!isInteractiveCanvas && renderCanvasBlock()}
                      </>
                    )}
                  </div>
                </div>
              </div>

              {/* Tutor step-by-step advice bubbles when requested */}
              {shownAdvices.map((advice, adviceIdx) => (
                <div
                  key={`advice-${turnIdx}-${adviceIdx}`}
                  className="chat-msg-row is-tutor"
                  data-testid={`chat-advice-bubble-${turnIdx}-${adviceIdx}`}
                >
                  <div className="chat-msg-avatar">
                    <img src={peepSvgToDataUri(pair.tutor.faces.ask)} alt="" aria-hidden="true" />
                  </div>
                  <div className="chat-msg-body">
                    <span className="chat-msg-sender">
                      {tutorName} · {locale === "uk" ? `Підказка ${adviceIdx + 1}` : `풀이 조언 ${adviceIdx + 1}`}
                    </span>
                    <div className="chat-bubble chat-advice-bubble">{advice}</div>
                  </div>
                </div>
              ))}

              {/* When the problem requires direct canvas input/selection, hand the canvas to the student side */}
              {turn.loadState === "loaded" && item && hasCanvas && isInteractiveCanvas && (
                <div
                  className="chat-msg-row is-student is-student-workspace"
                  data-testid={`chat-student-canvas-${turnIdx}`}
                >
                  <div className="chat-msg-body">
                    <span className="chat-msg-sender">
                      {studentName} · {locale === "uk" ? "Поле відповіді" : "직접 입력 풀이판"}
                    </span>
                    <div className="chat-bubble chat-student-canvas-card">
                      {renderCanvasBlock()}
                    </div>
                  </div>
                  <div className="chat-msg-avatar">
                    <img src={peepSvgToDataUri(pair.student.faces.neutral)} alt="" aria-hidden="true" />
                  </div>
                </div>
              )}

              {/* Student attempt bubbles + tutor reaction */}
              {turn.attempts.map((attempt, attIdx) => {
                const isLatestAttempt = attIdx === turn.attempts.length - 1;
                return (
                  <React.Fragment key={`attempt-${turnIdx}-${attIdx}`}>
                    <div className="chat-msg-row is-student" data-testid={`chat-answer-bubble-${turnIdx}-${attIdx}`}>
                      <div className="chat-msg-body">
                        <span className="chat-msg-sender">{studentName}</span>
                        <div className={`chat-bubble${attempt.correct ? "" : " is-wrong"}`}>
                          <span className="chat-answer-line">
                            {attempt.displayAnswer}
                            {attempt.correct && <YuseongMark size={16} />}
                          </span>
                        </div>
                      </div>
                      <div className="chat-msg-avatar">
                        <img
                          src={peepSvgToDataUri(
                            pair.student.faces[attempt.correct ? "happy" : "oops"],
                          )}
                          alt=""
                          aria-hidden="true"
                        />
                      </div>
                    </div>

                    <div className="chat-msg-row is-tutor">
                      <div className="chat-msg-avatar">
                        <img
                          src={peepSvgToDataUri(
                            pair.tutor.faces[attempt.correct ? "happy" : "neutral"],
                          )}
                          alt=""
                          aria-hidden="true"
                        />
                      </div>
                      <div className="chat-msg-body">
                        <span className="chat-msg-sender">{tutorName}</span>
                        <div className="chat-bubble">
                          {attempt.correct
                            ? attIdx === 0
                              ? locale === "uk"
                                ? "Правильно з першої спроби! Чудово!"
                                : "한 번에 정답이야! 아주 잘 풀었어."
                              : locale === "uk"
                                ? "Правильно! Молодець, що не здався."
                                : "정답이야! 끝까지 다시 풀어냈네."
                            : locale === "uk"
                              ? "Трохи не так. Спробуєш ще раз чи перейдемо далі?"
                              : "조금 아쉽네! 다시 한 번 풀어볼까, 아니면 다음 문제로 넘어갈까?"}

                          {isCurrent && isLatestAttempt && (
                            <div className="chat-reaction-actions">
                              {attempt.correct ? (
                                <button
                                  type="button"
                                  className="chat-inline-btn primary"
                                  data-testid="chat-next-btn"
                                  onClick={() => advanceToNext(false)}
                                >
                                  {isLastTurn
                                    ? locale === "uk"
                                      ? "Переглянути результат"
                                      : "결과 보기"
                                    : locale === "uk"
                                      ? "Наступне завдання"
                                      : "다음 문제"}
                                </button>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    className="chat-inline-btn"
                                    onClick={() => setActiveAnswer(null)}
                                  >
                                    {locale === "uk" ? "Спробувати ще" : "다시 풀기"}
                                  </button>
                                  {turn.hintsShown < advices.length && (
                                    <button
                                      type="button"
                                      className="chat-inline-btn"
                                      data-testid="chat-inline-hint-btn"
                                      onClick={() => requestTutorHint(turnIdx)}
                                    >
                                      {locale === "uk" ? "Отримати підказку" : "풀이 조언 듣기"}
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    className="chat-inline-btn primary"
                                    data-testid="chat-skip-btn"
                                    onClick={() => advanceToNext(true)}
                                  >
                                    {isLastTurn
                                      ? locale === "uk"
                                        ? "Завершити та переглянути результат"
                                        : "끝내고 결과 보기"
                                      : locale === "uk"
                                        ? "Далі"
                                        : "다음 문제로"}
                                  </button>
                                </>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  </React.Fragment>
                );
              })}
            </React.Fragment>
          );
        })}

        {/* Final tutor score & strength/weakness report */}
        {sessionDone && report && (
          <div className="chat-msg-row is-tutor" data-testid="chat-final-report">
            <div className="chat-msg-avatar">
              <img
                src={peepSvgToDataUri(pair.tutor.faces[report.score >= 70 ? "happy" : "ask"])}
                alt=""
                aria-hidden="true"
              />
            </div>
            <div className="chat-msg-body">
              <span className="chat-msg-sender">{tutorName}</span>
              <div className="chat-bubble chat-report-card">
                <div className="chat-report-score-row">
                  <span className="chat-report-score" data-testid="chat-report-score">
                    {report.score}
                    {locale === "uk" ? " балів" : "점"}
                  </span>
                  <span className="chat-report-sub">
                    {locale === "uk"
                      ? `${report.correctCount}/${report.total} правильно (з першої спроби: ${report.firstTryCount})`
                      : `${report.correctCount} / ${report.total}문제 정답 (첫 시도 ${report.firstTryCount}문제)`}
                  </span>
                </div>

                <div className="chat-report-section" data-testid="chat-report-strengths">
                  <span className="chat-report-section-title">
                    {locale === "uk" ? "Що вдалося найкраще" : "잘한 부분"}
                  </span>
                  <p className="chat-report-section-text">
                    {report.strengths.length > 0
                      ? report.strengths.join(", ")
                      : locale === "uk"
                        ? "Ти дійшов до кінця набору — це вже гарний початок!"
                        : "끝까지 포기하지 않고 모든 문제를 풀어본 점이 좋아요!"}
                  </p>
                </div>

                <div className="chat-report-section is-weak" data-testid="chat-report-weaknesses">
                  <span className="chat-report-section-title">
                    {locale === "uk" ? "Що варто повторити" : "조금 더 연습할 부분"}
                  </span>
                  <p className="chat-report-section-text">
                    {report.weaknesses.length > 0
                      ? report.weaknesses.join(", ")
                      : locale === "uk"
                        ? "Усі завдання розв'язано впевнено з першої спроби!"
                        : "모든 문제를 첫 시도에 정확하게 맞혔어요!"}
                  </p>
                </div>

                <div className="chat-reaction-actions">
                  <button
                    type="button"
                    className="chat-inline-btn primary"
                    onClick={() => startSession(true)}
                  >
                    {locale === "uk" ? "Почати ще раз" : "새 캐릭터로 다시 풀기"}
                  </button>
                  {onSwitchToClassic && (
                    <button
                      type="button"
                      className="chat-inline-btn"
                      onClick={() => onSwitchToClassic(startIndex)}
                    >
                      {locale === "uk" ? "Звичайний режим" : "일반 모드로 보기"}
                    </button>
                  )}
                  <button type="button" className="chat-inline-btn" onClick={onBack}>
                    {locale === "uk" ? "До списку" : "목록으로"}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        <div ref={feedEndRef} />
      </div>

      {/* Bottom sticky unified Open Peeps composer bar */}
      {!sessionDone && activeTurn?.loadState === "loaded" && activeItem && (
        <form
          className="chat-quiz-composer"
          onSubmit={(e) => {
            e.preventDefault();
            void handleSubmit();
          }}
        >
          {errorMessage && (
            <p className="chat-composer-hint is-error" role="alert">
              {errorMessage}
            </p>
          )}

          <div className="chat-composer-bar">
            {!activeTurnSolvedOrSkipped && activeTurn && (() => {
              const maxHints = buildTutorAdviceList(activeItem, activeTurn.meta, locale).length;
              const canAskHint = activeTurn.hintsShown < maxHints;
              return (
                <button
                  type="button"
                  className="chat-hint-btn"
                  data-testid="chat-hint-btn"
                  disabled={!canAskHint}
                  onClick={() => requestTutorHint(activeTurnIndex)}
                >
                  <span aria-hidden="true">💡</span>
                  <span>
                    {canAskHint
                      ? locale === "uk"
                        ? "Підказка"
                        : "선생님 조언"
                      : locale === "uk"
                        ? "Усі підказки"
                        : "조언 완료"}
                  </span>
                </button>
              );
            })()}

            <div className="chat-composer-input-slot">
              {!activeTurnSolvedOrSkipped && !activeItem.canvasInputs && !activeItem.canvasSelect && (
                <AnswerInputPanel
                  item={activeItem}
                  value={activeAnswer}
                  enabled={!submitting}
                  locale={locale}
                  onChange={(nextVal) => setActiveAnswer(nextVal)}
                  onAnswerSelected={(nextVal) => {
                    setActiveAnswer(nextVal);
                    void handleSubmit(nextVal);
                  }}
                />
              )}

              {!activeTurnSolvedOrSkipped && (activeItem.canvasInputs || activeItem.canvasSelect) && (
                <p className="chat-composer-hint">
                  {locale === "uk"
                    ? "Введи або обери відповідь у полі вище, потім натисни «Надіслати»."
                    : "위 풀이판에서 답을 입력하거나 선택한 뒤 답 보내기를 눌러주세요."}
                </p>
              )}

              {activeTurnSolvedOrSkipped && (
                <p className="chat-composer-hint">
                  {locale === "uk" ? "Готовий до наступного завдання?" : "다음 문제로 넘어가 볼까요?"}
                </p>
              )}
            </div>

            {activeTurnSolvedOrSkipped ? (
              <button
                type="button"
                className="chat-send-btn"
                onClick={() => advanceToNext(false)}
              >
                {activeTurnIndex >= sessionSlice.length - 1
                  ? locale === "uk"
                    ? "Результат"
                    : "결과 보기"
                  : locale === "uk"
                    ? "Наступне"
                    : "다음 문제"}
              </button>
            ) : (
              <button
                type="submit"
                className="chat-send-btn"
                data-testid="chat-send-btn"
                disabled={!canSubmit}
              >
                {submitting
                  ? translateStudent(locale, "waiting")
                  : locale === "uk"
                    ? "Надіслати"
                    : "답 보내기"}
              </button>
            )}
          </div>
        </form>
      )}
    </div>
  );
};
