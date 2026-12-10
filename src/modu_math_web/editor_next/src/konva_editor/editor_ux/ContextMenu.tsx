import type { EditorShape } from "../../types/editorShape";
import type { AlignMode } from "./alignDistribute";
import type { LayerOrderAction } from "./layerOrder";

export interface ContextMenuState {
  x: number;
  y: number;
  shapeId: string | null;
}

interface ContextMenuProps {
  menu: ContextMenuState;
  selectionCount: number;
  canPaste: boolean;
  canGroup: boolean;
  canUngroup: boolean;
  allLocked: boolean;
  supportsStrokeDash: boolean;
  answerTargets: EditorShape[];
  onClose: () => void;
  onCopy: () => void;
  onPaste: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onGroup: () => void;
  onUngroup: () => void;
  onToggleLock: () => void;
  onReorderLayer: (action: LayerOrderAction) => void;
  onAlign?: (mode: AlignMode) => void;
  onSetLineDash?: (dasharray: string | undefined) => void;
  onConvertToAnswer?: (ids: string[]) => void;
  onRestoreFromAnswer?: (ids: string[]) => void;
}

export function ContextMenu({
  menu,
  selectionCount,
  canPaste,
  canGroup,
  canUngroup,
  allLocked,
  supportsStrokeDash,
  answerTargets,
  onClose,
  onCopy,
  onPaste,
  onDuplicate,
  onDelete,
  onGroup,
  onUngroup,
  onToggleLock,
  onReorderLayer,
  onAlign,
  onSetLineDash,
  onConvertToAnswer,
  onRestoreFromAnswer,
}: ContextMenuProps) {
  const hasSelection = selectionCount > 0;
  const run = (fn: () => void) => {
    fn();
    onClose();
  };

  return (
    <div
      className="konva-context-menu editor-ux-context-menu"
      style={{ left: menu.x, top: menu.y }}
      role="menu"
      onPointerDown={(e) => e.stopPropagation()}
    >
      {hasSelection ? (
        <>
          <button type="button" onClick={() => run(onCopy)}>
            <span>복사</span><kbd>Ctrl+C</kbd>
          </button>
          <button type="button" onClick={() => run(onDuplicate)}>
            <span>복제</span><kbd>Ctrl+D</kbd>
          </button>
        </>
      ) : null}
      {canPaste ? (
        <button type="button" onClick={() => run(onPaste)}>
          <span>붙여넣기</span><kbd>Ctrl+V</kbd>
        </button>
      ) : null}

      {hasSelection ? (
        <>
          <div className="konva-context-sep" />
          {canGroup ? (
            <button type="button" onClick={() => run(onGroup)}>
              <span>그룹화</span><kbd>Ctrl+G</kbd>
            </button>
          ) : null}
          {canUngroup ? (
            <button type="button" onClick={() => run(onUngroup)}>
              <span>그룹 해제</span><kbd>Ctrl+Shift+G</kbd>
            </button>
          ) : null}
          <button type="button" onClick={() => run(() => onReorderLayer("front"))}>
            <span>맨 앞으로 보내기</span><kbd>Ctrl+Shift+]</kbd>
          </button>
          <button type="button" onClick={() => run(() => onReorderLayer("forward"))}>
            <span>앞으로 보내기</span><kbd>Ctrl+]</kbd>
          </button>
          <button type="button" onClick={() => run(() => onReorderLayer("backward"))}>
            <span>뒤로 보내기</span><kbd>Ctrl+[</kbd>
          </button>
          <button type="button" onClick={() => run(() => onReorderLayer("back"))}>
            <span>맨 뒤로 보내기</span><kbd>Ctrl+Shift+[</kbd>
          </button>
          {selectionCount >= 2 && onAlign ? (
            <>
              <div className="konva-context-sep" />
              <div className="konva-context-row">
                <button type="button" onClick={() => run(() => onAlign("left"))}>좌정렬</button>
                <button type="button" onClick={() => run(() => onAlign("centerH"))}>가로중앙</button>
                <button type="button" onClick={() => run(() => onAlign("right"))}>우정렬</button>
              </div>
              <div className="konva-context-row">
                <button type="button" onClick={() => run(() => onAlign("top"))}>상정렬</button>
                <button type="button" onClick={() => run(() => onAlign("centerV"))}>세로중앙</button>
                <button type="button" onClick={() => run(() => onAlign("bottom"))}>하정렬</button>
              </div>
            </>
          ) : null}
          {supportsStrokeDash && onSetLineDash ? (
            <>
              <div className="konva-context-sep" />
              <button type="button" onClick={() => run(() => onSetLineDash("8 7"))}>
                <span>점선으로 변경</span>
              </button>
              <button type="button" onClick={() => run(() => onSetLineDash(undefined))}>
                <span>실선으로 변경</span>
              </button>
            </>
          ) : null}
          {answerTargets.length > 0 ? (
            <>
              <div className="konva-context-sep" />
              {answerTargets.every((s) => s.interaction) ? (
                <button
                  type="button"
                  onClick={() => run(() => onRestoreFromAnswer?.(answerTargets.map((s) => s.id)))}
                >
                  <span>일반 도형으로 되돌리기</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => run(() => onConvertToAnswer?.(answerTargets.map((s) => s.id)))}
                >
                  <span>AnswerSlot으로 변환</span>
                </button>
              )}
            </>
          ) : null}
          <div className="konva-context-sep" />
          <button type="button" onClick={() => run(onToggleLock)}>
            <span>{allLocked ? "잠금 해제" : "잠금"}</span><kbd>Ctrl+L</kbd>
          </button>
          <button type="button" className="is-danger" onClick={() => run(onDelete)}>
            <span>삭제</span><kbd>Del</kbd>
          </button>
        </>
      ) : null}
    </div>
  );
}
