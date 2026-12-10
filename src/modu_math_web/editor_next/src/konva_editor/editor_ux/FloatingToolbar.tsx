import { useState } from "react";
import type { ShapePreset } from "../KonvaToolbar";
import type { AlignMode, DistributeMode } from "./alignDistribute";
import type { LayerOrderAction } from "./layerOrder";
import type { SmartSnapConfig } from "./smartSnap";
import { ShortcutsMenu, SnapSettingsMenu } from "./SnapShortcutMenus";
import { DockIcon } from "./toolIcons";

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
  showDock?: boolean;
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

export function FloatingToolbar({
  toolMode,
  drawingPreset,
  selectedCount,
  canGroup,
  canUngroup,
  allLocked,
  snapConfig,
  showGrid,
  showDock = true,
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
      {showDock ? (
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
              <SnapSettingsMenu
                snapConfig={snapConfig}
                showGrid={showGrid}
                placement="up"
                onSnapConfigChange={onSnapConfigChange}
                onShowGridChange={onShowGridChange}
              />
            ) : null}
          </div>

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
            {openPopover === "shortcuts" ? <ShortcutsMenu placement="up" /> : null}
          </div>
        </div>
      ) : null}
    </>
  );
}
