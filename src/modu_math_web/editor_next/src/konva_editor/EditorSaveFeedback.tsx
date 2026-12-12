// Lucian UX/UI Prompt #355 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#355
// Lucian UX/UI Prompt #072 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#072
import { useUi } from "../editorLanguage";
export type SaveStatus = "saved" | "saving" | "unsaved" | "building" | "built" | "error";

const labels: Record<SaveStatus, string> = {
  saved: "저장됨",
  saving: "저장 중…",
  unsaved: "저장하지 않은 변경",
  building: "화면 반영 중…",
  built: "화면 반영 완료",
  error: "저장 상태 확인 필요",
};

export function EditorSaveFeedback({ status, buildFailed, detail, onRetry }: {
  status: SaveStatus;
  buildFailed: boolean;
  detail: string;
  onRetry?: () => void;
}) {
  const ui = useUi();
  if (status === "error") {
    return (
      <div className="ux u072 editor-save-error">
        <div className="u072-a">
          <span className="u072-ic" aria-hidden="true">!</span>
          <div>
            <strong role="alert">{ui(buildFailed ? "저장됨 · 화면 반영 실패" : labels.error)}</strong>
            {detail && <details><summary>{ui("자세히")}</summary><p>{detail}</p></details>}
          </div>
          {onRetry && <button type="button" onClick={onRetry}>{ui("다시 시도")}</button>}
        </div>
      </div>
    );
  }
  const state = status === "built" ? "saved" : status === "building" ? "sync" : status;
  return (
    <span className={`ux u355 editor-save-indicator ${status}`} data-s={state} role="status">
      <svg viewBox="0 0 24 20" aria-hidden="true">
        <path className="u355-cl" d="M7 16.5h10.5a4 4 0 0 0 .6-7.95A5.5 5.5 0 0 0 7.4 7.6 4.5 4.5 0 0 0 7 16.5z" />
        <circle className="u355-d" cx="9" cy="12" r="1.2" />
        <circle className="u355-d" cx="12.5" cy="12" r="1.2" />
        <circle className="u355-d" cx="16" cy="12" r="1.2" />
        <path className="u355-ok" d="M9.3 12l2.2 2.1 4-4.2" />
        <path className="u355-sy" d="M15.5 10.5a3.4 3.4 0 1 1-1-2.4M15.5 6.8v1.8h-1.8" />
      </svg>
      {ui(labels[status])}
    </span>
  );
}
