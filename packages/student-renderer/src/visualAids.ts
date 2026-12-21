import { ONS_MATH_TOKENS } from "./mathTokens";

export type VisualAid =
  | { kind: "decimal"; value: number; places: 1 | 2; showValue: boolean }
  | { kind: "ruler"; length: number; millimeters: boolean; segment: number | null }
  | { kind: "clock"; hour: number; minute: number; numbers: boolean }
  | { kind: "bars"; axisMax?: number; entries: { label: string; value: number }[]; unit: string; showValue: boolean }
  | { kind: "fraction"; numerator: number; denominator: number; layout: "bar" | "circle"; showLabel: boolean }
  | { kind: "numberLine"; min: number; max: number; step: number; subdivisions: number; marker: number | null; showLabels: boolean }
  | { kind: "band"; entries: { label: string; value: number }[]; showPercent: boolean }
  | { kind: "pie"; entries: { label: string; value: number }[]; showPercent: boolean };

export const aidNames: Record<VisualAid["kind"], string> = {
  decimal: "소수 시각화",
  ruler: "자",
  clock: "시계",
  bars: "막대그래프",
  fraction: "분수 시각화",
  numberLine: "수직선 시각화",
  band: "띠그래프",
  pie: "원그래프",
};

export const aidDefaults: VisualAid[] = [
  { kind: "decimal", value: 0.7, places: 1, showValue: false },
  { kind: "fraction", numerator: 3, denominator: 5, layout: "bar", showLabel: true },
  { kind: "numberLine", min: 0, max: 5, step: 1, subdivisions: 2, marker: 2.5, showLabels: true },
  { kind: "ruler", length: 10, millimeters: true, segment: 6 },
  { kind: "clock", hour: 3, minute: 30, numbers: true },
  { kind: "bars", entries: [{ label: "사과", value: 4 }, { label: "배", value: 6 }, { label: "감", value: 3 }], unit: "개", showValue: false },
  { kind: "band", entries: [{ label: "축구", value: 40 }, { label: "농구", value: 30 }, { label: "배구", value: 20 }, { label: "기타", value: 10 }], showPercent: true },
  { kind: "pie", entries: [{ label: "독서", value: 35 }, { label: "운동", value: 25 }, { label: "음악", value: 25 }, { label: "기타", value: 15 }], showPercent: true },
];

const ink = ONS_MATH_TOKENS.light.ink;
const { forest, blue, coral, amber } = ONS_MATH_TOKENS.light.palette;
const prefix = "data:image/svg+xml;base64,";
const range = (n: number, draw: (index: number) => string) => Array.from({ length: n }, (_, i) => draw(i)).join("");
const validText = (s: string) => typeof s === "string" && s.trim().length > 0 && [...s].length <= 6 && !/[\u0000-\u001f]/.test(s);
const integer = (n: number, min: number, max: number) => Number.isInteger(n) && n >= min && n <= max;
const precise = (n: number, factor: number) => Number.isFinite(n) && Math.abs(n * factor - Math.round(n * factor)) < 1e-8;

export function aidError(a: VisualAid): string {
  switch (a.kind) {
    case "decimal":
      return (a.places === 1 || a.places === 2) && a.value >= 0 && a.value <= 1 && precise(a.value, 10 ** a.places)
        && typeof a.showValue === "boolean" ? "" : "0부터 1까지 선택한 자릿수에 맞게 입력하세요.";
    case "clock":
      return integer(a.hour, 1, 12) && integer(a.minute, 0, 59) && typeof a.numbers === "boolean"
        ? "" : "시는 1~12, 분은 0~59 사이의 정수로 입력하세요.";
    case "ruler":
      if (!integer(a.length, 1, 20) || typeof a.millimeters !== "boolean") return "자 길이는 1~20 cm 사이의 정수로 입력하세요.";
      return a.segment === null || (a.segment > 0 && a.segment <= a.length && precise(a.segment, a.millimeters ? 10 : 1))
        ? "" : "선분은 자의 길이 이내로 눈금에 맞춰 입력하세요.";
    case "bars":
      if (!Array.isArray(a.entries) || !integer(a.entries.length, 2, 8)) return "항목을 2~8개 입력하세요.";
      if (!a.entries.every(row => validText(row.label) && integer(row.value, 0, 9999))) return "항목명은 1~6자, 값은 0~9999 사이의 정수로 입력하세요.";
      if (new Set(a.entries.map(row => row.label.trim())).size !== a.entries.length) return "항목 이름이 겹치지 않게 입력하세요.";
      return (a.unit === "" || validText(a.unit)) && typeof a.showValue === "boolean" ? "" : "단위는 6자까지 입력하세요.";
    case "fraction":
      if (!integer(a.denominator, 2, 12)) return "분모는 2~12 사이의 정수로 입력하세요.";
      if (!integer(a.numerator, 0, a.denominator * 3)) return `분자는 0~${a.denominator * 3} 사이의 정수로 입력하세요.`;
      if (a.layout !== "bar" && a.layout !== "circle") return "표현 방식은 막대 또는 원 중에서 선택하세요.";
      return typeof a.showLabel === "boolean" ? "" : "분수 표시 설정이 올바르지 않습니다.";
    case "numberLine": {
      if (!integer(a.min, -20, 19) || !integer(a.max, -19, 20) || a.min >= a.max) return "최솟값과 최댓값은 -20~20 사이의 정수로 입력하세요.";
      if (!integer(a.step, 1, 10)) return "큰 눈금 간격은 1~10 사이의 정수로 입력하세요.";
      const span = a.max - a.min;
      const majorCount = span / a.step;
      if (!Number.isInteger(majorCount) || majorCount < 2 || majorCount > 12) return "전체 범위가 큰 눈금 간격으로 2~12칸 나누어떨어지게 입력하세요.";
      if (!integer(a.subdivisions, 1, 5)) return "작은 눈금 분할은 1~5 사이의 정수로 입력하세요.";
      if (a.marker !== null) {
        const subStep = a.step / a.subdivisions;
        if (typeof a.marker !== "number" || !Number.isFinite(a.marker) || a.marker < a.min - 1e-8 || a.marker > a.max + 1e-8 || !precise((a.marker - a.min) / subStep, 1)) {
          return "표시할 점은 수직선 범위 안의 눈금에 맞춰 입력하세요.";
        }
      }
      return typeof a.showLabels === "boolean" ? "" : "눈금 숫자 표시 설정이 올바르지 않습니다.";
    }
    case "band":
    case "pie": {
      if (!Array.isArray(a.entries) || !integer(a.entries.length, 2, 6)) return "항목을 2~6개 입력하세요.";
      if (!a.entries.every(row => validText(row.label) && integer(row.value, 1, 100))) return "항목명은 1~6자, 비율은 1~100 사이의 정수로 입력하세요.";
      if (new Set(a.entries.map(row => row.label.trim())).size !== a.entries.length) return "항목 이름이 겹치지 않게 입력하세요.";
      const total = a.entries.reduce((sum, row) => sum + row.value, 0);
      if (total !== 100) return `백분율 합계가 100%가 되어야 합니다. (현재 ${total}%)`;
      return typeof a.showPercent === "boolean" ? "" : "백분율 표시 설정이 올바르지 않습니다.";
    }
    default: return "지원하지 않는 교구입니다.";
  }
}

function text(x: number, y: number, value: string | number, size: number, anchor = "middle") {
  const safe = String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  return `<text x="${x}" y="${y}" text-anchor="${anchor}" font-size="${size}" fill="${ink}">${safe}</text>`;
}

function line(x1: number, y1: number, x2: number, y2: number, width = 1, color = ink) {
  return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="${width}"/>`;
}

export function barGeometry(a: Extract<VisualAid, { kind: "bars" }>) {
  // Keep tick spacing stable while the tallest bar is lowered.
  const max = Math.max(...a.entries.map(row => row.value), integer(a.axisMax ?? 0, 1, 10000) ? a.axisMax! : 1);
  const step = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000].find(n => n * 8 >= max)!;
  const ticks = Math.max(4, Math.ceil(max / step));
  const col = Math.max(64, 310 / a.entries.length, ...a.entries.map(row => [...row.label].length * 17 + 12));
  const width = 76 + col * a.entries.length;
  const y = (v: number) => 256 - 200 * v / (ticks * step);
  return { step, ticks, col, width, y };
}

export const rulerStep = (length: number) => Math.min(70, 480 / length);
export const decimalCell = (places: 1 | 2) => places === 1 ? 34 : 24;
export const minuteHandLength = (numbers: boolean) => numbers ? 73 : 101;

function render(a: VisualAid) {
  switch (a.kind) {
    case "decimal": {
      const rows = a.places === 1 ? 1 : 10;
      const cell = decimalCell(a.places);
      const width = 10 * cell + 4;
      const height = rows * cell + 4;
      const count = Math.round(a.value * rows * 10);
      const cells = range(rows * 10, i =>
        `<rect x="${3 + i % 10 * cell}" y="${3 + Math.floor(i / 10) * cell}" width="${cell - 2}" height="${cell - 2}" rx="3" stroke="${forest.stroke}" fill="${i < count ? forest.stroke : forest.softFill}"/>`);
      return { width, height: height + (a.showValue ? 34 : 0), body: cells + (a.showValue ? text(width / 2, height + 26, a.value.toFixed(a.places), 26) : "") };
    }
    case "ruler": {
      const step = rulerStep(a.length);
      const width = a.length * step + 40;
      const top = a.segment === null ? 4 : 32;
      const subdivisions = a.millimeters ? 10 : 1;
      let body = `<rect x="1" y="${top}" width="${width - 2}" height="66" rx="5" fill="${amber.softFill}" stroke="${amber.stroke}" stroke-width="2"/>`;
      body += range(a.length * subdivisions + 1, i => {
        const x = 20 + step * i / subdivisions;
        const major = i % subdivisions === 0;
        return line(x, top, x, top + (major ? 24 : i % 5 === 0 ? 16 : 9), major ? 2 : 1)
          + (major ? text(x, top + 43, i / subdivisions, 16) : "");
      });
      if (a.segment !== null) {
        const end = 20 + a.segment * step;
        body += line(20, 15, end, 15, 5, blue.stroke) + line(20, 6, 20, 27, 2, blue.stroke) + line(end, 6, end, 27, 2, blue.stroke);
      }
      return { width, height: top + 68, body: body + text(20, top + 60, "cm", 14) };
    }
    case "clock": {
      let body = `<circle cx="130" cy="130" r="126" fill="white" stroke="${forest.stroke}" stroke-width="5"/>`;
      body += range(60, i => `<g transform="rotate(${i * 6} 130 130)">${line(130, 10, 130, i % 5 ? 16 : 23, i % 5 ? 1 : 3)}</g>`);
      if (a.numbers) body += range(12, i => text(130 + 90 * Math.sin(i * Math.PI / 6), 138 - 90 * Math.cos(i * Math.PI / 6), i || 12, 23));
      const hand = (deg: number, length: number, weight: number, color: string) =>
        `<g transform="rotate(${deg} 130 130)" stroke-linecap="round">${line(130, 130, 130, 130 - length, weight, color)}</g>`;
      body += hand((a.hour % 12) * 30 + a.minute / 2, 60, 9, ink) + hand(a.minute * 6, minuteHandLength(a.numbers), 5, coral.stroke);
      return { width: 260, height: 260, body: body + `<circle cx="130" cy="130" r="7" fill="${ink}"/>` };
    }
    case "bars": {
      const { step, ticks, col, width, y } = barGeometry(a);
      let body = text(8, 21, a.unit, 16, "start");
      body += range(ticks + 1, i => line(64, y(i * step), width - 12, y(i * step), 1, ONS_MATH_TOKENS.light.gridMajor)
        + text(56, y(i * step) + 6, i * step, 16, "end"));
      body += a.entries.map(({ label, value }, i) => {
        const x = 64 + (i + 0.5) * col;
        return `<rect x="${x - col * 0.28}" y="${y(value)}" width="${col * 0.56}" height="${256 - y(value)}" fill="${forest.stroke}"/>`
          + text(x, 282, label, 16) + (a.showValue ? text(x, y(value) - 7, value, 16) : "");
      }).join("");
      return { width, height: 292, body: body + line(64, 56, 64, 256, 2) + line(64, 256, width - 12, 256, 2) };
    }
    case "fraction": {
      const wholes = Math.max(1, Math.ceil(a.numerator / a.denominator));
      const labelHeight = a.showLabel ? 44 : 0;
      if (a.layout === "bar") {
        const unitW = Math.max(180, Math.min(240, a.denominator * 28));
        const gap = 16;
        const barH = 48;
        const width = wholes * unitW + (wholes - 1) * gap + 16;
        const height = barH + 16 + labelHeight;
        let body = "";
        for (let u = 0; u < wholes; u++) {
          const ox = 8 + u * (unitW + gap);
          const cellW = unitW / a.denominator;
          for (let i = 0; i < a.denominator; i++) {
            const idx = u * a.denominator + i;
            const filled = idx < a.numerator;
            body += `<rect x="${ox + i * cellW}" y="8" width="${cellW}" height="${barH}" fill="${filled ? forest.stroke : forest.softFill}" stroke="${ink}" stroke-width="1.5"/>`;
          }
          body += `<rect x="${ox}" y="8" width="${unitW}" height="${barH}" fill="none" stroke="${ink}" stroke-width="2.2" rx="3"/>`;
        }
        if (a.showLabel) {
          const cx = width / 2;
          body += text(cx, barH + 30, a.numerator, 18)
            + line(cx - 16, barH + 35, cx + 16, barH + 35, 2, ink)
            + text(cx, barH + 53, a.denominator, 18);
        }
        return { width, height, body };
      }
      const r = 56;
      const gap = 18;
      const width = wholes * (r * 2) + (wholes - 1) * gap + 20;
      const height = r * 2 + 20 + labelHeight;
      let body = "";
      for (let u = 0; u < wholes; u++) {
        const cx = 10 + r + u * (r * 2 + gap);
        const cy = 10 + r;
        for (let i = 0; i < a.denominator; i++) {
          const idx = u * a.denominator + i;
          const filled = idx < a.numerator;
          const a0 = -Math.PI / 2 + (2 * Math.PI * i) / a.denominator;
          const a1 = -Math.PI / 2 + (2 * Math.PI * (i + 1)) / a.denominator;
          const x0 = cx + r * Math.cos(a0);
          const y0 = cy + r * Math.sin(a0);
          const x1 = cx + r * Math.cos(a1);
          const y1 = cy + r * Math.sin(a1);
          const largeArc = a1 - a0 > Math.PI ? 1 : 0;
          body += `<path d="M ${cx} ${cy} L ${x0.toFixed(2)} ${y0.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${x1.toFixed(2)} ${y1.toFixed(2)} Z" fill="${filled ? forest.stroke : forest.softFill}" stroke="${ink}" stroke-width="1.5"/>`;
        }
        body += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${ink}" stroke-width="2.2"/>`;
      }
      if (a.showLabel) {
        const cx = width / 2;
        const base = r * 2 + 16;
        body += text(cx, base + 18, a.numerator, 18)
          + line(cx - 16, base + 23, cx + 16, base + 23, 2, ink)
          + text(cx, base + 41, a.denominator, 18);
      }
      return { width, height, body };
    }
    case "numberLine": {
      const majorCount = (a.max - a.min) / a.step;
      const stepPx = Math.max(44, Math.min(72, 420 / majorCount));
      const padL = 28;
      const padR = 40;
      const axisW = majorCount * stepPx;
      const width = padL + axisW + padR;
      const axisY = a.marker !== null ? 44 : 26;
      const height = axisY + (a.showLabels ? 38 : 22);
      const xOf = (v: number) => padL + ((v - a.min) / (a.max - a.min)) * axisW;
      let body = line(padL - 8, axisY, padL + axisW + 18, axisY, 2.2, ink);
      body += `<polygon points="${padL + axisW + 26},${axisY} ${padL + axisW + 14},${axisY - 6} ${padL + axisW + 14},${axisY + 6}" fill="${ink}"/>`;
      const totalSub = majorCount * a.subdivisions;
      body += range(totalSub + 1, i => {
        const isMajor = i % a.subdivisions === 0;
        const val = a.min + (i * a.step) / a.subdivisions;
        const x = xOf(val);
        const tickH = isMajor ? 10 : 6;
        const tick = line(x, axisY - tickH, x, axisY + tickH, isMajor ? 2 : 1.2, ink);
        const label = isMajor && a.showLabels ? text(x, axisY + 28, Math.round(val), 15) : "";
        return tick + label;
      });
      if (a.marker !== null) {
        const mx = xOf(a.marker);
        const markerLabel = Number.isInteger(a.marker) ? String(a.marker) : Number(a.marker.toFixed(2)).toString();
        body += `<circle cx="${mx}" cy="${axisY}" r="6.5" fill="${forest.stroke}" stroke="white" stroke-width="2"/>`;
        body += text(mx, axisY - 15, markerLabel, 14);
      }
      return { width, height, body };
    }
    case "band": {
      const chartColors = [forest.softFill, blue.softFill, amber.softFill, coral.softFill, "#e9d5ff", "#e2e8f0"];
      const chartStrokes = [forest.stroke, blue.stroke, amber.stroke, coral.stroke, "#7e22ce", "#475569"];
      const padL = 24;
      const padR = 46;
      const barW = 420;
      const barY = 44;
      const barH = 58;
      const width = padL + barW + padR;
      const height = 124;
      let body = range(11, i => {
        const pct = i * 10;
        const x = padL + (barW * pct) / 100;
        return line(x, barY - 8, x, barY, i % 5 === 0 ? 1.8 : 1, ink)
          + (i % 2 === 0 ? text(x, barY - 14, pct, 12) : "");
      });
      body += text(padL + barW + 18, barY - 14, "(%)", 11, "start");
      let acc = 0;
      a.entries.forEach((entry, i) => {
        const x = padL + (barW * acc) / 100;
        const w = (barW * entry.value) / 100;
        acc += entry.value;
        const fill = chartColors[i % chartColors.length];
        const stroke = chartStrokes[i % chartStrokes.length];
        body += `<rect x="${x.toFixed(2)}" y="${barY}" width="${w.toFixed(2)}" height="${barH}" fill="${fill}" stroke="${stroke}" stroke-width="1.8"/>`;
        if (w >= 34) {
          const cx = x + w / 2;
          body += text(cx, a.showPercent ? barY + 26 : barY + 34, entry.label, w < 52 ? 11 : 13);
          if (a.showPercent) body += text(cx, barY + 45, `${entry.value}%`, w < 52 ? 10 : 12);
        }
      });
      body += `<rect x="${padL}" y="${barY}" width="${barW}" height="${barH}" fill="none" stroke="${ink}" stroke-width="2"/>`;
      return { width, height, body };
    }
    case "pie": {
      const chartColors = [forest.softFill, blue.softFill, amber.softFill, coral.softFill, "#e9d5ff", "#e2e8f0"];
      const chartStrokes = [forest.stroke, blue.stroke, amber.stroke, coral.stroke, "#7e22ce", "#475569"];
      const size = 280;
      const cx = size / 2;
      const cy = size / 2;
      const r = 104;
      let body = "";
      let acc = 0;
      a.entries.forEach((entry, i) => {
        const a0 = -Math.PI / 2 + (2 * Math.PI * acc) / 100;
        const a1 = -Math.PI / 2 + (2 * Math.PI * (acc + entry.value)) / 100;
        const mid = (a0 + a1) / 2;
        acc += entry.value;
        const x0 = cx + r * Math.cos(a0);
        const y0 = cy + r * Math.sin(a0);
        const x1 = cx + r * Math.cos(a1);
        const y1 = cy + r * Math.sin(a1);
        const largeArc = a1 - a0 > Math.PI ? 1 : 0;
        const fill = chartColors[i % chartColors.length];
        const stroke = chartStrokes[i % chartStrokes.length];
        body += `<path d="M ${cx} ${cy} L ${x0.toFixed(2)} ${y0.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${x1.toFixed(2)} ${y1.toFixed(2)} Z" fill="${fill}" stroke="${stroke}" stroke-width="1.6"/>`;
        if (entry.value >= 8) {
          const lr = r * 0.62;
          const lx = cx + lr * Math.cos(mid);
          const ly = cy + lr * Math.sin(mid);
          body += text(lx, a.showPercent ? ly - 2 : ly + 5, entry.label, entry.value < 14 ? 11 : 13);
          if (a.showPercent) body += text(lx, ly + 14, `${entry.value}%`, entry.value < 14 ? 10 : 12);
        }
      });
      body += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${ink}" stroke-width="2.2"/>`;
      body += range(20, i => {
        const ang = -Math.PI / 2 + (2 * Math.PI * i) / 20;
        const major = i % 5 === 0;
        const rIn = r - (major ? 7 : 4);
        const tick = line(cx + rIn * Math.cos(ang), cy + rIn * Math.sin(ang), cx + r * Math.cos(ang), cy + r * Math.sin(ang), major ? 1.8 : 1, ink);
        if (!major) return tick;
        const tr = r + 15;
        return tick + text(cx + tr * Math.cos(ang), cy + tr * Math.sin(ang) + 4, i * 5, 11);
      });
      return { width: size, height: size, body };
    }
  }
}

// Self-contained SVG keeps the existing ImageSlot, student preview and offline assignments in sync.
export function visualAidImage(a: VisualAid) {
  const error = aidError(a);
  if (error) throw new Error(error);
  const { width, height, body } = render(a);
  const spec = encodeURIComponent(JSON.stringify(a));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" data-onswim-aid="${spec}" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="sans-serif" font-weight="600">${body}</svg>`;
  const src = prefix + btoa(String.fromCharCode(...new TextEncoder().encode(svg)));
  return { width, height, src };
}

export function readVisualAid(src: string): VisualAid | null {
  if (!src.startsWith(prefix) || src.length > 60000) return null;
  try {
    const spec = atob(src.slice(prefix.length)).match(/^<svg [^>]*data-onswim-aid="([^"]+)"/)?.[1];
    if (!spec) return null;
    const parsed: VisualAid = JSON.parse(decodeURIComponent(spec));
    return aidError(parsed) ? null : parsed;
  } catch {
    return null;
  }
}
