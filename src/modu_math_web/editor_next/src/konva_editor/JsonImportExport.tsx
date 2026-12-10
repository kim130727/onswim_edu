// Lucian UX/UI Prompt #129 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#129
import { useEffect, useState } from "react";
import type { EditorShapeDocument } from "../types/editorShape";
import "./JsonImportExport.css";

function JsonBranch({ name, value }: { name?: string; value: unknown }) {
  const [expanded, setExpanded] = useState(name === undefined);
  const heading = name === undefined ? "" : `${JSON.stringify(name)}: `;
  if (value === null || typeof value !== "object") {
    return <div className="u129-line"><code>{heading}{JSON.stringify(value)}</code></div>;
  }
  const array = Array.isArray(value);
  const entries = Object.entries(value);
  const [open, close] = array ? ["[", "]"] : ["{", "}"];
  if (!entries.length) return <div className="u129-line"><code>{heading}{open}{close}</code></div>;
  return <details className="u129-branch" open={expanded} onToggle={(event) => setExpanded(event.currentTarget.open)}>
    <summary><code>{heading}{open}<span className="u129-elision">… {entries.length} {close}</span></code></summary>
    {expanded && <div className="u129-nested">
      {entries.map(([key, child]) => <JsonBranch key={key} name={key} value={child} />)}
    </div>}
    <code className="u129-close">{close}</code>
  </details>;
}

interface JsonImportExportProps {
  document: EditorShapeDocument;
  message: string;
  onImport: (document: EditorShapeDocument) => void;
}

export function JsonImportExport({ document, message, onImport }: JsonImportExportProps) {
  const [draft, setDraft] = useState(() => JSON.stringify(document, null, 2));
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    setDraft(JSON.stringify(document, null, 2));
    setError("");
  }, [document]);

  return (
    <section className="konva-json-panel">
      <div className="panel-title">Shape JSON</div>
      <div className={error ? "problem-list-error" : "panel-message"} role={error ? "alert" : undefined}>{error || message}</div>
      <div className="ux u129">
        <button type="button" aria-pressed={editing} disabled={editing && Boolean(error)} onClick={() => setEditing(!editing)}>
          {editing ? "접이식 보기" : "JSON 편집"}
        </button>
        {editing ? <textarea
          aria-label="Shape JSON"
          value={draft}
          onChange={(event) => {
            const nextDraft = event.target.value;
            setDraft(nextDraft);
            try {
              const next = JSON.parse(nextDraft) as EditorShapeDocument | null;
              if (!next?.canvas || !Array.isArray(next.shapes)) {
                setError("Shape JSON에 canvas와 shapes가 필요합니다.");
                return;
              }
              onImport(next);
              setError("");
            } catch (parseError) {
              setError(`Invalid JSON: ${String(parseError)}`);
            }
          }}
          spellCheck={false}
        /> : <div className="u129-editor"><JsonBranch value={document} /></div>}
      </div>
    </section>
  );
}
