import { useCallback, useEffect, useState } from "react";
import {
  editReview,
  loadReviewHistory,
  type ReviewHistory,
  type ReviewWorkflowAction,
} from "../../../api/reviewApi";

export interface ReviewPanelV2Props {
  problemId: string | null;
}

export function ReviewPanelV2({ problemId }: ReviewPanelV2Props) {
  const [history, setHistory] = useState<ReviewHistory | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  const refresh = useCallback(async (id: string, force = false) => {
    setLoading(true);
    setError("");
    try {
      const data = await loadReviewHistory(id, { force });
      setHistory(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "검토 이력을 불러오지 못했습니다.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setHistory(null);
    setNote("");
    setNotice("");
    if (problemId) {
      void refresh(problemId, false);
    }
  }, [problemId, refresh]);

  const submitAction = async (workflow_action: ReviewWorkflowAction) => {
    if (!problemId) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await editReview(problemId, {
        action: workflow_action,
        note: note.trim() || undefined,
      });
      setNote("");
      setNotice("검토 상태가 저장되었습니다.");
      await refresh(problemId, true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "검토 상태 변경에 실패했습니다.");
    } finally {
      setBusy(false);
    }
  };

  if (!problemId) {
    return <div className="v2-empty">문항을 선택하면 검토 의견과 이력이 표시됩니다.</div>;
  }

  return (
    <div data-testid="v2-review-panel">
      <div className="v2-row" style={{ justifyContent: "space-between", marginBottom: 8 }}>
        <span className="v2-badge v2-badge-primary">
          상태: {history?.workflow_status ?? "미검토"}
        </span>
        <button
          type="button"
          className="v2-btn"
          style={{ height: 26 }}
          disabled={loading}
          onClick={() => void refresh(problemId, true)}
        >
          새로고침
        </button>
      </div>

      {error ? <div className="v2-alert v2-alert-danger">{error}</div> : null}
      {notice ? <div className="v2-alert">{notice}</div> : null}

      <div className="v2-field">
        <span className="v2-field-label">검토 의견 / 수정 메모</span>
        <textarea
          className="v2-textarea"
          rows={3}
          placeholder="검토 의견이나 수정 내용을 입력하세요..."
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </div>

      <div className="v2-row" style={{ flexWrap: "wrap", marginBottom: 12 }}>
        <button
          type="button"
          className="v2-btn v2-btn-primary"
          disabled={busy}
          onClick={() => void submitAction("approve")}
        >
          승인 (완료)
        </button>
        <button
          type="button"
          className="v2-btn"
          disabled={busy}
          onClick={() => void submitAction("mark_fixed")}
        >
          수정 완료
        </button>
        <button
          type="button"
          className="v2-btn"
          disabled={busy}
          onClick={() => void submitAction("reopen_improve")}
        >
          수정 필요
        </button>
      </div>

      <div className="v2-section-title">검토 이력 ({history?.records?.length ?? 0})</div>

      {loading ? (
        <div className="v2-empty">불러오는 중...</div>
      ) : !history || !history.records?.length ? (
        <div className="v2-empty">등록된 검토 이력이 없습니다.</div>
      ) : (
        <div>
          {history.records.slice(0, 12).map((rev, idx) => (
            <div key={rev.id ?? idx} className="v2-alert">
              <div className="v2-row" style={{ justifyContent: "space-between", marginBottom: 4 }}>
                <strong>{rev.display_name || "검토자"}</strong>
                <span className="v2-badge">{rev.verdict ?? "미판정"}</span>
              </div>
              {rev.note ? <div style={{ fontSize: "0.78rem", whiteSpace: "pre-wrap" }}>{rev.note}</div> : null}
              {rev.screenshots && rev.screenshots.length > 0 ? (
                <div style={{ fontSize: "0.72rem", color: "var(--v2-text-muted)", marginTop: 4 }}>
                  첨부 스크린샷 {rev.screenshots.length}장
                </div>
              ) : null}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
