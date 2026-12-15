import { useRef } from "react";
import { Layer, Line, Rect, Stage } from "react-konva";
import type Konva from "konva";
import { ShapeRenderer } from "../../konva_editor/ShapeRenderer";
import type { EditorShape } from "../../types/editorShape";
import { STANDARD_CANVAS_SIZE } from "../adapters/problemAdapter";

export interface CanvasStageV2Props {
  shapes: EditorShape[];
  canvasWidth: number;
  canvasHeight: number;
  zoom: number;
  showGrid: boolean;
  interactive: boolean;
  selectedIds: string[];
  onSelectIds: (ids: string[]) => void;
  onMoveShape?: (shapeId: string, dx: number, dy: number) => void;
}

const NOOP = () => {};

export function CanvasStageV2({
  shapes,
  canvasWidth,
  canvasHeight,
  zoom,
  showGrid,
  interactive,
  selectedIds,
  onSelectIds,
  onMoveShape,
}: CanvasStageV2Props) {
  const dragStartRef = useRef<{ x: number; y: number } | null>(null);
  const stageW = Math.max(STANDARD_CANVAS_SIZE, Math.round(canvasWidth || STANDARD_CANVAS_SIZE));
  const stageH = Math.max(STANDARD_CANVAS_SIZE, Math.round(canvasHeight || STANDARD_CANVAS_SIZE));
  const squareSize = Math.max(stageW, stageH);
  const offsetX = Math.round((squareSize - stageW) / 2);
  const offsetY = Math.round((squareSize - stageH) / 2);
  const displaySize = Math.round(STANDARD_CANVAS_SIZE * zoom);
  const stageScale = displaySize / squareSize;

  const gridLines: number[] = [];
  if (showGrid) {
    for (let pos = 40; pos < squareSize; pos += 40) {
      gridLines.push(pos);
    }
  }

  return (
    <div
      className="v2-canvas-frame"
      style={{ width: displaySize, height: displaySize }}
      data-testid="v2-canvas-stage"
      data-canvas-aspect="1:1"
    >
      <Stage
        width={displaySize}
        height={displaySize}
        scaleX={stageScale}
        scaleY={stageScale}
        onMouseDown={(e) => {
          if (e.target === e.target.getStage()) {
            onSelectIds([]);
          }
        }}
      >
        <Layer listening={false}>
          <Rect x={0} y={0} width={squareSize} height={squareSize} fill="#ffffff" />
          {gridLines.map((pos) => (
            <Line
              key={`gx-${pos}`}
              points={[pos, 0, pos, squareSize]}
              stroke="#eef2ee"
              strokeWidth={1}
            />
          ))}
          {gridLines.map((pos) => (
            <Line
              key={`gy-${pos}`}
              points={[0, pos, squareSize, pos]}
              stroke="#eef2ee"
              strokeWidth={1}
            />
          ))}
        </Layer>

        <Layer x={offsetX} y={offsetY}>
          {shapes.map((shape) => {
            if (shape.visible === false) return null;
            const isSelected = selectedIds.includes(shape.id);
            return (
              <ShapeRenderer
                key={shape.id}
                shape={shape}
                isSelected={isSelected}
                interactive={interactive && !shape.locked}
                scale={stageScale}
                nodeRef={NOOP}
                onSelect={(evt) => {
                  evt.cancelBubble = true;
                  const shift = Boolean((evt.evt as MouseEvent | undefined)?.shiftKey);
                  if (shift) {
                    onSelectIds(
                      isSelected
                        ? selectedIds.filter((id) => id !== shape.id)
                        : [...selectedIds, shape.id],
                    );
                  } else {
                    onSelectIds([shape.id]);
                  }
                }}
                onDragStart={(evt: Konva.KonvaEventObject<DragEvent>) => {
                  dragStartRef.current = { x: evt.target.x(), y: evt.target.y() };
                }}
                onDragMove={NOOP}
                onDragEnd={(evt: Konva.KonvaEventObject<DragEvent>) => {
                  const start = dragStartRef.current;
                  dragStartRef.current = null;
                  if (!start || !onMoveShape) return;
                  const dx = Math.round(evt.target.x() - start.x);
                  const dy = Math.round(evt.target.y() - start.y);
                  evt.target.position(start);
                  if (dx !== 0 || dy !== 0) {
                    onMoveShape(shape.id, dx, dy);
                  }
                }}
                onContextMenu={(evt) => {
                  evt.evt.preventDefault();
                }}
              />
            );
          })}
        </Layer>
      </Stage>
    </div>
  );
}
