import { useEffect, useState } from "react";
import { normalizeProblemContent, StudentProblemView, type StudentProblemContent } from "@modu/student-renderer";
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
        ? "로컬 Studio 승인 대기열을 사용할 수 없습니다." : String(reason));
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
      setMessage(result.status === "approved" ? "승인했습니다. 학생용 배포는 별도 단계입니다." : "반려했습니다.");
    });
  }

  return <section className="editor-review-panel" aria-label="Studio 승인 대기열">
    <h3>Studio 승인 대기열</h3>
    {!items && busy && <p role="status">승인 대기열을 불러오는 중입니다.</p>}
    {error && <p role="alert">{error}</p>}
    {message && <p role="status">{message}</p>}
    {items?.length === 0 && <p>검토 대기 중인 변경이 없습니다.</p>}
    {items?.map(item => <article className="editor-review-record" key={item.revision}>
      <strong>{item.editor_id} · 리비전 {item.revision}</strong>
      <p>{item.reason}</p>
      <button type="button" disabled={busy} aria-pressed={selection?.item.revision === item.revision} onClick={() => void run(async () => {
        setSelection(null);
        setPreviews(null);
        const comparison = await compareStudioRevision(item.editor_id, item.revision);
        setSelection({ item, comparison });
        setReason("");
      })}>변경 비교</button>
    </article>)}
    {selection && <article className="editor-review-record">
      <h4>리비전 {selection.item.revision} · 변경 비교</h4>
      <p>기준 승인본 {selection.comparison.approved_base ?? "없음"} · 현재 승인본 {selection.comparison.current_approved}</p>
      {selection.comparison.approved_base !== selection.comparison.current_approved && <p role="status">승인 기준이 변경되어 다시 검토해야 합니다.</p>}
      <p>변경 요소 {changedSlots(selection.comparison).join(", ") || "없음"}</p>
      <p>기존 정답 {JSON.stringify(selection.comparison.approved.solvable?.answer ?? selection.comparison.approved.semantic?.answer ?? "")}</p>
      <p>검토본 정답 {JSON.stringify(selection.comparison.candidate.solvable?.answer ?? selection.comparison.candidate.semantic?.answer ?? "")}</p>
      <button type="button" disabled={busy} aria-expanded={previews !== null} onClick={() => {
        if (previews) {
          setPreviews(null);
        } else {
          void run(async () => setPreviews(await loadStudioPreviews(
            selection.item.editor_id, selection.item.revision, selection.comparison.current_approved,
          )));
        }
      }}>{previews ? "학생용 미리보기 닫기" : "학생용 미리보기 비교"}</button>
      {previews && <div className="studio-review-previews">
        <StudioProblemPreview title="현재 승인본" content={previews.approved} />
        <StudioProblemPreview title="검토 후보" content={previews.candidate} />
      </div>}
      {selection.comparison.can_decide && <>
        <label>검토 사유<input value={reason} onChange={event => setReason(event.target.value)} required maxLength={1000} /></label>
        <div className="editor-review-actions">
        <button type="button" className="editor-review-primary"
          disabled={busy || !reason.trim() || selection.comparison.status !== "submitted"
            || selection.comparison.approved_base !== selection.comparison.current_approved}
          onClick={() => decide("approve")}>승인</button>
        <button type="button" disabled={busy || !reason.trim() || selection.comparison.status !== "submitted"}
          onClick={() => decide("reject")}>반려</button>
        </div>
      </>}
    </article>}
    <button type="button" disabled={busy} onClick={() => {
      setError("");
      setSelection(null);
      setPreviews(null);
      setBusy(true);
      setRetry(value => value + 1);
    }}>대기열 새로고침</button>
  </section>;
}

function StudioProblemPreview({ title, content }: { title: string; content: StudentProblemContent }) {
  const item = normalizeProblemContent(content, content.problem_id ?? title);
  return <article className="modu-solve-card">
    <h4>{title}</h4>
    <StudentProblemView item={item} value="" enabled={false} locale={item.language === "uk" ? "uk" : "ko"}
      onChange={() => undefined} />
  </article>;
}
