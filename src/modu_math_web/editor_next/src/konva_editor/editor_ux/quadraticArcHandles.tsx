import type Konva from "konva";
import { Circle, Group, Line } from "react-konva";
import type { EditorShape, PathShape } from "../../types/editorShape";

export interface QuadraticArcGeometry {
  x1: number;
  y1: number;
  cx: number;
  cy: number;
  x2: number;
  y2: number;
  mx: number;
  my: number;
}

const QUAD_PATH_RE =
  /^\s*M\s*(-?\d+(?:\.\d+)?)[,\s]+(-?\d+(?:\.\d+)?)\s+Q\s*(-?\d+(?:\.\d+)?)[,\s]+(-?\d+(?:\.\d+)?)[,\s]+(-?\d+(?:\.\d+)?)[,\s]+(-?\d+(?:\.\d+)?)\s*$/i;

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

export function parseQuadraticArcPath(shape: EditorShape | null | undefined): QuadraticArcGeometry | null {
  if (!shape || shape.type !== "path" || typeof shape.d !== "string") return null;
  if (shape.rotation && Math.abs(shape.rotation % 360) > 0.01) return null;
  const match = QUAD_PATH_RE.exec(shape.d);
  if (!match) return null;
  const ox = shape.x || 0;
  const oy = shape.y || 0;
  const x1 = ox + Number(match[1]);
  const y1 = oy + Number(match[2]);
  const cx = ox + Number(match[3]);
  const cy = oy + Number(match[4]);
  const x2 = ox + Number(match[5]);
  const y2 = oy + Number(match[6]);
  if (![x1, y1, cx, cy, x2, y2].every(Number.isFinite)) return null;
  const mx = 0.25 * x1 + 0.5 * cx + 0.25 * x2;
  const my = 0.25 * y1 + 0.5 * cy + 0.25 * y2;
  return { x1, y1, cx, cy, x2, y2, mx, my };
}

export function updateQuadraticArcShape(
  shape: PathShape,
  handle: "start" | "mid" | "end",
  point: { x: number; y: number },
): PathShape {
  const geom = parseQuadraticArcPath(shape);
  if (!geom) return shape;
  let { x1, y1, cx, cy, x2, y2 } = geom;
  if (handle === "start") {
    const dx = point.x - x1;
    const dy = point.y - y1;
    x1 = point.x;
    y1 = point.y;
    cx += dx * 0.5;
    cy += dy * 0.5;
  } else if (handle === "end") {
    const dx = point.x - x2;
    const dy = point.y - y2;
    x2 = point.x;
    y2 = point.y;
    cx += dx * 0.5;
    cy += dy * 0.5;
  } else {
    // Keep the quadratic Bezier passing directly through the dragged midpoint B(0.5) = point
    cx = 2 * point.x - 0.5 * (x1 + x2);
    cy = 2 * point.y - 0.5 * (y1 + y2);
  }
  const minX = Math.min(x1, cx, x2);
  const minY = Math.min(y1, cy, y2);
  const maxX = Math.max(x1, cx, x2);
  const maxY = Math.max(y1, cy, y2);
  const nx = round1(minX);
  const ny = round1(minY);
  const d = `M ${round1(x1 - nx)} ${round1(y1 - ny)} Q ${round1(cx - nx)} ${round1(cy - ny)} ${round1(x2 - nx)} ${round1(y2 - ny)}`;
  return {
    ...shape,
    x: nx,
    y: ny,
    width: Math.max(1, round1(maxX - minX)),
    height: Math.max(1, round1(maxY - minY)),
    d,
  };
}

export function QuadraticArcHandles({
  shape,
  scale,
  onHandleDrag,
  onHandleDragEnd,
}: {
  shape: PathShape;
  scale: number;
  onHandleDrag: (handle: "start" | "mid" | "end", event: Konva.KonvaEventObject<DragEvent>) => void;
  onHandleDragEnd: (handle: "start" | "mid" | "end", event: Konva.KonvaEventObject<DragEvent>) => void;
}) {
  const geom = parseQuadraticArcPath(shape);
  if (!geom) return null;
  const inv = 1 / Math.max(0.25, scale);
  const endR = 6 * inv;
  const midR = 6.5 * inv;
  const chordMx = (geom.x1 + geom.x2) * 0.5;
  const chordMy = (geom.y1 + geom.y2) * 0.5;

  return (
    <Group>
      {/* Subtle chord-to-midpoint guide */}
      <Line
        points={[chordMx, chordMy, geom.mx, geom.my]}
        stroke="#0ea5e9"
        strokeWidth={1.2 * inv}
        dash={[4 * inv, 3 * inv]}
        opacity={0.55}
        listening={false}
      />
      {/* Start handle */}
      <Circle
        x={geom.x1}
        y={geom.y1}
        radius={endR}
        fill="#ffffff"
        stroke="#0284c7"
        strokeWidth={2 * inv}
        draggable
        onDragMove={(event) => onHandleDrag("start", event)}
        onDragEnd={(event) => onHandleDragEnd("start", event)}
      />
      {/* End handle */}
      <Circle
        x={geom.x2}
        y={geom.y2}
        radius={endR}
        fill="#ffffff"
        stroke="#0284c7"
        strokeWidth={2 * inv}
        draggable
        onDragMove={(event) => onHandleDrag("end", event)}
        onDragEnd={(event) => onHandleDragEnd("end", event)}
      />
      {/* Midpoint bulge handle */}
      <Circle
        x={geom.mx}
        y={geom.my}
        radius={midR}
        fill="#0ea5e9"
        stroke="#ffffff"
        strokeWidth={2 * inv}
        draggable
        onDragMove={(event) => onHandleDrag("mid", event)}
        onDragEnd={(event) => onHandleDragEnd("mid", event)}
      />
    </Group>
  );
}
