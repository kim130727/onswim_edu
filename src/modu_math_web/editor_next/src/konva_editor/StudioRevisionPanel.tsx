import { useEffect, useState } from "react";
import {
  commitStudioDraft, loadStudioDraft, loadStudioHistory, rebaseStudioRevision, saveStudioDraft, submitStudioRevision,
  type StudioChanges, type StudioDraft, type StudioDraftState, type StudioRevision,
} from "../api/studioApi";
import { EditorRequestError } from "../api/editorApi";

const labels = { committed: "확정", submitted: "검토 대기", approved: "승인", rejected: "반려" };

export function StudioRevisionPanel({ editorId, readChanges, editingVersion, onResume, onSaved }: {
  editorId: string;
  readChanges: () => StudioChanges;
  editingVersion: string | null;
  onResume: (draft: StudioDraft) => void;
  onSaved: (draft: StudioDraft, changes: StudioChanges) => void;
}) {
  const [state, setState] = useState<StudioDraftState | null>(null);
  const [history, setHistory] = useState<StudioRevision[]>([]);
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void Promise.all([loadStudioDraft(editorId, controller.signal), loadStudioHistory(editorId, controller.signal)])
      .then(([draft, revisions]) => {
        if (controller.signal.aborted) return;
        setState(draft);
        setHistory(revisions.items);
      })
      .catch(reason => {
        if (!controller.signal.aborted) setError(reason instanceof EditorRequestError && reason.status === 404
          ? "이 문항의 로컬 Studio 작업공간을 사용할 수 없습니다." : String(reason));
      })
      .finally(() => { if (!controller.signal.aborted) setBusy(false); });
    return () => controller.abort();
  }, [editorId, retry]);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await action();
    } catch (reason) {
      setError(String(reason));
    } finally {
      setBusy(false);
    }
  }

  return <section className="editor-review-panel" aria-label="Studio 변경 내역">
    <h3>Studio 변경 내역</h3>
    {!state && busy && <p role="status">Studio 초안을 불러오는 중입니다.</p>}
    {error && <p role="alert">{error}</p>}
    {message && <p role="status">{message}</p>}
    {state && <>
      <p>현재 승인본 {state.approved_revision} · {state.draft ? "편집자 초안 있음" : "편집자 초안 없음"}</p>
      <div className="editor-review-actions">
        {state.draft && editingVersion !== state.draft.version && <button type="button" disabled={busy} onClick={() => {
          if (state.draft) onResume(state.draft);
        }}>저장된 초안 이어서 편집</button>}
        <button type="button" disabled={busy} className="editor-review-primary" onClick={() => void run(async () => {
          if (editingVersion !== null && state.draft?.version !== editingVersion) {
            throw new Error("열어 둔 초안의 버전이 변경됐습니다. 상태를 다시 확인하고 저장된 초안을 열어 주세요.");
          }
          const changes = readChanges();
          if (!changes.patches.length && !changes.answer_review && !changes.tutor_flow) {
            setMessage("현재 편집기에 저장할 변경이 없습니다.");
            return;
          }
          const saved = await saveStudioDraft(editorId, state, changes);
          setState({ ...state, draft: saved });
          onSaved(saved, changes);
          setMessage("Studio 초안에 저장했습니다. 학생과 검토앱에는 반영되지 않았습니다.");
        })}>현재 편집을 Studio 초안에 저장</button>
      </div>
      {state.draft && <form onSubmit={event => {
        event.preventDefault();
        const version = state.draft?.version;
        if (!version) return;
        void run(async () => {
          const record = await commitStudioDraft(editorId, version, reason.trim());
          setState({ ...state, draft: null });
          setReason("");
          setMessage(`리비전 ${record.revision}을 확정했습니다.`);
          setHistory((await loadStudioHistory(editorId)).items);
        });
      }}>
        <label>변경 사유<input value={reason} onChange={event => setReason(event.target.value)} required maxLength={1000} /></label>
        <button disabled={busy || !reason.trim()}>초안 확정</button>
      </form>}
      {history.map(item => <article key={item.revision} className="editor-review-record">
        <strong>리비전 {item.revision} · {labels[item.status]}</strong>
        <p>{item.reason}</p>
        {item.rejection_reason && <p>반려 사유 {item.rejection_reason}</p>}
        {item.status === "committed" && <button type="button" disabled={busy} onClick={() => void run(async () => {
          await submitStudioRevision(editorId, item.revision);
          setHistory(items => items.map(row => row.revision === item.revision ? { ...row, status: "submitted" } : row));
          setMessage(`리비전 ${item.revision}의 검토를 요청했습니다.`);
        })}>검토 요청</button>}
        {item.can_rebase && item.status !== "approved" && item.approved_base !== state.approved_revision && !state.draft
          && <button type="button" disabled={busy} onClick={() => void run(async () => {
            const draft = await rebaseStudioRevision(editorId, item.revision, state.approved_revision);
            setState({ ...state, draft });
            setMessage("변경을 최신 승인본 기준의 새 초안에 저장했습니다.");
          })}>최신 승인본 기준으로 병합</button>}
      </article>)}
    </>}
    {error && <button type="button" disabled={busy} onClick={() => {
      setError("");
      setBusy(true);
      setRetry(value => value + 1);
    }}>Studio 상태 다시 확인</button>}
  </section>;
}
