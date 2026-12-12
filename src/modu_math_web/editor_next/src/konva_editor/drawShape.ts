import { ONS_MATH_TOKENS } from "@modu/student-renderer";
import type { EditorShape } from "../types/editorShape";
import type { ShapePreset } from "./KonvaToolbar";
import type { CanvasPoint } from "./KonvaStage";
import { connectorArrowForPreset, connectorKindForPreset } from "./connectorGeometry";
import { triangleThrough } from "./editor_ux/polygonVertices";

// The live outline and the committed shape must use the same local coordinates.
export function createShapeFromDrag(
  preset: ShapePreset,
  id: string,
  start: CanvasPoint,
  end: CanvasPoint,
  points: CanvasPoint[] = [],
): EditorShape {
  const stroke = ONS_MATH_TOKENS.light.ink;
  const strokeWidth = 1.5;
  if (preset === "point") return { id, type: "circle", ...end, radius: 5, fill: stroke, stroke, strokeWidth: 0 };
  if (preset === "triangle" && points.length === 2) {
    return { id, type: "path", ...triangleThrough(start, points[1], end), stroke, strokeWidth, fill: "#ffffff" };
  }
  const connectorKind = connectorKindForPreset(preset);
  if (connectorKind) {
    return {
      id,
      type: "connector",
      kind: connectorKind,
      x: roundCanvasNumber(start.x),
      y: roundCanvasNumber(start.y),
      start: { x: 0, y: 0 },
      end: { x: roundCanvasNumber(end.x - start.x), y: roundCanvasNumber(end.y - start.y) },
      control: defaultConnectorControl(connectorKind, start, end),
      ...connectorArrowForPreset(preset),
      stroke,
      strokeWidth,
    };
  }
  if (preset === "line") {
    return {
      id,
      type: "line",
      x: roundCanvasNumber(start.x),
      y: roundCanvasNumber(start.y),
      points: [0, 0, roundCanvasNumber(end.x - start.x), roundCanvasNumber(end.y - start.y)],
      stroke,
      strokeWidth,
    };
  }
  const bounds = normalizeDragBounds(start, end, points);
  if (preset === "rect" || preset === "roundRect") {
    return {
      id,
      type: "rect",
      x: roundCanvasNumber(bounds.x),
      y: roundCanvasNumber(bounds.y),
      width: roundCanvasNumber(Math.max(1, bounds.width)),
      height: roundCanvasNumber(Math.max(1, bounds.height)),
      cornerRadius: preset === "roundRect" ? 12 : 0,
      fill: "#ffffff",
      stroke,
      strokeWidth,
    };
  }
  if (preset === "circle") {
    const r = roundCanvasNumber(Math.max(2, Math.hypot(end.x - start.x, end.y - start.y)));
    return {
      id,
      type: "circle",
      x: roundCanvasNumber(start.x),
      y: roundCanvasNumber(start.y),
      radius: r,
      fill: "#ffffff",
      stroke,
      strokeWidth,
    };
  }
  if (preset === "triangle") {
    const w = roundCanvasNumber(Math.max(1, bounds.width));
    const h = roundCanvasNumber(Math.max(1, bounds.height));
    return {
      id,
      type: "path",
      x: roundCanvasNumber(bounds.x),
      y: roundCanvasNumber(bounds.y),
      width: w,
      height: h,
      d: `M ${roundCanvasNumber(w / 2)} 0 L ${w} ${h} L 0 ${h} Z`,
      fill: "#ffffff",
      stroke,
      strokeWidth,
    };
  }
  return {
    id,
    type: "path",
    x: roundCanvasNumber(bounds.x),
    y: roundCanvasNumber(bounds.y),
    width: roundCanvasNumber(Math.max(1, bounds.width)),
    height: roundCanvasNumber(Math.max(1, bounds.height)),
    d: pathForDrawnShape(preset, start, end, points, bounds),
    fill: "none",
    stroke,
    strokeWidth,
  };
}

function defaultConnectorControl(kind: "straight" | "elbow" | "curve", start: CanvasPoint, end: CanvasPoint): { x: number; y: number } | undefined {
  return defaultConnectorControlFromDelta(kind, roundCanvasNumber(end.x - start.x), roundCanvasNumber(end.y - start.y));
}

export function defaultConnectorControlFromDelta(kind: "straight" | "elbow" | "curve", dx: number, dy: number): { x: number; y: number } | undefined {
  if (kind === "straight") return undefined;
  if (kind === "curve") {
    const lift = Math.max(24, Math.min(90, Math.hypot(dx, dy) * 0.22));
    return { x: roundCanvasNumber(dx / 2), y: roundCanvasNumber(dy / 2 - lift) };
  }
  return { x: roundCanvasNumber(dx / 2), y: roundCanvasNumber(dy / 2) };
}

function normalizeDragBounds(start: CanvasPoint, end: CanvasPoint, points: CanvasPoint[] = []): { x: number; y: number; width: number; height: number } {
  const all = points.length ? points : [start, end];
  const xs = all.map((point) => point.x).concat([start.x, end.x]);
  const ys = all.map((point) => point.y).concat([start.y, end.y]);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

function pathForDrawnShape(
  preset: ShapePreset,
  start: CanvasPoint,
  end: CanvasPoint,
  points: CanvasPoint[],
  bounds: { x: number; y: number; width: number; height: number },
): string {
  const a = localPoint(start, bounds);
  const b = localPoint(end, bounds);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (preset === "elbow" || preset === "elbowArrow" || preset === "elbowDoubleArrow") {
    const mid = { x: a.x, y: b.y };
    return withArrowHeads(`M ${a.x} ${a.y} L ${mid.x} ${mid.y} L ${b.x} ${b.y}`, [a, mid, b], arrowMode(preset));
  }
  if (preset === "curvedConnector" || preset === "curvedArrow" || preset === "curvedDoubleArrow" || preset === "curve") {
    const lift = Math.max(20, Math.min(90, Math.hypot(dx, dy) * 0.28));
    const c1 = { x: a.x + dx * 0.34, y: a.y - lift };
    const c2 = { x: a.x + dx * 0.66, y: b.y - lift };
    return withArrowHeads(`M ${a.x} ${a.y} C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${b.x} ${b.y}`, [a, c1, c2, b], arrowMode(preset));
  }
  if (preset === "freeformScribble" && points.length > 1) {
    return points.map((point, index) => `${index === 0 ? "M" : "L"} ${roundCanvasNumber(point.x - bounds.x)} ${roundCanvasNumber(point.y - bounds.y)}`).join(" ");
  }
  if (preset === "freeformShape") {
    const c = { x: a.x + dx * 0.48, y: a.y + dy * 0.18 - 22 };
    const d = { x: a.x + dx * 0.84, y: a.y + dy * 0.78 };
    return `M ${a.x} ${a.y} L ${c.x} ${c.y} L ${b.x} ${b.y} L ${d.x} ${d.y} Z`;
  }
  return withArrowHeads(`M ${a.x} ${a.y} L ${b.x} ${b.y}`, [a, b], arrowMode(preset));
}

function localPoint(point: CanvasPoint, bounds: { x: number; y: number }): CanvasPoint {
  return { x: roundCanvasNumber(point.x - bounds.x), y: roundCanvasNumber(point.y - bounds.y) };
}

function arrowMode(preset: ShapePreset): "none" | "end" | "both" {
  if (preset === "doubleArrow" || preset === "elbowDoubleArrow" || preset === "curvedDoubleArrow") return "both";
  if (preset === "arrow" || preset === "elbowArrow" || preset === "curvedArrow") return "end";
  return "none";
}

function withArrowHeads(path: string, points: CanvasPoint[], mode: "none" | "end" | "both"): string {
  if (mode === "none" || points.length < 2) return path;
  const parts = [path];
  if (mode === "end" || mode === "both") parts.push(arrowHeadPath(points[points.length - 2], points[points.length - 1]));
  if (mode === "both") parts.push(arrowHeadPath(points[1], points[0]));
  return parts.join(" ");
}

function arrowHeadPath(from: CanvasPoint, to: CanvasPoint): string {
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  const length = 11;
  const spread = Math.PI / 7;
  const left = {
    x: roundCanvasNumber(to.x - Math.cos(angle - spread) * length),
    y: roundCanvasNumber(to.y - Math.sin(angle - spread) * length),
  };
  const right = {
    x: roundCanvasNumber(to.x - Math.cos(angle + spread) * length),
    y: roundCanvasNumber(to.y - Math.sin(angle + spread) * length),
  };
  return `M ${to.x} ${to.y} L ${left.x} ${left.y} M ${to.x} ${to.y} L ${right.x} ${right.y}`;
}

export function roundCanvasNumber(value: number): number {
  return Math.round(value * 100) / 100;
}
