import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  buildGradingResult,
  isAnswerComplete,
  normalizeProblemContent,
  normalizeSubmissionAnswer,
  StudentFeedbackPill,
  ProgressButton,
  StudentProblemView,
  translateStudent,
  type GradingResultModel,
  type StudentLocale,
  type StudentProblemContent,
} from "@modu/student-renderer";
import { ChatQuizSession } from "../components/ChatQuizSession";
import { PracticeGoalCard } from "../components/PracticeGoalCard";
import { ProblemSkeleton } from "../components/LoadingSkeleton";
import { ProblemLoadError } from "../components/ProblemLoadError";
import { ProblemOrientationHint } from "../components/ProblemOrientationHint";
import { StepProgressBar } from "../components/StepProgressBar";
import { ApiError, type ProblemListItem, type StudentApiClient } from "../services/api";
import type { PracticeStage } from "../services/practiceTypes";

export interface PracticeSessionContext {
  problemId: number;
  list: ProblemListItem[];
  index: number;
  page: number;
  totalCount: number;
  scope: "public" | "class";
  classroomId: number | null;
  grade: number | string | null;
  category: string | null;
  goalDone: number;
  goalTarget: number;
  stages?: PracticeStage[];
  tutorId?: string;
}

export interface PracticeLearningScreenProps {
  problemLanguage?: StudentLocale;
  api: StudentApiClient;
  locale: StudentLocale;
  initialContext: PracticeSessionContext;
  onBack: () => void;
  review?: boolean;
}

type ProblemLoad =
  | { id: number; state: "error" }
  | { id: number; state: "loaded"; content: StudentProblemContent };

export const PracticeLearningScreen: React.FC<PracticeLearningScreenProps> = ({
  api,
  locale,
  problemLanguage = locale,
  initialContext,
  onBack,
  review = false,
}) => {
  const [list, setList] = useState<ProblemListItem[]>(initialContext.list);
  const [index, setIndex] = useState(initialContext.index);
  const [page, setPage] = useState(initialContext.page);
  const [totalCount, setTotalCount] = useState(initialContext.totalCount);
  const [goalDone, setGoalDone] = useState(initialContext.goalDone);
  const [goalTarget, setGoalTarget] = useState(initialContext.goalTarget);

  const [problemLoad, setProblemLoad] = useState<ProblemLoad | null>(null);
  const [answer, setAnswer] = useState<unknown>(null);
  const [submitting, setSubmitting] = useState(false);
  const [grading, setGrading] = useState<GradingResultModel | null>(null);
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [toast, setToast] = useState("");
  const [viewMode, setViewMode] = useState<"classic" | "chat">(() =>
    !review && initialContext.list.length > 0 ? "chat" : "classic",
  );
  const submissionInProgress = useRef(false);

  const currentProblemId = list[index]?.id ?? initialContext.problemId;
  const { scope } = initialContext;
  const usesSnapshot = scope === "public" && api.usesPublicProblemSnapshot;
  const answerRef = useRef<unknown>(null);
  answerRef.current = answer;
  const revisionRef = useRef<string>("");
  const loadSequence = useRef(0);

  const currentLoad = problemLoad?.id === currentProblemId ? problemLoad : null;
  const item = useMemo(
    () => currentLoad?.state === "loaded" ? normalizeProblemContent(currentLoad.content, currentProblemId) : null,
    [currentLoad, currentProblemId],
  );

  const loadProblem = useCallback(
    async (problemId: number, live = false) => {
      const sequence = ++loadSequence.current;
      revisionRef.current = "";
      setProblemLoad(null);
      setUpdateAvailable(false);
      setAnswer(null);
      setGrading(null);
      try {
        const content = usesSnapshot || (scope === "public" && api.usesContentGateway)
          ? await api.getStudentProblem(problemId, { scope, live })
          : await api.getStudentProblem(problemId);
        if (loadSequence.current !== sequence) return;
        revisionRef.current = String(content.revision ?? "");
        setProblemLoad({ id: problemId, state: "loaded", content });
      } catch {
        if (loadSequence.current === sequence) setProblemLoad({ id: problemId, state: "error" });
      }
    },
    [api, scope, usesSnapshot],
  );

  useEffect(() => {
    if (viewMode === "chat" && !review) return;
    void loadProblem(currentProblemId);
    return () => { loadSequence.current += 1; };
  }, [currentProblemId, loadProblem, review, viewMode]);

  useEffect(() => {
    if (initialContext.stages) window.scrollTo({ top: 0, behavior: "instant" });
  }, [currentProblemId, initialContext.stages]);

  useEffect(() => {
    if (review) return;
    let active = true;
    const timer = window.setInterval(async () => {
      if (document.visibilityState !== "visible" || !revisionRef.current || submissionInProgress.current) return;
      try {
        const sequence = loadSequence.current;
        const { revision } = await api.getProblemVersion(currentProblemId);
        if (!active || loadSequence.current !== sequence || submissionInProgress.current) return;
        if (revision && revision !== revisionRef.current) {
          const hasDraft =
            answerRef.current !== null &&
            answerRef.current !== "" &&
            !(Array.isArray(answerRef.current) && answerRef.current.every((v) => !v));
          if (!hasDraft) {
            void loadProblem(currentProblemId, true);
          } else {
            setUpdateAvailable(true);
          }
        }
      } catch {
        // Ignore transient polling failures.
      }
    }, usesSnapshot ? 60 * 60 * 1000 : 5000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [api, currentProblemId, loadProblem, review, usesSnapshot]);

  const syncGoal = useCallback(async () => {
    if (review) return;
    try {
      const prevDone = goalDone;
      const cat = await api.getProblemCatalog({
        scope: initialContext.scope,
        language: problemLanguage,
        classroom: initialContext.classroomId,
      });
      const nextDone = cat.goal?.completed_ids?.length ?? prevDone;
      const nextTarget = cat.goal?.target ?? goalTarget;
      setGoalDone(nextDone);
      setGoalTarget(nextTarget);
      if (prevDone < nextTarget && nextDone >= nextTarget) {
        setToast(translateStudent(locale, "goalToast", { count: nextDone }));
      }
    } catch {
      setToast(translateStudent(locale, "goalSyncFailed"));
    }
  }, [api, goalDone, goalTarget, initialContext.classroomId, initialContext.scope, locale, problemLanguage, review]);

  const handleSubmit = async (value = answer) => {
    if (!item || submissionInProgress.current || grading?.correct === true || !isAnswerComplete(value, item.fields)) return;
    submissionInProgress.current = true;
    setSubmitting(true);
    setGrading(null);
    try {
      const normalized = normalizeSubmissionAnswer(value, item.fields.length);
      const res = await api.submitPracticeAttempt({
        problem: currentProblemId,
        submitted_answer: normalized,
        content_revision: item.revision || undefined,
      });
      setGrading(buildGradingResult(locale, res.is_correct));
      if (res.is_correct && !review) {
        await syncGoal();
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setUpdateAvailable(true);
      } else {
        setGrading(buildGradingResult(locale, null, err instanceof Error ? err.message : translateStudent(locale, "error")));
      }
    } finally {
      submissionInProgress.current = false;
      setSubmitting(false);
    }
  };

  const goStep = async (delta: -1 | 1) => {
    if (submissionInProgress.current) return;
    const nextIdx = index + delta;
    if (nextIdx >= 0 && nextIdx < list.length) {
      setIndex(nextIdx);
      return;
    }
    if (initialContext.stages) return;
    const nextPage = page + delta;
    if (nextPage < 1) return;
    try {
      const res = await api.getProblems({
        scope: initialContext.scope,
        language: problemLanguage,
        classroom: initialContext.classroomId,
        grade: initialContext.grade,
        category: initialContext.category,
        page: nextPage,
      });
      if (res.results.length > 0) {
        setList(res.results);
        setPage(nextPage);
        setTotalCount(res.count);
        setIndex(delta > 0 ? 0 : res.results.length - 1);
      }
    } catch {
      // Ignore boundary errors.
    }
  };

  const absolutePos = (page - 1) * 50 + index + 1;
  let stageStart = 0;
  const stageIndex = initialContext.stages?.findIndex((stage) => {
    if (index < stageStart + stage.count) return true;
    stageStart += stage.count;
    return false;
  }) ?? -1;
  const stage = initialContext.stages?.[stageIndex];
  const stagePosition = index - stageStart + 1;
  const isLastStageProblem = stage && stagePosition === stage.count;
  const nextStage = isLastStageProblem && initialContext.stages?.[stageIndex + 1];
  const finishFlow = Boolean(isLastStageProblem && !nextStage);
  const backLabel = stage ? (locale === "ko" ? "유형별 학습으로" : "До навчання за типами")
    : translateStudent(locale, "backToCategories");
  const canSubmit = Boolean(item && !submitting && grading?.correct !== true && isAnswerComplete(answer, item.fields));
  const changeAnswer = (value: unknown) => {
    setAnswer(value);
    if (grading && grading.correct === false) setGrading(null);
  };

  return (
    <div className="student-section">
      {!review && <><div className="student-toolbar-row">
        <button type="button" className="student-btn" onClick={onBack}>
          ← {backLabel}
        </button>
        {viewMode === "classic" && (
          <progress className="lesson-progress" aria-hidden="true" value={absolutePos} max={Math.max(1, totalCount, absolutePos)} />
        )}
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          {list.length > 0 && (
            <button
              type="button"
              className={`student-btn small${viewMode === "chat" ? " primary" : ""}`}
              data-testid="toggle-chat-mode-btn"
              onClick={() => setViewMode((m) => (m === "chat" ? "classic" : "chat"))}
            >
              {viewMode === "chat"
                ? locale === "uk"
                  ? "Звичайний режим"
                  : "일반 모드로"
                : locale === "uk"
                  ? "Діалоговий режим"
                  : "대화형으로 풀기"}
            </button>
          )}
          {viewMode === "classic" && (
            <span className="student-position-badge">
              {translateStudent(locale, "lessonPosition", { current: absolutePos, total: Math.max(totalCount, absolutePos) })}
            </span>
          )}
        </div>
      </div>

      {viewMode === "classic" && (stage ? <section className="ux u201 u201-current" aria-labelledby="practice-stage-title">
        <div className="u201-nd is-run">
          <span className="u201-ic" aria-hidden="true">{stageIndex + 1}</span>
          <div className="u201-tx">
            <h2 id="practice-stage-title">{stage.title}</h2>
            <span>{translateStudent(locale, "lessonPosition", { current: stagePosition, total: stage.count })}</span>
          </div>
          <span className="u201-stage-count">
            {locale === "ko" ? "유형" : "Тип"} {stageIndex + 1}/{initialContext.stages?.length}
          </span>
        </div>
      </section> : <StepProgressBar
        current={absolutePos}
        total={Math.max(totalCount, absolutePos)}
        label={translateStudent(locale, "lessonPosition", {
          current: absolutePos,
          total: Math.max(totalCount, absolutePos),
        })}
      />)}

      <details className="lesson-goal">
        <summary>{translateStudent(locale, "dailyGoal")} · {goalDone} / {goalTarget}</summary>
        <PracticeGoalCard done={goalDone} target={goalTarget} locale={locale} />
      </details></>}

      {toast && (
        <div className="student-alert success" role="status">
          {toast}
        </div>
      )}

      {viewMode === "chat" && !review ? (
        <ChatQuizSession
          api={api}
          locale={locale}
          problemLanguage={problemLanguage}
          list={list}
          startIndex={index}
          scope={scope}
          classroomId={initialContext.classroomId}
          tutorId={initialContext.tutorId}
          onBack={onBack}
          onSwitchToClassic={(nextIdx) => {
            setIndex(nextIdx);
            setViewMode("classic");
          }}
          onCorrectSolved={() => void syncGoal()}
        />
      ) : (
        <>
          {updateAvailable && (
            <div className="student-alert warning" role="alert">
              <span>{translateStudent(locale, "problemUpdated")}</span>
              <button
                type="button"
                className="student-btn primary small"
                onClick={() => void loadProblem(currentProblemId, true)}
              >
                {translateStudent(locale, "applyProblemUpdate")}
              </button>
            </div>
          )}

          {item && <ProblemOrientationHint item={item} locale={locale} />}
          {currentLoad?.state === "error" ? (
            <ProblemLoadError locale={locale} onRetry={() => void loadProblem(currentProblemId, true)} />
          ) : !item ? (
            <ProblemSkeleton label={translateStudent(locale, "loading")} />
          ) : (
            <form className="modu-solve-card student-problem-card student-has-sticky-bar"
              onSubmit={(event) => { event.preventDefault(); void handleSubmit(); }}>
              <StudentProblemView
                item={item}
                value={answer}
                enabled={!submitting && grading?.correct !== true}
                locale={locale}
                onChange={changeAnswer}
                onAnswerSelected={(nextValue) => {
                  if (grading && nextValue === answer) return;
                  changeAnswer(nextValue);
                  void handleSubmit(nextValue);
                }}
                assetBaseUrl={api.apiBaseUrl}
              />

              <div className="student-action-row student-sticky-action-bar">
                <div className="student-submit-group">
                  {grading && (
                    <StudentFeedbackPill
                      grading={grading}
                      testId="practice-grading-feedback"
                    />
                  )}
                  <ProgressButton
                    type="submit"
                    className="modu-action-btn primary"
                    data-testid="practice-submit-btn"
                    disabled={!canSubmit}
                    busy={submitting} done={grading?.correct != null}
                    busyLabel={translateStudent(locale, "waiting")} doneLabel={translateStudent(locale, "saved")}
                  >
                    {translateStudent(locale, "checkAnswer")}
                  </ProgressButton>
                </div>
                {!review && <div className="student-nav-pair">
                  <button
                    type="button"
                    className="modu-action-btn"
                    disabled={submitting || absolutePos <= 1}
                    onClick={() => void goStep(-1)}
                  >
                    {translateStudent(locale, "previous")}
                  </button>
                  <button
                    type="button"
                    className="modu-action-btn"
                    disabled={submitting || (!finishFlow && absolutePos >= totalCount)}
                    onClick={() => { if (finishFlow) onBack(); else void goStep(1); }}
                  >
                    {finishFlow ? backLabel : nextStage ? (locale === "ko" ? "다음 유형" : "Наступний тип") : translateStudent(locale, "next")}
                  </button>
                </div>}
              </div>
            </form>
          )}
        </>
      )}
    </div>
  );
};
