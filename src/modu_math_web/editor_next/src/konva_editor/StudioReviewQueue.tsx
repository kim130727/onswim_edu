import { language, useUi } from "../editorLanguage";
import { useEffect, useState } from "react";
import { LanguageSelect, type StudentLocale, normalizeProblemContent, StudentProblemView, type StudentProblemContent } from "@modu/student-renderer";
import {
  compareStudioRevision, decideStudioRevision, loadStudioPreviews, loadStudioQueue, type StudioComparison,
  type StudioSubmission,
} from "../api/studioApi";
import { EditorRequestError } from "../api/editorApi";

function changedSlots(comparison: StudioComparison) {
  const before = new Map(comparison.approved.layout?.slots?.map(slot => [slot.id, slot]));
  const after = new Map(comparison.candidate.layout?.slots?.map(slot => [slot.id, slot]));
  return [...new Set([...before.keys(), ...after.keys()])].filter(
    id => JSON.stringify(before.get(id)) !== JSON.stringify(after.get(id)),
  );
}

export function StudioReviewQueue() {
  const ui = useUi();
  const locale = language.useLocale();
  const [filter, setFilter] = useState<StudentLocale | "all">("all");
  const [items, setItems] = useState<StudioSubmission[] | null>(null);
  const [selection, setSelection] = useState<{ item: StudioSubmission; comparison: StudioComparison } | null>(null);
  const [reason, setReason] = useState("");
  const [previews, setPreviews] = useState<{ approved: StudentProblemContent; candidate: StudentProblemContent } | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void loadStudioQueue(controller.signal).then(result => {
      if (!controller.signal.aborted) setItems(result.items);
    }).catch(reason => {
      if (!controller.signal.aborted) setError(reason instanceof EditorRequestError && reason.status === 404
        ? ui("로컬 Studio 승인 대기열을 사용할 수 없습니다.") : String(reason));
    }).finally(() => { if (!controller.signal.aborted) setBusy(false); });
    return () => controller.abort();
  }, [retry]);

  async function run(action: () => Promise<void>) {
    setError("");
    setMessage("");
    setBusy(true);
    try {
      await action();
    } catch (reason) {
      setError(String(reason));
    } finally {
      setBusy(false);
    }
  }

  function decide(decision: "approve" | "reject") {
    if (!selection || !reason.trim()) return;
    const { item, comparison } = selection;
    void run(async () => {
      const result = await decideStudioRevision(item.editor_id, item.revision, decision, reason.trim(), comparison.current_approved);
      setItems(current => current?.filter(row => row.revision !== item.revision) ?? null);
      setSelection(null);
      setPreviews(null);
      setReason("");
      setMessage(result.status === "approved" ? ui("승인했습니다. 학생용 배포는 별도 단계입니다.") : ui("반려했습니다."));
    });
  }

  const visible = items?.filter(item => filter === "all" || item.editor_id.startsWith(filter + "/"));
  return <section className="editor-review-panel" aria-label={ui("Studio 승인 대기열")}>
    <h3>{ui("Studio 승인 대기열")}</h3>
    <LanguageSelect all locale={locale} value={filter} onChange={next => {
      setFilter(next);
      setSelection(null);
      setPreviews(null);
      setReason("");
    }} />
    {!items && busy && <p role="status">{ui("승인 대기열을 불러오는 중입니다.")}</p>}
    {error && <p role="alert">{error}</p>}
    {message && <p role="status">{message}</p>}
    {visible?.length === 0 && <p>{ui("검토 대기 중인 변경이 없습니다.")}</p>}
    {visible?.map(item => <article className="editor-review-record" key={item.revision}>
      <strong>{item.editor_id}{ui(" · 리비전 ")}{item.revision}</strong>
      <p>{item.reason}</p>
      <button type="button" disabled={busy} aria-pressed={selection?.item.revision === item.revision} onClick={() => void run(async () => {
        setSelection(null);
        setPreviews(null);
        const comparison = await compareStudioRevision(item.editor_id, item.revision);
        setSelection({ item, comparison });
        setReason("");
      })}>{ui("변경 비교")}</button>
    </article>)}
    {selection && visible?.includes(selection.item) && <article className="editor-review-record">
      <h4>{ui("리비전 ")}{selection.item.revision}{ui(" · 변경 비교")}</h4>
      <p>{ui("기준 승인본 ")}{selection.comparison.approved_base ?? "없음"}{ui(" · 현재 승인본 ")}{selection.comparison.current_approved}</p>
      {selection.comparison.approved_score && selection.comparison.candidate_score && (
        <p>
          <strong>
            {ui("자동 점수 변화: ")}
            {selection.comparison.approved_score.auto_score}점 → {selection.comparison.candidate_score.auto_score}점
            {selection.comparison.score_delta
              ? ` (${selection.comparison.score_delta.auto >= 0 ? "+" : ""}${selection.comparison.score_delta.auto})`
              : ""}
          </strong>
          {selection.comparison.candidate_score.actor_type === "mcp" ? " · MCP 수정본" : ""}
          {selection.comparison.approved_score.human_score !== null && selection.comparison.candidate_score.human_score !== null && (
            <>
              {" · "}
              <strong>
                {ui("검토 점수: ")}
                {selection.comparison.approved_score.human_score}점 → {selection.comparison.candidate_score.human_score}점
              </strong>
            </>
          )}
        </p>
      )}
      {selection.comparison.approved_base !== selection.comparison.current_approved && <p role="status">{ui("승인 기준이 변경되어 다시 검토해야 합니다.")}</p>}
      <p>{ui("변경 요소 ")}{changedSlots(selection.comparison).join(", ") || ui("없음")}</p>
      <p>{ui("기존 정답 ")}{JSON.stringify(selection.comparison.approved.solvable?.answer ?? selection.comparison.approved.semantic?.answer ?? "")}</p>
      <p>{ui("검토본 정답 ")}{JSON.stringify(selection.comparison.candidate.solvable?.answer ?? selection.comparison.candidate.semantic?.answer ?? "")}</p>
      <button type="button" disabled={busy} aria-expanded={previews !== null} onClick={() => {
        if (previews) {
          setPreviews(null);
        } else {
          void run(async () => setPreviews(await loadStudioPreviews(
            selection.item.editor_id, selection.item.revision, selection.comparison.current_approved,
          )));
        }
      }}>{previews ? ui("학생용 미리보기 닫기") : ui("학생용 미리보기 비교")}</button>
      {previews && <div className="studio-review-previews">
        <StudioProblemPreview title={ui("현재 승인본")} content={previews.approved} />
        <StudioProblemPreview title={ui("검토 후보")} content={previews.candidate} />
      </div>}
      {selection.comparison.can_decide && <>
        <label>{ui("검토 사유")}<input value={reason} onChange={event => setReason(event.target.value)} required maxLength={1000} /></label>
        <div className="editor-review-actions">
        <button type="button" className="editor-review-primary"
          disabled={busy || !reason.trim() || selection.comparison.status !== "submitted"
            || selection.comparison.approved_base !== selection.comparison.current_approved}
          onClick={() => decide("approve")}>{ui("승인")}</button>
        <button type="button" disabled={busy || !reason.trim() || selection.comparison.status !== "submitted"}
          onClick={() => decide("reject")}>{ui("반려")}</button>
        </div>
      </>}
    </article>}
    <button type="button" disabled={busy} onClick={() => {
      setError("");
      setSelection(null);
      setPreviews(null);
      setBusy(true);
      setRetry(value => value + 1);
    }}>{ui("대기열 새로고침")}</button>
  </section>;
}

function StudioProblemPreview({ title, content }: { title: string; content: StudentProblemContent }) {
  const locale = language.useLocale();
  const item = normalizeProblemContent(content, content.problem_id ?? title);
  return <article className="modu-solve-card">
    <h4>{title}</h4>
    <StudentProblemView item={item} value="" enabled={false} locale={locale}
      onChange={() => undefined} />
  </article>;
}
