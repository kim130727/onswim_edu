import type { EditorShape } from "../../types/editorShape";
import { connectorEnd, connectorStart } from "../connectorGeometry";
import { tableColumnEdges, tableRowEdges } from "../tableUtils";
import { extractPolygonVertices, localToWorldVertices } from "./polygonVertices";
import { getShapeBounds, transformLocalPoint, type CanvasPoint, type CanvasRect } from "./shapeBoundsUtil";

export interface SnapSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  mx: number;
  my: number;
  angleRad: number;
  shapeId: string;
}

export interface SnapCircle {
  cx: number;
  cy: number;
  r: number;
  shapeId: string;
}

export interface SnapVertex {
  x: number;
  y: number;
  kind: "vertex" | "endpoint" | "manipulative";
  shapeId: string;
}

export interface ShapeGeometrySnapData {
  id: string;
  bounds: {
    minX: number;
    midX: number;
    maxX: number;
    minY: number;
    midY: number;
    maxY: number;
  };
  vertices: SnapVertex[];
  segments: SnapSegment[];
  circles: SnapCircle[];
  centers: Array<{ x: number; y: number; shapeId: string }>;
}

const DEFAULT_CELL_SIZE = 64;

function makeSegment(x1: number, y1: number, x2: number, y2: number, shapeId: string): SnapSegment | null {
  const dx = x2 - x1;
  const dy = y2 - y1;
  if (Math.hypot(dx, dy) < 1) return null;
  return {
    x1,
    y1,
    x2,
    y2,
    mx: (x1 + x2) / 2,
    my: (y1 + y2) / 2,
    angleRad: Math.atan2(dy, dx),
    shapeId,
  };
}

function extractShapeSnapData(shape: EditorShape): ShapeGeometrySnapData {
  const rect = getShapeBounds(shape);
  const bounds = {
    minX: rect.x,
    midX: rect.x + rect.width / 2,
    maxX: rect.x + rect.width,
    minY: rect.y,
    midY: rect.y + rect.height / 2,
    maxY: rect.y + rect.height,
  };
  const vertices: SnapVertex[] = [];
  const segments: SnapSegment[] = [];
  const circles: SnapCircle[] = [];
  const centers: Array<{ x: number; y: number; shapeId: string }> = [
    { x: bounds.midX, y: bounds.midY, shapeId: shape.id },
  ];

  const rot = shape.rotation ?? 0;
  const ox = shape.offsetX ?? 0;
  const oy = shape.offsetY ?? 0;

  if (shape.type === "rect" || shape.type === "image" || shape.type === "math") {
    const corners = [
      { x: 0, y: 0 },
      { x: shape.width, y: 0 },
      { x: shape.width, y: shape.height },
      { x: 0, y: shape.height },
    ].map((pt) => transformLocalPoint(pt, shape.x, shape.y, rot, ox, oy));
    for (const c of corners) vertices.push({ x: c.x, y: c.y, kind: "vertex", shapeId: shape.id });
    for (let i = 0; i < 4; i++) {
      const a = corners[i];
      const b = corners[(i + 1) % 4];
      const seg = makeSegment(a.x, a.y, b.x, b.y, shape.id);
      if (seg) segments.push(seg);
    }
  } else if (shape.type === "circle") {
    const c = transformLocalPoint({ x: 0, y: 0 }, shape.x, shape.y, rot, ox, oy);
    centers[0] = { x: c.x, y: c.y, shapeId: shape.id };
    circles.push({ cx: c.x, cy: c.y, r: shape.radius, shapeId: shape.id });
    vertices.push(
      { x: c.x + shape.radius, y: c.y, kind: "vertex", shapeId: shape.id },
      { x: c.x - shape.radius, y: c.y, kind: "vertex", shapeId: shape.id },
      { x: c.x, y: c.y + shape.radius, kind: "vertex", shapeId: shape.id },
      { x: c.x, y: c.y - shape.radius, kind: "vertex", shapeId: shape.id },
    );
  } else if (shape.type === "line") {
    for (let i = 0; i + 1 < shape.points.length; i += 2) {
      const pt = transformLocalPoint({ x: shape.points[i], y: shape.points[i + 1] }, shape.x, shape.y, rot, ox, oy);
      const isEnd = i === 0 || i + 2 >= shape.points.length;
      vertices.push({ x: pt.x, y: pt.y, kind: isEnd ? "endpoint" : "vertex", shapeId: shape.id });
    }
    for (let i = 0; i + 3 < shape.points.length; i += 2) {
      const a = transformLocalPoint({ x: shape.points[i], y: shape.points[i + 1] }, shape.x, shape.y, rot, ox, oy);
      const b = transformLocalPoint({ x: shape.points[i + 2], y: shape.points[i + 3] }, shape.x, shape.y, rot, ox, oy);
      const seg = makeSegment(a.x, a.y, b.x, b.y, shape.id);
      if (seg) segments.push(seg);
    }
  } else if (shape.type === "connector") {
    const s = transformLocalPoint(connectorStart(shape), shape.x, shape.y, rot, ox, oy);
    const e = transformLocalPoint(connectorEnd(shape), shape.x, shape.y, rot, ox, oy);
    vertices.push(
      { x: s.x, y: s.y, kind: "endpoint", shapeId: shape.id },
      { x: e.x, y: e.y, kind: "endpoint", shapeId: shape.id },
    );
    if (shape.kind === "straight") {
      const seg = makeSegment(s.x, s.y, e.x, e.y, shape.id);
      if (seg) segments.push(seg);
    }
  } else if (shape.type === "path") {
    const poly = extractPolygonVertices(shape);
    if (poly) {
      const worldVerts = localToWorldVertices(shape, poly.vertices);
      for (const v of worldVerts) {
        vertices.push({ x: v.x, y: v.y, kind: "vertex", shapeId: shape.id });
      }
      const edgeCount = poly.closed ? worldVerts.length : worldVerts.length - 1;
      for (let i = 0; i < edgeCount; i++) {
        const a = worldVerts[i];
        const b = worldVerts[(i + 1) % worldVerts.length];
        const seg = makeSegment(a.x, a.y, b.x, b.y, shape.id);
        if (seg) segments.push(seg);
      }
    } else {
      vertices.push(
        { x: bounds.minX, y: bounds.minY, kind: "vertex", shapeId: shape.id },
        { x: bounds.maxX, y: bounds.minY, kind: "vertex", shapeId: shape.id },
        { x: bounds.maxX, y: bounds.maxY, kind: "vertex", shapeId: shape.id },
        { x: bounds.minX, y: bounds.maxY, kind: "vertex", shapeId: shape.id },
      );
    }
  } else if (shape.type === "table") {
    const colEdges = tableColumnEdges(shape.columnWidths);
    const rowEdges = tableRowEdges(shape.rowHeights);
    // Keep manipulative anchor extraction bounded for huge tables
    const maxPts = 64;
    let added = 0;
    for (const ry of rowEdges) {
      for (const cx of colEdges) {
        if (added >= maxPts) break;
        const pt = transformLocalPoint({ x: cx, y: ry }, shape.x, shape.y, rot, ox, oy);
        vertices.push({ x: pt.x, y: pt.y, kind: "manipulative", shapeId: shape.id });
        added += 1;
      }
    }
    const w = colEdges[colEdges.length - 1] ?? 0;
    const h = rowEdges[rowEdges.length - 1] ?? 0;
    const c0 = transformLocalPoint({ x: 0, y: 0 }, shape.x, shape.y, rot, ox, oy);
    const c1 = transformLocalPoint({ x: w, y: 0 }, shape.x, shape.y, rot, ox, oy);
    const c2 = transformLocalPoint({ x: w, y: h }, shape.x, shape.y, rot, ox, oy);
    const c3 = transformLocalPoint({ x: 0, y: h }, shape.x, shape.y, rot, ox, oy);
    for (const [a, b] of [[c0, c1], [c1, c2], [c2, c3], [c3, c0]]) {
      const seg = makeSegment(a.x, a.y, b.x, b.y, shape.id);
      if (seg) segments.push(seg);
    }
  } else if (shape.type === "interactiveWidget") {
    vertices.push(
      { x: bounds.minX, y: bounds.minY, kind: "manipulative", shapeId: shape.id },
      { x: bounds.maxX, y: bounds.minY, kind: "manipulative", shapeId: shape.id },
      { x: bounds.maxX, y: bounds.maxY, kind: "manipulative", shapeId: shape.id },
      { x: bounds.minX, y: bounds.maxY, kind: "manipulative", shapeId: shape.id },
    );
    if (shape.widget.kind === "protractor_2d") {
      const props = (shape.widget.props ?? {}) as Record<string, unknown>;
      const tool = (props.protractor ?? {}) as Record<string, unknown>;
      const ix = typeof tool.initialX === "number" ? tool.initialX : shape.width * 0.5;
      const iy = typeof tool.initialY === "number" ? tool.initialY : shape.height * 0.72;
      const r = typeof tool.radius === "number" ? tool.radius : Math.min(shape.width, shape.height) * 0.36;
      const anchor = transformLocalPoint({ x: ix, y: iy }, shape.x, shape.y, rot, ox, oy);
      vertices.push({ x: anchor.x, y: anchor.y, kind: "manipulative", shapeId: shape.id });
      centers.push({ x: anchor.x, y: anchor.y, shapeId: shape.id });
      circles.push({ cx: anchor.x, cy: anchor.y, r, shapeId: shape.id });
    }
  } else {
    vertices.push(
      { x: bounds.minX, y: bounds.minY, kind: "vertex", shapeId: shape.id },
      { x: bounds.maxX, y: bounds.minY, kind: "vertex", shapeId: shape.id },
      { x: bounds.maxX, y: bounds.maxY, kind: "vertex", shapeId: shape.id },
      { x: bounds.minX, y: bounds.maxY, kind: "vertex", shapeId: shape.id },
    );
  }

  return { id: shape.id, bounds, vertices, segments, circles, centers };
}

function segmentSegmentIntersection(a: SnapSegment, b: SnapSegment): CanvasPoint | null {
  const rX = a.x2 - a.x1;
  const rY = a.y2 - a.y1;
  const sX = b.x2 - b.x1;
  const sY = b.y2 - b.y1;
  const denom = rX * sY - rY * sX;
  if (Math.abs(denom) < 1e-6) return null; // parallel or collinear
  const qpx = b.x1 - a.x1;
  const qpy = b.y1 - a.y1;
  const t = (qpx * sY - qpy * sX) / denom;
  const u = (qpx * rY - qpy * rX) / denom;
  if (t < -1e-4 || t > 1 + 1e-4 || u < -1e-4 || u > 1 + 1e-4) return null;
  return { x: a.x1 + t * rX, y: a.y1 + t * rY };
}

function segmentCircleIntersections(seg: SnapSegment, circle: SnapCircle): CanvasPoint[] {
  const dx = seg.x2 - seg.x1;
  const dy = seg.y2 - seg.y1;
  const fx = seg.x1 - circle.cx;
  const fy = seg.y1 - circle.cy;
  const a = dx * dx + dy * dy;
  if (a < 1e-6) return [];
  const b = 2 * (fx * dx + fy * dy);
  const c = fx * fx + fy * fy - circle.r * circle.r;
  const disc = b * b - 4 * a * c;
  if (disc < 0) return [];
  const sqrtDisc = Math.sqrt(disc);
  const pts: CanvasPoint[] = [];
  for (const sign of [-1, 1]) {
    const t = (-b + sign * sqrtDisc) / (2 * a);
    if (t >= -1e-4 && t <= 1 + 1e-4) {
      pts.push({ x: seg.x1 + t * dx, y: seg.y1 + t * dy });
    }
    if (disc < 1e-6) break;
  }
  return pts;
}

export class SpatialSnapIndex {
  private readonly cellSize: number;
  private readonly items: ShapeGeometrySnapData[] = [];
  private readonly grid = new Map<string, ShapeGeometrySnapData[]>();
  private readonly intersectionCache = new Map<string, CanvasPoint[]>();

  constructor(shapes: readonly EditorShape[], cellSize = DEFAULT_CELL_SIZE) {
    this.cellSize = cellSize;
    for (const shape of shapes) {
      if (shape.visible === false) continue;
      const data = extractShapeSnapData(shape);
      this.items.push(data);
      const minCellX = Math.floor(data.bounds.minX / cellSize);
      const maxCellX = Math.floor(data.bounds.maxX / cellSize);
      const minCellY = Math.floor(data.bounds.minY / cellSize);
      const maxCellY = Math.floor(data.bounds.maxY / cellSize);
      for (let cx = minCellX; cx <= maxCellX; cx++) {
        for (let cy = minCellY; cy <= maxCellY; cy++) {
          const key = `${cx}:${cy}`;
          let bucket = this.grid.get(key);
          if (!bucket) {
            bucket = [];
            this.grid.set(key, bucket);
          }
          bucket.push(data);
        }
      }
    }
  }

  get size(): number {
    return this.items.length;
  }

  queryNearbyShapes(rect: CanvasRect, margin: number, excludeIds: ReadonlySet<string>): ShapeGeometrySnapData[] {
    const minCellX = Math.floor((rect.x - margin) / this.cellSize);
    const maxCellX = Math.floor((rect.x + rect.width + margin) / this.cellSize);
    const minCellY = Math.floor((rect.y - margin) / this.cellSize);
    const maxCellY = Math.floor((rect.y + rect.height + margin) / this.cellSize);

    const seen = new Set<string>();
    const results: ShapeGeometrySnapData[] = [];
    for (let cx = minCellX; cx <= maxCellX; cx++) {
      for (let cy = minCellY; cy <= maxCellY; cy++) {
        const bucket = this.grid.get(`${cx}:${cy}`);
        if (!bucket) continue;
        for (const item of bucket) {
          if (excludeIds.has(item.id) || seen.has(item.id)) continue;
          seen.add(item.id);
          results.push(item);
        }
      }
    }
    return results;
  }

  queryLocalIntersections(point: CanvasPoint, radius: number, excludeIds: ReadonlySet<string>): CanvasPoint[] {
    const cellX = Math.floor(point.x / this.cellSize);
    const cellY = Math.floor(point.y / this.cellSize);
    const excludeSig = excludeIds.size <= 3 ? Array.from(excludeIds).sort().join(",") : String(excludeIds.size);
    const cacheKey = `${cellX}:${cellY}:${Math.ceil(radius)}:${excludeSig}`;
    const cached = this.intersectionCache.get(cacheKey);
    if (cached) return cached;

    const nearby = this.queryNearbyShapes(
      { x: point.x - radius, y: point.y - radius, width: radius * 2, height: radius * 2 },
      this.cellSize,
      excludeIds,
    );

    const segments: SnapSegment[] = [];
    const circles: SnapCircle[] = [];
    for (const item of nearby) {
      for (const s of item.segments) {
        if (segments.length >= 36) break;
        segments.push(s);
      }
      for (const c of item.circles) {
        if (circles.length >= 16) break;
        circles.push(c);
      }
    }

    const hits: CanvasPoint[] = [];
    for (let i = 0; i < segments.length; i++) {
      for (let j = i + 1; j < segments.length; j++) {
        if (segments[i].shapeId === segments[j].shapeId) continue;
        const pt = segmentSegmentIntersection(segments[i], segments[j]);
        if (pt) hits.push(pt);
      }
      for (const circle of circles) {
        if (segments[i].shapeId === circle.shapeId) continue;
        hits.push(...segmentCircleIntersections(segments[i], circle));
      }
    }

    if (this.intersectionCache.size > 128) this.intersectionCache.clear();
    this.intersectionCache.set(cacheKey, hits);
    return hits;
  }
}
