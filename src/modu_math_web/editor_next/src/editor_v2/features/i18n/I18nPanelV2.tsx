import { useState } from "react";
import {
  syncAnswerReviews,
  syncTextPlacements,
  type ProblemDetailResponse,
  type ProblemSummary,
} from "../../../api/editorApi";
import type { EditorShapeDocument } from "../../../types/editorShape";

export interface I18nPanelV2Props {
  problemId: string | null;
  detail: ProblemDetailResponse | null;
  summary: ProblemSummary | null;
  document: EditorShapeDocument | null;
  onSwitchProblem: (problemId: string) => void;
}

export function I18nPanelV2({
  problemId,
  detail,
  summary,
  document,
  onSwitchProblem,
}: I18nPanelV2Props) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  if (!problemId || !detail) {
    return <div className="v2-empty">문항을 선택하면 다국어 및 배치 동기화 상태가 표시됩니다.</div>;
  }

  const equivalents = Object.entries(summary?.equivalent_problem_ids ?? {});
  const targetLanguages = equivalents
    .map(([lang]) => lang)
    .filter((lang) => lang !== (summary?.language ?? "ko"));

  const handleSyncPlacements = async () => {
    if (!document || targetLanguages.length === 0) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const placements = document.shapes
        .filter((s) => s.type === "text" && s.semanticRole)
        .map((s) => ({ id: s.id, role: String(s.semanticRole) }));
      const res = await syncTextPlacements(problemId, targetLanguages, placements);
      setMessage(`배치 동기화 완료 (${res.results.length}개 언어)`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "배치 동기화에 실패했습니다.");
    } finally {
      setBusy(false);
    }
  };

  const handleSyncAnswers = async () => {
    if (targetLanguages.length === 0) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const res = await syncAnswerReviews(problemId, targetLanguages);
      setMessage(`정답 설정 동기화 완료 (${res.results.length}개 언어)`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "정답 동기화에 실패했습니다.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div data-testid="v2-i18n-panel">
      <div className="v2-section-title">현재 언어 및 저장 형식</div>
      <div className="v2-alert">
        <div>언어: <strong>{summary?.language ?? (problemId.startsWith("uk/") ? "uk" : "ko")}</strong></div>
        <div>DSL 저장: <strong>{detail.dsl_storage ?? "source"}</strong></div>
        {detail.source_problem_id ? (
          <div>원본 문항: <strong>{detail.source_problem_id}</strong></div>
        ) : null}
      </div>

      {error ? <div className="v2-alert v2-alert-danger">{error}</div> : null}
      {message ? <div className="v2-alert">{message}</div> : null}

      <div className="v2-section-title">연결된 언어 버전 ({equivalents.length})</div>
      {equivalents.length === 0 ? (
        <div className="v2-empty">연결된 타 언어 버전이 없습니다.</div>
      ) : (
        <div className="v2-row" style={{ flexWrap: "wrap", marginBottom: 12 }}>
          {equivalents.map(([lang, targetId]) => (
            <button
              key={lang}
              type="button"
              className={`v2-btn ${targetId === problemId ? "v2-btn-active" : ""}`}
              onClick={() => onSwitchProblem(targetId)}
            >
              {lang.toUpperCase()} · {targetId}
            </button>
          ))}
        </div>
      )}

      <div className="v2-section-title">다국어 배치 · 정답 동기화</div>
      <div style={{ fontSize: "0.76rem", color: "var(--v2-text-muted)", marginBottom: 8 }}>
        언어별 원문과 override를 보존하면서 배치/정답 계약을 동기화합니다.
      </div>
      <div className="v2-row" style={{ flexWrap: "wrap" }}>
        <button
          type="button"
          className="v2-btn"
          disabled={busy || targetLanguages.length === 0}
          onClick={() => void handleSyncPlacements()}
        >
          배치 동기화
        </button>
        <button
          type="button"
          className="v2-btn"
          disabled={busy || targetLanguages.length === 0}
          onClick={() => void handleSyncAnswers()}
        >
          정답 동기화
        </button>
      </div>
    </div>
  );
}
