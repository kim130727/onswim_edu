import { ONS_MATH_TOKENS } from "./mathTokens";

export type VisualAid =
  | { kind: "decimal"; value: number; places: 1 | 2; showValue: boolean }
  | { kind: "ruler"; length: number; millimeters: boolean; segment: number | null }
  | { kind: "clock"; hour: number; minute: number; numbers: boolean }
  | { kind: "bars"; axisMax?: number; entries: { label: string; value: number }[]; unit: string; showValue: boolean };

export const aidNames = { decimal: "소수 시각화", ruler: "자", clock: "시계", bars: "막대그래프" };
export const aidDefaults: VisualAid[] = [
  { kind: "decimal", value: 0.7, places: 1, showValue: false },
  { kind: "ruler", length: 10, millimeters: true, segment: 6 },
  { kind: "clock", hour: 3, minute: 30, numbers: true },
  { kind: "bars", entries: [{ label: "사과", value: 4 }, { label: "배", value: 6 }, { label: "감", value: 3 }], unit: "개", showValue: false },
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
