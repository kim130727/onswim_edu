import React, { useEffect, useMemo, useRef, useState } from "react";
import { ONS_MATH_TOKENS } from "../../mathTokens";
import { perpendicular } from "../interactionContracts";
import { normalizeProtractorProps, type WidgetInteractionState } from "../types";

export interface Protractor2DWidgetProps {
  width: number;
  height: number;
  rawProps?: Record<string, unknown>;
  interactive?: boolean;
  onStateChange?: (state: WidgetInteractionState) => void;
}

interface Pose {
  x: number;
  y: number;
  angle: number; // degrees, 0 = horizontal baseline facing upward semicircle
}

function normalizeAngleDeg(deg: number): number {
  let a = deg % 360;
  if (a > 180) a -= 360;
  if (a <= -180) a += 360;
  return a;
}

function shortestAngleDiffDeg(a: number, b: number): number {
  return normalizeAngleDeg(a - b);
}

export const Protractor2DWidget: React.FC<Protractor2DWidgetProps> = ({
  width,
  height,
  rawProps,
  interactive = true,
  onStateChange,
}) => {
  const spec = useMemo(
    () => normalizeProtractorProps(rawProps, width, height),
    [rawProps, width, height],
  );

  const initialPose: Pose = useMemo(
    () => ({
      x: spec.protractor.initialX,
      y: spec.protractor.initialY,
      angle: spec.protractor.initialAngle,
    }),
    [spec.protractor.initialX, spec.protractor.initialY, spec.protractor.initialAngle],
  );

  const [pose, setPose] = useState<Pose>(initialPose);
  const [drawnLines, setDrawnLines] = useState<Array<{ x1: number; y1: number; x2: number; y2: number; isPerpendicular: boolean }>>([]);
  const [snappedCenter, setSnappedCenter] = useState(false);
  const [snappedAngle, setSnappedAngle] = useState(false);

  useEffect(() => {
    if (!onStateChange) return;
    onStateChange({
      kind: "protractor_2d",
      version: 1,
      payload: {
        pose,
        angleDeg: Number(pose.angle.toFixed(1)),
        drawnLines,
      },
    });
  }, [onStateChange, pose, drawnLines]);

  const svgRef = useRef<SVGSVGElement>(null);
  const dragModeRef = useRef<"none" | "move" | "rotate">("none");
  const dragOffsetRef = useRef<{ dx: number; dy: number; startAngle: number; pointerStartAngle: number }>({
    dx: 0,
    dy: 0,
    startAngle: 0,
    pointerStartAngle: 0,
  });

  const baseLineAngle = useMemo(() => {
    const { x1, y1, x2, y2 } = spec.baseLine;
    return normalizeAngleDeg((Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI);
  }, [spec.baseLine]);

  const toSvgPoint = (clientX: number, clientY: number): { x: number; y: number } => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return { x: 0, y: 0 };
    return {
      x: ((clientX - rect.left) / rect.width) * width,
      y: ((clientY - rect.top) / rect.height) * height,
    };
  };

  const applySnapping = (nextX: number, nextY: number, nextAngle: number): { pose: Pose; centerHit: boolean; angleHit: boolean } => {
    let x = Math.max(16, Math.min(width - 16, nextX));
    let y = Math.max(16, Math.min(height - 16, nextY));
    let angle = normalizeAngleDeg(nextAngle);
    let centerHit = false;
    let angleHit = false;

    const tolPx = spec.snapTolerancePx ?? 14;
    if (spec.showBaseLine && spec.anchorPoint) {
      const dist = Math.hypot(x - spec.anchorPoint.x, y - spec.anchorPoint.y);
      if (dist <= tolPx) {
        x = spec.anchorPoint.x;
        y = spec.anchorPoint.y;
        centerHit = true;
      }
    }

    if (spec.showBaseLine) {
      const tolDeg = spec.snapToleranceDeg ?? 4;
      const diff0 = Math.abs(shortestAngleDiffDeg(angle, baseLineAngle));
      const diff180 = Math.abs(shortestAngleDiffDeg(angle, baseLineAngle + 180));
      if (diff0 <= tolDeg) {
        angle = baseLineAngle;
        angleHit = true;
      } else if (diff180 <= tolDeg) {
        angle = normalizeAngleDeg(baseLineAngle + 180);
        angleHit = true;
      }
    }

    return { pose: { x, y, angle }, centerHit, angleHit };
  };

  const handleMovePointerDown = (e: React.PointerEvent<SVGGElement>) => {
    if (!interactive) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = toSvgPoint(e.clientX, e.clientY);
    dragModeRef.current = "move";
    dragOffsetRef.current = {
      dx: pose.x - pt.x,
      dy: pose.y - pt.y,
      startAngle: pose.angle,
      pointerStartAngle: 0,
    };
  };

  const handleRotatePointerDown = (e: React.PointerEvent<SVGGElement>) => {
    if (!interactive) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = toSvgPoint(e.clientX, e.clientY);
    const pointerAngle = (Math.atan2(pt.y - pose.y, pt.x - pose.x) * 180) / Math.PI;
    dragModeRef.current = "rotate";
    dragOffsetRef.current = {
      dx: 0,
      dy: 0,
      startAngle: pose.angle,
      pointerStartAngle: pointerAngle,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<SVGElement>) => {
    if (!interactive || dragModeRef.current === "none") return;
    if (!Number.isFinite(e.clientX) || !Number.isFinite(e.clientY)) return;
    e.stopPropagation();
    const pt = toSvgPoint(e.clientX, e.clientY);
    if (dragModeRef.current === "move") {
      const snapped = applySnapping(
        pt.x + dragOffsetRef.current.dx,
        pt.y + dragOffsetRef.current.dy,
        pose.angle,
      );
      setPose(snapped.pose);
      setSnappedCenter(snapped.centerHit);
      setSnappedAngle(snapped.angleHit);
    } else if (dragModeRef.current === "rotate") {
      const pointerAngle = (Math.atan2(pt.y - pose.y, pt.x - pose.x) * 180) / Math.PI;
      const delta = pointerAngle - dragOffsetRef.current.pointerStartAngle;
      const snapped = applySnapping(
        pose.x,
        pose.y,
        dragOffsetRef.current.startAngle + delta,
      );
      setPose(snapped.pose);
      setSnappedCenter(snapped.centerHit);
      setSnappedAngle(snapped.angleHit);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<SVGElement>) => {
    if (dragModeRef.current === "none") return;
    e.stopPropagation();
    dragModeRef.current = "none";
  };

  const handleDraw90Line = () => {
    if (!interactive || !spec.allowDrawPerpendicular) return;
    const snapped = applySnapping(pose.x, pose.y, pose.angle);
    const rad = ((snapped.pose.angle - 90) * Math.PI) / 180;
    const len = spec.protractor.radius * 1.28;
    const x2 = snapped.pose.x + Math.cos(rad) * len;
    const y2 = snapped.pose.y + Math.sin(rad) * len;
    const isPerpendicular = snapped.centerHit && snapped.angleHit &&
      perpendicular(spec.baseLine, x2 - snapped.pose.x, y2 - snapped.pose.y);
    setSnappedCenter(snapped.centerHit);
    setSnappedAngle(snapped.angleHit);
    setDrawnLines([{ x1: snapped.pose.x, y1: snapped.pose.y, x2, y2, isPerpendicular }]);
  };

  const handleReset = () => {
    setPose(initialPose);
    setDrawnLines([]);
    setSnappedCenter(false);
    setSnappedAngle(false);
  };

  const radius = spec.protractor.radius;
  const innerRadius = radius * 0.3;
  const opacity = spec.protractor.opacity ?? 0.78;
  const ticks = useMemo(() => {
    const items: Array<{ deg: number; major: boolean; mid: boolean }> = [];
    for (let deg = 0; deg <= 180; deg += 5) {
      items.push({ deg, major: deg % 10 === 0, mid: deg % 10 === 5 });
    }
    return items;
  }, []);

  const isAligned = snappedCenter && snappedAngle;
  const tokens = ONS_MATH_TOKENS.light;

  return (
    <div
      data-testid="protractor-2d-widget"
      style={{
        position: "relative",
        width: "100%",
        height: "100%",
        borderRadius: 10,
        border: `1px solid ${tokens.border}`,
        background: tokens.surface,
        overflow: "hidden",
        touchAction: "none",
        userSelect: "none",
      }}
    >
      <svg
        ref={svgRef}
        viewBox={`0 0 ${width} ${height}`}
        width="100%"
        height="100%"
        style={{ display: "block", touchAction: "none" }}
      >
        {/* Optional Base line & Anchor point */}
        {spec.showBaseLine && (
          <>
            <line
              x1={spec.baseLine.x1}
              y1={spec.baseLine.y1}
              x2={spec.baseLine.x2}
              y2={spec.baseLine.y2}
              stroke={tokens.ink}
              strokeWidth={tokens.strokeWidths.emphasis}
              strokeLinecap="round"
            />
            {spec.anchorPoint && (
              <g>
                <circle
                  cx={spec.anchorPoint.x}
                  cy={spec.anchorPoint.y}
                  r={snappedCenter ? 7 : 4.5}
                  fill={snappedCenter ? tokens.palette.forest.fill : tokens.ink}
                  stroke={snappedCenter ? tokens.palette.forest.stroke : "none"}
                  strokeWidth={1.5}
                />
                {snappedCenter && (
                  <circle
                    cx={spec.anchorPoint.x}
                    cy={spec.anchorPoint.y}
                    r={3}
                    fill={tokens.palette.forest.stroke}
                  />
                )}
              </g>
            )}
          </>
        )}

        {/* Drawn perpendicular lines + Mafs-inspired 90 deg right-angle mark */}
        {drawnLines.map((line, i) => {
          const dx = line.x2 - line.x1;
          const dy = line.y2 - line.y1;
          const len = Math.hypot(dx, dy) || 1;
          const ux = dx / len;
          const uy = dy / len;
          const bx = -uy;
          const by = ux;
          const sq = 11;
          return (
            <g key={i}>
              {line.isPerpendicular && (
                <path
                  d={`M ${line.x1 + ux * sq} ${line.y1 + uy * sq} L ${line.x1 + ux * sq + bx * sq} ${line.y1 + uy * sq + by * sq} L ${line.x1 + bx * sq} ${line.y1 + by * sq}`}
                  fill={tokens.angle.rightAngleFill}
                  stroke={tokens.palette.forest.stroke}
                  strokeWidth={1.4}
                  strokeLinejoin="round"
                />
              )}
              <line
                data-testid="protractor-drawn-line"
                x1={line.x1}
                y1={line.y1}
                x2={line.x2}
                y2={line.y2}
                stroke={line.isPerpendicular ? tokens.palette.forest.stroke : tokens.palette.blue.stroke}
                strokeWidth={tokens.strokeWidths.emphasis}
                strokeLinecap="round"
              />
            </g>
          );
        })}

        {/* Movable & Rotatable Protractor */}
        <g
          data-testid="protractor-tool"
          transform={`translate(${pose.x}, ${pose.y}) rotate(${pose.angle})`}
          opacity={opacity}
        >
          {/* Semi-circle body */}
          <g
            style={{ cursor: interactive ? "grab" : "default" }}
            onPointerDown={handleMovePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
          >
            <path
              d={`M ${-radius} 0 A ${radius} ${radius} 0 0 1 ${radius} 0 Z`}
              fill={isAligned ? tokens.palette.forest.softFill : tokens.palette.blue.softFill}
              stroke={isAligned ? tokens.palette.forest.stroke : tokens.palette.blue.stroke}
              strokeWidth={1.8}
              strokeLinejoin="round"
            />
            <path
              d={`M ${-innerRadius} 0 A ${innerRadius} ${innerRadius} 0 0 1 ${innerRadius} 0 Z`}
              fill={tokens.surface}
              fillOpacity={0.8}
              stroke={isAligned ? tokens.palette.forest.stroke : "#93C5FD"}
              strokeWidth={1.2}
            />
            {/* Baseline */}
            <line
              x1={-radius}
              y1={0}
              x2={radius}
              y2={0}
              stroke={isAligned ? tokens.palette.forest.stroke : tokens.palette.blue.stroke}
              strokeWidth={1.8}
              strokeLinecap="round"
            />
            {/* Center crosshair */}
            <line x1={-8} y1={0} x2={8} y2={0} stroke={tokens.palette.blue.stroke} strokeWidth={1.4} strokeLinecap="round" />
            <line x1={0} y1={-8} x2={0} y2={4} stroke={tokens.palette.blue.stroke} strokeWidth={1.4} strokeLinecap="round" />
            <circle cx={0} cy={0} r={2.5} fill={tokens.palette.blue.stroke} />

            {/* Tick marks & 10-degree labels */}
            {ticks.map(({ deg, major }) => {
              const rad = (deg * Math.PI) / 180;
              const cos = Math.cos(rad);
              const sin = Math.sin(rad);
              const outerX = -cos * radius;
              const outerY = -sin * radius;
              const tickLen = deg === 90 ? 14 : major ? 10 : 6;
              const innerX = -cos * (radius - tickLen);
              const innerY = -sin * (radius - tickLen);
              const labelR = radius - 18;
              const labelX = -cos * labelR;
              const labelY = -sin * labelR;
              return (
                <g key={deg}>
                  <line
                    x1={outerX}
                    y1={outerY}
                    x2={innerX}
                    y2={innerY}
                    stroke={deg === 90 ? tokens.palette.coral.stroke : tokens.palette.blue.stroke}
                    strokeWidth={deg === 90 ? 1.8 : major ? 1.1 : 0.7}
                    strokeLinecap="round"
                  />
                  {major && deg % 20 === 0 && (
                    <text
                      x={labelX}
                      y={labelY}
                      fontSize={Math.max(7, Math.round(radius * 0.085))}
                      fill={deg === 90 ? tokens.palette.coral.stroke : tokens.ink}
                      textAnchor="middle"
                      dominantBaseline="central"
                      fontWeight={deg === 90 ? 700 : 500}
                    >
                      {deg}
                    </text>
                  )}
                  {deg === 90 && (
                    <text
                      x={labelX}
                      y={labelY}
                      fontSize={Math.max(8, Math.round(radius * 0.095))}
                      fill={tokens.palette.coral.stroke}
                      textAnchor="middle"
                      dominantBaseline="central"
                      fontWeight={700}
                    >
                      90
                    </text>
                  )}
                </g>
              );
            })}
          </g>

          {/* Rotate Handle at top (90 deg) */}
          {interactive && (
            <g
              data-testid="protractor-rotate-handle"
              transform={`translate(0, ${-radius - 16})`}
              style={{ cursor: "ew-resize" }}
              onPointerDown={handleRotatePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
            >
              <line x1={0} y1={16} x2={0} y2={0} stroke={tokens.palette.blue.stroke} strokeWidth={1.5} strokeDasharray="3 2" />
              <circle cx={0} cy={0} r={9} fill={tokens.palette.blue.stroke} stroke={tokens.surface} strokeWidth={2} />
              <text
                x={0}
                y={0.5}
                fontSize={10}
                fill={tokens.surface}
                textAnchor="middle"
                dominantBaseline="central"
                fontWeight={700}
              >
                ↻
              </text>
            </g>
          )}
        </g>
      </svg>

      {/* Compact HUD toolbar */}
      {interactive && (
        <div
          style={{
            position: "absolute",
            top: 6,
            right: 6,
            display: "flex",
            alignItems: "center",
            gap: 4,
            fontSize: 11,
          }}
        >
          {isAligned && (
            <span
              data-testid="protractor-aligned-badge"
              style={{
                padding: "2px 6px",
                borderRadius: 999,
                background: tokens.palette.forest.softFill,
                color: tokens.palette.forest.stroke,
                fontWeight: 700,
                border: `1px solid ${tokens.palette.forest.stroke}`,
              }}
            >
              밑금 일치
            </span>
          )}
          {spec.allowDrawPerpendicular && (
            <button
              type="button"
              data-testid="protractor-draw-btn"
              onClick={handleDraw90Line}
              style={{
                padding: "3px 8px",
                borderRadius: 6,
                border: "1px solid #34785C",
                background: "#34785C",
                color: "#ffffff",
                fontSize: 11,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              90° 수선 긋기
            </button>
          )}
          <button
            type="button"
            data-testid="protractor-reset-btn"
            onClick={handleReset}
            style={{
              padding: "3px 7px",
              borderRadius: 6,
              border: `1px solid ${tokens.border}`,
              background: tokens.surface,
              color: tokens.inkMuted,
              fontSize: 11,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            초기화
          </button>
        </div>
      )}
    </div>
  );
};
