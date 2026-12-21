import type { Geometry2DSymmetryAxis } from "../types";

export interface Point2D {
  x: number;
  y: number;
}

export interface TriangleClassification {
  byAngle: "예각삼각형" | "직각삼각형" | "둔각삼각형";
  bySide: "정삼각형" | "이등변삼각형" | "일반삼각형";
}

export function distance2D(a: Point2D, b: Point2D): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/**
 * Computes interior angle (in degrees, 0..180) at `vertex` formed by rays vertex->a and vertex->b.
 */
export function angleDegreesAtVertex(a: Point2D, vertex: Point2D, b: Point2D): number {
  const ux = a.x - vertex.x;
  const uy = a.y - vertex.y;
  const vx = b.x - vertex.x;
  const vy = b.y - vertex.y;
  const mag = Math.hypot(ux, uy) * Math.hypot(vx, vy);
  if (mag < 1e-6) return 0;
  const cosTheta = Math.max(-1, Math.min(1, (ux * vx + uy * vy) / mag));
  return (Math.acos(cosTheta) * 180) / Math.PI;
}

export function triangleAngles(a: Point2D, b: Point2D, c: Point2D): [number, number, number] {
  return [
    angleDegreesAtVertex(b, a, c),
    angleDegreesAtVertex(a, b, c),
    angleDegreesAtVertex(a, c, b),
  ];
}

export function classifyTriangle(
  a: Point2D,
  b: Point2D,
  c: Point2D,
  angleTolDeg = 1.5,
  sideRelTol = 0.03,
): TriangleClassification {
  const [angA, angB, angC] = triangleAngles(a, b, c);
  const maxAng = Math.max(angA, angB, angC);
  const byAngle: TriangleClassification["byAngle"] =
    Math.abs(maxAng - 90) <= angleTolDeg
      ? "직각삼각형"
      : maxAng > 90 + angleTolDeg
        ? "둔각삼각형"
        : "예각삼각형";

  const s1 = distance2D(a, b);
  const s2 = distance2D(b, c);
  const s3 = distance2D(c, a);
  const maxSide = Math.max(s1, s2, s3, 1);
  const eq = (x: number, y: number) => Math.abs(x - y) / maxSide <= sideRelTol;

  const bySide: TriangleClassification["bySide"] =
    eq(s1, s2) && eq(s2, s3)
      ? "정삼각형"
      : eq(s1, s2) || eq(s2, s3) || eq(s3, s1)
        ? "이등변삼각형"
        : "일반삼각형";

  return { byAngle, bySide };
}

export function reflectPoint(
  p: Point2D,
  axis: Geometry2DSymmetryAxis,
  center: Point2D,
): Point2D {
  if (axis === "vertical") {
    return { x: 2 * center.x - p.x, y: p.y };
  }
  if (axis === "horizontal") {
    return { x: p.x, y: 2 * center.y - p.y };
  }
  return { x: 2 * center.x - p.x, y: 2 * center.y - p.y };
}
