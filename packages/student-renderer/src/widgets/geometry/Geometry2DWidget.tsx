import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ONS_MATH_TOKENS } from "../../mathTokens";
import { movePoint } from "../interactionContracts";
import {
  normalizeGeometry2DProps,
  type Geometry2DPointSpec,
  type InteractiveWidgetComponentProps,
  type WidgetInteractionState,
} from "../types";
import {
  angleDegreesAtVertex,
  classifyTriangle,
  distance2D,
  reflectPoint,
  triangleAngles,
} from "./geometryMath";

const PX_PER_UNIT = 20;

function snapValue(v: number, step: number, min: number, max: number): number {
  const clamped = Math.max(min, Math.min(max, v));
  if (step <= 0) return Number(clamped.toFixed(1));
  const snapped = Math.round(clamped / step) * step;
  return Math.max(min, Math.min(max, snapped));
}

function buildStatePayload(
  preset: ReturnType<typeof normalizeGeometry2DProps>["preset"],
  points: Geometry2DPointSpec[],
): WidgetInteractionState {
  if (preset === "triangle" && points.length >= 3) {
    const [a, b, c] = points;
    const angles = triangleAngles(a, b, c).map((v) => Number(v.toFixed(1)));
    const classification = classifyTriangle(a, b, c);
    return {
      kind: "geometry_2d",
      version: 1,
      payload: {
        preset,
        points: points.map((p) => ({ id: p.id, x: p.x, y: p.y })),
        angles,
        byAngle: classification.byAngle,
        bySide: classification.bySide,
      },
    };
  }
  if (preset === "angle" && points.length >= 3) {
    const [a, o, b] = points;
    const angleDeg = Number(angleDegreesAtVertex(a, o, b).toFixed(1));
    return {
      kind: "geometry_2d",
      version: 1,
      payload: {
        preset,
        points: points.map((p) => ({ id: p.id, x: p.x, y: p.y })),
        angleDeg,
      },
    };
  }
  if (preset === "circle" && points.length >= 2) {
    const [o, p] = points;
    const radiusPx = distance2D(o, p);
    const radius = Number((radiusPx / PX_PER_UNIT).toFixed(2));
    return {
      kind: "geometry_2d",
      version: 1,
      payload: {
        preset,
        points: points.map((pt) => ({ id: pt.id, x: pt.x, y: pt.y })),
        radiusPx: Number(radiusPx.toFixed(1)),
        radius,
      },
    };
  }
  return {
    kind: "geometry_2d",
    version: 1,
    payload: {
      preset,
      points: points.map((pt) => ({ id: pt.id, x: pt.x, y: pt.y })),
    },
  };
}

function angleArcPath(
  a: { x: number; y: number },
  vertex: { x: number; y: number },
  b: { x: number; y: number },
  radius: number,
): { d: string; labelX: number; labelY: number } {
  const angA = Math.atan2(a.y - vertex.y, a.x - vertex.x);
  const angB = Math.atan2(b.y - vertex.y, b.x - vertex.x);
  let diff = angB - angA;
  while (diff <= -Math.PI) diff += 2 * Math.PI;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  const sweep = diff >= 0 ? 1 : 0;
  const x1 = vertex.x + radius * Math.cos(angA);
  const y1 = vertex.y + radius * Math.sin(angA);
  const x2 = vertex.x + radius * Math.cos(angB);
  const y2 = vertex.y + radius * Math.sin(angB);
  const mid = angA + diff / 2;
  const labelR = radius + 18;
  return {
    d: `M ${vertex.x} ${vertex.y} L ${x1.toFixed(1)} ${y1.toFixed(1)} A ${radius} ${radius} 0 0 ${sweep} ${x2.toFixed(1)} ${y2.toFixed(1)} Z`,
    labelX: vertex.x + labelR * Math.cos(mid),
    labelY: vertex.y + labelR * Math.sin(mid),
  };
}

export const Geometry2DWidget: React.FC<InteractiveWidgetComponentProps> = ({
  width,
  height,
  rawProps,
  interactive = true,
  onStateChange,
}) => {
  const spec = useMemo(
    () => normalizeGeometry2DProps(rawProps, width, height),
    [rawProps, width, height],
  );
  const [points, setPoints] = useState<Geometry2DPointSpec[]>(() => spec.points);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  const propsSig = useMemo(
    () => JSON.stringify({ preset: spec.preset, points: spec.points, axis: spec.symmetryAxis }),
    [spec.preset, spec.points, spec.symmetryAxis],
  );
  const lastSigRef = useRef(propsSig);
  if (lastSigRef.current !== propsSig) {
    lastSigRef.current = propsSig;
    setPoints(spec.points);
  }

  useEffect(() => {
    if (!onStateChange) return;
    onStateChange(buildStatePayload(spec.preset, points));
  }, [onStateChange, spec.preset, points]);

  const tokens = ONS_MATH_TOKENS.light;
  const center = useMemo(() => ({ x: width / 2, y: height / 2 }), [width, height]);
  const pad = 16;

  const clientToSvg = useCallback(
    (clientX: number, clientY: number) => {
      const svg = svgRef.current;
      if (!svg) return null;
      const rect = svg.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      const rawX = ((clientX - rect.left) / rect.width) * width;
      const rawY = ((clientY - rect.top) / rect.height) * height;
      const step = spec.snapStep ?? 0;
      return {
        x: snapValue(rawX, step, pad, width - pad),
        y: snapValue(rawY, step, pad, height - pad),
      };
    },
    [width, height, spec.snapStep],
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<SVGSVGElement>) => {
      if (!interactive || !draggingId) return;
      const pt = clientToSvg(e.clientX, e.clientY);
      if (!pt) return;
      setPoints(prev => movePoint(spec.preset, prev, draggingId, pt));
    },
    [interactive, draggingId, clientToSvg, spec.preset],
  );

  const handlePointerUp = useCallback(() => {
    setDraggingId(null);
  }, []);

  const handleReset = useCallback(() => {
    setPoints(spec.points);
  }, [spec.points]);

  const badgeText = useMemo(() => {
    if (spec.preset === "triangle" && points.length >= 3 && spec.showClassification) {
      const cls = classifyTriangle(points[0], points[1], points[2]);
      return `${cls.byAngle} · ${cls.bySide}`;
    }
    if (spec.preset === "angle" && points.length >= 3) {
      const deg = angleDegreesAtVertex(points[0], points[1], points[2]);
      return `∠${points[0].label ?? "A"}${points[1].label ?? "O"}${points[2].label ?? "B"} = ${deg.toFixed(1)}°`;
    }
    if (spec.preset === "circle" && points.length >= 2) {
      const r = distance2D(points[0], points[1]) / PX_PER_UNIT;
      return `반지름 r = ${r.toFixed(1)}`;
    }
    if (spec.preset === "reflection") {
      return spec.symmetryAxis === "point"
        ? "점대칭 도형"
        : spec.symmetryAxis === "horizontal"
          ? "가로 선대칭 도형"
          : "세로 선대칭 도형";
    }
    return null;
  }, [spec.preset, spec.showClassification, spec.symmetryAxis, points]);

  return (
    <div
      data-testid="geometry-2d-widget"
      data-geometry-preset={spec.preset}
      style={{
        position: "relative",
        width: "100%",
        height: "100%",
        background: tokens.surface,
        border: `1.5px solid ${tokens.gridMajor}`,
        borderRadius: 10,
        overflow: "hidden",
        userSelect: "none",
        touchAction: "none",
      }}
    >
      <svg
        ref={svgRef}
        viewBox={`0 0 ${width} ${height}`}
        style={{ width: "100%", height: "100%", display: "block" }}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        {spec.showGrid && (
          <g stroke={tokens.gridMinor} strokeWidth="1">
            {Array.from({ length: Math.floor(width / 20) + 1 }, (_, i) => (
              <line key={`gx-${i}`} x1={i * 20} y1={0} x2={i * 20} y2={height} />
            ))}
            {Array.from({ length: Math.floor(height / 20) + 1 }, (_, i) => (
              <line key={`gy-${i}`} x1={0} y1={i * 20} x2={width} y2={i * 20} />
            ))}
          </g>
        )}

        {spec.preset === "triangle" && points.length >= 3 && (() => {
          const [a, b, c] = points;
          const [angA, angB, angC] = triangleAngles(a, b, c);
          const sides: Array<[Geometry2DPointSpec, Geometry2DPointSpec]> = [
            [a, b],
            [b, c],
            [c, a],
          ];
          return (
            <g data-testid="geometry-triangle">
              <polygon
                points={`${a.x},${a.y} ${b.x},${b.y} ${c.x},${c.y}`}
                fill={tokens.palette.forest.softFill}
                stroke={tokens.palette.forest.stroke}
                strokeWidth="2.4"
                strokeLinejoin="round"
              />
              {spec.showLengths &&
                sides.map(([p1, p2], idx) => {
                  const mx = (p1.x + p2.x) / 2;
                  const my = (p1.y + p2.y) / 2;
                  const len = (distance2D(p1, p2) / PX_PER_UNIT).toFixed(1);
                  return (
                    <text
                      key={`len-${idx}`}
                      x={mx}
                      y={my - 6}
                      textAnchor="middle"
                      fontSize="11"
                      fontWeight="600"
                      fill={tokens.ink}
                    >
                      {len}
                    </text>
                  );
                })}
              {spec.showAngles &&
                [
                  { v: a, p1: b, p2: c, deg: angA },
                  { v: b, p1: a, p2: c, deg: angB },
                  { v: c, p1: a, p2: b, deg: angC },
                ].map(({ v, p1, p2, deg }, idx) => {
                  const arc = angleArcPath(p1, v, p2, 22);
                  return (
                    <g key={`ang-${idx}`}>
                      <path d={arc.d} fill={tokens.palette.amber.softFill} stroke={tokens.palette.amber.stroke} strokeWidth="1.2" />
                      <text
                        x={arc.labelX}
                        y={arc.labelY + 4}
                        textAnchor="middle"
                        fontSize="11"
                        fontWeight="600"
                        fill={tokens.palette.amber.stroke}
                      >
                        {Math.round(deg)}°
                      </text>
                    </g>
                  );
                })}
            </g>
          );
        })()}

        {spec.preset === "angle" && points.length >= 3 && (() => {
          const [a, o, b] = points;
          const deg = angleDegreesAtVertex(a, o, b);
          const arc = angleArcPath(a, o, b, 34);
          return (
            <g data-testid="geometry-angle">
              <path
                d={arc.d}
                fill={tokens.palette.amber.softFill}
                stroke={tokens.palette.amber.stroke}
                strokeWidth="1.6"
              />
              <line x1={o.x} y1={o.y} x2={a.x} y2={a.y} stroke={tokens.palette.forest.stroke} strokeWidth="2.6" strokeLinecap="round" />
              <line x1={o.x} y1={o.y} x2={b.x} y2={b.y} stroke={tokens.palette.forest.stroke} strokeWidth="2.6" strokeLinecap="round" />
              {spec.showAngles && (
                <text
                  data-testid="geometry-angle-readout"
                  x={arc.labelX}
                  y={arc.labelY + 4}
                  textAnchor="middle"
                  fontSize="13"
                  fontWeight="700"
                  fill={tokens.ink}
                >
                  {deg.toFixed(1)}°
                </text>
              )}
            </g>
          );
        })()}

        {spec.preset === "circle" && points.length >= 2 && (() => {
          const [o, p] = points;
          const rPx = distance2D(o, p);
          const rUnit = (rPx / PX_PER_UNIT).toFixed(1);
          const mx = (o.x + p.x) / 2;
          const my = (o.y + p.y) / 2;
          return (
            <g data-testid="geometry-circle">
              <circle
                cx={o.x}
                cy={o.y}
                r={rPx}
                fill={tokens.palette.blue.softFill}
                fillOpacity="0.45"
                stroke={tokens.palette.blue.stroke}
                strokeWidth="2.4"
              />
              <line
                x1={o.x}
                y1={o.y}
                x2={p.x}
                y2={p.y}
                stroke={tokens.palette.forest.stroke}
                strokeWidth="2.2"
              />
              {spec.showLengths && (
                <text
                  data-testid="geometry-radius-readout"
                  x={mx}
                  y={my - 8}
                  textAnchor="middle"
                  fontSize="12"
                  fontWeight="700"
                  fill={tokens.ink}
                >
                  r = {rUnit}
                </text>
              )}
            </g>
          );
        })()}

        {spec.preset === "reflection" && points.length >= 3 && (() => {
          const axis = spec.symmetryAxis ?? "vertical";
          const reflected = points.map((p) => reflectPoint(p, axis, center));
          return (
            <g data-testid="geometry-reflection">
              {axis === "vertical" && (
                <line
                  x1={center.x}
                  y1={12}
                  x2={center.x}
                  y2={height - 12}
                  stroke={tokens.inkMuted}
                  strokeWidth="1.8"
                  strokeDasharray="6 5"
                />
              )}
              {axis === "horizontal" && (
                <line
                  x1={12}
                  y1={center.y}
                  x2={width - 12}
                  y2={center.y}
                  stroke={tokens.inkMuted}
                  strokeWidth="1.8"
                  strokeDasharray="6 5"
                />
              )}
              {axis === "point" && (
                <circle
                  cx={center.x}
                  cy={center.y}
                  r="5"
                  fill={tokens.palette.coral.stroke}
                />
              )}
              <polygon
                points={points.map((p) => `${p.x},${p.y}`).join(" ")}
                fill={tokens.palette.forest.softFill}
                stroke={tokens.palette.forest.stroke}
                strokeWidth="2.2"
                strokeLinejoin="round"
              />
              <polygon
                data-testid="geometry-reflected-polygon"
                points={reflected.map((p) => `${p.x},${p.y}`).join(" ")}
                fill={tokens.palette.blue.softFill}
                stroke={tokens.palette.blue.stroke}
                strokeWidth="2.2"
                strokeLinejoin="round"
              />
              {reflected.map((rp, i) => (
                <g key={`rp-${i}`}>
                  <circle cx={rp.x} cy={rp.y} r="4.5" fill={tokens.palette.blue.stroke} />
                  {points[i].label && (
                    <text
                      x={rp.x + 10}
                      y={rp.y - 8}
                      fontSize="12"
                      fontWeight="600"
                      fill={tokens.palette.blue.stroke}
                    >
                      {points[i].label}&apos;
                    </text>
                  )}
                </g>
              ))}
            </g>
          );
        })()}

        {points.map((pt) => {
          const canDrag = interactive && pt.draggable !== false;
          const isDragging = draggingId === pt.id;
          return (
            <g
              key={pt.id}
              data-testid={`geometry-point-${pt.id}`}
              style={{ cursor: canDrag ? "grab" : "default" }}
              onPointerDown={(e) => {
                if (!canDrag) return;
                e.stopPropagation();
                e.currentTarget.setPointerCapture?.(e.pointerId);
                setDraggingId(pt.id);
              }}
            >
              <circle cx={pt.x} cy={pt.y} r="14" fill="transparent" />
              <circle
                cx={pt.x}
                cy={pt.y}
                r={isDragging ? 7.5 : 6}
                fill={canDrag ? tokens.palette.blue.stroke : tokens.ink}
                stroke="#ffffff"
                strokeWidth="2"
              />
              {pt.label && (
                <text
                  x={pt.x - 10}
                  y={pt.y - 10}
                  fontSize="12"
                  fontWeight="700"
                  fill={tokens.ink}
                >
                  {pt.label}
                </text>
              )}
            </g>
          );
        })}
      </svg>

      {badgeText && (
        <div
          data-testid="geometry-badge"
          style={{
            position: "absolute",
            left: 10,
            top: 8,
            padding: "3px 9px",
            borderRadius: 999,
            background: "rgba(255,255,255,0.92)",
            border: `1px solid ${tokens.gridMajor}`,
            fontSize: 12,
            fontWeight: 700,
            color: tokens.ink,
            pointerEvents: "none",
          }}
        >
          {badgeText}
        </div>
      )}

      {interactive && (
        <button
          type="button"
          data-testid="geometry-reset-btn"
          onClick={handleReset}
          style={{
            position: "absolute",
            right: 8,
            top: 8,
            padding: "3px 8px",
            borderRadius: 6,
            border: `1px solid ${tokens.gridMajor}`,
            background: "rgba(255,255,255,0.92)",
            fontSize: 11,
            fontWeight: 600,
            color: tokens.ink,
            cursor: "pointer",
          }}
        >
          초기화
        </button>
      )}
    </div>
  );
};
