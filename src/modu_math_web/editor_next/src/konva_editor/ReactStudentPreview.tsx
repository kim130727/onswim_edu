import { language, useUi } from "../editorLanguage";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  buildGradingResult,
  InlineMathText,
  isAnswerComplete,
  normalizeProblemContent,
  normalizeSubmissionAnswer,
  StudentFeedbackPill,
  ProgressButton,
  RocketBackToTop,
  ReviewNoteSuggestions,
  StudentProblemView,
  togglePanelChoice,
  translateStudent,
  type ChoiceOption,
  type GradingResultModel,
  type NormalizedStudentItem,
  type StudentLocale,
  type StudentProblemContent,
} from "@modu/student-renderer";
import { checkStudentPreview, EditorRequestError, loadStudentPreview } from "../api/editorApi";
import { editReview, verdictLabels, type ReviewSummary, type ReviewWorkflowAction } from "../api/reviewApi";
import { normalizedAnswer, type AnswerChoiceReview, type AnswerReviewSettings } from "./answerReview";
import { PreviewViewportTabs, type PreviewViewport } from "./PreviewViewportTabs";
import { ReviewTrafficLight, ReviewWorkflowControls } from "./ReviewPanel";
import { ReviewScreenshotCapture } from "./ReviewScreenshotCapture";

interface GuideAnswerEntry {
  label: string;
  displayValue: string;
  unit?: string;
  fieldIndex?: number;
  fillToken?: string;
}

interface PreviewAnswerGuideData {
  entries: GuideAnswerEntry[];
  fillValue: unknown;
  canFill: boolean;
}

const COMPARISON_ALIASES: Record<string, string[]> = {
  ">": [">", "greater", "gt"],
  "=": ["=", "equal", "eq"],
  "<": ["<", "less", "lt"],
  "≥": ["≥", ">=", "gte", "greater_equal"],
  "≤": ["≤", "<=", "lte", "less_equal"],
  "≠": ["≠", "!=", "neq", "not_equal"],
};

function comparisonCanonical(raw: string): string | null {
  const token = raw.normalize("NFKC").trim().toLowerCase();
  for (const [symbol, aliases] of Object.entries(COMPARISON_ALIASES)) {
    if (aliases.includes(token)) return symbol;
  }
  return null;
}

function choiceOrdinal(raw: string): number | null {
  const trimmed = raw.trim();
  if (/^[①-⑳]$/.test(trimmed)) return trimmed.charCodeAt(0) - 0x2460 + 1;
  const match = trimmed.match(/^\(?([1-9][0-9]?)\)?\.?$/);
  return match ? Number(match[1]) : null;
}

function formatChoiceDisplay(label: string, text: string): string {
  const cleanLabel = label.trim();
  const cleanText = text.trim();
  if (!cleanText) return cleanLabel;
  if (!cleanLabel || cleanText === cleanLabel || cleanText.startsWith(cleanLabel)) {
    return cleanText;
  }
  const labelOrd = choiceOrdinal(cleanLabel);
  if (labelOrd !== null) {
    const textPrefix = cleanText.match(/^([①-⑳]|\([1-9][0-9]?\)|[1-9][0-9]?[.)번])/);
    if (textPrefix && choiceOrdinal(textPrefix[1].replace(/번$/, "")) === labelOrd) {
      return cleanText;
    }
  }
  return `${cleanLabel} ${cleanText}`;
}

function resolveChoiceOption(
  rawValue: string,
  options: ChoiceOption[],
  correctChoice?: AnswerChoiceReview,
): ChoiceOption | null {
  if (!options.length) return null;
  if (correctChoice?.id) {
    const byId = options.find((opt) => opt.choice_id === correctChoice.id || opt.value === correctChoice.id);
    if (byId) return byId;
  }
  const candidates = [rawValue, correctChoice?.text, correctChoice?.label].filter(
    (v): v is string => typeof v === "string" && v.trim().length > 0,
  );
  for (const candidate of candidates) {
    const norm = normalizedAnswer(candidate);
    const direct = options.find(
      (opt) => normalizedAnswer(opt.value) === norm || normalizedAnswer(opt.label) === norm,
    );
    if (direct) return direct;
    const comp = comparisonCanonical(candidate);
    if (comp) {
      const byComp = options.find(
        (opt) => comparisonCanonical(opt.value) === comp || comparisonCanonical(opt.label) === comp,
      );
      if (byComp) return byComp;
    }
    const ord = choiceOrdinal(candidate);
    if (ord !== null) {
      const byOrd = options.find(
        (opt) => choiceOrdinal(opt.value) === ord || choiceOrdinal(opt.label) === ord,
      );
      if (byOrd) return byOrd;
    }
  }
  return null;
}

function buildPreviewAnswerGuide(
  item: NormalizedStudentItem | null,
  review?: AnswerReviewSettings,
): PreviewAnswerGuideData {
  if (!review) return { entries: [], fillValue: null, canFill: false };

  const correctChoices = review.choices.filter((c) => c.correct);

  if (item?.canvasSelect && item.canvasChoices.length > 0) {
    const entries: GuideAnswerEntry[] = [];
    const tokens: string[] = [];
    const sources = correctChoices.length > 0
      ? correctChoices.map((c) => ({ id: c.id, label: c.label, text: c.text }))
      : review.answers.map((a, idx) => ({ id: a.ref ?? "", label: `답 ${idx + 1}`, text: a.value }));

    for (const src of sources) {
      const matched = item.canvasChoices.find((choice) => {
        if (src.id && choice.choice_id === src.id) return true;
        const normText = normalizedAnswer(src.text);
        if (normText && (normalizedAnswer(choice.value ?? "") === normText || normalizedAnswer(choice.label ?? "") === normText)) {
          return true;
        }
        const normLabel = normalizedAnswer(src.label);
        return Boolean(normLabel && normalizedAnswer(choice.label ?? "") === normLabel);
      });
      const token = matched ? (matched.value ?? matched.choice_id ?? matched.label ?? "") : src.text;
      const displayValue = formatChoiceDisplay(src.label, src.text);
      entries.push({ label: sources.length === 1 ? "정답" : `정답 ${entries.length + 1}`, displayValue, fillToken: token });
      if (token) tokens.push(token);
    }

    const fillValue = item.canvasSelectMulti ? tokens : (tokens[0] ?? null);
    const canFill = tokens.length > 0 && isAnswerComplete(fillValue, item.fields);
    return { entries, fillValue, canFill };
  }

  if (review.mode === "grouped_choice" && review.groups?.length) {
    const entries: GuideAnswerEntry[] = review.groups.map((group, idx) => {
      const raw = group.choices[group.correct_index] ?? review.answers[idx]?.value ?? "";
      const field = item?.fields[idx];
      const matched = field?.choices.length ? resolveChoiceOption(raw, field.choices) : null;
      return {
        label: group.label || `답 ${idx + 1}`,
        displayValue: matched?.label || raw,
        fieldIndex: idx,
        fillToken: matched?.value ?? raw,
      };
    });
    const tokens = entries.map((e) => e.fillToken ?? "");
    const fillValue = item && item.fields.length === 1 ? (tokens[0] ?? "") : tokens;
    const canFill = Boolean(item && tokens.some(Boolean) && isAnswerComplete(fillValue, item.fields));
    return { entries, fillValue, canFill };
  }

  if (item && item.fields.length === 1 && item.fields[0].choices.length > 0) {
    const field = item.fields[0];
    if (field.type === "multi_choice") {
      const sources = correctChoices.length
        ? correctChoices.map(choice => ({ raw: choice.text, choice }))
        : review.answers.map(answer => ({ raw: answer.value, choice: undefined }));
      const entries = sources.map(({ raw, choice }, index) => {
        const matched = resolveChoiceOption(raw, field.choices, choice);
        return {
          label: `정답 ${index + 1}`,
          displayValue: choice ? formatChoiceDisplay(choice.label, choice.text) : matched?.label || raw,
          fillToken: matched?.value,
        };
      });
      const tokens = entries.flatMap(entry => entry.fillToken ? [entry.fillToken] : []);
      const canFill = new Set(tokens).size === entries.length && isAnswerComplete(tokens, item.fields);
      return { entries, fillValue: tokens, canFill };
    }
    const primaryChoice = correctChoices[0];
    const raw = review.answers[0]?.value ?? primaryChoice?.text ?? primaryChoice?.label ?? "";
    const matched = resolveChoiceOption(raw, field.choices, primaryChoice);
    const displayValue = primaryChoice
      ? formatChoiceDisplay(primaryChoice.label, primaryChoice.text || matched?.label || "")
      : (matched?.label || comparisonCanonical(raw) || raw);
    const fillToken = matched?.value ?? raw;
    const entries: GuideAnswerEntry[] = displayValue
      ? [{ label: "정답", displayValue, unit: review.answers[0]?.unit || field.unit, fieldIndex: 0, fillToken }]
      : [];
    const canFill = Boolean(fillToken && isAnswerComplete(fillToken, item.fields));
    return { entries, fillValue: fillToken || null, canFill };
  }

  const fieldCount = item?.fields.length || review.answers.length;
  if (fieldCount > 0 && review.answers.length > 0) {
    const entries: GuideAnswerEntry[] = Array.from({ length: fieldCount }, (_, idx) => {
      const ans = review.answers[idx];
      const field = item?.fields[idx];
      const raw = ans?.value ?? "";
      const matched = field?.choices.length ? resolveChoiceOption(raw, field.choices) : null;
      return {
        label: fieldCount === 1 ? "정답" : (field?.label || `답 ${idx + 1}`),
        displayValue: matched?.label || comparisonCanonical(raw) || raw,
        unit: ans?.unit || field?.unit,
        fieldIndex: idx,
        fillToken: matched?.value ?? raw,
      };
    }).filter((e) => e.displayValue.length > 0);

    const tokens = Array.from({ length: fieldCount }, (_, idx) => {
      const entry = entries.find((e) => e.fieldIndex === idx);
      return entry?.fillToken ?? "";
    });
    const fillValue = fieldCount === 1 ? (tokens[0] ?? "") : tokens;
    const canFill = Boolean(item && entries.length > 0 && isAnswerComplete(fillValue, item.fields));
    return { entries, fillValue, canFill };
  }

  if (correctChoices.length > 0) {
    const entries: GuideAnswerEntry[] = correctChoices.map((choice, idx) => ({
      label: correctChoices.length === 1 ? "정답" : `정답 ${idx + 1}`,
      displayValue: formatChoiceDisplay(choice.label, choice.text),
    }));
    return { entries, fillValue: null, canFill: false };
  }

  return { entries: [], fillValue: null, canFill: false };
}

export function ReactStudentPreview({
  problemId,
  theme,
  initialViewport,
  review,
  reviewSummary,
  isReviewAdmin = false,
  hasUnsavedChanges = false,
  verdict: controlledVerdict,
  onVerdictChange,
  reviewNote: controlledReviewNote,
  onReviewNoteChange,
  saving = false,
  externalReviewStatus = "",
  externalReviewError = "",
  onUnifiedSave,
  onSaveAndBuild,
  onReviewChange,
  reviewHistoryVersion = 0,
  onScreenshotAttached,
  onClose,
  localPreviewContent = null,
  syncingPreview = false,
  previewSyncVersion = 0,
}: {
  problemId: string;
  theme: "light" | "dark";
  initialViewport?: PreviewViewport;
  review?: AnswerReviewSettings;
  reviewSummary?: ReviewSummary | null;
  isReviewAdmin?: boolean;
  hasUnsavedChanges?: boolean;
  verdict?: keyof typeof verdictLabels | null;
  onVerdictChange?: (next: keyof typeof verdictLabels | null) => void;
  reviewNote?: string;
  onReviewNoteChange?: (next: string) => void;
  saving?: boolean;
  externalReviewStatus?: string;
  externalReviewError?: string;
  onUnifiedSave?: () => Promise<boolean>;
  onSaveAndBuild?: () => Promise<boolean>;
  onReviewChange?: (updatedSummary?: ReviewSummary) => void;
  reviewHistoryVersion?: number;
  onScreenshotAttached?: () => void;
  onClose: () => void;
  localPreviewContent?: StudentProblemContent | null;
  syncingPreview?: boolean;
  previewSyncVersion?: number;
}) {
  const ui = useUi();
  const [problem, setProblem] = useState<StudentProblemContent | null>(() => localPreviewContent);
  const [loadingProblem, setLoadingProblem] = useState(() => !localPreviewContent);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [viewport, setViewport] = useState<PreviewViewport>(initialViewport ?? "full");
  const [orientation, setOrientation] = useState<"portrait" | "landscape">("portrait");

  useEffect(() => {
    if (initialViewport) {
      setViewport(initialViewport);
    }
  }, [initialViewport]);
  const [showAnswerGuide, setShowAnswerGuide] = useState(true);
  const [frameSize, setFrameSize] = useState("");
  const panelId = useId();
  const frame = useRef<HTMLFormElement>(null);
  const problemBody = useRef<HTMLDivElement>(null);
  const actionBar = useRef<HTMLDivElement>(null);
  const [answer, setAnswer] = useState<unknown>(null);
  const previewScroll = useRef<HTMLDivElement>(null);
  const [submitting, setSubmitting] = useState(false);
  const [grading, setGrading] = useState<GradingResultModel | null>(null);
  const submissionInProgress = useRef(false);
  const [localVerdict, setLocalVerdict] = useState<keyof typeof verdictLabels | null>(null);
  const [localReviewNote, setLocalReviewNote] = useState("");
  const [workflowBusy, setWorkflowBusy] = useState(false);
  const [localReviewStatus, setLocalReviewStatus] = useState("");
  const [localReviewError, setLocalReviewError] = useState("");

  const verdict = controlledVerdict !== undefined ? controlledVerdict : localVerdict;
  const setVerdict = onVerdictChange ?? setLocalVerdict;
  const reviewNote = controlledReviewNote !== undefined ? controlledReviewNote : localReviewNote;
  const setReviewNote = onReviewNoteChange ?? setLocalReviewNote;
  const reviewBusy = workflowBusy || saving;
  const reviewStatus = localReviewStatus || externalReviewStatus;
  const reviewError = localReviewError || externalReviewError;
  const setReviewStatus = setLocalReviewStatus;
  const setReviewError = setLocalReviewError;
  const setReviewBusy = setWorkflowBusy;

  const changeReviewNote = (note: string) => {
    setReviewNote(note);
    setReviewStatus("");
    setReviewError("");
  };

  useEffect(() => {
    setLocalVerdict(null);
    setLocalReviewNote("");
    setLocalReviewStatus("");
    setLocalReviewError("");
  }, [problemId]);

  const canSaveReview = Boolean(verdict && (verdict === "pass" || reviewNote.trim()));

  async function handleWorkflowAction(action: ReviewWorkflowAction) {
    if (reviewBusy) return;
    setReviewBusy(true);
    setReviewStatus("");
    setReviewError("");
    try {
      const result = await editReview(problemId, { action });
      const deletedCount = result.deleted_screenshots ?? 0;
      setReviewStatus(
        action === "mark_fixed"
          ? "파란불(수정완료 · 재검토 대기)로 변경했습니다."
          : action === "approve"
            ? deletedCount > 0
              ? `문항을 최종 확정(검토 마감)했고, 첨부 스크린샷 ${deletedCount}장을 자동 삭제했습니다.`
              : ui("문항을 최종 확정(검토 마감)했습니다.")
            : action === "reopen_unreviewed"
              ? "최종 확정을 해제하고 미진행(회색) 상태로 변경했습니다."
              : action === "reopen_improve"
                ? "최종 확정을 해제하고 개선 필요(노란색) 상태로 변경했습니다."
                : ui("검토 진행중 상태로 되돌렸습니다."),
      );
      onReviewChange?.(result.summary);
    } catch (reason) {
      if (reason instanceof EditorRequestError) {
        if (reason.status === 401) {
          setReviewError(ui("먼저 상단 [검토 관리]에서 관리자·교사 계정으로 로그인해 주세요."));
        } else {
          setReviewError(reason.message.replace(/^HTTP \d+: /, ""));
        }
      } else {
        setReviewError(String(reason));
      }
    } finally {
      setReviewBusy(false);
    }
  }

  async function handleSaveReview(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if ((!canSaveReview && !hasUnsavedChanges) || reviewBusy) return;
    if (onUnifiedSave) {
      const hadUnsaved = hasUnsavedChanges;
      setReviewStatus("");
      setReviewError("");
      const ok = await onUnifiedSave();
      if (ok && hadUnsaved) {
        setAttempt((value) => value + 1);
      }
      return;
    }
    if (!verdict || !canSaveReview) return;
    setReviewBusy(true);
    setReviewStatus("");
    setReviewError("");
    try {
      let savedAndBuilt = false;
      if (hasUnsavedChanges && onSaveAndBuild) {
        savedAndBuilt = await onSaveAndBuild();
        if (!savedAndBuilt) {
          setReviewError(ui("편집·정답 저장 및 화면 반영에 실패해 검토를 저장하지 못했습니다."));
          return;
        }
        setAttempt((value) => value + 1);
      }
      const result = await editReview(problemId, { action: "verdict", verdict, note: reviewNote.trim() });
      setReviewStatus(savedAndBuilt ? ui("저장·화면 반영 및 검토 저장 완료") : ui("검토 저장 완료"));
      onReviewChange?.(result.summary);
    } catch (reason) {
      if (reason instanceof EditorRequestError) {
        if (reason.status === 401) {
          setReviewError(ui("먼저 상단 [검토 관리]에서 관리자·교사 계정으로 로그인해 주세요."));
        } else {
          setReviewError(reason.message.replace(/^HTTP \d+: /, ""));
        }
      } else {
        setReviewError(String(reason));
      }
    } finally {
      setReviewBusy(false);
    }
  }

  useEffect(() => {
    const surface = frame.current;
    if (!surface) return;
    const actions = actionBar.current;
    const measure = () => {
      setFrameSize(`${surface.offsetWidth} × ${surface.offsetHeight} px`);
      if (actions) surface.style.setProperty("--preview-action-height", `${actions.offsetHeight}px`);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(surface);
    if (actions) observer.observe(actions);
    measure();
    return () => observer.disconnect();
  }, [error, loadingProblem]);

  useEffect(() => {
    if (syncingPreview && localPreviewContent) {
      setProblem(localPreviewContent);
      setLoadingProblem(false);
    }
  }, [localPreviewContent, syncingPreview]);

  useEffect(() => {
    let cancelled = false;
    setError("");
    setAnswer(null);
    setGrading(null);
    if (syncingPreview) {
      if (localPreviewContent) {
        setProblem(localPreviewContent);
        setLoadingProblem(false);
      }
      return () => {
        cancelled = true;
      };
    }
    if (localPreviewContent) {
      setProblem((prev) => prev ?? localPreviewContent);
      setLoadingProblem(false);
    } else {
      setLoadingProblem(true);
    }
    void loadStudentPreview(problemId)
      .then((detail) => {
        if (!cancelled) {
          setProblem(detail as StudentProblemContent);
          setLoadingProblem(false);
        }
      })
      .catch((reason) => {
        if (!cancelled) {
          setLoadingProblem(false);
          if (!localPreviewContent) {
            setProblem(null);
            setError(`저장된 문제를 불러오지 못했습니다. ${String(reason)}`);
          }
        }
      });
    return () => {
      cancelled = true;
    };
  }, [problemId, attempt, previewSyncVersion, syncingPreview]);

  const item = useMemo(
    () => (problem ? normalizeProblemContent(problem, problem.problem_id ?? problemId) : null),
    [problem, problemId],
  );

  const answerGuide = useMemo(() => buildPreviewAnswerGuide(item, review), [item, review]);

  const locale: StudentLocale = language.useLocale();
  const multiPanel = !item?.canvasSelect && item?.fields.length === 1 && item.fields[0].type === "multi_choice";
  const isLocked = submitting || grading?.correct === true;
  const isAuthoritative = Boolean(problem?.revision);
  const canSubmit = Boolean(item && isAuthoritative && !syncingPreview && !isLocked && isAnswerComplete(answer, item.fields));

  const handleSubmit = async (value = answer) => {
    if (!item || !problem || isLocked || submissionInProgress.current || !isAnswerComplete(value, item.fields)) return;
    submissionInProgress.current = true;
    setSubmitting(true);
    setGrading(null);
    try {
      const normalized = normalizeSubmissionAnswer(value, item.fields.length);
      const result = await checkStudentPreview(problemId, normalized, String(problem.revision ?? ""));
      setGrading(buildGradingResult(locale, result.correct));
    } catch (reason) {
      setGrading(buildGradingResult(locale, null, String(reason)));
    } finally {
      submissionInProgress.current = false;
      setSubmitting(false);
    }
  };

  const changeAnswer = (value: unknown) => {
    setAnswer(value);
    if (grading) setGrading(null);
  };

  const applySingleEntry = (entry: GuideAnswerEntry) => {
    if (isLocked || !item || entry.fillToken === undefined) return;
    if (item.canvasSelect) {
      changeAnswer(item.canvasSelectMulti ? [entry.fillToken] : entry.fillToken);
      return;
    }
    if (multiPanel) {
      changeAnswer(togglePanelChoice(answer, entry.fillToken));
      return;
    }
    if (item.fields.length <= 1) {
      changeAnswer(entry.fillToken);
      return;
    }
    if (typeof entry.fieldIndex === "number") {
      const next = Array.from({ length: item.fields.length }, (_, idx) => {
        if (idx === entry.fieldIndex) return entry.fillToken ?? "";
        return Array.isArray(answer) && idx < answer.length && answer[idx] != null ? String(answer[idx]) : "";
      });
      changeAnswer(next);
    }
  };

  return (
    <section className="react-student-preview" aria-labelledby="student-preview-title">
      <header className="student-preview-header">
        <div className="student-preview-heading">
          <strong id="student-preview-title">{ui("앱처럼 풀어보기")}</strong>
          <p>
            {syncingPreview
              ? ui("편집 내용을 저장하고 화면에 반영하는 중입니다. 미리보기는 즉시 확인할 수 있습니다.")
              : "마지막으로 저장하고 화면 반영한 문제입니다. 풀이 기록은 저장하지 않습니다."}
          </p>
        </div>
        <div className="student-preview-actions">
          <PreviewViewportTabs value={viewport} onChange={setViewport} panelId={panelId} />
          {viewport === "mobile" && (
            <div className="student-preview-orientation" role="group" aria-label={ui("모바일 화면 방향")}>
              <button type="button" aria-pressed={orientation === "portrait"} onClick={() => setOrientation("portrait")}>{ui("세로")}</button>
              <button type="button" aria-pressed={orientation === "landscape"} onClick={() => setOrientation("landscape")}>{ui("가로")}</button>
            </div>
          )}
          {!error && <span className="student-preview-size" aria-label={ui("현재 미리보기 크기")}>{frameSize}</span>}
          {review && (
            <button
              type="button"
              aria-pressed={showAnswerGuide}
              onClick={() => setShowAnswerGuide((v) => !v)}
            >
              {showAnswerGuide ? ui("정답 숨기기") : ui("정답 보기")}
            </button>
          )}
          <button type="button" disabled={submitting} onClick={() => setAttempt((value) => value + 1)}>{ui("새로고침")}</button>
          <button type="button" onClick={onClose}>{ui("편집으로 돌아가기")}</button>
        </div>
      </header>
      <div className="student-preview-panel" id={panelId} role="tabpanel" aria-labelledby={`${panelId}-${viewport}`}>
        <div className="student-preview-stage">
          {error ? (
            <div className="student-preview-message" role="alert">
              <p>{error}</p>
              <button type="button" onClick={() => setAttempt((value) => value + 1)}>{ui("다시 시도")}</button>
            </div>
          ) : (
            <form
              ref={frame}
              className={`student-preview-surface viewport-${viewport}${viewport === "mobile" ? ` is-${orientation}` : ""}`}
              data-mm-surface="student"
              data-theme={theme}
              aria-label={ui("학생 앱 문제풀이 화면")}
              onSubmit={(event) => { event.preventDefault(); void handleSubmit(); }}
            >
              {loadingProblem || !item ? (
                <div className="student-preview-loading" role="status">{ui("저장된 문제를 불러오는 중…")}</div>
              ) : (
                <>
                  <div className="student-preview-scroll" ref={previewScroll}>
                    <div
                      ref={problemBody}
                      className="modu-solve-card student-preview-body"
                      data-testid="react-student-preview-body"
                    >
                      <StudentProblemView
                        item={item}
                        value={answer}
                        enabled={!isLocked}
                        locale={locale}
                        onChange={changeAnswer}
                        onAnswerSelected={(nextValue) => {
                          if (grading && nextValue === answer) return;
                          changeAnswer(nextValue);
                          void handleSubmit(nextValue);
                        }}
                      />
                    </div>
                  </div>
                  <div className="student-preview-toolbar" ref={actionBar}>
                    <div className="student-preview-toolbar-inner">
                      <div className="student-preview-submit-row">
                        {grading && (
                          <StudentFeedbackPill
                            grading={grading}
                            className="student-preview-feedback"
                            testId="preview-grading-feedback"
                          />
                        )}
                        <ProgressButton
                          type="submit"
                          className="modu-action-btn primary student-preview-submit-btn"
                          data-testid="preview-submit-btn"
                          disabled={!canSubmit}
                busy={submitting} done={grading?.correct != null}
                busyLabel={translateStudent(locale, "waiting")} doneLabel={translateStudent(locale, "saved")}
                        >
                          {translateStudent(locale, "send")}
                        </ProgressButton>
                        <button
                          type="button"
                          className="modu-action-btn student-preview-reset-btn"
                          disabled={submitting}
                          onClick={() => {
                            setAnswer(null);
                            setGrading(null);
                          }}
                        >{ui("초기화")}</button>
                      </div>
                    </div>
                  </div>
                  <RocketBackToTop key={item.revision} scrollRef={previewScroll} label={locale === "uk" ? "На початок" : ui("맨 위로")} />
                </>
              )}
            </form>
          )}
        </div>
        <aside className="student-preview-right-rail" aria-label={ui("정답 가이드 및 문항 평가")}>
          {review && showAnswerGuide && (
            <section className="student-preview-answer-guide" aria-label={ui("검토용 정답 가이드")}>
              <div className="student-preview-answer-guide-head">
                <strong>{ui("정답 가이드")}</strong>
                {review.accept_any_order && (
                  <span className="student-preview-answer-badge">{ui("순서 무관")}</span>
                )}
              </div>
              <p className="student-preview-answer-guide-hint">
                항목을 누르거나 아래 버튼으로 정답을 바로 채울 수 있습니다.
              </p>
              {answerGuide.entries.length > 0 ? (
                <ul className="student-preview-answer-list" data-multi={multiPanel}>
                  {answerGuide.entries.map((entry, idx) => (
                    <li key={`${entry.label}-${idx}`}>
                      <button
                        type="button"
                        className="student-preview-answer-item"
                        aria-pressed={multiPanel ? Array.isArray(answer) && answer.includes(entry.fillToken) : undefined}
                        disabled={isLocked || entry.fillToken === undefined}
                        onClick={() => applySingleEntry(entry)}
                        title={ui("클릭하여 이 답 입력")}
                      >
                        <span className="student-preview-answer-label">{multiPanel && locale === "uk" ? `Відповідь ${idx + 1}` : entry.label}</span>
                        <span className="student-preview-answer-value">
                          <InlineMathText text={entry.displayValue} />
                          {entry.unit ? (
                            <small className="student-preview-answer-unit">
                              <InlineMathText text={entry.unit} />
                            </small>
                          ) : null}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="student-preview-answer-empty">{ui("등록된 정답이 없습니다.")}</p>
              )}
              <div className="student-preview-answer-actions">
                <button
                  type="button"
                  className="primary student-preview-fill-btn"
                  disabled={isLocked || !answerGuide.canFill}
                  onClick={() => changeAnswer(answerGuide.fillValue)}
                >{ui("정답 채우기")}</button>
              </div>
            </section>
          )}

          <section className="student-preview-review-box" aria-label={ui("문항 평가")}>
            <div className="student-preview-answer-guide-head">
              <strong>{ui("문항 평가 ")}{verdict ? `· ${verdictLabels[verdict]}` : ""}</strong>
              <ReviewTrafficLight summary={reviewSummary} compact />
            </div>
            <ReviewWorkflowControls
              status={reviewSummary?.workflow_status ?? "open"}
              isAdmin={isReviewAdmin}
              busy={reviewBusy}
              onAction={(action) => void handleWorkflowAction(action)}
            />
            <ReviewScreenshotCapture
              key={problemId}
              problemId={problemId}
              frame={frame}
              problemBody={problemBody}
              disabled={reviewBusy || loadingProblem || !item}
              approved={reviewSummary?.workflow_status === "approved"}
              reviewHistoryVersion={reviewHistoryVersion}
              onAttached={onScreenshotAttached}
            />
            <form className="student-preview-review-form ux u295" onSubmit={(event) => { void handleSaveReview(event); }}>
              <fieldset className="student-preview-verdict-fieldset">
                <legend>{ui("문항 판정")}</legend>
                <div className="student-preview-verdicts">
                  {(Object.entries(verdictLabels) as Array<[keyof typeof verdictLabels, string]>).map(([val, label]) => (
                    <label key={val} data-verdict={val} className={verdict === val ? "is-checked" : undefined}>
                      <input
                        type="radio"
                        name="preview-review-verdict"
                        checked={verdict === val}
                        disabled={reviewBusy}
                        onChange={() => {
                          setVerdict(val);
                          setReviewStatus("");
                          setReviewError("");
                        }}
                      />
                      <span className="student-preview-verdict-dot" aria-hidden="true" />
                      {label}
                    </label>
                  ))}
                </div>
              </fieldset>
              <label className="student-preview-review-note">
                <span>{ui("검토 메모 ")}{verdict && verdict !== "pass" ? ui("(필수)") : ""}</span>
                <textarea
                  rows={4}
                  maxLength={4000}
                  value={reviewNote}
                  readOnly={reviewBusy}
                  placeholder={ui("어디에서 어떤 조작을 했을 때 어떤 결과가 나왔는지 적어 주세요.")}
                  onChange={(event) => changeReviewNote(event.target.value)}
                />
              </label>
              <ReviewNoteSuggestions locale={locale} value={reviewNote} disabled={reviewBusy} onChange={changeReviewNote} />
              {reviewStatus && <p className="student-preview-review-status" role="status">{reviewStatus}</p>}
              {reviewError && <p className="student-preview-review-error" role="alert">{reviewError}</p>}
              <div className="student-preview-answer-actions">
                <ProgressButton
                  type="submit"
                  className="primary student-preview-fill-btn"
                  disabled={(!canSaveReview && !hasUnsavedChanges) || reviewBusy}
            busy={reviewBusy} done={reviewStatus.includes(ui("검토 저장 완료")) && !reviewError}
            busyLabel={ui("저장 중…")} doneLabel={ui("검토 저장 완료")}>{ui("저장하고 화면 반영")}</ProgressButton>
              </div>
            </form>
          </section>
        </aside>
      </div>
    </section>
  );
}
