import { useUi } from "../editorLanguage";
import { ProgressButton } from "@modu/student-renderer";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { EditorToolMode } from "./editor_ux/FloatingToolbar";
import type { SmartSnapConfig } from "./editor_ux/smartSnap";
import { ShortcutsMenu, SnapSettingsMenu } from "./editor_ux/SnapShortcutMenus";
import { DockIcon } from "./editor_ux/toolIcons";

export type ShapePreset =
  | "line"
  | "arrow"
  | "doubleArrow"
  | "elbow"
  | "elbowArrow"
  | "elbowDoubleArrow"
  | "curvedConnector"
  | "curvedArrow"
  | "curvedDoubleArrow"
  | "curve"
  | "freeformShape"
  | "freeformScribble"
  | "arc"
  | "semicircle"
  | "quarterArc"
  | "rect"
  | "roundRect"
  | "point"
  | "circle"
  | "triangle"
  | "rightTriangle"
  | "diamond"
  | "pentagon"
  | "hexagon"
  | "plus"
  | "rightArrow"
  | "leftArrow"
  | "upArrow"
  | "downArrow"
  | "leftRightArrow"
  | "mathPlus"
  | "mathMinus"
  | "mathMultiply"
  | "mathDivide"
  | "flowProcess"
  | "flowDecision"
  | "flowDocument"
  | "flowDatabase"
  | "star"
  | "burst"
  | "ribbon"
  | "calloutRect"
  | "calloutRound"
  | "calloutOval"
  | "calloutCloud";

export type ToolName =
  | "newFile"
  | "shapes"
  | "avatar"
  | "mathIcon"
  | "math"
  | "verticalArithmetic"
  | "multiplication"
  | "division"
  | "numberCards"
  | "properFraction"
  | "mixedFraction"
  | "text"
  | "image"
  | "table"
  | "graphPaper"
  | "numberLine"
  | "fractionBar"
  | "baseTen1000"
  | "baseTen100"
  | "baseTen10"
  | "baseTen1"
  | "widgetProtractor"
  | "widgetGraph"
  | "widgetVoxel"
  | "widgetSolid"
  | "answerSlot"
  | "delete"
  | "refresh"
  | "save"
  | "saveBuild"
  | "build";

export type CompactEditorPanel = "explorer" | "tools" | "properties" | "more";

interface KonvaToolbarProps {
  compactPanel: CompactEditorPanel | null;
  onCompactPanelChange: (panel: CompactEditorPanel | null) => void;
  workspaceHeader?: ReactNode;
  headerStatus?: ReactNode;
  inspectorControl?: ReactNode;
  settingsControl?: ReactNode;
  busy?: boolean;
  onAddAnswerBlank: () => void;
  hasSelection: boolean;
  hasAnswerSlotCandidate: boolean;
  answerReviewMode: boolean;
  studentPreviewMode: boolean;
  reviewAdminMode?: boolean;
  studioHubMode?: boolean;
  mcpMetricsMode?: boolean;
  studentPreviewLabel: string;
  studentPreviewSaving?: boolean;
  studentPreviewDisabled?: boolean;
  onAnswerReviewModeChange: (enabled: boolean) => void;
  onStudentPreviewModeChange: (enabled: boolean) => void;
  onReviewAdminModeChange?: (enabled: boolean) => void;
  onStudioHubModeChange?: (enabled: boolean) => void;
  onMcpMetricsModeChange?: (enabled: boolean) => void;
  onMarkSelectedAsAnswerSlot: () => void;
  onDeleteSelected: () => void;
  onRefreshJson: () => void;
  onSave: () => void;
  onSaveAndBuild: () => Promise<boolean>;
  studioDraftOnly?: boolean;
  onBuild: () => void;
  onNewFile: () => void;
  canUndo?: boolean;
  canRedo?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
  currentRevision?: number | null;
  revisions?: { revision: number; created_at: string; reason: string }[];
  onSelectRevision?: (revision: number) => void;
  toolMode?: EditorToolMode;
  drawingPreset?: ShapePreset | null;
  snapConfig?: SmartSnapConfig;
  showGrid?: boolean;
  onToolModeChange?: (mode: EditorToolMode) => void;
  onSnapConfigChange?: (patch: Partial<SmartSnapConfig>) => void;
  onShowGridChange?: (next: boolean) => void;
}

interface IconButtonProps {
  label: string;
  icon: ToolName;
  disabled?: boolean;
  primary?: boolean;
  onClick?: () => void;
}

function IconButton({ label, icon, disabled, primary, onClick }: IconButtonProps) {
  return (
    <button
      type="button"
      className={primary ? "icon-button primary" : "icon-button"}
      data-tool={icon}
      title={label}
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
    >
      <ToolbarIcon name={icon} />
      <span>{label}</span>
    </button>
  );
}

export function ToolbarIcon({ name }: { name: ToolName }) {
  switch (name) {
    case "newFile":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" className="new-file-icon">
          <path className="document-shadow" d="M7.2 3.4h7.4l4.2 4.2v12.8H7.2z" />
          <path className="document-page" d="M6 2.8h7.6L18 7.2v12.6a1.4 1.4 0 0 1-1.4 1.4H6A1.4 1.4 0 0 1 4.6 19.8V4.2A1.4 1.4 0 0 1 6 2.8Z" />
          <path className="document-fold" d="M13.5 3v4.4h4.3" />
          <path className="document-line" d="M7.6 10.4h6.9M7.6 13.4h5.4M7.6 16.4h4.2" />
          <circle className="document-plus-bg" cx="17.2" cy="17.1" r="4" />
          <path className="document-plus" d="M17.2 14.9v4.4M15 17.1h4.4" />
        </svg>
      );
    case "shapes":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <rect x="4" y="5" width="7" height="7" rx="1" />
          <circle cx="16.5" cy="8.5" r="3.5" />
          <path d="M5 19h14l-4-6-3 4-2-3Z" />
        </svg>
      );
    case "mathIcon":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M9 3h6v4.5l4.2 7.3A3 3 0 0 1 16.6 19H7.4a3 3 0 0 1-2.6-4.2L9 7.5V3Z" />
          <path d="M7.5 14h9" />
        </svg>
      );
    case "avatar":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="8" r="4.5" />
          <path d="M7.8 7.5c.5-2.2 2.2-3.5 4.2-3.5 2.5 0 4.2 1.5 4.2 4-1-1-2.5-1.2-4-.8-1.5.4-2.5 1.5-3 2" />
          <path d="M5 20c0-3.5 3.1-6 7-6s7 2.5 7 6" />
          <circle cx="10.5" cy="8.5" r="0.6" fill="currentColor" />
          <circle cx="13.5" cy="8.5" r="0.6" fill="currentColor" />
          <path d="M11 10.5c.5.5 1.5.5 2 0" />
        </svg>
      );
    case "math":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M5 7h14M12 7v10M8 17h8" />
          <path d="M16.5 15.5 19 18m0-2.5L16.5 18" />
        </svg>
      );
    case "numberCards":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <rect x="4" y="4" width="16" height="16" rx="3.5" />
          <path d="M9.5 9h5l-3.2 6.5" />
        </svg>
      );
    case "division":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <line x1="5" y1="12" x2="19" y2="12" strokeWidth="2.3" />
          <circle cx="12" cy="7" r="1.7" fill="currentColor" stroke="none" />
          <circle cx="12" cy="17" r="1.7" fill="currentColor" stroke="none" />
        </svg>
      );
    case "multiplication":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M6.5 6.5 17.5 17.5" strokeWidth="2.3" />
          <path d="M17.5 6.5 6.5 17.5" strokeWidth="2.3" />
        </svg>
      );
    case "verticalArithmetic":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <rect x="9" y="3" width="4" height="4" rx="0.8" />
          <rect x="14.5" y="3" width="4" height="4" rx="0.8" />
          <path d="M5 11.5h4M7 9.5v4" />
          <path d="M10.5 9.5h7.5M10.5 12.5h7.5" />
          <path d="M4.5 15.5h15" />
          <rect x="9" y="17.5" width="4" height="4" rx="0.8" />
          <rect x="14.5" y="17.5" width="4" height="4" rx="0.8" />
        </svg>
      );
    case "properFraction":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M8 12h8" />
          <text x="12" y="9" textAnchor="middle" fontSize="6" stroke="none" fill="currentColor">
            1
          </text>
          <text x="12" y="19" textAnchor="middle" fontSize="6" stroke="none" fill="currentColor">
            2
          </text>
        </svg>
      );
    case "mixedFraction":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <text x="6" y="16" textAnchor="middle" fontSize="7" stroke="none" fill="currentColor">
            1
          </text>
          <path d="M11 12h8" />
          <text x="15" y="9" textAnchor="middle" fontSize="6" stroke="none" fill="currentColor">
            1
          </text>
          <text x="15" y="19" textAnchor="middle" fontSize="6" stroke="none" fill="currentColor">
            2
          </text>
        </svg>
      );
    case "text":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M5 7h12M11 7v10M8 17h6" />
        </svg>
      );
    case "image":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <rect x="4" y="5" width="16" height="14" rx="1" />
          <circle cx="9" cy="10" r="1.5" />
          <path d="m5 18 5-5 3 3 2-2 4 4" />
        </svg>
      );
    case "table":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <rect x="4" y="5" width="16" height="14" rx="1" />
          <path d="M4 10h16M4 15h16M10 5v14M16 5v14" />
        </svg>
      );
    case "graphPaper":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <rect x="4" y="4" width="16" height="16" rx="1" />
          <path d="M8 4v16M12 4v16M16 4v16M4 8h16M4 12h16M4 16h16" />
        </svg>
      );
    case "numberLine":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M3 13h18M4 9v8M8 11v4M12 9v8M16 11v4M20 9v8" />
          <path d="M4 13h10" stroke="#0ea5e9" strokeWidth="2.6" />
        </svg>
      );
    case "fractionBar":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <rect x="3" y="8" width="18" height="8" rx="1" />
          <rect x="3" y="8" width="9" height="8" fill="currentColor" fillOpacity="0.22" stroke="none" />
          <path d="M7.5 8v8M12 8v8M16.5 8v8" />
        </svg>
      );
    case "baseTen1000":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M5 9h10v10H5z" />
          <path d="M5 9l4-4h10l-4 4" />
          <path d="M15 9l4-4v10l-4 4" />
          <path d="M7.5 9v10M10 9v10M12.5 9v10M5 11.5h10M5 14h10M5 16.5h10" />
          <path d="M7 7h10M9 5v3M11.5 5v3M14 5v3M15 11.5h3M15 14h3M15 16.5h2.5" />
        </svg>
      );
    case "baseTen100":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M5 8h11v11H5z" />
          <path d="M5 8l3-3h11l-3 3" />
          <path d="M16 8l3-3v11l-3 3" />
          <path d="M8.7 8v11M12.3 8v11M5 11.7h11M5 15.3h11" />
        </svg>
      );
    case "baseTen10":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M8 6h6v14H8z" />
          <path d="M8 6l2-2h6l-2 2" />
          <path d="M14 6l2-2v14l-2 2" />
          <path d="M8 9h6M8 12h6M8 15h6" />
        </svg>
      );
    case "baseTen1":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M7 9h8v8H7z" />
          <path d="M7 9l3-3h8l-3 3" />
          <path d="M15 9l3-3v8l-3 3" />
        </svg>
      );
    case "widgetProtractor":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M4 17a8 8 0 0 1 16 0Z" />
          <path d="M12 17v-6M8 17l2-3M16 17l-2-3" />
        </svg>
      );
    case "widgetGraph":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M4 19h16M5 5v14" />
          <path d="M7 15l4-5 4 3 4-6" />
        </svg>
      );
    case "widgetVoxel":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 4l6 3.5v7L12 18l-6-3.5v-7Z" />
          <path d="M12 11v7M12 11l6-3.5M12 11L6 7.5" />
        </svg>
      );
    case "widgetSolid":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <rect x="4" y="8" width="10" height="10" />
          <path d="M4 8l4-4h10v10l-4 4M14 8l4-4" />
        </svg>
      );
    case "answerSlot":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <rect x="5" y="5" width="14" height="14" rx="1" />
          <text x="12" y="16" textAnchor="middle" fontSize="10" stroke="none" fill="currentColor">
            1
          </text>
        </svg>
      );
    case "delete":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M5 7h14M10 11v6M14 11v6M8 7l1-3h6l1 3M7 7l1 13h8l1-13" />
        </svg>
      );
    case "refresh":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M19 8a7 7 0 0 0-12-2l-2 2" />
          <path d="M5 4v4h4" />
          <path d="M5 16a7 7 0 0 0 12 2l2-2" />
          <path d="M19 20v-4h-4" />
        </svg>
      );
    case "save":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M5 4h12l2 2v14H5V4Z" />
          <path d="M8 4v6h8V4M8 20v-6h8v6" />
        </svg>
      );
    case "saveBuild":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M4 4h10l2 2v6H4V4Z" />
          <path d="M7 4v4h6V4M7 12v-2h6v2" />
          <path d="M11 15v5l5-2.5Z" />
          <path d="M18 14v7" />
        </svg>
      );
    case "build":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M8 5v14l11-7Z" />
          <path d="M4 5h2M4 12h2M4 19h2" />
        </svg>
      );
  }
}

export function KonvaToolbar(props: KonvaToolbarProps) {
  const ui = useUi();
  const [topPopover, setTopPopover] = useState<"snap" | "shortcuts" | null>(null);
  const topPopoverRef = useRef<HTMLDivElement | null>(null);
  const settingsRef = useRef<HTMLDetailsElement>(null);
  const activeToolKey = props.drawingPreset ?? props.toolMode ?? "select";


  useEffect(() => {
    if (!topPopover) return;
    const onPointerDown = (event: PointerEvent) => {
      if (topPopoverRef.current?.contains(event.target as Node)) return;
      setTopPopover(null);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setTopPopover(null);
      }
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [topPopover]);

  useEffect(() => {
    const closeOutside = (event: PointerEvent) => {
      const settings = settingsRef.current;
      if (settings?.open && !settings.contains(event.target as Node)) settings.open = false;
    };
    window.addEventListener("pointerdown", closeOutside);
    return () => window.removeEventListener("pointerdown", closeOutside);
  }, []);

  return (
    <div className="mvp-toolbar editor-toolbox">
      <nav className="editor-compact-bar" aria-label={ui("모바일 편집 도구")}>
        {!props.reviewAdminMode && !props.mcpMetricsMode && <button type="button" aria-expanded={props.compactPanel === "explorer"}
          onClick={() => props.onCompactPanelChange(props.compactPanel === "explorer" ? null : "explorer")}>{ui("문제 탐색")}</button>}
        {!props.studentPreviewMode && !props.reviewAdminMode && !props.mcpMetricsMode && <>
          <button type="button" aria-expanded={props.compactPanel === "tools"} aria-controls="editor-insert-tools"
            onClick={() => props.onCompactPanelChange(props.compactPanel === "tools" ? null : "tools")}>{ui("편집")}</button>
          <button type="button" aria-expanded={props.compactPanel === "properties"}
            onClick={() => props.onCompactPanelChange(props.compactPanel === "properties" ? null : "properties")}>
            {props.answerReviewMode ? ui("검수") : ui("도구")}
          </button>
        </>}
        <ProgressButton type="button" className="icon-button primary" aria-label={props.studioDraftOnly ? ui("초안 저장") : ui("저장하고 화면 반영")}
          task={props.onSaveAndBuild} disabled={props.busy} busyLabel={ui("저장 중…")}
          doneLabel={props.studioDraftOnly ? ui("초안 저장 완료") : ui("저장 및 화면 반영 완료")}>{props.studioDraftOnly ? ui("초안 저장") : ui("저장")}</ProgressButton>
        <button type="button" aria-expanded={props.compactPanel === "more"} aria-controls="editor-workspace-actions"
          onClick={() => props.onCompactPanelChange(props.compactPanel === "more" ? null : "more")}>{ui("더보기")}</button>
      </nav>
      <header id="editor-workspace-actions" className="editor-action-row editor-workspace-header">
        <div className="editor-header-context">
          {props.workspaceHeader}
          <div className="editor-header-save">
            {props.headerStatus}
            <ProgressButton type="button" className="icon-button primary editor-desktop-save" title={props.studioDraftOnly ? ui("초안 저장") : ui("저장하고 화면 반영")}
              aria-label={props.studioDraftOnly ? ui("초안 저장") : ui("저장")} task={props.onSaveAndBuild} disabled={props.busy}
              busyLabel={ui("저장 중…")} doneLabel={props.studioDraftOnly ? ui("초안 저장 완료") : ui("저장 완료")}>
              <ToolbarIcon name="saveBuild" />
              <span className="editor-save-label">{props.studioDraftOnly ? ui("초안 저장") : ui("저장")}</span>
              <span className="editor-save-label-short">{props.studioDraftOnly ? ui("초안 저장") : ui("저장")}</span>
            </ProgressButton>
          </div>
        </div>
        <div className="editor-header-commands">
          <div className="answer-review-toggle" role="group" aria-label={ui("작업 모드")}>
            <button
              type="button"
              title={ui("도형·글자·정답 편집")}
              className={!props.answerReviewMode && !props.studentPreviewMode && !props.reviewAdminMode && !props.studioHubMode && !props.mcpMetricsMode ? "active" : ""}
              aria-pressed={!props.answerReviewMode && !props.studentPreviewMode && !props.reviewAdminMode && !props.studioHubMode && !props.mcpMetricsMode}
              onClick={() => {
                props.onCompactPanelChange(null);
                props.onMcpMetricsModeChange?.(false);
                props.onStudioHubModeChange?.(false);
                props.onReviewAdminModeChange?.(false);
                props.onStudentPreviewModeChange(false);
                props.onAnswerReviewModeChange(false);
              }}
            >{ui("편집")}</button>
            <button
              type="button"
              title={ui("캔버스 정답 표시 및 채점·다국어 검수")}
              className={props.answerReviewMode && !props.studentPreviewMode && !props.reviewAdminMode && !props.studioHubMode && !props.mcpMetricsMode ? "active review" : ""}
              aria-pressed={props.answerReviewMode && !props.studentPreviewMode && !props.reviewAdminMode && !props.studioHubMode && !props.mcpMetricsMode}
              onClick={() => {
                if (props.compactPanel === "more") props.onCompactPanelChange("properties");
                props.onMcpMetricsModeChange?.(false);
                props.onStudioHubModeChange?.(false);
                props.onReviewAdminModeChange?.(false);
                props.onStudentPreviewModeChange(false);
                props.onAnswerReviewModeChange(true);
              }}
            >{ui("정답 검수")}</button>
            <ProgressButton
              type="button"
              title={ui("실제 학생 앱 화면에서 풀어보기")}
              busy={props.studentPreviewSaving}
              busyLabel={ui("반영 중…")}
              doneLabel={ui("반영 완료")}
              className={props.studentPreviewMode && !props.reviewAdminMode && !props.studioHubMode && !props.mcpMetricsMode ? "active preview" : ""}
              aria-pressed={props.studentPreviewMode && !props.reviewAdminMode && !props.studioHubMode && !props.mcpMetricsMode}
              disabled={props.studentPreviewDisabled}
              onClick={() => {
                props.onCompactPanelChange(null);
                props.onMcpMetricsModeChange?.(false);
                props.onStudioHubModeChange?.(false);
                props.onReviewAdminModeChange?.(false);
                props.onStudentPreviewModeChange(true);
              }}
            >
              {props.studentPreviewLabel}
            </ProgressButton>
            {(props.onStudioHubModeChange || props.onReviewAdminModeChange || props.onMcpMetricsModeChange) && (
              <span className="editor-mode-divider" aria-hidden="true" />
            )}
            {props.onStudioHubModeChange && (
              <button
                type="button"
                title={ui("승인·릴리즈·원본 이미지 운영 허브")}
                className={props.studioHubMode ? "active" : ""}
                aria-pressed={Boolean(props.studioHubMode)}
                onClick={() => {
                  props.onCompactPanelChange(null);
                  props.onMcpMetricsModeChange?.(false);
                  props.onReviewAdminModeChange?.(false);
                  props.onStudentPreviewModeChange(false);
                  props.onStudioHubModeChange?.(true);
                }}
              >{ui("운영 허브")}</button>
            )}
            {props.onReviewAdminModeChange && (
              <button
                type="button"
                title={ui("검토자 초대 및 문항 일괄 배정")}
                className={props.reviewAdminMode ? "active review" : ""}
                aria-pressed={Boolean(props.reviewAdminMode)}
                onClick={() => {
                  props.onCompactPanelChange(null);
                  props.onMcpMetricsModeChange?.(false);
                  props.onStudioHubModeChange?.(false);
                  props.onReviewAdminModeChange?.(true);
                }}
              >{ui("검토 배정")}</button>
            )}
            {props.onMcpMetricsModeChange && (
              <button
                type="button"
                title={ui("MCP 문항 작성 실측값과 개선 목표 비교")}
                className={props.mcpMetricsMode ? "active" : ""}
                aria-pressed={Boolean(props.mcpMetricsMode)}
                data-testid="mcp-metrics-toggle"
                onClick={() => {
                  props.onCompactPanelChange(null);
                  props.onMcpMetricsModeChange?.(true);
                }}
              >{ui("MCP 현황")}</button>
            )}
          </div>
          {!props.studioDraftOnly && <button type="button" className="new-file-button" title={ui("새 문항 만들기")} aria-label={ui("새 문항")} onClick={props.onNewFile}>
            <ToolbarIcon name="newFile" />
            <span>{ui("새 문항")}</span>
          </button>}
          <div className="editor-header-history">
            {props.onUndo && (
              <button
                type="button"
                className="editor-history-btn editor-history-icon-only"
                aria-label={ui("되돌리기")}
                title={ui("되돌리기 (Ctrl+Z · 이전 편집 또는 이전 저장 버전)")}
                disabled={props.busy || !props.canUndo}
                onClick={props.onUndo}
              ><span aria-hidden="true">↶</span></button>
            )}
            {props.onRedo && (
              <button
                type="button"
                className="editor-history-btn editor-history-icon-only"
                aria-label={ui("다시실행")}
                title={ui("다시실행 (Ctrl+Y · 다음 편집 또는 다음 저장 버전)")}
                disabled={props.busy || !props.canRedo}
                onClick={props.onRedo}
              ><span aria-hidden="true">↷</span></button>
            )}
            {props.revisions && props.revisions.length > 1 && props.currentRevision != null && props.onSelectRevision && (
              <select
                aria-label={ui("저장 버전 선택")}
                title={ui("저장된 버전(원본 v1 + 최근 5개)으로 전환")}
                disabled={props.busy}
                value={props.currentRevision}
                onChange={(event) => props.onSelectRevision?.(Number(event.target.value))}
              >
                {props.revisions.map((rev) => (
                  <option key={rev.revision} value={rev.revision}>
                    {rev.revision === 1 ? ui("v1 (원본)") : `v${rev.revision}`}
                  </option>
                ))}
              </select>
            )}
          </div>
          <div className="editor-header-preferences">
            {props.inspectorControl}
            <details className="editor-header-settings" ref={settingsRef} onKeyDown={(event) => {
              if (event.key !== "Escape" || !event.currentTarget.open) return;
              event.preventDefault();
              event.stopPropagation();
              event.currentTarget.open = false;
              event.currentTarget.querySelector("summary")?.focus();
            }}>
              <summary>{ui("설정")}</summary>
              <div className="editor-header-settings-panel" onClick={(event) => {
                if ((event.target as Element).closest("button") && settingsRef.current) {
                  settingsRef.current.open = false;
                  settingsRef.current.querySelector("summary")?.focus();
                }
              }}>
                {props.settingsControl}
                <div className="editor-settings-advanced" role="group" aria-label={ui("고급 도구")}>
                  <button type="button" onClick={props.onRefreshJson}>{ui("JSON 새로고침")}</button>
                  {!props.studioDraftOnly && (
                    <button type="button" onClick={props.onBuild} disabled={props.busy}>{ui("화면 다시 생성")}</button>
                  )}
                </div>
                <a className="editor-teacher-link" href="/teacher/" data-testid="editor-teacher-link">
                  {ui("교사 학습관리")}
                </a>
              </div>
            </details>
          </div>
        </div>
      </header>
      {props.studentPreviewMode || props.reviewAdminMode || props.studioHubMode || props.mcpMetricsMode ? null : (
      <div className="editor-insert-row" id="editor-insert-tools" onClick={(event) => {
        const tool = (event.target as Element).closest("button");
        if (props.compactPanel === "tools" && tool
          && !tool.closest(".editor-insert-utils")) {
          props.onCompactPanelChange(null);
        }
      }}>
      <div className="editor-tool-content" role="group" aria-label={ui("편집 및 파일 도구")}>
      {props.onToolModeChange ? (
        <div className="editor-vector-tools" role="group" aria-label={ui("선택 및 그리기 도구")}>
          <button
            type="button"
            className={`icon-button${activeToolKey === "select" ? " is-active" : ""}`}
            title={ui("선택 도구 (V)")}
            aria-pressed={activeToolKey === "select"}
            onClick={() => props.onToolModeChange?.("select")}
          >
            <DockIcon kind="select" />
            <span>{ui("선택")}</span>
          </button>
          <button
            type="button"
            className={`icon-button${activeToolKey === "pan" ? " is-active" : ""}`}
            title={ui("화면 이동 (H 또는 Space 누르기)")}
            aria-pressed={activeToolKey === "pan"}
            onClick={() => props.onToolModeChange?.("pan")}
          >
            <DockIcon kind="pan" />
            <span>{ui("이동")}</span>
          </button>
          <span className="editor-toolbar-sep" aria-hidden="true" />
        </div>
      ) : null}
      <IconButton label={ui("빈칸 추가")} icon="answerSlot" onClick={props.onAddAnswerBlank} />
      <IconButton
        label={ui("정답칸 지정")}
        icon="answerSlot"
        onClick={props.onMarkSelectedAsAnswerSlot}
        disabled={!props.hasAnswerSlotCandidate}
      />
      </div>
      <IconButton label={ui("삭제")} icon="delete" onClick={props.onDeleteSelected} disabled={!props.hasSelection} />
      {props.snapConfig && props.onSnapConfigChange && props.onShowGridChange ? (
        <div className="editor-insert-utils" ref={topPopoverRef}>
          <div className="editor-floating-popover-wrap">
            <button
              type="button"
              className={`icon-button${props.snapConfig.enabled ? " is-active" : ""}`}
              title={ui("Smart Snap 및 그리드 설정 (Alt 키로 일시 해제)")}
              aria-expanded={topPopover === "snap"}
              onClick={() => setTopPopover((cur) => (cur === "snap" ? null : "snap"))}
            >
              <DockIcon kind="snap" />
              <span>{props.snapConfig.enabled ? ui("스냅 ON ▾") : ui("스냅 OFF ▾")}</span>
            </button>
            {topPopover === "snap" ? (
              <SnapSettingsMenu
                snapConfig={props.snapConfig}
                showGrid={Boolean(props.showGrid)}
                placement="down"
                onSnapConfigChange={props.onSnapConfigChange}
                onShowGridChange={props.onShowGridChange}
              />
            ) : null}
          </div>
          <div className="editor-floating-popover-wrap">
            <button
              type="button"
              className={`icon-button${topPopover === "shortcuts" ? " is-active" : ""}`}
              title={ui("편집 단축키 안내")}
              aria-label={ui("단축키 안내")}
              aria-expanded={topPopover === "shortcuts"}
              onClick={() => setTopPopover((cur) => (cur === "shortcuts" ? null : "shortcuts"))}
            >
              <span>{ui("단축키")}</span>
            </button>
            {topPopover === "shortcuts" ? <ShortcutsMenu placement="down" /> : null}
          </div>
        </div>
      ) : null}
      </div>
      )}
    </div>
  );
}
