import { useState } from "react";
import { searchStudioCatalog, type StudioCatalogItem, type StudioScope } from "../api/studioApi";
import { StudioUnitSelect } from "./StudioUnitSelect";

export const subjects: Record<string, string> = { math: "수학", english: "영어", korean: "국어", chemistry: "화학" };
export const languages: Record<string, string> = { ko: "한국어", uk: "우크라이나어", en: "영어", ja: "일본어", zh: "중국어", km: "크메르어" };

export function StudioCatalogPanel({ onOpen }: { onOpen: (editorId: string) => void }) {
  const [filters, setFilters] = useState<URLSearchParams>();
  const [items, setItems] = useState<StudioCatalogItem[] | null>(null);
  const [next, setNext] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [scope, setScope] = useState<StudioScope>({ subject: "", grade: 0, language: "", unit: "" });

  async function load(params: URLSearchParams, append = false) {
    setBusy(true);
    setError("");
    try {
      const result = await searchStudioCatalog(params);
      setItems(old => append ? [...(old ?? []), ...result.items] : result.items);
      setNext(result.next_offset);
      setFilters(params);
    } catch (reason) {
      setError(String(reason));
    } finally {
      setBusy(false);
    }
  }

  return <section className="editor-review-panel studio-catalog-panel" aria-label="Studio 문항 검색">
    <details>
      <summary>Studio 문항 검색</summary>
      <form onSubmit={event => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const params = new URLSearchParams();
        for (const [key, value] of data.entries()) {
          if (typeof value === "string" && value.trim()) params.set(key, value.trim());
        }
        void load(params);
      }}>
        <label>문항 이름<input name="q" type="search" maxLength={150} /></label>
        <label>과목<select name="subject" value={scope.subject} onChange={event => setScope({ ...scope, subject: event.target.value, unit: "" })}>
          <option value="">전체 과목</option>
          {Object.entries(subjects).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        <label>작성 언어<select name="language" value={scope.language} onChange={event => setScope({ ...scope, language: event.target.value, unit: "" })}>
          <option value="">전체 언어</option>
          {Object.entries(languages).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        <label>학년<input name="grade" type="number" min={1} max={12} value={scope.grade || ""}
          onChange={event => setScope({ ...scope, grade: Number(event.target.value), unit: "" })} /></label>
        <StudioUnitSelect scope={scope} onChange={unit => setScope({ ...scope, unit })} />
        <button disabled={busy}>문항 검색</button>
      </form>
      {error && <p role="alert">{error}</p>}
      {busy && <p role="status">문항을 찾는 중입니다.</p>}
      {!busy && items?.length === 0 && <p>검색 조건에 맞는 문항이 없습니다.</p>}
      {items?.map(item => <article key={item.editor_id} className="editor-review-record">
        <button type="button" onClick={() => onOpen(item.editor_id)}>{item.title}</button>
        <p>{subjects[item.subject] ?? item.subject} · {languages[item.language] ?? item.language}
          {item.grade ? ` · ${item.grade}학년` : ""}{item.unit_label ? ` · ${item.unit_label}` : ""}</p>
      </article>)}
      {filters && next !== null && <button type="button" disabled={busy} onClick={() => {
        const params = new URLSearchParams(filters);
        params.set("offset", String(next));
        void load(params, true);
      }}>다음 문항 보기</button>}
    </details>
  </section>;
}
