import { useEffect, useMemo, useState } from "react";
import {
  StudentFeedbackPill,
  StudentProblemView,
  buildGradingResult,
  isAnswerComplete,
  normalizeProblemContent,
  normalizeSubmissionAnswer,
  type GradingResultModel,
  type StudentLocale,
} from "@modu/student-renderer";
import { checkStudentPreview, loadStudentPreview } from "../../adapters/problemAdapter";
import { PREVIEW_VIEWPORTS, type PreviewViewportPreset } from "../../core/types";

export interface PreviewPanelProps {
  problemId: string | null;
  localPreviewContent: Record<string, unknown> | null;
  locale: StudentLocale;
  viewport: PreviewViewportPreset;
  onChangeViewport: (viewport: PreviewViewportPreset) => void;
}

export function PreviewPanel({
  problemId,
  localPreviewContent,
  locale,
  viewport,
  onChangeViewport,
}: PreviewPanelProps) {
  const [serverPreview, setServerPreview] = useState<Record<string, unknown> | null>(null);
  const [answer, setAnswer] = useState<unknown>(null);
  const [grading, setGrading] = useState<GradingResultModel | null>(null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setAnswer(null);
    setGrading(null);
    setError("");
    if (!problemId) {
      setServerPreview(null);
      return;
    }
    let active = true;
    void loadStudentPreview(problemId)
      .then((payload) => {
        if (active) setServerPreview(payload);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "미리보기를 불러오지 못했습니다.");
      });
    return () => {
      active = false;
    };
  }, [problemId]);

  const activeContent = localPreviewContent ?? serverPreview;

  const normalizedItem = useMemo(() => {
    if (!activeContent || !problemId) return null;
    try {
      return normalizeProblemContent(
        activeContent,
        String(activeContent.problem_id ?? problemId),
      );
    } catch {
      return null;
    }
  }, [activeContent, problemId]);

  const handleCheckAnswer = async () => {
    if (!problemId || !normalizedItem) return;
    setChecking(true);
    setError("");
    try {
      const normalized = normalizeSubmissionAnswer(answer, normalizedItem.fields.length);
      const revision = String(
        (activeContent as { revision?: string; content_revision?: string } | null)?.revision ??
          (activeContent as { content_revision?: string } | null)?.content_revision ??
          "",
      );
      const result = await checkStudentPreview(problemId, normalized, revision);
      setGrading(buildGradingResult(locale, Boolean(result.correct)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "채점 요청에 실패했습니다.");
    } finally {
      setChecking(false);
    }
  };

  const vp = PREVIEW_VIEWPORTS[viewport];

  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", width: "100%", gap: 12 }}>
      <div className="v2-row" style={{ flexWrap: "wrap", justifyContent: "center" }}>
        {(Object.keys(PREVIEW_VIEWPORTS) as PreviewViewportPreset[]).map((preset) => {
          const item = PREVIEW_VIEWPORTS[preset];
          return (
            <button
              key={preset}
              type="button"
              className={`v2-btn ${viewport === preset ? "v2-btn-active" : ""}`}
              onClick={() => onChangeViewport(preset)}
              data-testid={`v2-preview-vp-${preset}`}
            >
              {item.label}
            </button>
          );
        })}
        <span className="v2-badge">{vp.layoutType}</span>
        <span className="v2-badge v2-badge-primary">학습 기록 미생성</span>
      </div>

      {error ? <div className="v2-alert v2-alert-danger">{error}</div> : null}

      {!normalizedItem ? (
        <div className="v2-empty">문항을 선택하면 공용 학생 렌더러로 미리보기가 표시됩니다.</div>
      ) : (
        <div
          className="v2-preview-frame"
          style={{ width: vp.width }}
          data-mm-surface="student"
          data-testid="v2-student-preview"
        >
          <StudentProblemView
            item={normalizedItem}
            value={answer}
            enabled={!checking}
            locale={locale}
            onChange={(nextValue) => {
              setAnswer(nextValue);
              setGrading(null);
            }}
          />

          <div className="v2-row" style={{ marginTop: 12, justifyContent: "space-between" }}>
            <button
              type="button"
              className="v2-btn v2-btn-primary"
              disabled={checking || !isAnswerComplete(answer, normalizedItem.fields)}
              onClick={() => void handleCheckAnswer()}
            >
              {checking ? "채점 중..." : "정답 확인"}
            </button>
            <button
              type="button"
              className="v2-btn"
              onClick={() => {
                setAnswer(null);
                setGrading(null);
              }}
            >
              초기화
            </button>
          </div>

          {grading ? (
            <div style={{ marginTop: 10 }}>
              <StudentFeedbackPill grading={grading} testId="v2-preview-feedback" />
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
