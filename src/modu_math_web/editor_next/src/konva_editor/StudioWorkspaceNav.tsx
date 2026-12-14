/// <reference types="vite/client" />

import "./studio-workspace.css";

export type StudioWorkspace = "editor" | "review" | "studio" | "admin";

const labels = { editor: "편집", review: "검토", studio: "Studio", admin: "검토 관리" } as const;

export function isStudioPreview() {
  const root = document.getElementById("root");
  if (root?.dataset.studioHosted === "true") return true;
  const enabled = import.meta.env.DEV || root?.dataset.studioWorkflow === "true";
  return enabled && new URLSearchParams(window.location.search).get("studio") === "1";
}

export function StudioWorkspaceNav({ active, canManage, onSelect }: {
  active: StudioWorkspace;
  canManage: boolean;
  onSelect: (workspace: StudioWorkspace) => void;
}) {
  const workspaces: StudioWorkspace[] = canManage ? ["editor", "review", "studio", "admin"] : ["editor", "review"];
  return (
    <nav className="editor-layout-controls studio-workspace-nav" aria-label="온쉼에듀 Studio 작업공간">
      {workspaces.map(workspace => (
        <button
          key={workspace}
          type="button"
          aria-pressed={active === workspace}
          onClick={() => onSelect(workspace)}
        >
          {labels[workspace]}
        </button>
      ))}
    </nav>
  );
}
