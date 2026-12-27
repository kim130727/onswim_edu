import React from "react";
import type { Solid3DItemSpec } from "../types";

/**
 * Build vertices of a regular n-gon whose flat edge runs from (x0, y0) to (x1, y1),
 * extending into the half-plane specified by `direction` (-1 = upward, +1 = downward).
 */
function edgeAttachedPolygon(
  x0: number,
  x1: number,
  y: number,
  sides: number,
  direction: -1 | 1,
): Array<[number, number]> {
  const s = x1 - x0;
  const cx = (x0 + x1) / 2;
  const apothem = s / (2 * Math.tan(Math.PI / sides));
  const cy = y + direction * apothem;
  const radius = s / (2 * Math.sin(Math.PI / sides));
  const startAngle = Math.atan2(y - cy, x0 - cx);
  const step = ((direction === -1 ? 1 : -1) * 2 * Math.PI) / sides;
  const pts: Array<[number, number]> = [];
  for (let i = 0; i < sides; i++) {
    const a = startAngle + i * step;
    pts.push([cx + radius * Math.cos(a), cy + radius * Math.sin(a)]);
  }
  return pts;
}

function polylinePath(pts: Array<[number, number]>): string {
  return pts.map(([x, y], i) => `${i === 0 ? "M" : "L"} ${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
}

function renderSingleNet(item: Solid3DItemSpec, idx: number) {
  const fill = item.color ?? "#fbcfe8";
  const stroke = "#1e293b";
  const dash = "4 3";
  const { w, d, h } = item.dimensions;

  if (item.shape === "cuboid" || item.shape === "cube") {
    const uw = w;
    const ud = item.shape === "cube" ? w : d;
    const uh = item.shape === "cube" ? w : h;
    const widths = [ud, uw, ud, uw];
    const totalW = widths.reduce((a, b) => a + b, 0);
    const totalH = uh + 2 * ud;
    const scale = Math.min(296 / Math.max(1, totalW), 198 / Math.max(1, totalH));
    const sw = widths.map((v) => v * scale);
    const sd = ud * scale;
    const sh = uh * scale;
    const ox = (320 - totalW * scale) / 2;
    const oy = (220 - totalH * scale) / 2;
    const rowY = oy + sd;
    const attachIdx = Math.max(0, Math.min(3, item.baseAttachIndex ?? 1));
    const xs = [ox, ox + sw[0], ox + sw[0] + sw[1], ox + sw[0] + sw[1] + sw[2], ox + totalW * scale];
    const ax0 = xs[attachIdx];
    const ax1 = xs[attachIdx + 1];

    return (
      <g key={item.id || idx}>
        {/* Fills without stroke */}
        <rect x={ax0} y={oy} width={ax1 - ax0} height={sd} fill={fill} fillOpacity={0.82} />
        <rect x={ox} y={rowY} width={totalW * scale} height={sh} fill={fill} fillOpacity={0.82} />
        <rect x={ax0} y={rowY + sh} width={ax1 - ax0} height={sd} fill={fill} fillOpacity={0.82} />
        {/* Outer cut edges (solid) */}
        <path
          d={[
            `M ${ox} ${rowY} H ${ax0} V ${oy} H ${ax1} V ${rowY} H ${xs[4]}`,
            `V ${rowY + sh} H ${ax1} V ${rowY + sh + sd} H ${ax0} V ${rowY + sh} H ${ox} Z`,
          ].join(" ")}
          fill="none"
          stroke={stroke}
          strokeWidth={1.6}
        />
        {/* Internal fold lines (dashed) */}
        {[xs[1], xs[2], xs[3]].map((x, i) => (
          <line key={i} x1={x} y1={rowY} x2={x} y2={rowY + sh} stroke={stroke} strokeWidth={1.4} strokeDasharray={dash} />
        ))}
        <line x1={ax0} y1={rowY} x2={ax1} y2={rowY} stroke={stroke} strokeWidth={1.4} strokeDasharray={dash} />
        <line x1={ax0} y1={rowY + sh} x2={ax1} y2={rowY + sh} stroke={stroke} strokeWidth={1.4} strokeDasharray={dash} />
      </g>
    );
  }

  if (item.shape === "prism") {
    const sides = Math.max(3, Math.min(12, Math.round(item.baseSides ?? 3)));
    const defaultAttach = Math.max(0, Math.min(sides - 1, item.baseAttachIndex ?? Math.floor(sides / 2)));
    const topAttachIdx = Math.max(0, Math.min(sides - 1, item.topAttachIndex ?? defaultAttach));
    const botAttachIdx = Math.max(0, Math.min(sides - 1, item.bottomAttachIndex ?? defaultAttach));
    const customWidths =
      item.lateralWidths && item.lateralWidths.length === sides ? item.lateralWidths : null;

    // Non-equilateral triangular prism net using Law of Cosines when lateralWidths=[a,b,c] is provided
    if (sides === 3 && customWidths) {
      const [wa, wb, wc] = customWidths;
      const triOffset = (idx0: number) => {
        const baseSide = customWidths[idx0];
        const leftSide = customWidths[(idx0 + 2) % 3];
        const rightSide = customWidths[(idx0 + 1) % 3];
        const rdx = (baseSide * baseSide + leftSide * leftSide - rightSide * rightSide) / (2 * baseSide);
        const rdy = Math.sqrt(Math.max(0.04, leftSide * leftSide - rdx * rdx));
        return { rdx, rdy };
      };
      const topTri = triOffset(topAttachIdx);
      const botTri = triOffset(botAttachIdx);
      const totalRawW = wa + wb + wc;
      const rawH = Math.max(Math.max(wa, wb, wc) * 0.72, h);
      const totalRawH = rawH + topTri.rdy + botTri.rdy;
      const scale = Math.min(296 / totalRawW, 206 / totalRawH);
      const sw = [wa * scale, wb * scale, wc * scale];
      const sh = rawH * scale;
      const ox = (320 - totalRawW * scale) / 2;
      const topPad = (220 - totalRawH * scale) / 2;
      const rowY = topPad + topTri.rdy * scale;
      const xs = [ox, ox + sw[0], ox + sw[0] + sw[1], ox + sw[0] + sw[1] + sw[2]];
      const tax0 = xs[topAttachIdx];
      const tax1 = xs[topAttachIdx + 1];
      const bax0 = xs[botAttachIdx];
      const bax1 = xs[botAttachIdx + 1];
      const topApex: [number, number] = [tax0 + topTri.rdx * scale, rowY - topTri.rdy * scale];
      const botApex: [number, number] = [bax0 + botTri.rdx * scale, rowY + sh + botTri.rdy * scale];
      const labels = item.netVertexLabels ?? [];
      const labelCoords: Array<{ x: number; y: number; text: string; anchor?: "start" | "middle" | "end" }> = [
        { x: xs[0] - 8, y: rowY + 2, text: labels[0] ?? "", anchor: "end" },
        { x: xs[1] - 6, y: rowY - 7, text: labels[1] ?? "", anchor: "end" },
        { x: xs[2] + 6, y: rowY - 7, text: labels[2] ?? "", anchor: "start" },
        { x: xs[3] + 8, y: rowY + 2, text: labels[3] ?? "", anchor: "start" },
        { x: xs[0] - 8, y: rowY + sh + 4, text: labels[4] ?? "", anchor: "end" },
        { x: xs[1] - 6, y: rowY + sh + 14, text: labels[5] ?? "", anchor: "end" },
        { x: xs[2] + 6, y: rowY + sh + 14, text: labels[6] ?? "", anchor: "start" },
        { x: xs[3] + 8, y: rowY + sh + 4, text: labels[7] ?? "", anchor: "start" },
        { x: topApex[0], y: topApex[1] - 7, text: labels[8] ?? "", anchor: "middle" },
        { x: botApex[0], y: botApex[1] + 15, text: labels[9] ?? "", anchor: "middle" },
      ];

      return (
        <g key={item.id || idx}>
          {/* Fills */}
          <polygon points={`${tax0},${rowY} ${topApex[0]},${topApex[1]} ${tax1},${rowY}`} fill={fill} fillOpacity={0.85} />
          <rect x={ox} y={rowY} width={xs[3] - ox} height={sh} fill={fill} fillOpacity={0.85} />
          <polygon points={`${bax0},${rowY + sh} ${botApex[0]},${botApex[1]} ${bax1},${rowY + sh}`} fill={fill} fillOpacity={0.85} />
          {/* Outer cut edges (solid) */}
          <path
            d={`M ${ox} ${rowY} H ${tax0} L ${topApex[0]} ${topApex[1]} L ${tax1} ${rowY} H ${xs[3]} V ${rowY + sh} H ${bax1} L ${botApex[0]} ${botApex[1]} L ${bax0} ${rowY + sh} H ${ox} Z`}
            fill="none"
            stroke={stroke}
            strokeWidth={1.6}
          />
          {/* Internal fold lines (dashed) */}
          <line x1={xs[1]} y1={rowY} x2={xs[1]} y2={rowY + sh} stroke={stroke} strokeWidth={1.4} strokeDasharray={dash} />
          <line x1={xs[2]} y1={rowY} x2={xs[2]} y2={rowY + sh} stroke={stroke} strokeWidth={1.4} strokeDasharray={dash} />
          <line x1={tax0} y1={rowY} x2={tax1} y2={rowY} stroke={stroke} strokeWidth={1.4} strokeDasharray={dash} />
          <line x1={bax0} y1={rowY + sh} x2={bax1} y2={rowY + sh} stroke={stroke} strokeWidth={1.4} strokeDasharray={dash} />
          {/* Optional net vertex labels */}
          {labelCoords.map((lbl, li) =>
            lbl.text ? (
              <text
                key={li}
                x={lbl.x}
                y={lbl.y}
                textAnchor={lbl.anchor ?? "middle"}
                fontSize={13}
                fontWeight={700}
                fill="#0f172a"
              >
                {lbl.text}
              </text>
            ) : null,
          )}
        </g>
      );
    }

    // Compute maximum sideW so both horizontal strip AND top+bottom bases fit inside 320x220 with margin
    const baseHeightFactor = 1 / (2 * Math.tan(Math.PI / sides)) + 1 / (2 * Math.sin(Math.PI / sides));
    const shFactor = Math.max(1.0, Math.min(1.8, h / Math.max(1, w)));
    const maxSideByW = 296 / sides;
    const maxSideByH = 206 / (shFactor + 2 * baseHeightFactor);
    const sideW = Math.min(maxSideByW, maxSideByH, 60);
    const stripW = sideW * sides;
    const sh = sideW * shFactor;
    const ox = (320 - stripW) / 2;
    const rowY = (220 - sh) / 2;
    const tax0 = ox + topAttachIdx * sideW;
    const tax1 = tax0 + sideW;
    const bax0 = ox + botAttachIdx * sideW;
    const bax1 = bax0 + sideW;
    const topPts = edgeAttachedPolygon(tax0, tax1, rowY, sides, -1);
    const botPts = edgeAttachedPolygon(bax0, bax1, rowY + sh, sides, 1);
    // Outer arcs of the attached bases (skipping the shared fold edge between pts[0] and pts[sides-1])
    const topOuter = [topPts[0], ...topPts.slice(1, sides - 1), topPts[sides - 1]];
    const botOuter = [botPts[0], ...botPts.slice(1, sides - 1), botPts[sides - 1]];

    return (
      <g key={item.id || idx}>
        {/* Fills */}
        <polygon points={topPts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ")} fill={fill} fillOpacity={0.85} />
        <rect x={ox} y={rowY} width={stripW} height={sh} fill={fill} fillOpacity={0.85} />
        <polygon points={botPts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ")} fill={fill} fillOpacity={0.85} />
        {/* Outer cut edges (solid) */}
        <path
          d={`M ${ox} ${rowY} H ${tax0} M ${tax1} ${rowY} H ${ox + stripW} V ${rowY + sh} H ${bax1} M ${bax0} ${rowY + sh} H ${ox} V ${rowY}`}
          fill="none"
          stroke={stroke}
          strokeWidth={1.6}
        />
        <path d={polylinePath(topOuter)} fill="none" stroke={stroke} strokeWidth={1.6} />
        <path d={polylinePath(botOuter)} fill="none" stroke={stroke} strokeWidth={1.6} />
        {/* Internal fold lines (dashed): lateral dividers + both base attachment edges */}
        {Array.from({ length: sides - 1 }).map((_, i) => {
          const x = ox + (i + 1) * sideW;
          return <line key={i} x1={x} y1={rowY} x2={x} y2={rowY + sh} stroke={stroke} strokeWidth={1.4} strokeDasharray={dash} />;
        })}
        <line x1={tax0} y1={rowY} x2={tax1} y2={rowY} stroke={stroke} strokeWidth={1.4} strokeDasharray={dash} />
        <line x1={bax0} y1={rowY + sh} x2={bax1} y2={rowY + sh} stroke={stroke} strokeWidth={1.4} strokeDasharray={dash} />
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
            <g key={i}>
              <polygon
                points={`${pt[0].toFixed(1)},${pt[1].toFixed(1)} ${next[0].toFixed(1)},${next[1].toFixed(1)} ${tx.toFixed(1)},${ty.toFixed(1)}`}
                fill={fill}
                fillOpacity={0.82}
              />
              <path
                d={`M ${pt[0].toFixed(1)} ${pt[1].toFixed(1)} L ${tx.toFixed(1)} ${ty.toFixed(1)} L ${next[0].toFixed(1)} ${next[1].toFixed(1)}`}
                fill="none"
                stroke={stroke}
                strokeWidth={1.6}
              />
            </g>
          );
        })}
        <polygon
          points={basePts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ")}
          fill={fill}
          fillOpacity={0.72}
          stroke={stroke}
          strokeWidth={1.4}
          strokeDasharray={dash}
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
        <circle cx={ox + 44} cy={oy - r} r={r} fill={fill} fillOpacity={0.75} stroke={stroke} strokeWidth={1.6} />
        <rect x={ox} y={oy} width={rw} height={rh} fill={fill} fillOpacity={0.85} stroke={stroke} strokeWidth={1.6} />
        <circle cx={ox + 44} cy={oy + rh + r} r={r} fill={fill} fillOpacity={0.75} stroke={stroke} strokeWidth={1.6} />
      </g>
    );
  }

  if (item.shape === "cone") {
    return (
      <g key={item.id || idx}>
        <path
          d="M 160 32 L 95 128 A 116 116 0 0 0 225 128 Z"
          fill={fill}
          fillOpacity={0.85}
          stroke={stroke}
          strokeWidth={1.6}
        />
        <circle cx={160} cy={162} r={24} fill={fill} fillOpacity={0.75} stroke={stroke} strokeWidth={1.6} />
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
        padding: "4px",
      }}
    >
      <svg viewBox="0 0 320 220" preserveAspectRatio="xMidYMid meet" style={{ width: "100%", height: "100%" }}>
        {primary ? renderSingleNet(primary, 0) : null}
      </svg>
    </div>
  );
};
