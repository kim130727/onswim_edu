import { clamp, round2, type CanvasPoint, type CanvasRect } from "./shapeBoundsUtil";
import type { ShapeGeometrySnapData, SpatialSnapIndex } from "./spatialIndex";

export interface SmartSnapConfig {
  enabled: boolean;
  gridSnap: boolean;
  shapeSnap: boolean;
  mathSnap: boolean;
  gridSize: number;
  screenTolerancePx: number;
  angleStepDeg: number;
}

export const DEFAULT_SMART_SNAP_CONFIG: SmartSnapConfig = {
  enabled: true,
  gridSnap: true,
  shapeSnap: true,
  mathSnap: true,
  gridSize: 16,
  screenTolerancePx: 7,
  angleStepDeg: 15,
};

export interface SnapGuide {
  kind: "align-x" | "align-y" | "extension" | "parallel" | "perpendicular" | "angle" | "equal-gap";
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  label?: string;
  color?: string;
}

export type SnapMarkerKind =
  | "vertex"
  | "endpoint"
  | "midpoint"
  | "intersection"
  | "center"
  | "circumference"
  | "grid"
  | "manipulative";

export interface SnapMarker {
  kind: SnapMarkerKind;
  x: number;
  y: number;
  label?: string;
}

export interface PointSnapResult {
  x: number;
  y: number;
  snapped: boolean;
  kind?: SnapMarkerKind | "parallel" | "perpendicular" | "angle" | "hv";
  guides: SnapGuide[];
  markers: SnapMarker[];
  badge?: string;
}

export interface TranslationSnapResult {
  dx: number;
  dy: number;
  snappedX: boolean;
  snappedY: boolean;
  guides: SnapGuide[];
  markers: SnapMarker[];
}

export function computeWorldTolerance(scale: number, screenTolerancePx = 7): number {
  return clamp(screenTolerancePx / Math.max(0.25, scale), 2, 24);
}

function normalizeAngleRad(rad: number): number {
  let a = rad % Math.PI;
  if (a < 0) a += Math.PI;
  return a;
}

function angularDiffRad(a: number, b: number): number {
  const diff = Math.abs(normalizeAngleRad(a) - normalizeAngleRad(b));
  return Math.min(diff, Math.PI - diff);
}

export function snapRotationAngle(
  rawDeg: number,
  forceStep: boolean,
  stepDeg = 15,
  toleranceDeg = 3.5,
): { rotation: number; snapped: boolean } {
  const nearest = Math.round(rawDeg / stepDeg) * stepDeg;
  if (forceStep || Math.abs(rawDeg - nearest) <= toleranceDeg) {
    return { rotation: round2(nearest), snapped: true };
  }
  return { rotation: round2(rawDeg), snapped: false };
}

export interface SnapPointOptions {
  anchorPoint?: CanvasPoint;
  forceAngleStep?: boolean;
  bypass?: boolean;
}

export function snapPoint(
  point: CanvasPoint,
  index: SpatialSnapIndex | null,
  config: SmartSnapConfig,
  scale: number,
  excludeIds: ReadonlySet<string>,
  options: SnapPointOptions = {},
): PointSnapResult {
  if (!config.enabled || options.bypass) {
    return { x: round2(point.x), y: round2(point.y), snapped: false, guides: [], markers: [] };
  }

  const tol = computeWorldTolerance(scale, config.screenTolerancePx);
  const searchMargin = options.anchorPoint ? Math.max(tol * 4, 128) : Math.max(tol * 3, 48);
  const qMinX = options.anchorPoint ? Math.min(point.x, options.anchorPoint.x) - tol : point.x - tol;
  const qMinY = options.anchorPoint ? Math.min(point.y, options.anchorPoint.y) - tol : point.y - tol;
  const qMaxX = options.anchorPoint ? Math.max(point.x, options.anchorPoint.x) + tol : point.x + tol;
  const qMaxY = options.anchorPoint ? Math.max(point.y, options.anchorPoint.y) + tol : point.y + tol;
  const nearby: ShapeGeometrySnapData[] =
    index && (config.shapeSnap || config.mathSnap)
      ? index.queryNearbyShapes(
          { x: qMinX, y: qMinY, width: Math.max(1, qMaxX - qMinX), height: Math.max(1, qMaxY - qMinY) },
          searchMargin,
          excludeIds,
        )
      : [];

  // 1. Prioritize exact geometric anchor points (intersection > vertex/endpoint/manipulative > center > midpoint > circumference)
  let bestPoint: { x: number; y: number; dist: number; priority: number; kind: SnapMarkerKind; label: string } | null = null;

  const considerCandidate = (cx: number, cy: number, priority: number, kind: SnapMarkerKind, label: string, radius = tol) => {
    const dist = Math.hypot(cx - point.x, cy - point.y);
    if (dist > radius) return;
    if (
      !bestPoint ||
      priority < bestPoint.priority ||
      (priority === bestPoint.priority && dist < bestPoint.dist)
    ) {
      bestPoint = { x: cx, y: cy, dist, priority, kind, label };
    }
  };

  if (config.mathSnap && index) {
    const intersections = index.queryLocalIntersections(point, tol * 2.5, excludeIds);
    for (const pt of intersections) {
      considerCandidate(pt.x, pt.y, 1, "intersection", "교점", tol * 1.15);
    }
  }

  if (config.shapeSnap || config.mathSnap) {
    for (const shape of nearby) {
      for (const v of shape.vertices) {
        const label = v.kind === "endpoint" ? "끝점" : v.kind === "manipulative" ? "기준점" : "꼭짓점";
        considerCandidate(v.x, v.y, 2, v.kind, label);
      }
      if (config.mathSnap) {
        for (const c of shape.centers) {
          considerCandidate(c.x, c.y, 3, "center", "중심");
        }
        for (const seg of shape.segments) {
          considerCandidate(seg.mx, seg.my, 4, "midpoint", "중점");
        }
        for (const circ of shape.circles) {
          const dx = point.x - circ.cx;
          const dy = point.y - circ.cy;
          const distToCenter = Math.hypot(dx, dy);
          if (distToCenter > 1e-4 && Math.abs(distToCenter - circ.r) <= tol) {
            const px = circ.cx + (dx / distToCenter) * circ.r;
            const py = circ.cy + (dy / distToCenter) * circ.r;
            considerCandidate(px, py, 5, "circumference", "원주");
          }
        }
      }
    }
  }

  if (bestPoint) {
    const chosen = bestPoint as { x: number; y: number; kind: SnapMarkerKind; label: string };
    return {
      x: round2(chosen.x),
      y: round2(chosen.y),
      snapped: true,
      kind: chosen.kind,
      guides: [],
      markers: [{ kind: chosen.kind, x: round2(chosen.x), y: round2(chosen.y), label: chosen.label }],
      badge: chosen.label,
    };
  }

  const guides: SnapGuide[] = [];
  const markers: SnapMarker[] = [];

  // 2. Ray / vector constraints when dragging from an anchorPoint (parallel, perpendicular, H/V, angle)
  if (options.anchorPoint && config.mathSnap) {
    const ax = options.anchorPoint.x;
    const ay = options.anchorPoint.y;
    const dx = point.x - ax;
    const dy = point.y - ay;
    const len = Math.hypot(dx, dy);

    if (len >= 6) {
      const rawAngle = Math.atan2(dy, dx);
      const angTolRad = (3.5 * Math.PI) / 180;

      // 2a. Horizontal / Vertical lock
      if (Math.abs(dy) <= tol * 0.9) {
        const sx = config.gridSnap ? Math.round(point.x / config.gridSize) * config.gridSize : point.x;
        guides.push({ kind: "align-y", x1: Math.min(ax, sx) - 24, y1: ay, x2: Math.max(ax, sx) + 24, y2: ay, label: "수평 0°" });
        return { x: round2(sx), y: round2(ay), snapped: true, kind: "hv", guides, markers, badge: "수평" };
      }
      if (Math.abs(dx) <= tol * 0.9) {
        const sy = config.gridSnap ? Math.round(point.y / config.gridSize) * config.gridSize : point.y;
        guides.push({ kind: "align-x", x1: ax, y1: Math.min(ay, sy) - 24, x2: ax, y2: Math.max(ay, sy) + 24, label: "수직 90°" });
        return { x: round2(ax), y: round2(sy), snapped: true, kind: "hv", guides, markers, badge: "수직" };
      }

      // 2b. Parallel & Perpendicular to nearby segments
      let bestRelation: { type: "parallel" | "perpendicular"; targetAngle: number; diff: number; refSeg: typeof nearby[number]["segments"][number] } | null = null;
      for (const shape of nearby) {
        for (const seg of shape.segments) {
          const pDiff = angularDiffRad(rawAngle, seg.angleRad);
          if (pDiff <= angTolRad && (!bestRelation || pDiff < bestRelation.diff)) {
            bestRelation = { type: "parallel", targetAngle: seg.angleRad, diff: pDiff, refSeg: seg };
          }
          const perpAngle = seg.angleRad + Math.PI / 2;
          const perpDiff = angularDiffRad(rawAngle, perpAngle);
          if (perpDiff <= angTolRad && (!bestRelation || perpDiff < bestRelation.diff)) {
            bestRelation = { type: "perpendicular", targetAngle: perpAngle, diff: perpDiff, refSeg: seg };
          }
        }
      }

      if (bestRelation && !options.forceAngleStep) {
        // Choose direction along targetAngle closest to rawAngle
        const dirAngle =
          Math.cos(rawAngle - bestRelation.targetAngle) >= 0
            ? bestRelation.targetAngle
            : bestRelation.targetAngle + Math.PI;
        const nx = ax + Math.cos(dirAngle) * len;
        const ny = ay + Math.sin(dirAngle) * len;
        const badge = bestRelation.type === "parallel" ? "∥ 평행" : "⊥ 수직";
        guides.push(
          { kind: bestRelation.type, x1: ax, y1: ay, x2: nx, y2: ny, label: badge },
          { kind: bestRelation.type, x1: bestRelation.refSeg.x1, y1: bestRelation.refSeg.y1, x2: bestRelation.refSeg.x2, y2: bestRelation.refSeg.y2 },
        );
        return {
          x: round2(nx),
          y: round2(ny),
          snapped: true,
          kind: bestRelation.type,
          guides,
          markers,
          badge,
        };
      }

      // 2c. Angle increment snap (15 deg or Shift forced)
      const deg = (rawAngle * 180) / Math.PI;
      const stepDeg = config.angleStepDeg || 15;
      const snappedAngle = snapRotationAngle(deg, Boolean(options.forceAngleStep), stepDeg, 3.2);
      if (snappedAngle.snapped) {
        const rad = (snappedAngle.rotation * Math.PI) / 180;
        const nx = ax + Math.cos(rad) * len;
        const ny = ay + Math.sin(rad) * len;
        const normalizedDeg = ((Math.round(snappedAngle.rotation) % 360) + 360) % 360;
        const label = `${normalizedDeg}°`;
        guides.push({ kind: "angle", x1: ax, y1: ay, x2: nx, y2: ny, label });
        return { x: round2(nx), y: round2(ny), snapped: true, kind: "angle", guides, markers, badge: label };
      }
    }
  }

  // 3. Axis alignment to nearby shape edges/centers or H/V coordinates
  let nx = point.x;
  let ny = point.y;
  let snappedX = false;
  let snappedY = false;
  let bestDx = tol;
  let bestDy = tol;
  let alignXRef: { x: number; y1: number; y2: number } | null = null;
  let alignYRef: { y: number; x1: number; x2: number } | null = null;

  if (config.shapeSnap) {
    for (const shape of nearby) {
      const xs = [shape.bounds.minX, shape.bounds.midX, shape.bounds.maxX];
      for (const tx of xs) {
        const d = Math.abs(tx - point.x);
        if (d < bestDx) {
          bestDx = d;
          nx = tx;
          snappedX = true;
          alignXRef = { x: tx, y1: Math.min(shape.bounds.minY, point.y), y2: Math.max(shape.bounds.maxY, point.y) };
        }
      }
      const ys = [shape.bounds.minY, shape.bounds.midY, shape.bounds.maxY];
      for (const ty of ys) {
        const d = Math.abs(ty - point.y);
        if (d < bestDy) {
          bestDy = d;
          ny = ty;
          snappedY = true;
          alignYRef = { y: ty, x1: Math.min(shape.bounds.minX, point.x), x2: Math.max(shape.bounds.maxX, point.x) };
        }
      }
    }
  }

  if (alignXRef) {
    guides.push({ kind: "align-x", x1: alignXRef.x, y1: alignXRef.y1 - 12, x2: alignXRef.x, y2: alignXRef.y2 + 12 });
  }
  if (alignYRef) {
    guides.push({ kind: "align-y", x1: alignYRef.x1 - 12, y1: alignYRef.y, x2: alignYRef.x2 + 12, y2: alignYRef.y });
  }

  // 4. Grid snap fallback on unsnapped axes
  if (config.gridSnap && config.gridSize > 1) {
    const gx = Math.round(point.x / config.gridSize) * config.gridSize;
    const gy = Math.round(point.y / config.gridSize) * config.gridSize;
    const gridTol = Math.min(tol, config.gridSize * 0.42);
    if (!snappedX && Math.abs(gx - point.x) <= gridTol) {
      nx = gx;
      snappedX = true;
    }
    if (!snappedY && Math.abs(gy - point.y) <= gridTol) {
      ny = gy;
      snappedY = true;
    }
    if (snappedX && snappedY && !alignXRef && !alignYRef) {
      markers.push({ kind: "grid", x: nx, y: ny });
    }
  }

  return {
    x: round2(nx),
    y: round2(ny),
    snapped: snappedX || snappedY,
    kind: alignXRef || alignYRef ? "hv" : snappedX || snappedY ? "grid" : undefined,
    guides,
    markers,
  };
}

export function snapShapeTranslation(
  movingBounds: CanvasRect,
  rawDx: number,
  rawDy: number,
  index: SpatialSnapIndex | null,
  config: SmartSnapConfig,
  scale: number,
  excludeIds: ReadonlySet<string>,
  bypass = false,
): TranslationSnapResult {
  if (!config.enabled || bypass) {
    return { dx: rawDx, dy: rawDy, snappedX: false, snappedY: false, guides: [], markers: [] };
  }

  const tol = computeWorldTolerance(scale, config.screenTolerancePx);
  const candidateRect: CanvasRect = {
    x: movingBounds.x + rawDx,
    y: movingBounds.y + rawDy,
    width: movingBounds.width,
    height: movingBounds.height,
  };

  const movMinX = candidateRect.x;
  const movMidX = candidateRect.x + candidateRect.width / 2;
  const movMaxX = candidateRect.x + candidateRect.width;
  const movMinY = candidateRect.y;
  const movMidY = candidateRect.y + candidateRect.height / 2;
  const movMaxY = candidateRect.y + candidateRect.height;

  const nearby =
    index && (config.shapeSnap || config.mathSnap)
      ? index.queryNearbyShapes(candidateRect, Math.max(120, tol * 4), excludeIds)
      : [];

  let bestShiftX = 0;
  let bestDistX = tol;
  let snapGuideX: SnapGuide | null = null;
  let bestShiftY = 0;
  let bestDistY = tol;
  let snapGuideY: SnapGuide | null = null;
  const markers: SnapMarker[] = [];

  if (config.shapeSnap) {
    const movXs = [movMinX, movMidX, movMaxX];
    const movYs = [movMinY, movMidY, movMaxY];

    for (const target of nearby) {
      const tgtXs = [target.bounds.minX, target.bounds.midX, target.bounds.maxX];
      for (const mx of movXs) {
        for (const tx of tgtXs) {
          const dist = Math.abs(tx - mx);
          if (dist < bestDistX) {
            bestDistX = dist;
            bestShiftX = tx - mx;
            snapGuideX = {
              kind: "align-x",
              x1: tx,
              y1: Math.min(movMinY, target.bounds.minY) - 10,
              x2: tx,
              y2: Math.max(movMaxY, target.bounds.maxY) + 10,
            };
          }
        }
      }

      const tgtYs = [target.bounds.minY, target.bounds.midY, target.bounds.maxY];
      for (const my of movYs) {
        for (const ty of tgtYs) {
          const dist = Math.abs(ty - my);
          if (dist < bestDistY) {
            bestDistY = dist;
            bestShiftY = ty - my;
            snapGuideY = {
              kind: "align-y",
              x1: Math.min(movMinX, target.bounds.minX) - 10,
              y1: ty,
              x2: Math.max(movMaxX, target.bounds.maxX) + 10,
              y2: ty,
            };
          }
        }
      }
    }
  }

  // Center-point to center-point / vertex snap for exact math placement
  if (config.mathSnap && !snapGuideX && !snapGuideY) {
    for (const target of nearby) {
      for (const c of target.centers) {
        const dxC = c.x - movMidX;
        const dyC = c.y - movMidY;
        if (Math.hypot(dxC, dyC) <= tol) {
          bestShiftX = dxC;
          bestShiftY = dyC;
          bestDistX = Math.abs(dxC);
          bestDistY = Math.abs(dyC);
          markers.push({ kind: "center", x: c.x, y: c.y, label: "중심 일치" });
        }
      }
    }
  }

  let snappedX = snapGuideX !== null || markers.length > 0;
  let snappedY = snapGuideY !== null || markers.length > 0;

  // Grid snap fallback on remaining free axis
  if (config.gridSnap && config.gridSize > 1) {
    const gridTol = Math.min(tol, config.gridSize * 0.4);
    if (!snappedX) {
      const gx = Math.round(movMinX / config.gridSize) * config.gridSize;
      const diff = gx - movMinX;
      if (Math.abs(diff) <= gridTol) {
        bestShiftX = diff;
        snappedX = true;
      }
    }
    if (!snappedY) {
      const gy = Math.round(movMinY / config.gridSize) * config.gridSize;
      const diff = gy - movMinY;
      if (Math.abs(diff) <= gridTol) {
        bestShiftY = diff;
        snappedY = true;
      }
    }
  }

  const guides: SnapGuide[] = [];
  if (snapGuideX) guides.push(snapGuideX);
  if (snapGuideY) guides.push(snapGuideY);

  return {
    dx: round2(rawDx + (snappedX ? bestShiftX : 0)),
    dy: round2(rawDy + (snappedY ? bestShiftY : 0)),
    snappedX,
    snappedY,
    guides,
    markers,
  };
}
