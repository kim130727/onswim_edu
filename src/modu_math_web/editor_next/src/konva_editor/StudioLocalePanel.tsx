import { useState } from "react";
import { loadLocaleDraft, saveLocaleDraft, type LocaleDraft } from "../api/studioApi";

export function StudioLocalePanel({ editorId }: { editorId: string }) {
  const [draft, setDraft] = useState<LocaleDraft>();
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function loadOrSave() {
    setBusy(true);
    setMessage("");
    try {
      const next = draft ? await saveLocaleDraft(editorId, draft.version, edits) : await loadLocaleDraft(editorId);
      setDraft(next);
      setEdits({});
      if (draft) setMessage("번역 초안을 저장했습니다. 학생용 문항은 그대로 유지됩니다.");
    } catch (error) {
      setMessage(String(error).includes("409")
        ? "원본이나 번역이 바뀌었습니다. 입력한 내용을 복사한 뒤 최신 버전을 확인하세요."
        : "번역 초안을 처리하지 못했습니다. 다시 시도하세요.");
    } finally {
      setBusy(false);
    }
  }

  return <section className="editor-review-panel" aria-label="우크라이나어 번역">
    <strong>우크라이나어 번역 초안</strong>
    {!draft && <button type="button" disabled={busy} onClick={() => void loadOrSave()}>번역 열기</button>}
    {draft && <form onSubmit={event => { event.preventDefault(); void loadOrSave(); }}>
      <p>{draft.unit.grade}학년 {draft.unit.semester}학기 {draft.unit.number}단원 · {draft.unit.topic} ({draft.unit.label})</p>
      <p>저장한 번역은 다음 빌드와 검토를 거쳐 반영됩니다.</p>
      {Object.entries(draft.strings).map(([key, row]) => <label key={key} style={{ display: "block", marginBottom: 8 }}>
        <small style={{ overflowWrap: "anywhere" }}>{key}</small><br />
        {row.source || "추가 안내"}
        <textarea lang="uk" required maxLength={4000} rows={3} disabled={busy} style={{ width: "100%", boxSizing: "border-box" }}
          value={edits[key] ?? row.translation}
          onChange={event => setEdits({ ...edits, [key]: event.target.value })} />
      </label>)}
      <button className="editor-review-primary" disabled={busy || !Object.keys(edits).length}>번역 초안 저장</button>
    </form>}
    <p role="status">{busy ? "처리 중…" : message}</p>
  </section>;
}
