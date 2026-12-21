import { language, useUi } from "../editorLanguage";
import { useState } from "react";
import { loadLocaleDraft, saveLocaleDraft, type LocaleDraft } from "../api/studioApi";

export function StudioLocalePanel({ editorId }: { editorId: string }) {
  const ui = useUi();
  const locale = language.useLocale();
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
      if (draft) setMessage(ui("번역 초안을 저장했습니다. 학생용 문항은 그대로 유지됩니다."));
    } catch (error) {
      setMessage(String(error).includes("409")
        ? ui("원본이나 번역이 바뀌었습니다. 입력한 내용을 복사한 뒤 최신 버전을 확인하세요.")
        : ui("번역 초안을 처리하지 못했습니다. 다시 시도하세요."));
    } finally {
      setBusy(false);
    }
  }

  return <section className="editor-review-panel" aria-label={ui("우크라이나어 번역")}>
    <strong>{ui("우크라이나어 번역 초안")}</strong>
    {!draft && <button type="button" disabled={busy} onClick={() => void loadOrSave()}>{ui("번역 열기")}</button>}
    {draft && <form onSubmit={event => { event.preventDefault(); void loadOrSave(); }}>
      {draft.unit.grade && draft.unit.number && <p>{locale === "ko" ? `${draft.unit.grade}학년 ${draft.unit.semester}학기 ${draft.unit.number}단원` : `${draft.unit.grade} клас · ${draft.unit.semester} семестр · Розділ ${draft.unit.number}`} · {draft.unit.topic} ({draft.unit.label})</p>}
      <p>{ui("저장한 번역은 다음 빌드와 검토를 거쳐 반영됩니다.")}</p>
      {Object.entries(draft.strings).map(([key, row]) => <label key={key} style={{ display: "block", marginBottom: 8 }}>
        <small style={{ overflowWrap: "anywhere" }}>{key}</small><br />
        <span lang="ko">{row.source || ui("추가 안내")}</span>
        {/[가-힣]/.test(edits[key] ?? row.translation) || !(edits[key] ?? row.translation).trim()
          ? <strong role="status">{locale === "ko" ? " · 번역 확인 필요" : " · Перевірте переклад"}</strong> : null}
        <textarea lang="uk" required maxLength={4000} rows={3} disabled={busy} style={{ width: "100%", boxSizing: "border-box" }}
          value={edits[key] ?? row.translation}
          onChange={event => setEdits({ ...edits, [key]: event.target.value })} />
      </label>)}
      <button className="editor-review-primary" disabled={busy || !Object.keys(edits).length}>{ui("번역 초안 저장")}</button>
    </form>}
    <p role="status">{busy ? ui("처리 중…") : message}</p>
  </section>;
}
