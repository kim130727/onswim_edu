import type { BaseTenBlockKind, ConnectorShape, EditorShape } from "../../types/editorShape";
import { connectorBounds } from "../connectorGeometry";
import { tableTotalHeight, tableTotalWidth } from "../tableUtils";

export interface CanvasRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CanvasPoint {
  x: number;
  y: number;
}

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function degreesToRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

export function radiansToDegrees(radians: number): number {
  return (radians * 180) / Math.PI;
}

export function normalizeRect(x: number, y: number, width: number, height: number): CanvasRect {
  return {
    x: width < 0 ? x + width : x,
    y: height < 0 ? y + height : y,
    width: Math.abs(width),
    height: Math.abs(height),
  };
}

export function intersectsRect(a: CanvasRect, b: CanvasRect): boolean {
  return a.x <= b.x + b.width && a.x + a.width >= b.x && a.y <= b.y + b.height && a.y + a.height >= b.y;
}

export function paddedRect(rect: CanvasRect, padding: number): CanvasRect {
  return {
    x: rect.x - padding,
    y: rect.y - padding,
    width: rect.width + padding * 2,
    height: rect.height + padding * 2,
  };
}

export function transformLocalPoint(
  point: CanvasPoint,
  originX: number,
  originY: number,
  rotationDegrees = 0,
  offsetX = 0,
  offsetY = 0,
): CanvasPoint {
  const lx = point.x - offsetX;
  const ly = point.y - offsetY;
  if (!rotationDegrees) {
    return { x: originX + lx, y: originY + ly };
  }
  const rad = degreesToRadians(rotationDegrees);
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return {
    x: originX + lx * cos - ly * sin,
    y: originY + lx * sin + ly * cos,
  };
}

export function inverseTransformPoint(
  worldPoint: CanvasPoint,
  originX: number,
  originY: number,
  rotationDegrees = 0,
  offsetX = 0,
  offsetY = 0,
): CanvasPoint {
  const dx = worldPoint.x - originX;
  const dy = worldPoint.y - originY;
  if (!rotationDegrees) {
    return { x: dx + offsetX, y: dy + offsetY };
  }
  const rad = degreesToRadians(-rotationDegrees);
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return {
    x: dx * cos - dy * sin + offsetX,
    y: dx * sin + dy * cos + offsetY,
  };
}

export function transformedBounds(
  bounds: CanvasRect,
  originX: number,
  originY: number,
  rotationDegrees: number,
  offsetX: number,
  offsetY: number,
): CanvasRect {
  if (!rotationDegrees && !offsetX && !offsetY) return bounds;
  const corners: CanvasPoint[] = [
    { x: bounds.x - originX, y: bounds.y - originY },
    { x: bounds.x + bounds.width - originX, y: bounds.y - originY },
    { x: bounds.x + bounds.width - originX, y: bounds.y + bounds.height - originY },
    { x: bounds.x - originX, y: bounds.y + bounds.height - originY },
  ].map((pt) => transformLocalPoint(pt, originX, originY, rotationDegrees, offsetX, offsetY));
  const xs = corners.map((c) => c.x);
  const ys = corners.map((c) => c.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  return {
    x: minX,
    y: minY,
    width: Math.max(1, Math.max(...xs) - minX),
    height: Math.max(1, Math.max(...ys) - minY),
  };
}

function baseTenDepth(shape: Extract<EditorShape, { type: "baseTenBlock" }>): number {
  const spec = baseTenGridSpec(shape.kind);
  const cellW = shape.width / spec.cols;
  const cellH = shape.height / spec.rows;
  return Math.max(0, (Math.min(cellW, cellH) / Math.SQRT2) * spec.depthSegments);
}

function baseTenGridSpec(kind: BaseTenBlockKind): { rows: number; cols: number; depthSegments: number } {
  switch (kind) {
    case "thousand":
      return { rows: 10, cols: 10, depthSegments: 10 };
    case "hundred":
      return { rows: 10, cols: 10, depthSegments: 1 };
    case "ten":
      return { rows: 10, cols: 1, depthSegments: 1 };
    case "one":
      return { rows: 1, cols: 1, depthSegments: 1 };
  }
}

function estimateTextDimensions(text: string, fontSize: number, width?: number, height?: number, lineHeight = 1.25): { w: number; h: number } {
  const lines = String(text ?? "").split(/\r?\n/g);
  const maxChars = Math.max(1, ...lines.map((l) => l.length));
  const w = typeof width === "number" && Number.isFinite(width) && width > 0 ? width : Math.max(24, Math.ceil(maxChars * fontSize * 0.68 + fontSize * 0.3));
  const estLines = Math.max(lines.length, lines.reduce((acc, l) => acc + Math.max(1, Math.ceil((l.length * fontSize * 0.64) / Math.max(20, w))), 0));
  const h = typeof height === "number" && Number.isFinite(height) && height > 0 ? height : Math.max(fontSize, Math.ceil(estLines * fontSize * lineHeight));
  return { w, h };
}

export function getShapeBounds(shape: EditorShape): CanvasRect {
  let bounds: CanvasRect;
  if (shape.type === "circle") {
    bounds = { x: shape.x - shape.radius, y: shape.y - shape.radius, width: shape.radius * 2, height: shape.radius * 2 };
  } else if (shape.type === "line") {
    const xs = shape.points.filter((_, idx) => idx % 2 === 0);
    const ys = shape.points.filter((_, idx) => idx % 2 === 1);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    bounds = { x: shape.x + minX, y: shape.y + minY, width: Math.max(1, maxX - minX), height: Math.max(1, maxY - minY) };
  } else if (shape.type === "connector") {
    bounds = connectorBounds(shape as ConnectorShape);
  } else if (shape.type === "text") {
    const dim = estimateTextDimensions(shape.text, shape.fontSize, shape.width, shape.height, shape.lineHeight ?? 1.25);
    bounds = { x: shape.x, y: shape.y, width: dim.w, height: dim.h };
  } else if (shape.type === "path") {
    bounds = { x: shape.x, y: shape.y, width: shape.width, height: shape.height };
  } else if (shape.type === "baseTenBlock") {
    const depth = baseTenDepth(shape);
    bounds = { x: shape.x, y: shape.y, width: shape.width + depth, height: shape.height + depth };
  } else if (shape.type === "table") {
    bounds = { x: shape.x, y: shape.y, width: tableTotalWidth(shape), height: tableTotalHeight(shape) };
  } else {
    bounds = { x: shape.x, y: shape.y, width: shape.width, height: shape.height };
  }
  return transformedBounds(bounds, shape.x, shape.y, shape.rotation ?? 0, shape.offsetX ?? 0, shape.offsetY ?? 0);
}
