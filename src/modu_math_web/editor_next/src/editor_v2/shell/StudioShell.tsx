import type { ReactNode } from "react";
import type { LeftRailTab } from "../core/types";

export interface RailItem {
  id: LeftRailTab;
  label: string;
  icon: string;
}

export const RAIL_ITEMS: RailItem[] = [
  { id: "catalog", label: "문제", icon: "📚" },
  { id: "widgets", label: "교구", icon: "🧩" },
  { id: "layers", label: "레이어", icon: "🗂" },
  { id: "source", label: "원본", icon: "🖼" },
  { id: "review", label: "검토", icon: "✅" },
  { id: "i18n", label: "다국어", icon: "🌐" },
  { id: "advanced", label: "고급", icon: "⚙" },
];

export interface StudioShellProps {
  activeRailTab: LeftRailTab;
  onSelectRailTab: (tab: LeftRailTab) => void;
  leftCollapsed?: boolean;
  rightCollapsed?: boolean;
  topbarLeft: ReactNode;
  topbarCenter: ReactNode;
  topbarRight: ReactNode;
  leftPanelTitle: string;
  leftPanelContent: ReactNode;
  centerContent: ReactNode;
  rightPanelTitle: string;
  rightPanelContent: ReactNode;
  statusbarLeft: ReactNode;
  statusbarRight: ReactNode;
}

export function StudioShell({
  activeRailTab,
  onSelectRailTab,
  leftCollapsed = false,
  rightCollapsed = false,
  topbarLeft,
  topbarCenter,
  topbarRight,
  leftPanelTitle,
  leftPanelContent,
  centerContent,
  rightPanelTitle,
  rightPanelContent,
  statusbarLeft,
  statusbarRight,
}: StudioShellProps) {
  const workspaceClass = [
    "v2-workspace",
    leftCollapsed ? "v2-workspace-left-collapsed" : "",
    rightCollapsed ? "v2-workspace-right-collapsed" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className="v2-shell" data-testid="studio-v2-shell">
      <header className="v2-topbar">
        <div className="v2-topbar-group">{topbarLeft}</div>
        <div className="v2-topbar-group">{topbarCenter}</div>
        <div className="v2-topbar-group">{topbarRight}</div>
      </header>

      <div className={workspaceClass}>
        <nav className="v2-rail" aria-label="작업 영역">
          {RAIL_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`v2-rail-btn ${activeRailTab === item.id ? "v2-rail-btn-active" : ""}`}
              onClick={() => onSelectRailTab(item.id)}
              aria-pressed={activeRailTab === item.id}
              data-testid={`v2-rail-${item.id}`}
            >
              <span aria-hidden="true">{item.icon}</span>
              <span>{item.label}</span>
            </button>
          ))}
        </nav>

        <aside className="v2-panel v2-panel-left" aria-label={leftPanelTitle}>
          <div className="v2-panel-header">
            <span>{leftPanelTitle}</span>
          </div>
          <div className="v2-panel-body">{leftPanelContent}</div>
        </aside>

        <main className="v2-center">{centerContent}</main>

        <aside className="v2-panel v2-panel-right" aria-label={rightPanelTitle}>
          <div className="v2-panel-header">
            <span>{rightPanelTitle}</span>
          </div>
          <div className="v2-panel-body">{rightPanelContent}</div>
        </aside>
      </div>

      <footer className="v2-statusbar">
        <div className="v2-topbar-group">{statusbarLeft}</div>
        <div className="v2-topbar-group">{statusbarRight}</div>
      </footer>
    </div>
  );
}
