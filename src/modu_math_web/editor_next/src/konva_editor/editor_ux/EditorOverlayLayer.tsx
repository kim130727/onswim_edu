import { handleRadius, handleHitWidth, anchorSize } from "./touchHandles";
import { memo, useMemo } from "react";
import { Circle, Group, Layer, Line, Rect, RegularPolygon, Text, Transformer } from "react-konva";
import type Konva from "konva";
import type { ConnectorShape, EditorShape, LineShape, PathShape } from "../../types/editorShape";
import { getShapeBounds, paddedRect, round2, type CanvasPoint, type CanvasRect } from "./shapeBoundsUtil";
import { extractPolygonVertices, localToWorldVertices } from "./polygonVertices";
import type { SnapGuide, SnapMarker } from "./smartSnap";
import type { EditorGroupMap } from "./editorGroups";
import { getGroupBoundsList } from "./editorGroups";

export interface TransformHudState {
  x: number;
  y: number;
  text: string;
}

export interface EditorOverlayLayerProps {
  offsetX: number;
  offsetY: number;
  scale: number;
  crop: CanvasRect;
  canvasWidth: number;
  canvasHeight: number;
  showGrid: boolean;
  gridSize: number;
  showMobileGuide: boolean;
  isMobileWidthWarning: boolean;
  mobileGuideX: number;
  renderedShapes: readonly EditorShape[];
  selectedShapeIds: readonly string[];
  hoveredShapeId: string | null;
  editorGroups: EditorGroupMap;
  isolatedGroupId: string | null;
  selectionRect: CanvasRect | null;
  snapGuides: readonly SnapGuide[];
  snapMarkers: readonly SnapMarker[];
  transformHud: TransformHudState | null;
  transformerRef: React.RefObject<Konva.Transformer | null>;
  hasImageSelected: boolean;
  cornersOnly?: boolean;
  onTransformStart?: () => void;
  onTransform?: () => void;
  onTransformEnd?: () => void;
  onDragVertexMove?: (shape: PathShape, index: number, point: CanvasPoint, evt: DragEvent) => void;
  onDragVertexEnd?: (shape: PathShape, index: number, point: CanvasPoint, evt: DragEvent) => void;
  onInsertPolygonVertex?: (shape: PathShape, edgeIndex: number, point: CanvasPoint) => void;
  onRemovePolygonVertex?: (shape: PathShape, index: number) => void;
  children?: React.ReactNode;
}

export const EditorOverlayLayer = memo(function EditorOverlayLayer({
  offsetX,
  offsetY,
  scale,
  crop,
  canvasWidth,
  canvasHeight,
  showGrid,
  gridSize,
  showMobileGuide,
  isMobileWidthWarning,
  mobileGuideX,
  renderedShapes,
  selectedShapeIds,
  hoveredShapeId,
  editorGroups,
  isolatedGroupId,
  selectionRect,
  snapGuides,
  snapMarkers,
  transformHud,
  transformerRef,
  hasImageSelected,
  cornersOnly,
  onTransformStart,
  onTransform,
  onTransformEnd,
  onDragVertexMove,
  onDragVertexEnd,
  onInsertPolygonVertex,
  onRemovePolygonVertex,
  children,
}: EditorOverlayLayerProps) {
  const safeScale = Math.max(0.25, scale);
  const stroke1 = 1 / safeScale;
  const stroke15 = 1.5 / safeScale;

  const selectedSet = useMemo(() => new Set(selectedShapeIds), [selectedShapeIds]);

  const hoveredShape = useMemo(() => {
    if (!hoveredShapeId || selectedSet.has(hoveredShapeId)) return null;
    return renderedShapes.find((s) => s.id === hoveredShapeId) ?? null;
  }, [hoveredShapeId, renderedShapes, selectedSet]);

  const hoveredBounds = useMemo(() => (hoveredShape ? getShapeBounds(hoveredShape) : null), [hoveredShape]);

  const groupBoxes = useMemo(
    () => getGroupBoundsList(editorGroups, renderedShapes),
    [editorGroups, renderedShapes],
  );

  const selectedEditablePolygon = useMemo(() => {
    if (selectedShapeIds.length !== 1) return null;
    const candidate = renderedShapes.find((s) => s.id === selectedShapeIds[0]);
    if (!candidate || candidate.type !== "path" || candidate.locked) return null;
    const parsed = extractPolygonVertices(candidate);
    if (!parsed) return null;
    return { shape: candidate, ...parsed };
  }, [renderedShapes, selectedShapeIds]);

  const gridLines = useMemo(() => {
    if (!showGrid || gridSize < 4) return null;
    const step = Math.max(4, gridSize);
    const maxW = Math.max(canvasWidth, crop.x + crop.width);
    const maxH = Math.max(canvasHeight, crop.y + crop.height);
    const startX = Math.floor(Math.min(0, crop.x) / step) * step;
    const startY = Math.floor(Math.min(0, crop.y) / step) * step;
    const verticals: number[] = [];
    const horizontals: number[] = [];
    for (let x = startX; x <= maxW; x += step) {
      if (verticals.length > 200) break;
      verticals.push(x);
    }
    for (let y = startY; y <= maxH; y += step) {
      if (horizontals.length > 200) break;
      horizontals.push(y);
    }
    return { verticals, horizontals, startX, startY, maxW, maxH };
  }, [showGrid, gridSize, canvasWidth, canvasHeight, crop.x, crop.y, crop.width, crop.height]);

  return (
    <Layer x={offsetX} y={offsetY} scaleX={scale} scaleY={scale}>
      {/* Editor-only Grid */}
      {gridLines ? (
        <Group listening={false}>
          {gridLines.verticals.map((x, idx) => (
            <Line
              key={`gv-${x}`}
              points={[x, gridLines.startY, x, gridLines.maxH]}
              stroke={idx % 5 === 0 ? "rgba(100, 116, 139, 0.24)" : "rgba(148, 163, 184, 0.14)"}
              strokeWidth={stroke1}
            />
          ))}
          {gridLines.horizontals.map((y, idx) => (
            <Line
              key={`gh-${y}`}
              points={[gridLines.startX, y, gridLines.maxW, y]}
              stroke={idx % 5 === 0 ? "rgba(100, 116, 139, 0.24)" : "rgba(148, 163, 184, 0.14)"}
              strokeWidth={stroke1}
            />
          ))}
        </Group>
      ) : null}

      {/* Mobile 720px Width Guide */}
      {showMobileGuide ? (
        <Group listening={false}>
          <Line
            points={[mobileGuideX, crop.y, mobileGuideX, crop.y + crop.height]}
            stroke={isMobileWidthWarning ? "#f59e0b" : "#6366f1"}
            strokeWidth={1.5 / safeScale}
            dash={[6 / safeScale, 5 / safeScale]}
            opacity={0.75}
          />
          <Text
            x={mobileGuideX + 4 / safeScale}
            y={crop.y + 6 / safeScale}
            text="720px"
            fontSize={11 / safeScale}
            fill={isMobileWidthWarning ? "#d97706" : "#4f46e5"}
            opacity={0.85}
          />
        </Group>
      ) : null}

      {/* Editor-only Group Bounding Boxes */}
      {groupBoxes.map((gb) => {
        const isGroupSelected = gb.shapeIds.some((id) => selectedSet.has(id));
        const isIsolated = isolatedGroupId === gb.groupId;
        if (!isGroupSelected && !isIsolated) return null;
        return (
          <Rect
            key={`eg-${gb.groupId}`}
            x={gb.bounds.x}
            y={gb.bounds.y}
            width={gb.bounds.width}
            height={gb.bounds.height}
            stroke={isIsolated ? "#2C7A63" : "#2F6FED"}
            strokeWidth={stroke1}
            dash={[4 / safeScale, 3 / safeScale]}
            cornerRadius={4 / safeScale}
            listening={false}
          />
        );
      })}

      {/* Passed-in overlay children (FlowBlocks, AnswerSlots, CanvasChoices, TutorOverlays, DrawingPreview, Line/Connector/Path/Table handles) */}
      {children}

      {/* Hover Outline */}
      {hoveredBounds ? (
        <Rect
          x={hoveredBounds.x - 1 / safeScale}
          y={hoveredBounds.y - 1 / safeScale}
          width={hoveredBounds.width + 2 / safeScale}
          height={hoveredBounds.height + 2 / safeScale}
          stroke="#2F6FED"
          strokeWidth={stroke15}
          opacity={0.75}
          cornerRadius={2 / safeScale}
          listening={false}
        />
      ) : null}

      {/* Marquee Selection Rect */}
      {selectionRect ? (
        <Rect
          x={selectionRect.x}
          y={selectionRect.y}
          width={selectionRect.width}
          height={selectionRect.height}
          fill="rgba(47, 111, 237, 0.08)"
          stroke="#2F6FED"
          strokeWidth={stroke1}
          listening={false}
        />
      ) : null}

      {/* Smart Snap Alignment Guides */}
      {snapGuides.map((guide, idx) => {
        const color =
          guide.kind === "parallel" || guide.kind === "perpendicular"
            ? "#2C7A63"
            : guide.kind === "angle"
              ? "#6D5BD0"
              : "#E11D48";
        return (
          <Group key={`sg-${idx}`} listening={false}>
            <Line
              points={[guide.x1, guide.y1, guide.x2, guide.y2]}
              stroke={guide.color ?? color}
              strokeWidth={1.25 / safeScale}
              dash={guide.kind === "align-x" || guide.kind === "align-y" ? [4 / safeScale, 3 / safeScale] : undefined}
            />
            {guide.label ? (
              <Group x={(guide.x1 + guide.x2) / 2 + 6 / safeScale} y={(guide.y1 + guide.y2) / 2 - 16 / safeScale}>
                <Rect
                  width={Math.max(38, guide.label.length * 8 + 10) / safeScale}
                  height={16 / safeScale}
                  fill={guide.color ?? color}
                  cornerRadius={4 / safeScale}
                />
                <Text
                  x={0}
                  y={2 / safeScale}
                  width={Math.max(38, guide.label.length * 8 + 10) / safeScale}
                  text={guide.label}
                  fontSize={10 / safeScale}
                  fontStyle="bold"
                  fill="#ffffff"
                  align="center"
                />
              </Group>
            ) : null}
          </Group>
        );
      })}

      {/* Smart Snap Anchor Point Markers */}
      {snapMarkers.map((marker, idx) => {
        const size = 5.5 / safeScale;
        const badgeW = marker.label ? Math.max(34, marker.label.length * 9 + 10) / safeScale : 0;
        const color =
          marker.kind === "intersection"
            ? "#E11D48"
            : marker.kind === "midpoint"
              ? "#6D5BD0"
              : marker.kind === "center" || marker.kind === "circumference"
                ? "#2C7A63"
                : "#2F6FED";
        return (
          <Group key={`sm-${idx}`} x={marker.x} y={marker.y} listening={false}>
            {marker.kind === "intersection" ? (
              <RegularPolygon sides={4} radius={size * 1.15} fill="#ffffff" stroke={color} strokeWidth={1.8 / safeScale} />
            ) : marker.kind === "midpoint" ? (
              <RegularPolygon sides={3} radius={size * 1.1} fill="#ffffff" stroke={color} strokeWidth={1.8 / safeScale} />
            ) : (
              <Circle radius={size} fill="#ffffff" stroke={color} strokeWidth={1.8 / safeScale} />
            )}
            {marker.label ? (
              <Group x={8 / safeScale} y={-18 / safeScale}>
                <Rect width={badgeW} height={15 / safeScale} fill={color} cornerRadius={4 / safeScale} />
                <Text
                  y={2 / safeScale}
                  width={badgeW}
                  text={marker.label}
                  fontSize={9.5 / safeScale}
                  fontStyle="bold"
                  fill="#ffffff"
                  align="center"
                />
              </Group>
            ) : null}
          </Group>
        );
      })}

      {/* Alternating ink and gaps keep the selection distinct from authored lines. */}
      <Transformer
        ref={transformerRef}
        keepRatio={hasImageSelected}
        enabledAnchors={cornersOnly ? ["top-left", "top-right", "bottom-left", "bottom-right"] : undefined}
        rotateEnabled
        ignoreStroke
        borderStroke="#111111"
        borderDash={[6, 4]}
        borderStrokeWidth={1.6}
        anchorFill="#ffffff"
        anchorStroke="#111111"
        anchorStrokeWidth={1.6}
        anchorSize={anchorSize}
        anchorCornerRadius={0}
        rotateAnchorOffset={28}
        rotateAnchorCursor="grab"
        boundBoxFunc={(oldBox, newBox) => {
          if (newBox.width < 6 || newBox.height < 6) return oldBox;
          return newBox;
        }}
        onTransformStart={onTransformStart}
        onTransform={onTransform}
        onTransformEnd={onTransformEnd}
      />

      {/* Polygon Direct Vertex Handles */}
      {selectedEditablePolygon ? (
        <PolygonVertexHandles
          shape={selectedEditablePolygon.shape}
          localVertices={selectedEditablePolygon.vertices}
          closed={selectedEditablePolygon.closed}
          scale={safeScale}
          onDragVertexMove={onDragVertexMove}
          onDragVertexEnd={onDragVertexEnd}
          onInsertVertex={onInsertPolygonVertex}
          onRemoveVertex={onRemovePolygonVertex}
        />
      ) : null}

      {/* Live W×H / Angle HUD Pill */}
      {transformHud ? (
        <Group x={transformHud.x} y={transformHud.y} listening={false}>
          <Rect
            width={Math.max(54, transformHud.text.length * 10.5 + 16) / safeScale}
            height={20 / safeScale}
            fill="#1E293B"
            opacity={0.92}
            cornerRadius={5 / safeScale}
          />
          <Text
            y={4 / safeScale}
            width={Math.max(54, transformHud.text.length * 10.5 + 16) / safeScale}
            text={transformHud.text}
            fontSize={10.5 / safeScale}
            fontStyle="bold"
            fill="#ffffff"
            align="center"
          />
        </Group>
      ) : null}
    </Layer>
  );
});

function PolygonVertexHandles({
  shape,
  localVertices,
  closed,
  scale,
  onDragVertexMove,
  onDragVertexEnd,
  onInsertVertex,
  onRemoveVertex,
}: {
  shape: PathShape;
  localVertices: CanvasPoint[];
  closed: boolean;
  scale: number;
  onDragVertexMove?: (shape: PathShape, index: number, point: CanvasPoint, evt: DragEvent) => void;
  onDragVertexEnd?: (shape: PathShape, index: number, point: CanvasPoint, evt: DragEvent) => void;
  onInsertVertex?: (shape: PathShape, edgeIndex: number, point: CanvasPoint) => void;
  onRemoveVertex?: (shape: PathShape, index: number) => void;
}) {
  const worldVerts = useMemo(() => localToWorldVertices(shape, localVertices), [shape, localVertices]);
  const r = handleRadius / scale;
  const midR = 3.8 / scale;
  const sw = 1.8 / scale;
  const minVerts = closed ? 3 : 2;
  const edgeCount = closed ? worldVerts.length : worldVerts.length - 1;

  return (
    <Group>
      {/* Midpoint ghost "+" handles to insert a new vertex along any edge */}
      {onInsertVertex &&
        Array.from({ length: edgeCount }, (_, edgeIdx) => {
          const a = worldVerts[edgeIdx];
          const b = worldVerts[(edgeIdx + 1) % worldVerts.length];
          if (Math.hypot(b.x - a.x, b.y - a.y) < 18 / scale) return null;
          const mx = round2((a.x + b.x) / 2);
          const my = round2((a.y + b.y) / 2);
          return (
            <Circle
              key={`poly-mid-${edgeIdx}`}
              x={mx}
              y={my}
              radius={midR}
              fill="rgba(47, 111, 237, 0.22)"
              stroke="#2F6FED"
              strokeWidth={1.2 / scale}
              onMouseDown={(e) => {
                e.cancelBubble = true;
                onInsertVertex(shape, edgeIdx, { x: mx, y: my });
              }}
              onTap={(e) => {
                e.cancelBubble = true;
                onInsertVertex(shape, edgeIdx, { x: mx, y: my });
              }}
            />
          );
        })}

      {/* Draggable polygon vertices */}
      {worldVerts.map((pt, idx) => (
        <Circle
          key={`poly-v-${idx}`}
          x={pt.x}
          y={pt.y}
          radius={r}
          hitStrokeWidth={handleHitWidth / scale}
          fill="#ffffff"
          stroke="#2F6FED"
          strokeWidth={sw}
          draggable
          onMouseDown={(e) => {
            e.cancelBubble = true;
            if (e.evt.altKey && worldVerts.length > minVerts && onRemoveVertex) {
              onRemoveVertex(shape, idx);
            }
          }}
          onTouchStart={(e) => {
            e.cancelBubble = true;
          }}
          onDragMove={(e) => {
            e.cancelBubble = true;
            onDragVertexMove?.(shape, idx, { x: e.target.x(), y: e.target.y() }, e.evt);
          }}
          onDragEnd={(e) => {
            e.cancelBubble = true;
            onDragVertexEnd?.(shape, idx, { x: e.target.x(), y: e.target.y() }, e.evt);
          }}
        />
      ))}
    </Group>
  );
}

export function getShapeSelectionBadge(shape: LineShape | ConnectorShape): string {
  if (shape.type === "line" && shape.points.length >= 4) {
    const dx = shape.points[shape.points.length - 2] - shape.points[0];
    const dy = shape.points[shape.points.length - 1] - shape.points[1];
    const len = Math.round(Math.hypot(dx, dy));
    const deg = Math.round(((Math.atan2(-dy, dx) * 180) / Math.PI + 360) % 360);
    return `${len}px · ${deg}°`;
  }
  const b = getShapeBounds(shape);
  return `${Math.round(b.width)} × ${Math.round(b.height)}`;
}

export function paddedHighlightRect(shape: EditorShape, pad = 4): CanvasRect {
  return paddedRect(getShapeBounds(shape), pad);
}
