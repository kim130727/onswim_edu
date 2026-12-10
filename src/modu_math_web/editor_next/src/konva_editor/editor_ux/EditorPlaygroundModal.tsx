import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ONS_MATH_TOKENS } from "@modu/student-renderer";
import type { EditorShape } from "../../types/editorShape";
import { KonvaStage, type CanvasPoint } from "../KonvaStage";
import type { ShapePreset } from "../KonvaToolbar";
import { PropertyPanel } from "../PropertyPanel";
import { alignShapes, distributeShapes, type AlignMode, type DistributeMode } from "./alignDistribute";
import { groupShapeIds, hasGroupedSelection, pruneDeletedFromGroups, ungroupShapeIds, type EditorGroupMap } from "./editorGroups";
import type { EditorToolMode } from "./FloatingToolbar";
import { reorderShapes, type LayerOrderAction } from "./layerOrder";
import { DEFAULT_SMART_SNAP_CONFIG, type SmartSnapConfig } from "./smartSnap";

interface EditorPlaygroundModalProps {
  open: boolean;
  onClose: () => void;
}

function createInitialPlaygroundShapes(): EditorShape[] {
  const t = ONS_MATH_TOKENS.light;
  return [
    {
      id: "pg_grid_frame",
      type: "rect",
      x: 40,
      y: 40,
      width: 560,
      height: 560,
      fill: "none",
      stroke: t.gridMajor,
      strokeWidth: 1,
      locked: true,
    },
    {
      id: "pg_tri",
      type: "path",
      x: 96,
      y: 96,
      width: 144,
      height: 120,
      d: "M 72 0 L 144 120 L 0 120 Z",
      shapePreset: "triangle",
      adjustment: { x: 72, y: 0 },
      fill: t.palette.blue.fill,
      stroke: t.palette.blue.stroke,
      strokeWidth: 1.8,
    },
    {
      id: "pg_circle",
      type: "circle",
      x: 420,
      y: 160,
      radius: 56,
      fill: t.palette.forest.fill,
      stroke: t.palette.forest.stroke,
      strokeWidth: 1.8,
    },
    {
      id: "pg_line_1",
      type: "line",
      x: 120,
      y: 300,
      points: [0, 0, 200, 0],
      stroke: t.palette.coral.stroke,
      strokeWidth: 2,
    },
    {
      id: "pg_line_2",
      type: "line",
      x: 220,
      y: 240,
      points: [0, 0, 0, 140],
      stroke: t.palette.violet.stroke,
      strokeWidth: 2,
    },
    {
      id: "pg_box_a",
      type: "rect",
      x: 112,
      y: 440,
      width: 72,
      height: 48,
      fill: t.palette.amber.softFill,
      stroke: t.palette.amber.stroke,
      strokeWidth: 1.6,
      cornerRadius: 6,
    },
    {
      id: "pg_box_b",
      type: "rect",
      x: 232,
      y: 456,
      width: 72,
      height: 48,
      fill: t.palette.amber.softFill,
      stroke: t.palette.amber.stroke,
      strokeWidth: 1.6,
      cornerRadius: 6,
    },
    {
      id: "pg_box_c",
      type: "rect",
      x: 368,
      y: 440,
      width: 72,
      height: 48,
      fill: t.palette.amber.softFill,
      stroke: t.palette.amber.stroke,
      strokeWidth: 1.6,
      cornerRadius: 6,
    },
    {
      id: "pg_label",
      type: "text",
      x: 360,
      y: 88,
      width: 160,
      height: 32,
      text: "Smart Snap 테스트",
      fontSize: 18,
      fill: t.ink,
      align: "center",
      valign: "middle",
      sourceKind: "text_box",
    },
  ];
}

export function EditorPlaygroundModal({ open, onClose }: EditorPlaygroundModalProps) {
  const [shapes, setShapes] = useState<EditorShape[]>(() => createInitialPlaygroundShapes());
  const [undoStack, setUndoStack] = useState<EditorShape[][]>([]);
  const [redoStack, setRedoStack] = useState<EditorShape[][]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [editorGroups, setEditorGroups] = useState<EditorGroupMap>({});
  const [toolMode, setToolMode] = useState<EditorToolMode>("select");
  const [drawingPreset, setDrawingPreset] = useState<ShapePreset | null>(null);
  const [snapConfig, setSnapConfig] = useState<SmartSnapConfig>(DEFAULT_SMART_SNAP_CONFIG);
  const [showGrid, setShowGrid] = useState(true);
  const [snapBadge, setSnapBadge] = useState<string>("대기 중");
  const [fps, setFps] = useState<number>(60);
  const clipboardRef = useRef<EditorShape[]>([]);

  useEffect(() => {
    if (!open) return;
    let raf = 0;
    let frames = 0;
    let lastSample = performance.now();
    const tick = (now: number) => {
      frames += 1;
      if (now - lastSample >= 500) {
        setFps(Math.round((frames * 1000) / (now - lastSample)));
        frames = 0;
        lastSample = now;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [open]);

  const commitShapes = useCallback((nextShapes: EditorShape[]) => {
    setShapes((prev) => {
      setUndoStack((u) => [...u.slice(-39), prev]);
      setRedoStack([]);
      return nextShapes;
    });
  }, []);

  const handleChangeShapes = useCallback(
    (updatedSubset: EditorShape[]) => {
      const map = new Map(updatedSubset.map((s) => [s.id, s]));
      commitShapes(shapes.map((s) => map.get(s.id) ?? s));
    },
    [commitShapes, shapes],
  );

  const handleUndo = useCallback(() => {
    setUndoStack((u) => {
      if (!u.length) return u;
      const previous = u[u.length - 1];
      setRedoStack((r) => [...r.slice(-39), shapes]);
      setShapes(previous);
      setEditorGroups((g) => pruneDeletedFromGroups(g, new Set(previous.map((s) => s.id))));
      return u.slice(0, -1);
    });
  }, [shapes]);

  const handleRedo = useCallback(() => {
    setRedoStack((r) => {
      if (!r.length) return r;
      const next = r[r.length - 1];
      setUndoStack((u) => [...u.slice(-39), shapes]);
      setShapes(next);
      setEditorGroups((g) => pruneDeletedFromGroups(g, new Set(next.map((s) => s.id))));
      return r.slice(0, -1);
    });
  }, [shapes]);

  const handleDrawShape = useCallback(
    (preset: ShapePreset, start: CanvasPoint, end: CanvasPoint) => {
      const id = `pg_${preset}_${Date.now()}`;
      const minX = Math.min(start.x, end.x);
      const minY = Math.min(start.y, end.y);
      const w = Math.max(12, Math.abs(end.x - start.x));
      const h = Math.max(12, Math.abs(end.y - start.y));
      let next: EditorShape;
      if (preset === "line") {
        next = { id, type: "line", x: start.x, y: start.y, points: [0, 0, end.x - start.x, end.y - start.y], stroke: ONS_MATH_TOKENS.light.ink, strokeWidth: 1.8 };
      } else if (preset === "circle") {
        next = { id, type: "circle", x: (start.x + end.x) / 2, y: (start.y + end.y) / 2, radius: Math.max(8, Math.hypot(end.x - start.x, end.y - start.y) / 2), fill: ONS_MATH_TOKENS.light.palette.blue.fill, stroke: ONS_MATH_TOKENS.light.palette.blue.stroke, strokeWidth: 1.8 };
      } else if (preset === "triangle") {
        next = { id, type: "path", x: minX, y: minY, width: w, height: h, d: `M ${Math.round(w / 2)} 0 L ${Math.round(w)} ${Math.round(h)} L 0 ${Math.round(h)} Z`, fill: ONS_MATH_TOKENS.light.palette.forest.fill, stroke: ONS_MATH_TOKENS.light.palette.forest.stroke, strokeWidth: 1.8 };
      } else {
        next = { id, type: "rect", x: minX, y: minY, width: w, height: h, fill: ONS_MATH_TOKENS.light.palette.slate.fill, stroke: ONS_MATH_TOKENS.light.ink, strokeWidth: 1.6 };
      }
      commitShapes([...shapes, next]);
      setSelectedIds([id]);
    },
    [commitShapes, shapes],
  );

  const handleReset = () => {
    setShapes(createInitialPlaygroundShapes());
    setUndoStack([]);
    setRedoStack([]);
    setSelectedIds([]);
    setEditorGroups({});
    setSnapBadge("초기화됨");
  };

  const selectedShapes = useMemo(() => {
    const set = new Set(selectedIds);
    return shapes.filter((s) => set.has(s.id));
  }, [selectedIds, shapes]);

  const selectedShape = selectedShapes.length === 1 ? selectedShapes[0] : null;

  if (!open) return null;

  return (
    <div className="editor-ux-modal-backdrop" role="dialog" aria-modal="true" aria-label="Editor Playground" onClick={onClose}>
      <div className="editor-playground-modal" onClick={(e) => e.stopPropagation()}>
        <header className="editor-ux-modal-header">
          <div>
            <strong>Editor Playground · tldraw UX & Smart Snap 테스트</strong>
            <small>운영 KonvaStage · Smart Snap · 꼭짓점 편집 · 정렬/그룹 · 실행 취소 테스트</small>
          </div>
          <div className="editor-playground-telemetry">
            <span className="editor-telemetry-pill">FPS: {fps}</span>
            <span className="editor-telemetry-pill">스냅: {snapBadge}</span>
            <span className="editor-telemetry-pill">그룹: {Object.keys(editorGroups).length}</span>
            <button type="button" className="konva-mini-btn" disabled={!undoStack.length} onClick={handleUndo}>실행 취소 ({undoStack.length})</button>
            <button type="button" className="konva-mini-btn" disabled={!redoStack.length} onClick={handleRedo}>다시 실행 ({redoStack.length})</button>
            <button type="button" className="konva-mini-btn" onClick={handleReset}>예제 초기화</button>
            <button type="button" className="editor-ux-close-btn" onClick={onClose}>닫기</button>
          </div>
        </header>

        <div className="editor-playground-body">
          <div className="editor-playground-stage">
            <KonvaStage
              width={640}
              height={640}
              shapes={shapes}
              selectedShapeIds={selectedIds}
              drawingPreset={drawingPreset}
              toolMode={toolMode}
              editorGroups={editorGroups}
              snapConfig={snapConfig}
              showGrid={showGrid}
              canPaste={clipboardRef.current.length > 0}
              onSelectShapes={setSelectedIds}
              onChangeShapes={handleChangeShapes}
              onDrawShape={handleDrawShape}
              onDrawingComplete={() => setDrawingPreset(null)}
              onToolModeChange={(m) => { setDrawingPreset(null); setToolMode(m); }}
              onStartDrawPreset={(p) => { setToolMode("select"); setDrawingPreset((cur) => (cur === p ? null : p)); }}
              onAddText={() => {
                const id = `pg_txt_${Date.now()}`;
                commitShapes([...shapes, { id, type: "text", x: 240, y: 340, width: 140, height: 32, text: "새 라벨", fontSize: 18, fill: ONS_MATH_TOKENS.light.ink, align: "center", valign: "middle", sourceKind: "text_box" }]);
                setSelectedIds([id]);
              }}
              onAddMath={() => {
                const id = `pg_math_${Date.now()}`;
                commitShapes([...shapes, { id, type: "math", x: 260, y: 380, width: 60, height: 52, latex: "\\frac{3}{4}", fontSize: 24, color: ONS_MATH_TOKENS.light.ink }]);
                setSelectedIds([id]);
              }}
              onSnapConfigChange={(patch) => setSnapConfig((prev) => ({ ...prev, ...patch }))}
              onShowGridChange={setShowGrid}
              onAlignShapes={(mode: AlignMode) => {
                const updated = alignShapes(shapes, selectedIds, mode, { width: 640, height: 640 });
                if (updated.length) handleChangeShapes(updated);
              }}
              onDistributeShapes={(mode: DistributeMode) => {
                const updated = distributeShapes(shapes, selectedIds, mode);
                if (updated.length) handleChangeShapes(updated);
              }}
              onReorderLayer={(action: LayerOrderAction) => commitShapes(reorderShapes(shapes, selectedIds, action))}
              onGroupShapes={() => {
                const res = groupShapeIds(editorGroups, selectedIds);
                if (res.groupId) setEditorGroups(res.groups);
              }}
              onUngroupShapes={() => setEditorGroups((g) => ungroupShapeIds(g, selectedIds))}
              onCopyShapes={() => {
                const set = new Set(selectedIds);
                clipboardRef.current = shapes.filter((s) => set.has(s.id));
              }}
              onPasteShapes={() => {
                if (!clipboardRef.current.length) return;
                const stamp = Date.now();
                const pasted = clipboardRef.current.map((s, idx) => ({ ...s, id: `${s.id}_p_${stamp}_${idx}`, x: s.x + 20, y: s.y + 20 } as EditorShape));
                commitShapes([...shapes, ...pasted]);
                setSelectedIds(pasted.map((s) => s.id));
              }}
              onDuplicateShapes={() => {
                const set = new Set(selectedIds);
                const src = shapes.filter((s) => set.has(s.id));
                if (!src.length) return;
                const stamp = Date.now();
                const dup = src.map((s, idx) => ({ ...s, id: `${s.id}_d_${stamp}_${idx}`, x: s.x + 20, y: s.y + 20 } as EditorShape));
                commitShapes([...shapes, ...dup]);
                setSelectedIds(dup.map((s) => s.id));
              }}
              onToggleLockShapes={() => {
                const set = new Set(selectedIds);
                const targets = shapes.filter((s) => set.has(s.id));
                if (!targets.length) return;
                const allLocked = targets.every((s) => Boolean(s.locked));
                handleChangeShapes(targets.map((s) => ({ ...s, locked: !allLocked } as EditorShape)));
              }}
              onDeleteShapes={() => {
                const set = new Set(selectedIds);
                const next = shapes.filter((s) => !set.has(s.id));
                commitShapes(next);
                setEditorGroups((g) => pruneDeletedFromGroups(g, new Set(next.map((s) => s.id))));
                setSelectedIds([]);
              }}
              onSnapTelemetry={(info) => {
                setSnapBadge(info.badge ? `${info.badge}` : info.guides > 0 ? "정렬 가이드" : "활성");
              }}
            />
          </div>

          <aside className="editor-playground-sidebar">
            <PropertyPanel
              shape={selectedShape}
              selectedShapes={selectedShapes}
              saveStatus="saved"
              onChange={(patch) => {
                if (!selectedShape) return;
                handleChangeShapes([{ ...selectedShape, ...patch } as EditorShape]);
              }}
              onTextRoleChange={() => undefined}
              canGroup={selectedIds.length >= 2 && !hasGroupedSelection(editorGroups, selectedIds)}
              canUngroup={hasGroupedSelection(editorGroups, selectedIds)}
              onAlign={(mode) => {
                const updated = alignShapes(shapes, selectedIds, mode, { width: 640, height: 640 });
                if (updated.length) handleChangeShapes(updated);
              }}
              onDistribute={(mode) => {
                const updated = distributeShapes(shapes, selectedIds, mode);
                if (updated.length) handleChangeShapes(updated);
              }}
              onGroup={() => {
                const res = groupShapeIds(editorGroups, selectedIds);
                if (res.groupId) setEditorGroups(res.groups);
              }}
              onUngroup={() => setEditorGroups((g) => ungroupShapeIds(g, selectedIds))}
              onReorderLayer={(action) => commitShapes(reorderShapes(shapes, selectedIds, action))}
            />
          </aside>
        </div>
      </div>
    </div>
  );
}
