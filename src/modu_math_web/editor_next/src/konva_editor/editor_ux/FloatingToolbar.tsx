import { useState } from "react";
import type { ShapePreset } from "../KonvaToolbar";
import type { AlignMode, DistributeMode } from "./alignDistribute";
import type { LayerOrderAction } from "./layerOrder";
import type { SmartSnapConfig } from "./smartSnap";

export type EditorToolMode = "select" | "pan";

interface FloatingToolbarProps {
  toolMode: EditorToolMode;
  drawingPreset: ShapePreset | null;
  selectedCount: number;
  canGroup: boolean;
  canUngroup: boolean;
  allLocked: boolean;
  snapConfig: SmartSnapConfig;
  showGrid: boolean;
  onToolModeChange: (mode: EditorToolMode) => void;
  onStartDrawPreset: (preset: ShapePreset) => void;
  onAddText: () => void;
  onAddMath: () => void;
  onSnapConfigChange: (patch: Partial<SmartSnapConfig>) => void;
  onShowGridChange: (next: boolean) => void;
  onAlign?: (mode: AlignMode) => void;
  onDistribute?: (mode: DistributeMode) => void;
  onReorderLayer?: (action: LayerOrderAction) => void;
  onGroup?: () => void;
  onUngroup?: () => void;
  onDuplicate?: () => void;
  onToggleLock?: () => void;
  onDelete?: () => void;
}

const GRID_SIZE_OPTIONS = [8, 10, 16, 20, 32] as const;

export function FloatingToolbar({
  toolMode,
  drawingPreset,
  selectedCount,
  canGroup,
  canUngroup,
  allLocked,
  snapConfig,
  showGrid,
  onToolModeChange,
  onStartDrawPreset,
  onAddText,
  onAddMath,
  onSnapConfigChange,
  onShowGridChange,
  onAlign,
  onDistribute,
  onReorderLayer,
  onGroup,
  onUngroup,
  onDuplicate,
  onToggleLock,
  onDelete,
}: FloatingToolbarProps) {
  const [openPopover, setOpenPopover] = useState<"snap" | "align" | "layer" | "shortcuts" | null>(null);

  const togglePopover = (key: "snap" | "align" | "layer" | "shortcuts") => {
    setOpenPopover((cur) => (cur === key ? null : key));
  };

  const activeToolKey = drawingPreset ? drawingPreset : toolMode;

  return (
    <>
      {/* Top-center contextual selection bar */}
      {selectedCount > 0 ? (
        <div
          className="editor-floating-selection-bar"
          role="toolbar"
          aria-label="선택 도형 빠른 편집"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <span className="editor-floating-count">{selectedCount}개 선택</span>
          {onDuplicate ? (
            <button type="button" title="복제 (Ctrl+D)" onClick={onDuplicate}>
              복제
            </button>
          ) : null}
          {canGroup && onGroup ? (
            <button type="button" title="그룹화 (Ctrl+G)" onClick={onGroup}>
              그룹
            </button>
          ) : null}
          {canUngroup && onUngroup ? (
            <button type="button" title="그룹 해제 (Ctrl+Shift+G)" onClick={onUngroup}>
              그룹 해제
            </button>
          ) : null}
          {selectedCount >= 2 && onAlign ? (
            <div className="editor-floating-popover-wrap">
              <button
                type="button"
                aria-expanded={openPopover === "align"}
                onClick={() => togglePopover("align")}
              >
                정렬 ▾
              </button>
              {openPopover === "align" ? (
                <div className="editor-floating-popover" role="menu">
                  <div className="editor-floating-popover-title">정렬</div>
                  <div className="editor-floating-popover-grid">
                    <button type="button" onClick={() => { onAlign("left"); setOpenPopover(null); }}>왼쪽</button>
                    <button type="button" onClick={() => { onAlign("centerH"); setOpenPopover(null); }}>가로 중앙</button>
                    <button type="button" onClick={() => { onAlign("right"); setOpenPopover(null); }}>오른쪽</button>
                    <button type="button" onClick={() => { onAlign("top"); setOpenPopover(null); }}>위쪽</button>
                    <button type="button" onClick={() => { onAlign("centerV"); setOpenPopover(null); }}>세로 중앙</button>
                    <button type="button" onClick={() => { onAlign("bottom"); setOpenPopover(null); }}>아래쪽</button>
                  </div>
                  {selectedCount >= 3 && onDistribute ? (
                    <>
                      <div className="editor-floating-popover-title" style={{ marginTop: 6 }}>균등 배치</div>
                      <div className="editor-floating-popover-row">
                        <button type="button" onClick={() => { onDistribute("horizontal"); setOpenPopover(null); }}>가로 균등</button>
                        <button type="button" onClick={() => { onDistribute("vertical"); setOpenPopover(null); }}>세로 균등</button>
                      </div>
                    </>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}
          {onReorderLayer ? (
            <div className="editor-floating-popover-wrap">
              <button
                type="button"
                aria-expanded={openPopover === "layer"}
                onClick={() => togglePopover("layer")}
              >
                순서 ▾
              </button>
              {openPopover === "layer" ? (
                <div className="editor-floating-popover" role="menu">
                  <div className="editor-floating-popover-title">레이어 순서</div>
                  <div className="editor-floating-popover-col">
                    <button type="button" onClick={() => { onReorderLayer("front"); setOpenPopover(null); }}>맨 앞으로 (Ctrl+Shift+])</button>
                    <button type="button" onClick={() => { onReorderLayer("forward"); setOpenPopover(null); }}>앞으로 (Ctrl+])</button>
                    <button type="button" onClick={() => { onReorderLayer("backward"); setOpenPopover(null); }}>뒤로 (Ctrl+[)</button>
                    <button type="button" onClick={() => { onReorderLayer("back"); setOpenPopover(null); }}>맨 뒤로 (Ctrl+Shift+[)</button>
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}
          {onToggleLock ? (
            <button
              type="button"
              aria-pressed={allLocked}
              title="잠금 토글 (Ctrl+L)"
              onClick={onToggleLock}
            >
              {allLocked ? "잠금 해제" : "잠금"}
            </button>
          ) : null}
          {onDelete ? (
            <button type="button" className="is-danger" title="삭제 (Delete)" onClick={onDelete}>
              삭제
            </button>
          ) : null}
        </div>
      ) : null}

      {/* Bottom-center tldraw-inspired tool dock */}
      <div
        className="editor-floating-dock"
        role="toolbar"
        aria-label="캔버스 벡터 편집 도구"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          className={activeToolKey === "select" ? "is-active" : undefined}
          title="선택 도구 (V)"
          onClick={() => onToolModeChange("select")}
        >
          <DockIcon kind="select" />
          <span>선택</span>
        </button>
        <button
          type="button"
          className={activeToolKey === "pan" ? "is-active" : undefined}
          title="화면 이동 (H 또는 Space 누르기)"
          onClick={() => onToolModeChange("pan")}
        >
          <DockIcon kind="pan" />
          <span>이동</span>
        </button>

        <span className="editor-floating-sep" aria-hidden="true" />

        <button
          type="button"
          className={activeToolKey === "line" ? "is-active" : undefined}
          title="선분 그리기 (L)"
          onClick={() => onStartDrawPreset("line")}
        >
          <DockIcon kind="line" />
          <span>선분</span>
        </button>
        <button
          type="button"
          className={activeToolKey === "arrow" ? "is-active" : undefined}
          title="화살표 그리기 (A)"
          onClick={() => onStartDrawPreset("arrow")}
        >
          <DockIcon kind="arrow" />
          <span>화살표</span>
        </button>
        <button
          type="button"
          className={activeToolKey === "rect" ? "is-active" : undefined}
          title="사각형 추가 (R)"
          onClick={() => onStartDrawPreset("rect")}
        >
          <DockIcon kind="rect" />
          <span>사각형</span>
        </button>
        <button
          type="button"
          className={activeToolKey === "circle" ? "is-active" : undefined}
          title="원 추가 (O)"
          onClick={() => onStartDrawPreset("circle")}
        >
          <DockIcon kind="circle" />
          <span>원</span>
        </button>
        <button
          type="button"
          className={activeToolKey === "triangle" ? "is-active" : undefined}
          title="삼각형 추가 (P)"
          onClick={() => onStartDrawPreset("triangle")}
        >
          <DockIcon kind="triangle" />
          <span>삼각형</span>
        </button>
        <button type="button" title="텍스트 추가 (T)" onClick={onAddText}>
          <DockIcon kind="text" />
          <span>텍스트</span>
        </button>
        <button type="button" title="수식 추가 (M)" onClick={onAddMath}>
          <DockIcon kind="math" />
          <span>수식</span>
        </button>

        <span className="editor-floating-sep" aria-hidden="true" />

        {/* Smart Snap & Grid popover */}
        <div className="editor-floating-popover-wrap">
          <button
            type="button"
            className={snapConfig.enabled ? "is-active" : undefined}
            title="Smart Snap 및 그리드 설정 (Alt 키로 일시 해제)"
            aria-expanded={openPopover === "snap"}
            onClick={() => togglePopover("snap")}
          >
            <DockIcon kind="snap" />
            <span>{snapConfig.enabled ? "스냅 ON" : "스냅 OFF"}</span>
          </button>
          {openPopover === "snap" ? (
            <div className="editor-floating-popover is-up" role="dialog" aria-label="스냅 설정">
              <div className="editor-floating-popover-title">수학 Smart Snap</div>
              <label className="editor-snap-check">
                <input
                  type="checkbox"
                  checked={snapConfig.enabled}
                  onChange={(e) => onSnapConfigChange({ enabled: e.target.checked })}
                />
                <span>전체 스냅 활성화 (Alt 일시 해제)</span>
              </label>
              <label className="editor-snap-check">
                <input
                  type="checkbox"
                  checked={snapConfig.mathSnap}
                  disabled={!snapConfig.enabled}
                  onChange={(e) => onSnapConfigChange({ mathSnap: e.target.checked })}
                />
                <span>수학 기하 스냅 (교점·중점·중심·원주·평행·직각)</span>
              </label>
              <label className="editor-snap-check">
                <input
                  type="checkbox"
                  checked={snapConfig.shapeSnap}
                  disabled={!snapConfig.enabled}
                  onChange={(e) => onSnapConfigChange({ shapeSnap: e.target.checked })}
                />
                <span>도형 정렬 가이드 스냅</span>
              </label>
              <label className="editor-snap-check">
                <input
                  type="checkbox"
                  checked={snapConfig.gridSnap}
                  disabled={!snapConfig.enabled}
                  onChange={(e) => onSnapConfigChange({ gridSnap: e.target.checked })}
                />
                <span>격자 스냅</span>
              </label>
              <label className="editor-snap-check">
                <input
                  type="checkbox"
                  checked={showGrid}
                  onChange={(e) => onShowGridChange(e.target.checked)}
                />
                <span>편집 격자 표시</span>
              </label>
              <div className="editor-snap-grid-sizes">
                <span>간격</span>
                {GRID_SIZE_OPTIONS.map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    className={snapConfig.gridSize === sz ? "is-selected" : undefined}
                    onClick={() => onSnapConfigChange({ gridSize: sz })}
                  >
                    {sz}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </div>

        {/* Keyboard shortcuts popover */}
        <div className="editor-floating-popover-wrap">
          <button
            type="button"
            title="단축키 안내"
            aria-label="단축키 안내"
            aria-expanded={openPopover === "shortcuts"}
            onClick={() => togglePopover("shortcuts")}
          >
            <span>단축키</span>
          </button>
          {openPopover === "shortcuts" ? (
            <div className="editor-floating-popover is-up is-wide" role="dialog" aria-label="키보드 단축키">
              <div className="editor-floating-popover-title">편집 단축키</div>
              <dl className="editor-shortcut-list">
                <div><dt>V / H</dt><dd>선택 / 화면 이동</dd></div>
                <div><dt>Space+드래그</dt><dd>화면 이동 (Pan)</dd></div>
                <div><dt>Ctrl+휠</dt><dd>커서 기준 확대·축소</dd></div>
                <div><dt>L / A / R / O / P</dt><dd>선분 / 화살표 / 사각 / 원 / 삼각</dd></div>
                <div><dt>T / M</dt><dd>텍스트 / 수식 추가</dd></div>
                <div><dt>Alt+드래그</dt><dd>스냅 일시 해제</dd></div>
                <div><dt>Shift+선/회전</dt><dd>15° 각도 고정</dd></div>
                <div><dt>Ctrl+G / Shift+G</dt><dd>그룹화 / 그룹 해제</dd></div>
                <div><dt>Ctrl+L / Ctrl+A</dt><dd>잠금 / 전체 선택</dd></div>
                <div><dt>Ctrl+[ / ]</dt><dd>레이어 뒤로 / 앞으로</dd></div>
                <div><dt>Ctrl+Z / Ctrl+Y</dt><dd>실행 취소 / 다시 실행</dd></div>
                <div><dt>Ctrl+D / Del</dt><dd>복제 / 삭제</dd></div>
              </dl>
            </div>
          ) : null}
        </div>
      </div>
    </>
  );
}

function DockIcon({
  kind,
}: {
  kind: "select" | "pan" | "line" | "arrow" | "rect" | "circle" | "triangle" | "text" | "math" | "snap";
}) {
  switch (kind) {
    case "select":
      return (
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <path d="M4.5 3.5 15 10l-4.8 1.2L8.5 16Z" />
        </svg>
      );
    case "pan":
      return (
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <path d="M7 10V5.5a1 1 0 0 1 2 0V9m0-4a1 1 0 0 1 2 0v4m0-3.5a1 1 0 0 1 2 0V10m0-2.5a1 1 0 0 1 2 0v4.8a4.5 4.5 0 0 1-4.5 4.5H9.5A4.5 4.5 0 0 1 5 12.3V9.5a1 1 0 0 1 2 0Z" />
        </svg>
      );
    case "line":
      return (
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <line x1="4" y1="16" x2="16" y2="4" />
          <circle cx="4" cy="16" r="1.5" />
          <circle cx="16" cy="4" r="1.5" />
        </svg>
      );
    case "arrow":
      return (
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <line x1="4" y1="16" x2="15.5" y2="4.5" />
          <path d="M10 4.5h5.5V10" />
        </svg>
      );
    case "rect":
      return (
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <rect x="4" y="5" width="12" height="10" rx="1.5" />
        </svg>
      );
    case "circle":
      return (
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <circle cx="10" cy="10" r="6" />
        </svg>
      );
    case "triangle":
      return (
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <path d="M10 4 16.5 16h-13Z" />
        </svg>
      );
    case "text":
      return (
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <path d="M4.5 5.5h11M10 5.5v9.5M7.5 15h5" />
        </svg>
      );
    case "math":
      return (
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <path d="M4 13h3l2 3 3-11h4" />
        </svg>
      );
    case "snap":
      return (
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <path d="M6 4v5a4 4 0 0 0 8 0V4" />
          <path d="M4.5 4h3M12.5 4h3" />
        </svg>
      );
  }
}
