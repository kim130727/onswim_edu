import type { PathShape } from "../../types/editorShape";
import { pathDataForShape } from "../shapeGeometry";
import { inverseTransformPoint, round2, transformLocalPoint, type CanvasPoint } from "./shapeBoundsUtil";

export interface PolygonVertexModel {
  vertices: CanvasPoint[];
  closed: boolean;
}

const CURVE_CMD_RE = /[CcQqSsTtAa]/;
const TOKEN_RE = /[MmLlHhVvZz]|[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/g;

/**
 * Extracts polygon/polyline vertices in local shape coordinates when the path
 * consists solely of straight-line commands (`M`, `L`, `H`, `V`, `Z`).
 * Curved or compound multi-subpath paths return null so they stay untouched.
 */
export function extractPolygonVertices(shape: PathShape): PolygonVertexModel | null {
  const rawD = pathDataForShape(shape).trim();
  if (!rawD || CURVE_CMD_RE.test(rawD)) return null;
  const tokens = rawD.match(TOKEN_RE);
  if (!tokens || tokens.length < 3) return null;

  const vertices: CanvasPoint[] = [];
  let cmd = "";
  let i = 0;
  let cx = 0;
  let cy = 0;
  let closed = false;
  let moveCount = 0;

  const isNumber = (tok: string | undefined): tok is string =>
    tok !== undefined && !/^[MmLlHhVvZz]$/.test(tok);

  while (i < tokens.length) {
    const tok = tokens[i];
    if (/^[MmLlHhVvZz]$/.test(tok)) {
      cmd = tok;
      i += 1;
      if (cmd === "Z" || cmd === "z") {
        closed = true;
        continue;
      }
      if (cmd === "M" || cmd === "m") {
        moveCount += 1;
        if (moveCount > 1) return null; // avoid breaking multi-subpath shapes like plus/divide/arrows with holes
      }
    }

    if (cmd === "M" || cmd === "L") {
      if (!isNumber(tokens[i]) || !isNumber(tokens[i + 1])) break;
      cx = Number(tokens[i]);
      cy = Number(tokens[i + 1]);
      vertices.push({ x: cx, y: cy });
      i += 2;
      if (cmd === "M") cmd = "L";
    } else if (cmd === "m" || cmd === "l") {
      if (!isNumber(tokens[i]) || !isNumber(tokens[i + 1])) break;
      cx += Number(tokens[i]);
      cy += Number(tokens[i + 1]);
      vertices.push({ x: cx, y: cy });
      i += 2;
      if (cmd === "m") cmd = "l";
    } else if (cmd === "H") {
      if (!isNumber(tokens[i])) break;
      cx = Number(tokens[i]);
      vertices.push({ x: cx, y: cy });
      i += 1;
    } else if (cmd === "h") {
      if (!isNumber(tokens[i])) break;
      cx += Number(tokens[i]);
      vertices.push({ x: cx, y: cy });
      i += 1;
    } else if (cmd === "V") {
      if (!isNumber(tokens[i])) break;
      cy = Number(tokens[i]);
      vertices.push({ x: cx, y: cy });
      i += 1;
    } else if (cmd === "v") {
      if (!isNumber(tokens[i])) break;
      cy += Number(tokens[i]);
      vertices.push({ x: cx, y: cy });
      i += 1;
    } else {
      break;
    }
  }

  // Drop duplicated closing vertex if the path explicitly ended at vertex[0]
  if (vertices.length >= 3) {
    const first = vertices[0];
    const last = vertices[vertices.length - 1];
    if (Math.hypot(first.x - last.x, first.y - last.y) < 0.05) {
      vertices.pop();
      closed = true;
    }
  }

  if (vertices.length < 2) return null;
  // Require closed polygon (>= 3 vertices) or polyline (>= 2 vertices)
  if (closed && vertices.length < 3) return null;
  return { vertices, closed };
}

export function localToWorldVertices(shape: PathShape, localVerts: CanvasPoint[]): CanvasPoint[] {
  return localVerts.map((pt) =>
    transformLocalPoint(pt, shape.x, shape.y, shape.rotation ?? 0, shape.offsetX ?? 0, shape.offsetY ?? 0),
  );
}

export function worldToLocalVertex(shape: PathShape, worldPt: CanvasPoint): CanvasPoint {
  return inverseTransformPoint(worldPt, shape.x, shape.y, shape.rotation ?? 0, shape.offsetX ?? 0, shape.offsetY ?? 0);
}

function rebuildPathFromWorldVertices(shape: PathShape, worldVerts: CanvasPoint[], closed: boolean): PathShape {
  const xs = worldVerts.map((v) => v.x);
  const ys = worldVerts.map((v) => v.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const maxX = Math.max(...xs);
  const maxY = Math.max(...ys);
  const width = Math.max(1, round2(maxX - minX));
  const height = Math.max(1, round2(maxY - minY));
  const localVerts = worldVerts.map((v) => ({
    x: round2(v.x - minX),
    y: round2(v.y - minY),
  }));
  const dParts = localVerts.map((v, idx) => `${idx === 0 ? "M" : "L"} ${v.x} ${v.y}`);
  if (closed) dParts.push("Z");

  return {
    ...shape,
    x: round2(minX),
    y: round2(minY),
    width,
    height,
    rotation: 0,
    offsetX: 0,
    offsetY: 0,
    shapePreset: undefined,
    adjustment: undefined,
    d: dParts.join(" "),
  };
}

export function updatePolygonVertex(shape: PathShape, vertexIndex: number, nextWorldPoint: CanvasPoint): PathShape {
  const parsed = extractPolygonVertices(shape);
  if (!parsed || vertexIndex < 0 || vertexIndex >= parsed.vertices.length) return shape;
  const worldVerts = localToWorldVertices(shape, parsed.vertices);
  worldVerts[vertexIndex] = { x: nextWorldPoint.x, y: nextWorldPoint.y };
  return rebuildPathFromWorldVertices(shape, worldVerts, parsed.closed);
}

export function insertPolygonVertex(shape: PathShape, edgeIndex: number, worldPoint: CanvasPoint): PathShape {
  const parsed = extractPolygonVertices(shape);
  if (!parsed || edgeIndex < 0 || edgeIndex >= parsed.vertices.length) return shape;
  const worldVerts = localToWorldVertices(shape, parsed.vertices);
  worldVerts.splice(edgeIndex + 1, 0, { x: worldPoint.x, y: worldPoint.y });
  return rebuildPathFromWorldVertices(shape, worldVerts, parsed.closed);
}

export function removePolygonVertex(shape: PathShape, vertexIndex: number): PathShape | null {
  const parsed = extractPolygonVertices(shape);
  if (!parsed || vertexIndex < 0 || vertexIndex >= parsed.vertices.length) return null;
  const minVerts = parsed.closed ? 3 : 2;
  if (parsed.vertices.length <= minVerts) return null;
  const worldVerts = localToWorldVertices(shape, parsed.vertices);
  worldVerts.splice(vertexIndex, 1);
  return rebuildPathFromWorldVertices(shape, worldVerts, parsed.closed);
}

export function triangleThrough(a: CanvasPoint, b: CanvasPoint, c: CanvasPoint) {
  const x = Math.min(a.x, b.x, c.x);
  const y = Math.min(a.y, b.y, c.y);
  const width = Math.max(a.x, b.x, c.x) - x;
  const height = Math.max(a.y, b.y, c.y) - y;
  const local = (p: CanvasPoint) => `${round2(p.x - x)} ${round2(p.y - y)}`;
  return { x, y, width, height, d: `M ${local(a)} L ${local(b)} L ${local(c)} Z` };
}
