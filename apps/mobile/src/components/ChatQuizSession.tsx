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
          const headingText = item ? item.prompt || item.title : turn.meta.title;
          const isLastTurn = turnIdx === sessionSlice.length - 1;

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
                        {problemTopicLabel(turn.meta, locale)}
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
                        {hasCanvas && prepared && (
                          turn.canvasExpanded || isCurrent ? (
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
                          ) : (
                            <button
                              type="button"
                              className="chat-problem-canvas-toggle"
                              data-testid={`chat-expand-canvas-${turnIdx}`}
                              onClick={() => toggleCanvasExpand(turnIdx)}
                            >
                              {locale === "uk" ? "Показати малюнок знову" : "그림 다시 보기"}
                            </button>
                          )
                        )}
                      </>
                    )}
                  </div>
                </div>
              </div>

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

      {/* Bottom sticky answer composer */}
      {!sessionDone && activeTurn?.loadState === "loaded" && activeItem && (
        <form
          className="chat-quiz-composer"
          onSubmit={(e) => {
            e.preventDefault();
            void handleSubmit();
          }}
        >
          {errorMessage && (
            <p className="chat-composer-hint" role="alert">
              {errorMessage}
            </p>
          )}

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
                ? "Введи або обери відповідь на малюнку вище, потім натисни «Надіслати»."
                : "위 그림에서 답을 입력하거나 선택한 뒤 보내기를 눌러주세요."}
            </p>
          )}

          <div className="chat-composer-actions">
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
