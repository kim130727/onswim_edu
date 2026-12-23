import React from "react";
import type { Solid3DItemSpec } from "../types";

function regularPolygonPoints(cx: number, cy: number, r: number, sides: number, startAngle = -Math.PI / 2): string {
  const pts: string[] = [];
  for (let i = 0; i < sides; i++) {
    const a = startAngle + (i * 2 * Math.PI) / sides;
    pts.push(`${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`);
  }
  return pts.join(" ");
}

function renderSingleNet(item: Solid3DItemSpec, idx: number) {
  const fill = item.color ?? "#99f6e4";
  const stroke = "#0f766e";
  const { w, d, h } = item.dimensions;

  if (item.shape === "cuboid" || item.shape === "cube") {
    const uw = w;
    const ud = item.shape === "cube" ? w : d;
    const uh = item.shape === "cube" ? w : h;
    const totalW = 2 * (uw + ud);
    const totalH = uh + 2 * ud;
    const scale = Math.min(280 / Math.max(1, totalW), 165 / Math.max(1, totalH));
    const sw = uw * scale;
    const sd = ud * scale;
    const sh = uh * scale;
    const ox = (320 - totalW * scale) / 2;
    const oy = (210 - totalH * scale) / 2;
    const rowY = oy + sd;
    return (
      <g key={item.id || idx}>
        {/* Top base */}
        <rect x={ox + sd} y={oy} width={sw} height={sd} fill={fill} fillOpacity={0.55} stroke={stroke} strokeWidth={1.6} />
        {/* Lateral strip: d, w, d, w */}
        <rect x={ox} y={rowY} width={sd} height={sh} fill={fill} fillOpacity={0.78} stroke={stroke} strokeWidth={1.6} />
        <rect x={ox + sd} y={rowY} width={sw} height={sh} fill={fill} fillOpacity={0.85} stroke={stroke} strokeWidth={1.6} />
        <rect x={ox + sd + sw} y={rowY} width={sd} height={sh} fill={fill} fillOpacity={0.78} stroke={stroke} strokeWidth={1.6} />
        <rect x={ox + 2 * sd + sw} y={rowY} width={sw} height={sh} fill={fill} fillOpacity={0.85} stroke={stroke} strokeWidth={1.6} />
        {/* Bottom base */}
        <rect x={ox + sd} y={rowY + sh} width={sw} height={sd} fill={fill} fillOpacity={0.55} stroke={stroke} strokeWidth={1.6} />
        {/* Fold lines */}
        <line x1={ox + sd} y1={rowY} x2={ox + sd + sw} y2={rowY} stroke={stroke} strokeWidth={1.4} strokeDasharray="4 3" />
        <line x1={ox + sd} y1={rowY + sh} x2={ox + sd + sw} y2={rowY + sh} stroke={stroke} strokeWidth={1.4} strokeDasharray="4 3" />
      </g>
    );
  }

  if (item.shape === "prism") {
    const sides = Math.max(3, Math.min(12, Math.round(item.baseSides ?? 3)));
    const sideW = Math.min(260 / sides, 56);
    const stripW = sideW * sides;
    const sh = Math.min(86, Math.max(44, (h / Math.max(1, w)) * sideW));
    const polyR = sideW / (2 * Math.sin(Math.PI / sides));
    const ox = (320 - stripW) / 2;
    const rowY = (210 - sh) / 2;
    const baseCx = ox + sideW * 0.5;
    return (
      <g key={item.id || idx}>
        <polygon
          points={regularPolygonPoints(baseCx, rowY - polyR * 0.72, Math.min(polyR, 34), sides, Math.PI / 2)}
          fill={fill}
          fillOpacity={0.55}
          stroke={stroke}
          strokeWidth={1.6}
        />
        {Array.from({ length: sides }).map((_, i) => (
          <rect
            key={i}
            x={ox + i * sideW}
            y={rowY}
            width={sideW}
            height={sh}
            fill={fill}
            fillOpacity={0.82}
            stroke={stroke}
            strokeWidth={1.5}
          />
        ))}
        <polygon
          points={regularPolygonPoints(baseCx, rowY + sh + polyR * 0.72, Math.min(polyR, 34), sides, -Math.PI / 2)}
          fill={fill}
          fillOpacity={0.55}
          stroke={stroke}
          strokeWidth={1.6}
        />
      </g>
    );
  }

  if (item.shape === "pyramid") {
    const sides = Math.max(3, Math.min(12, Math.round(item.baseSides ?? 4)));
    const cx = 160;
    const cy = 105;
    const baseR = 34;
    const tipR = 82;
    const basePts: Array<[number, number]> = [];
    for (let i = 0; i < sides; i++) {
      const a = -Math.PI / 2 + (i * 2 * Math.PI) / sides;
      basePts.push([cx + baseR * Math.cos(a), cy + baseR * Math.sin(a)]);
    }
    return (
      <g key={item.id || idx}>
        {basePts.map((pt, i) => {
          const next = basePts[(i + 1) % sides];
          const midA = Math.atan2((pt[1] + next[1]) / 2 - cy, (pt[0] + next[0]) / 2 - cx);
          const tx = cx + tipR * Math.cos(midA);
          const ty = cy + tipR * Math.sin(midA);
          return (
            <polygon
              key={i}
              points={`${pt[0].toFixed(1)},${pt[1].toFixed(1)} ${next[0].toFixed(1)},${next[1].toFixed(1)} ${tx.toFixed(1)},${ty.toFixed(1)}`}
              fill={fill}
              fillOpacity={0.78}
              stroke={stroke}
              strokeWidth={1.5}
            />
          );
        })}
        <polygon
          points={basePts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ")}
          fill={fill}
          fillOpacity={0.55}
          stroke={stroke}
          strokeWidth={1.6}
          strokeDasharray="4 3"
        />
      </g>
    );
  }

  if (item.shape === "cylinder") {
    const r = 24;
    const rw = Math.min(220, Math.round(2 * Math.PI * r));
    const rh = 72;
    const ox = (320 - rw) / 2;
    const oy = (210 - rh) / 2;
    return (
      <g key={item.id || idx}>
        <circle cx={ox + 44} cy={oy - r} r={r} fill={fill} fillOpacity={0.55} stroke={stroke} strokeWidth={1.6} />
        <rect x={ox} y={oy} width={rw} height={rh} fill={fill} fillOpacity={0.82} stroke={stroke} strokeWidth={1.6} />
        <circle cx={ox + 44} cy={oy + rh + r} r={r} fill={fill} fillOpacity={0.55} stroke={stroke} strokeWidth={1.6} />
      </g>
    );
  }

  if (item.shape === "cone") {
    return (
      <g key={item.id || idx}>
        <path
          d="M 160 32 L 95 128 A 116 116 0 0 0 225 128 Z"
          fill={fill}
          fillOpacity={0.82}
          stroke={stroke}
          strokeWidth={1.6}
        />
        <circle cx={160} cy={162} r={24} fill={fill} fillOpacity={0.55} stroke={stroke} strokeWidth={1.6} />
      </g>
    );
  }

  return (
    <text key={item.id || idx} x={160} y={108} textAnchor="middle" fontSize={13} fill="#475569">
      전개도를 지원하지 않는 입체도형입니다
    </text>
  );
}

export const SolidNetView: React.FC<{ solids: Solid3DItemSpec[] }> = ({ solids }) => {
  const primary = solids[0];
  return (
    <div
      data-testid="solid-net-view"
      style={{
        position: "absolute",
        inset: 0,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "#ffffff",
        padding: "28px 8px 26px",
      }}
    >
      <svg viewBox="0 0 320 210" style={{ width: "100%", height: "100%", maxHeight: 230 }}>
        {primary ? renderSingleNet(primary, 0) : null}
      </svg>
    </div>
  );
};
