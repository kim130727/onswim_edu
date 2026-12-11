import { useEffect, useState } from "react";
import {
  linkStudioTranslation, loadStudioTranslation, reviewStudioTranslation, type StudioTranslation,
} from "../api/studioApi";

export function StudioTranslationPanel({ editorId, admin }: { editorId: string; admin: boolean }) {
  const [translation, setTranslation] = useState<StudioTranslation | null>(null);
  const [source, setSource] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    void loadStudioTranslation(editorId, controller.signal).then(link => {
      if (!controller.signal.aborted) {
        setTranslation(link);
        setSource(link?.source_editor_id ?? "");
      }
    }).catch(reason => {
      if (!controller.signal.aborted) setError(String(reason));
    }).finally(() => { if (!controller.signal.aborted) setBusy(false); });
    return () => controller.abort();
  }, [editorId]);

  async function run(action: () => Promise<StudioTranslation>) {
    setBusy(true);
    setError("");
    try {
      setTranslation(await action());
    } catch (reason) {
      setError(String(reason));
    } finally {
      setBusy(false);
    }
  }

  if (!admin && !translation && !error) return null;
  const sourceRevision = translation?.current_source_revision;
  const translatedRevision = translation?.current_translation_revision;
  return <section className="editor-review-panel" aria-label="Studio 번역 검토">
    <details>
      <summary>번역 검토{translation?.needs_review ? " · 재검토 필요" : ""}</summary>
      {error && <p role="alert">{error}</p>}
      {translation && <article className="editor-review-record">
        <p>원본 {translation.source_editor_id}</p>
        <p>{translation.source_language} → {translation.translation_language}</p>
        <p>현재 승인 리비전 · 원본 {sourceRevision ?? "없음"} / 번역 {translatedRevision ?? "없음"}</p>
        <p>{translation.needs_review ? "현재 승인본으로 다시 검토해야 합니다." : "현재 승인본 검토 완료"}</p>
        {(translation.can_review || admin) && sourceRevision && translatedRevision && translation.needs_review
          && <button type="button" disabled={busy} onClick={() => void run(() =>
            reviewStudioTranslation(editorId, sourceRevision, translatedRevision),
          )}>이 번역 리비전의 검토 기록</button>}
      </article>}
      {admin && <form onSubmit={event => {
        event.preventDefault();
        void run(() => linkStudioTranslation(editorId, source.trim()));
      }}>
        <label>원본 문항 ID<input value={source} onChange={event => setSource(event.target.value)} maxLength={512} /></label>
        <button disabled={busy || !source.trim()}>번역 원본 연결</button>
      </form>}
    </details>
  </section>;
}
