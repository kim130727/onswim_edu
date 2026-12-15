import type { EditorShape, EditorShapeDocument } from "../../../types/editorShape";
import type { ProblemObject } from "../../../types/problem";
import type { StudioCommand } from "../../core/commands";

export interface LayersPanelProps {
  document: EditorShapeDocument | null;
  preservedObjects: ProblemObject[];
  selectedIds: string[];
  onSelectIds: (ids: string[]) => void;
  onDispatch: (command: StudioCommand, label: string) => void;
}

function shapeLabel(shape: EditorShape): string {
  if (shape.type === "text") return shape.text.trim().slice(0, 22) || "텍스트";
  if (shape.type === "math") return shape.latex.trim().slice(0, 22) || "수식";
  if (shape.type === "interactiveWidget") return `교구 (${shape.widget.kind})`;
  if (shape.type === "baseTenBlock") return `수 모형 (${shape.kind})`;
  if (shape.type === "table") return `표 (${shape.rowHeights.length}×${shape.columnWidths.length})`;
  return `${shape.type}`;
}

export function LayersPanel({
  document,
  preservedObjects,
  selectedIds,
  onSelectIds,
  onDispatch,
}: LayersPanelProps) {
  if (!document) {
    return <div className="v2-empty">문항을 선택하면 레이어 목록이 표시됩니다.</div>;
  }

  const orderedShapes = [...document.shapes].reverse();
  const groups = Object.entries(document.editorGroups ?? {});

  return (
    <div data-testid="v2-layers-panel">
      <div className="v2-section-title">캔버스 레이어 ({document.shapes.length})</div>

      {orderedShapes.length === 0 ? (
        <div className="v2-empty">객체가 없습니다.</div>
      ) : (
        <div>
          {orderedShapes.map((shape) => {
            const selected = selectedIds.includes(shape.id);
            const hidden = shape.visible === false;
            return (
              <div
                key={shape.id}
                className={`v2-list-item ${selected ? "v2-list-item-active" : ""}`}
                style={{ opacity: hidden ? 0.5 : 1 }}
                onClick={(e) => {
                  if (e.shiftKey) {
                    onSelectIds(
                      selected
                        ? selectedIds.filter((id) => id !== shape.id)
                        : [...selectedIds, shape.id],
                    );
                  } else {
                    onSelectIds([shape.id]);
                  }
                }}
              >
                <div className="v2-row" style={{ justifyContent: "space-between", width: "100%" }}>
                  <span style={{ fontSize: "0.8rem", fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {shapeLabel(shape)}
                  </span>
                  <div className="v2-row" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      className="v2-btn"
                      style={{ height: 22, padding: "0 5px", fontSize: "0.7rem" }}
                      title="앞으로"
                      onClick={() => onDispatch({ type: "widget.reorder", id: shape.id, direction: "forward" }, "레이어 위로")}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      className="v2-btn"
                      style={{ height: 22, padding: "0 5px", fontSize: "0.7rem" }}
                      title="뒤로"
                      onClick={() => onDispatch({ type: "widget.reorder", id: shape.id, direction: "backward" }, "레이어 아래로")}
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      className="v2-btn"
                      style={{ height: 22, padding: "0 5px", fontSize: "0.7rem" }}
                      title="잠금"
                      onClick={() => onDispatch({ type: "widget.toggleLock", ids: [shape.id] }, "잠금 전환")}
                    >
                      {shape.locked ? "🔒" : "🔓"}
                    </button>
                    <button
                      type="button"
                      className="v2-btn"
                      style={{ height: 22, padding: "0 5px", fontSize: "0.7rem" }}
                      title="표시"
                      onClick={() => onDispatch({ type: "widget.toggleVisible", ids: [shape.id] }, "표시 전환")}
                    >
                      {hidden ? "🚫" : "👁"}
                    </button>
                  </div>
                </div>
                <div style={{ fontSize: "0.7rem", color: "var(--v2-text-muted)" }}>
                  {shape.type} · {shape.id}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {groups.length > 0 ? (
        <div>
          <div className="v2-section-title">편집 그룹 ({groups.length})</div>
          {groups.map(([groupId, members]) => (
            <div key={groupId} className="v2-list-item" style={{ border: "1px solid var(--v2-border)" }}>
              <div className="v2-row" style={{ justifyContent: "space-between", width: "100%" }}>
                <button
                  type="button"
                  className="v2-btn"
                  style={{ height: 24, fontSize: "0.74rem" }}
                  onClick={() => onSelectIds(members)}
                >
                  {groupId} ({members.length})
                </button>
                <button
                  type="button"
                  className="v2-btn"
                  style={{ height: 24, fontSize: "0.74rem" }}
                  onClick={() => onDispatch({ type: "widget.ungroup", groupId }, "그룹 해제")}
                >
                  해제
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : null}

      {preservedObjects.length > 0 ? (
        <div>
          <div className="v2-section-title">무손실 보존 객체 (읽기 전용)</div>
          {preservedObjects.map((obj) => (
            <div key={obj.id} className="v2-alert v2-alert-warn">
              <strong>{obj.type}</strong> · {obj.id}
              <div style={{ fontSize: "0.72rem", marginTop: 2 }}>
                저장 시 원본 속성이 그대로 유지됩니다.
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
