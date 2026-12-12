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

type ToolName =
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
  busy?: boolean;
  onAddAnswerBlank: () => void;
  hasSelection: boolean;
  hasAnswerSlotCandidate: boolean;
  answerReviewMode: boolean;
  studentPreviewMode: boolean;
  reviewAdminMode?: boolean;
  studentPreviewLabel: string;
  studentPreviewSaving?: boolean;
  studentPreviewDisabled?: boolean;
  onAnswerReviewModeChange: (enabled: boolean) => void;
  onStudentPreviewModeChange: (enabled: boolean) => void;
  onReviewAdminModeChange?: (enabled: boolean) => void;
  onInsertShape: (preset: ShapePreset) => void;
  onOpenAvatarMaker: () => void;
  onOpenIconPicker: () => void;
  onAddMath: () => void;
  onAddVerticalArithmetic: () => void;
  onAddMultiplication: () => void;
  onAddDivision: () => void;
  onAddNumberCards: () => void;
  onAddProperFraction: () => void;
  onAddMixedFraction: () => void;
  onAddText: () => void;
  onAddImage: () => void;
  onAddTable: () => void;
  onAddGraphPaper: () => void;
  onAddNumberLine: () => void;
  onAddFractionBar: () => void;
  onAddBaseTenThousand: () => void;
  onAddBaseTenHundred: () => void;
  onAddBaseTenTen: () => void;
  onAddBaseTenOne: () => void;
  onAddInteractiveWidget: (kind: "protractor_2d" | "graph_2d" | "voxel_3d" | "solid_3d") => void;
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
  onStartDrawPreset?: (preset: ShapePreset) => void;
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

interface ShapePaletteSection {
  title: string;
  items: Array<{ preset: ShapePreset; label: string }>;
}

const SHAPE_SECTIONS: ShapePaletteSection[] = [
  {
    title: "선",
    items: [
      { preset: "line", label: "선" },
      { preset: "arrow", label: "선 화살표" },
      { preset: "doubleArrow", label: "선 화살표: 양방향" },
      { preset: "elbow", label: "연결선: 꺾임" },
      { preset: "elbowArrow", label: "연결선: 꺾인 화살표" },
      { preset: "elbowDoubleArrow", label: "연결선: 꺾인 양쪽 화살표" },
      { preset: "curvedConnector", label: "연결선: 구부러짐" },
      { preset: "curvedArrow", label: "연결선: 구부러진 화살표" },
      { preset: "curvedDoubleArrow", label: "연결선: 구부러진 양쪽 화살표" },
      { preset: "curve", label: "곡선" },
      { preset: "freeformShape", label: "자유형: 도형" },
      { preset: "freeformScribble", label: "자유형: 자유 곡선" },
    ],
  },
  {
    title: "사각형",
    items: [
      { preset: "rect", label: "사각형" },
      { preset: "roundRect", label: "둥근 사각형" },
    ],
  },
  {
    title: "기본 도형",
    items: [
      { preset: "point", label: "점" },
      { preset: "circle", label: "원" },
      { preset: "triangle", label: "삼각형" },
      { preset: "rightTriangle", label: "직각 삼각형" },
      { preset: "diamond", label: "마름모" },
      { preset: "pentagon", label: "오각형" },
      { preset: "hexagon", label: "육각형" },
      { preset: "plus", label: "십자" },
    ],
  },
  {
    title: "블록 화살표",
    items: [
      { preset: "rightArrow", label: "오른쪽 화살표" },
      { preset: "leftArrow", label: "왼쪽 화살표" },
      { preset: "upArrow", label: "위쪽 화살표" },
      { preset: "downArrow", label: "아래쪽 화살표" },
      { preset: "leftRightArrow", label: "좌우 화살표" },
    ],
  },
  {
    title: "수식 도형",
    items: [
      { preset: "mathPlus", label: "더하기" },
      { preset: "mathMinus", label: "빼기" },
      { preset: "mathMultiply", label: "곱하기" },
      { preset: "mathDivide", label: "나누기" },
    ],
  },
  {
    title: "순서도",
    items: [
      { preset: "flowProcess", label: "프로세스" },
      { preset: "flowDecision", label: "판단" },
      { preset: "flowDocument", label: "문서" },
      { preset: "flowDatabase", label: "데이터" },
    ],
  },
  {
    title: "별 및 현수막",
    items: [
      { preset: "star", label: "별" },
      { preset: "burst", label: "폭발형" },
      { preset: "ribbon", label: "리본" },
    ],
  },
  {
    title: "설명선",
    items: [
      { preset: "calloutRect", label: "사각 설명선" },
      { preset: "calloutRound", label: "둥근 설명선" },
      { preset: "calloutOval", label: "타원 설명선" },
      { preset: "calloutCloud", label: "구름 설명선" },
    ],
  },
];

function IconButton({ label, icon, disabled, primary, onClick }: IconButtonProps) {
  return (
    <button
      type="button"
      className={primary ? "icon-button primary" : "icon-button"}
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

function ToolbarIcon({ name }: { name: ToolName }) {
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
  const [toolGroup, setToolGroup] = useState<"basic" | "math" | "manage">("basic");
  const [isShapeMenuOpen, setShapeMenuOpen] = useState(false);
  const [isBaseTenMenuOpen, setBaseTenMenuOpen] = useState(false);
  const [topPopover, setTopPopover] = useState<"snap" | "shortcuts" | null>(null);
  const shapeMenuRef = useRef<HTMLDivElement | null>(null);
  const baseTenMenuRef = useRef<HTMLDivElement | null>(null);
  const topPopoverRef = useRef<HTMLDivElement | null>(null);
  const activeToolKey = props.drawingPreset ?? props.toolMode ?? "select";

  useEffect(() => {
    if (!isShapeMenuOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (shapeMenuRef.current?.contains(event.target as Node)) return;
      setShapeMenuOpen(false);
    };
    window.addEventListener("pointerdown", onPointerDown);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setShapeMenuOpen(false);
        shapeMenuRef.current?.querySelector("button")?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [isShapeMenuOpen]);

  useEffect(() => {
    if (!isBaseTenMenuOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (baseTenMenuRef.current?.contains(event.target as Node)) return;
      setBaseTenMenuOpen(false);
    };
    window.addEventListener("pointerdown", onPointerDown);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setBaseTenMenuOpen(false);
        baseTenMenuRef.current?.querySelector("button")?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [isBaseTenMenuOpen]);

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

  return (
    <div className="mvp-toolbar editor-toolbox">
      <nav className="editor-compact-bar" aria-label="모바일 편집 도구">
        {!props.reviewAdminMode && <button type="button" aria-expanded={props.compactPanel === "explorer"}
          onClick={() => props.onCompactPanelChange(props.compactPanel === "explorer" ? null : "explorer")}>문제 탐색</button>}
        {!props.studentPreviewMode && !props.reviewAdminMode && <>
          <button type="button" aria-expanded={props.compactPanel === "tools"} aria-controls="editor-insert-tools"
            onClick={() => props.onCompactPanelChange(props.compactPanel === "tools" ? null : "tools")}>도구</button>
          <button type="button" aria-expanded={props.compactPanel === "properties"}
            onClick={() => props.onCompactPanelChange(props.compactPanel === "properties" ? null : "properties")}>
            {props.answerReviewMode ? "검수" : "속성"}
          </button>
        </>}
        <ProgressButton type="button" className="icon-button primary" aria-label={props.studioDraftOnly ? "초안 저장" : "저장하고 화면 반영"}
          task={props.onSaveAndBuild} disabled={props.busy} busyLabel="저장 중…"
          doneLabel={props.studioDraftOnly ? "초안 저장 완료" : "저장 및 화면 반영 완료"}>{props.studioDraftOnly ? "초안 저장" : "저장"}</ProgressButton>
        <button type="button" aria-expanded={props.compactPanel === "more"} aria-controls="editor-workspace-actions"
          onClick={() => props.onCompactPanelChange(props.compactPanel === "more" ? null : "more")}>더보기</button>
      </nav>
      <header id="editor-workspace-actions" className="editor-action-row editor-workspace-header">
      {props.workspaceHeader}
      {!props.studioDraftOnly && <button type="button" className="new-file-button" title="새파일" aria-label="새파일" onClick={props.onNewFile}>
        <ToolbarIcon name="newFile" />
        <span>새파일</span>
      </button>}
      <a
        className="editor-teacher-link"
        href="/teacher/"
        title="교사 학습관리로 이동"
        data-testid="editor-teacher-link"
      >
        교사 학습관리
      </a>
      <div className="answer-review-toggle" role="group" aria-label="작업 모드">
        <button
          type="button"
          title="도형·글자·정답 편집"
          className={!props.answerReviewMode && !props.studentPreviewMode && !props.reviewAdminMode ? "active" : ""}
          aria-pressed={!props.answerReviewMode && !props.studentPreviewMode && !props.reviewAdminMode}
          onClick={() => {
            props.onCompactPanelChange(null);
            props.onReviewAdminModeChange?.(false);
            props.onStudentPreviewModeChange(false);
            props.onAnswerReviewModeChange(false);
          }}
        >
          문제 편집
        </button>
        <button
          type="button"
          title="캔버스 정답 표시 및 채점·다국어 검수"
          className={props.answerReviewMode && !props.studentPreviewMode && !props.reviewAdminMode ? "active review" : ""}
          aria-pressed={props.answerReviewMode && !props.studentPreviewMode && !props.reviewAdminMode}
          onClick={() => {
            if (props.compactPanel === "more") props.onCompactPanelChange("properties");
            props.onReviewAdminModeChange?.(false);
            props.onStudentPreviewModeChange(false);
            props.onAnswerReviewModeChange(true);
          }}
        >
          정답 검수
        </button>
        <ProgressButton
          type="button"
          title="실제 학생 앱 화면에서 풀어보기"
          busy={props.studentPreviewSaving}
          busyLabel="저장하고 화면 반영하는 중…"
          doneLabel="화면 반영 완료"
          className={props.studentPreviewMode && !props.reviewAdminMode ? "active preview" : ""}
          aria-pressed={props.studentPreviewMode && !props.reviewAdminMode}
          disabled={props.studentPreviewDisabled}
          onClick={() => {
            props.onCompactPanelChange(null);
            props.onReviewAdminModeChange?.(false);
            props.onStudentPreviewModeChange(true);
          }}
        >
          {props.studentPreviewLabel}
        </ProgressButton>
        {props.onReviewAdminModeChange && (
          <button
            type="button"
            title="검토자 초대 및 문항 일괄 배정"
            className={props.reviewAdminMode ? "active review" : ""}
            aria-pressed={Boolean(props.reviewAdminMode)}
            onClick={() => {
              props.onCompactPanelChange(null);
              props.onReviewAdminModeChange?.(true);
            }}
          >
            검토 관리
          </button>
        )}
      </div>
      <span className="toolbar-spacer" />
      {props.headerStatus}
      {props.onUndo && (
        <button
          type="button"
          className="editor-history-btn"
          title="되돌리기 (Ctrl+Z · 이전 편집 또는 이전 저장 버전)"
          disabled={props.busy || !props.canUndo}
          onClick={props.onUndo}
          style={{ width: "auto", padding: "0 10px", fontSize: 12, fontWeight: 600 }}
        >
          ↶ 되돌리기
        </button>
      )}
      {props.onRedo && (
        <button
          type="button"
          className="editor-history-btn"
          title="다시실행 (Ctrl+Y · 다음 편집 또는 다음 저장 버전)"
          disabled={props.busy || !props.canRedo}
          onClick={props.onRedo}
          style={{ width: "auto", padding: "0 10px", fontSize: 12, fontWeight: 600 }}
        >
          ↷ 다시실행
        </button>
      )}
      {props.revisions && props.revisions.length > 1 && props.currentRevision != null && props.onSelectRevision && (
        <select
          aria-label="저장 버전 선택"
          title="저장된 버전(원본 v1 + 최근 5개)으로 전환"
          disabled={props.busy}
          value={props.currentRevision}
          onChange={(event) => props.onSelectRevision?.(Number(event.target.value))}
          style={{
            height: 34,
            padding: "0 8px",
            border: "1px solid #b8c4d2",
            borderRadius: 6,
            background: "#fff",
            color: "#14213d",
            fontSize: 12,
            fontWeight: 600,
          }}
        >
          {props.revisions.map((rev) => (
            <option key={rev.revision} value={rev.revision}>
              {rev.revision === 1 ? "v1 (원본)" : `v${rev.revision}`}
            </option>
          ))}
        </select>
      )}
      <ProgressButton type="button" className="icon-button primary editor-desktop-save" title={props.studioDraftOnly ? "초안 저장" : "저장하고 화면 반영"}
        aria-label={props.studioDraftOnly ? "초안 저장" : "저장하고 화면 반영"} task={props.onSaveAndBuild} disabled={props.busy}
        busyLabel="저장 중…" doneLabel={props.studioDraftOnly ? "초안 저장 완료" : "저장 및 화면 반영 완료"}>
        <ToolbarIcon name="saveBuild" /><span>{props.studioDraftOnly ? "초안 저장" : "저장하고 화면 반영"}</span>
      </ProgressButton>
      {props.inspectorControl}
      </header>
      {props.studentPreviewMode || props.reviewAdminMode ? null : (
      <div className="editor-insert-row" id="editor-insert-tools" onClick={(event) => {
        const tool = (event.target as Element).closest("button");
        if (props.compactPanel === "tools" && tool
          && !tool.closest(".editor-tool-groups, .editor-insert-utils")
          && !tool.classList.contains("shape-menu-trigger")) {
          props.onCompactPanelChange(null);
        }
      }}>
      <div className="editor-tool-groups" role="group" aria-label="도구 분류">
        {([{ id: "basic", label: "기본 요소" }, { id: "math", label: "수학 교구" }, { id: "manage", label: "정답 및 파일" }] as const).map(group => (
          <button type="button" key={group.id} aria-pressed={toolGroup === group.id} aria-controls="editor-tool-content" onClick={() => { setToolGroup(group.id); setShapeMenuOpen(false); setBaseTenMenuOpen(false); }}>{group.label}</button>
        ))}
      </div>
      <div className="editor-tool-content" id="editor-tool-content" role="group" aria-label={toolGroup === "basic" ? "기본 요소 도구" : toolGroup === "math" ? "수학 교구 도구" : "정답 및 파일 도구"}>
      {toolGroup === "basic" ? <>
      {props.onToolModeChange && props.onStartDrawPreset ? (
        <div className="editor-vector-tools" role="group" aria-label="선택 및 그리기 도구">
          <button
            type="button"
            className={`icon-button${activeToolKey === "select" ? " is-active" : ""}`}
            title="선택 도구 (V)"
            aria-pressed={activeToolKey === "select"}
            onClick={() => props.onToolModeChange?.("select")}
          >
            <DockIcon kind="select" />
            <span>선택</span>
          </button>
          <button
            type="button"
            className={`icon-button${activeToolKey === "pan" ? " is-active" : ""}`}
            title="화면 이동 (H 또는 Space 누르기)"
            aria-pressed={activeToolKey === "pan"}
            onClick={() => props.onToolModeChange?.("pan")}
          >
            <DockIcon kind="pan" />
            <span>이동</span>
          </button>
          <span className="editor-toolbar-sep" aria-hidden="true" />
          {(
            [
              { preset: "line", label: "선분", title: "선분 그리기 (L)" },
              { preset: "arrow", label: "화살표", title: "화살표 그리기 (A)" },
              { preset: "rect", label: "사각형", title: "사각형 그리기 (R)" },
              { preset: "circle", label: "원", title: "원 그리기 (O)" },
              { preset: "triangle", label: "삼각형", title: "삼각형 그리기 (P)" },
            ] as const
          ).map((item) => (
            <button
              key={item.preset}
              type="button"
              className={`icon-button${activeToolKey === item.preset ? " is-active" : ""}`}
              title={item.title}
              aria-pressed={activeToolKey === item.preset}
              onClick={() => props.onStartDrawPreset?.(item.preset)}
            >
              <DockIcon kind={item.preset} />
              <span>{item.label}</span>
            </button>
          ))}
          <span className="editor-toolbar-sep" aria-hidden="true" />
        </div>
      ) : null}
      <div className="shape-menu-wrap" ref={shapeMenuRef}>
        <button
          type="button"
          className={isShapeMenuOpen ? "icon-button shape-menu-trigger active" : "icon-button shape-menu-trigger"}
          title="도형 추가"
          aria-label="도형 추가"
          aria-expanded={isShapeMenuOpen}
          onClick={() => setShapeMenuOpen((open) => !open)}
        >
          <ToolbarIcon name="shapes" />
          <span>도형 ▾</span>
        </button>
        {isShapeMenuOpen ? (
          <div className="shape-palette" role="menu" aria-label="Insert shape">
            {SHAPE_SECTIONS.map((section) => (
              <div className="shape-palette-section" key={section.title}>
                <div className="shape-palette-title">{section.title}</div>
                <div className="shape-palette-grid">
                  {section.items.map((item) => (
                    <button
                      type="button"
                      className="shape-palette-item"
                      key={item.preset}
                      title={item.label}
                      aria-label={item.label}
                      onClick={() => {
                        props.onInsertShape(item.preset);
                        setShapeMenuOpen(false);
                      }}
                    >
                      <ShapePresetIcon preset={item.preset} />
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : null}
      </div>
      <IconButton label="글자" icon="text" onClick={props.onAddText} />
      <IconButton label="수식" icon="math" onClick={props.onAddMath} />
      <IconButton label="이미지" icon="image" onClick={props.onAddImage} />
      <IconButton label="표" icon="table" onClick={props.onAddTable} />
      <IconButton label="캐릭터" icon="avatar" onClick={props.onOpenAvatarMaker} />
      <IconButton label="아이콘" icon="mathIcon" onClick={props.onOpenIconPicker} />
      </> : null}
      {toolGroup === "math" ? <>
      <IconButton label="덧셈·뺄셈" icon="verticalArithmetic" onClick={props.onAddVerticalArithmetic} />
      <IconButton label="곱셈" icon="multiplication" onClick={props.onAddMultiplication} />
      <IconButton label="나눗셈" icon="division" onClick={props.onAddDivision} />
      <IconButton label="수 카드" icon="numberCards" onClick={props.onAddNumberCards} />
      <IconButton label="진분수" icon="properFraction" onClick={props.onAddProperFraction} />
      <IconButton label="대분수" icon="mixedFraction" onClick={props.onAddMixedFraction} />
      <IconButton label="수직선" icon="numberLine" onClick={props.onAddNumberLine} />
      <IconButton label="분수 막대" icon="fractionBar" onClick={props.onAddFractionBar} />
      <IconButton label="모눈종이" icon="graphPaper" onClick={props.onAddGraphPaper} />
      <div className="shape-menu-wrap" ref={baseTenMenuRef}>
        <button
          type="button"
          className={isBaseTenMenuOpen ? "icon-button shape-menu-trigger active" : "icon-button shape-menu-trigger"}
          title="수 모형 추가"
          aria-label="수 모형 추가"
          aria-expanded={isBaseTenMenuOpen}
          onClick={() => setBaseTenMenuOpen((open) => !open)}
        >
          <ToolbarIcon name="baseTen1000" />
          <span>수 모형 ▾</span>
        </button>
        {isBaseTenMenuOpen ? (
          <div className="shape-palette baseten-palette" role="menu" aria-label="수 모형 선택">
            {(
              [
                { label: "천 모형", badge: "1000", icon: "baseTen1000", onClick: props.onAddBaseTenThousand },
                { label: "백 모형", badge: "100", icon: "baseTen100", onClick: props.onAddBaseTenHundred },
                { label: "십 모형", badge: "10", icon: "baseTen10", onClick: props.onAddBaseTenTen },
                { label: "일 모형", badge: "1", icon: "baseTen1", onClick: props.onAddBaseTenOne },
              ] as const
            ).map((item) => (
              <button
                type="button"
                role="menuitem"
                key={item.label}
                className="baseten-palette-item"
                onClick={() => {
                  item.onClick();
                  setBaseTenMenuOpen(false);
                }}
              >
                <ToolbarIcon name={item.icon} />
                <span className="baseten-palette-label">{item.label}</span>
                <span className="baseten-palette-badge">{item.badge}</span>
              </button>
            ))}
          </div>
        ) : null}
      </div>
      <IconButton label="각도기" icon="widgetProtractor" onClick={() => props.onAddInteractiveWidget("protractor_2d")} />
      <IconButton label="그래프" icon="widgetGraph" onClick={() => props.onAddInteractiveWidget("graph_2d")} />
      <IconButton label="쌓기나무" icon="widgetVoxel" onClick={() => props.onAddInteractiveWidget("voxel_3d")} />
      <IconButton label="입체도형" icon="widgetSolid" onClick={() => props.onAddInteractiveWidget("solid_3d")} />
      </> : null}
      {toolGroup === "manage" ? <>
      <IconButton label="정답 빈칸 추가" icon="answerSlot" onClick={props.onAddAnswerBlank} />
      <IconButton
        label="선택 요소를 정답칸으로"
        icon="answerSlot"
        onClick={props.onMarkSelectedAsAnswerSlot}
        disabled={!props.hasAnswerSlotCandidate}
      />
      <IconButton label="JSON 새로고침" icon="refresh" onClick={props.onRefreshJson} />
      {!props.studioDraftOnly && <IconButton label="화면 다시 생성" icon="build" onClick={props.onBuild} disabled={props.busy} />}
      </> : null}
      </div>
      <IconButton label="선택 삭제" icon="delete" onClick={props.onDeleteSelected} disabled={!props.hasSelection} />
      {props.snapConfig && props.onSnapConfigChange && props.onShowGridChange ? (
        <div className="editor-insert-utils" ref={topPopoverRef}>
          <div className="editor-floating-popover-wrap">
            <button
              type="button"
              className={`icon-button${props.snapConfig.enabled ? " is-active" : ""}`}
              title="Smart Snap 및 그리드 설정 (Alt 키로 일시 해제)"
              aria-expanded={topPopover === "snap"}
              onClick={() => setTopPopover((cur) => (cur === "snap" ? null : "snap"))}
            >
              <DockIcon kind="snap" />
              <span>{props.snapConfig.enabled ? "스냅 ON ▾" : "스냅 OFF ▾"}</span>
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
              title="편집 단축키 안내"
              aria-label="단축키 안내"
              aria-expanded={topPopover === "shortcuts"}
              onClick={() => setTopPopover((cur) => (cur === "shortcuts" ? null : "shortcuts"))}
            >
              <span>단축키</span>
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

function ShapePresetIcon({ preset }: { preset: ShapePreset }) {
  const d = shapePreviewPath(preset);
  if (preset === "line") {
    return (
      <svg viewBox="0 0 32 24" aria-hidden="true">
        <path d="M4 18 28 6" />
      </svg>
    );
  }
  if (preset === "arrow") {
    return (
      <svg viewBox="0 0 32 24" aria-hidden="true">
        <path d="M4 18 24 6M24 6h-7M24 6l-2 7" />
      </svg>
    );
  }
  if (preset === "doubleArrow") {
    return (
      <svg viewBox="0 0 32 24" aria-hidden="true">
        <path d="M6 18 26 6M6 18h7M6 18l2-7M26 6h-7M26 6l-2 7" />
      </svg>
    );
  }
  if (preset === "elbow") {
    return (
      <svg viewBox="0 0 32 24" aria-hidden="true">
        <path d="M6 6v10h20" />
      </svg>
    );
  }
  if (preset === "elbowArrow" || preset === "elbowDoubleArrow") {
    return (
      <svg viewBox="0 0 32 24" aria-hidden="true">
        <path d={preset === "elbowArrow" ? "M6 6v10h20M26 16l-6-4M26 16l-6 4" : "M6 6v10h20M6 6l4 6M6 6l-4 6M26 16l-6-4M26 16l-6 4"} />
      </svg>
    );
  }
  if (preset === "curvedConnector" || preset === "curvedArrow" || preset === "curvedDoubleArrow" || preset === "curve") {
    return (
      <svg viewBox="0 0 32 24" aria-hidden="true">
        <path d="M5 18 C10 4, 22 4, 27 18" />
        {preset === "curvedArrow" || preset === "curvedDoubleArrow" ? <path d="M27 18l-7-1M27 18l-3-6" /> : null}
        {preset === "curvedDoubleArrow" ? <path d="M5 18l7 1M5 18l3-6" /> : null}
      </svg>
    );
  }
  if (preset === "freeformShape" || preset === "freeformScribble") {
    return (
      <svg viewBox="0 0 32 24" aria-hidden="true">
        <path d={preset === "freeformShape" ? "M6 18 L12 7 L20 9 L26 18 Z" : "M5 16 C9 5, 13 20, 18 9 S25 13, 27 7"} />
      </svg>
    );
  }
  if (preset === "arc" || preset === "semicircle" || preset === "quarterArc") {
    return (
      <svg viewBox="0 0 32 24" aria-hidden="true">
        <path d={preset === "quarterArc" ? "M9 18 A10 10 0 0 1 21 6" : "M5 17 A12 10 0 0 1 27 17"} />
      </svg>
    );
  }
  if (preset === "rect") {
    return (
      <svg viewBox="0 0 32 24" aria-hidden="true">
        <rect x="5" y="6" width="22" height="12" />
      </svg>
    );
  }
  if (preset === "roundRect") {
    return (
      <svg viewBox="0 0 32 24" aria-hidden="true">
        <rect x="5" y="6" width="22" height="12" rx="4" />
      </svg>
    );
  }
  if (preset === "point") {
    return (
      <svg viewBox="0 0 32 24" aria-hidden="true">
        <circle cx="16" cy="12" r="4" fill="currentColor" stroke="none" />
      </svg>
    );
  }
  if (preset === "circle" || preset === "calloutOval") {
    return (
      <svg viewBox="0 0 32 24" aria-hidden="true">
        <ellipse cx="16" cy="12" rx="10" ry="7" />
        {preset === "calloutOval" ? <path d="M13 18 9 22l1-6" /> : null}
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 100 80" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

function shapePreviewPath(preset: ShapePreset): string {
  switch (preset) {
    case "triangle":
      return "M50 12 L88 68 L12 68 Z";
    case "rightTriangle":
      return "M16 14 L84 68 L16 68 Z";
    case "diamond":
    case "flowDecision":
      return "M50 8 L92 40 L50 72 L8 40 Z";
    case "pentagon":
      return "M50 8 L90 34 L74 72 L26 72 L10 34 Z";
    case "hexagon":
      return "M28 10 L72 10 L94 40 L72 70 L28 70 L6 40 Z";
    case "plus":
    case "mathPlus":
      return "M38 10 L62 10 L62 30 L84 30 L84 52 L62 52 L62 72 L38 72 L38 52 L16 52 L16 30 L38 30 Z";
    case "rightArrow":
      return "M8 28 L58 28 L58 12 L92 40 L58 68 L58 52 L8 52 Z";
    case "leftArrow":
      return "M92 28 L42 28 L42 12 L8 40 L42 68 L42 52 L92 52 Z";
    case "upArrow":
      return "M38 72 L38 30 L22 30 L50 8 L78 30 L62 30 L62 72 Z";
    case "downArrow":
      return "M38 8 L62 8 L62 50 L78 50 L50 72 L22 50 L38 50 Z";
    case "leftRightArrow":
      return "M8 40 L28 18 L28 30 L72 30 L72 18 L92 40 L72 62 L72 50 L28 50 L28 62 Z";
    case "mathMinus":
      return "M18 34 L82 34 L82 50 L18 50 Z";
    case "mathMultiply":
      return "M30 14 L50 34 L70 14 L86 30 L66 50 L86 70 L70 76 L50 56 L30 76 L14 60 L34 40 L14 30 Z";
    case "mathDivide":
      return "M18 34 L82 34 L82 48 L18 48 Z M44 12 A6 6 0 1 0 56 12 A6 6 0 1 0 44 12 M44 68 A6 6 0 1 0 56 68 A6 6 0 1 0 44 68";
    case "flowProcess":
      return "M10 16 L90 16 L90 64 L10 64 Z";
    case "flowDocument":
      return "M10 12 L90 12 L90 58 C70 72 30 48 10 64 Z";
    case "flowDatabase":
      return "M16 22 C16 8 84 8 84 22 L84 58 C84 72 16 72 16 58 Z M16 22 C16 36 84 36 84 22";
    case "star":
      return "M50 8 L60 30 L84 30 L65 46 L72 70 L50 56 L28 70 L35 46 L16 30 L40 30 Z";
    case "burst":
      return "M50 8 L58 26 L76 14 L72 34 L94 36 L76 48 L88 66 L66 62 L58 76 L50 58 L38 76 L34 58 L12 66 L24 48 L6 36 L28 34 L24 14 L42 26 Z";
    case "ribbon":
      return "M12 18 L88 18 L78 40 L88 62 L12 62 L22 40 Z";
    case "calloutRect":
      return "M8 12 L92 12 L92 56 L62 56 L48 72 L52 56 L8 56 Z";
    case "calloutRound":
      return "M18 12 L82 12 Q92 12 92 22 L92 50 Q92 60 82 60 L62 60 L48 72 L52 60 L18 60 Q8 60 8 50 L8 22 Q8 12 18 12 Z";
    case "calloutCloud":
      return "M28 58 C10 58 8 42 22 36 C18 20 40 14 50 26 C62 12 84 20 80 38 C94 42 88 60 70 58 L54 58 L42 72 L44 58 Z";
    default:
      return "M10 16 L90 16 L90 64 L10 64 Z";
  }
}
