import type { EditorShape } from "../../types/editorShape";

export type StyleColorKey =
  | "black"
  | "grey"
  | "lightViolet"
  | "violet"
  | "blue"
  | "lightBlue"
  | "yellow"
  | "orange"
  | "green"
  | "lightGreen"
  | "lightRed"
  | "red";

export type FillMode = "none" | "semi" | "solid" | "hatch" | "paper";
export type DashMode = "solid" | "dashed" | "dotted";
export type SizeKey = "s" | "m" | "l" | "xl";

export interface ShapeStyleState {
  color: StyleColorKey;
  fill: FillMode;
  dash: DashMode;
  size: SizeKey;
  opacity: number;
}

export interface SelectionStyleState {
  color: StyleColorKey | "mixed" | null;
  fill: FillMode | "mixed" | null;
  dash: DashMode | "mixed" | null;
  size: SizeKey | "mixed" | null;
  opacity: number | "mixed" | null;
}

export interface StyleCapabilities {
  color: boolean;
  fill: boolean;
  dash: boolean;
  size: boolean;
  opacity: boolean;
}

export interface StyleColorToken {
  key: StyleColorKey;
  label: string;
  stroke: string;
  tint: string;
}

export const STYLE_COLORS: readonly StyleColorToken[] = [
  { key: "black", label: "검정", stroke: "#1E293B", tint: "#DDDFE2" },
  { key: "grey", label: "회색", stroke: "#94A3B8", tint: "#EFF1F4" },
  { key: "lightViolet", label: "연보라", stroke: "#B4A7F0", tint: "#F4F2FD" },
  { key: "violet", label: "보라", stroke: "#6D5BD0", tint: "#E9E6F8" },
  { key: "blue", label: "파랑", stroke: "#2F6FED", tint: "#E0E9FC" },
  { key: "lightBlue", label: "하늘", stroke: "#5AA9F0", tint: "#E6F2FD" },
  { key: "yellow", label: "노랑", stroke: "#D9A21B", tint: "#F9F1DD" },
  { key: "orange", label: "주황", stroke: "#E0702A", tint: "#FAEADF" },
  { key: "green", label: "초록", stroke: "#2C7A63", tint: "#DFEBE8" },
  { key: "lightGreen", label: "연두", stroke: "#4FA772", tint: "#E5F2EA" },
  { key: "lightRed", label: "연빨강", stroke: "#F08A8A", tint: "#FDEDED" },
  { key: "red", label: "빨강", stroke: "#D64F6B", tint: "#F9E5E9" },
] as const;

const COLOR_MAP: Record<StyleColorKey, StyleColorToken> = Object.fromEntries(
  STYLE_COLORS.map((item) => [item.key, item]),
) as Record<StyleColorKey, StyleColorToken>;

export const STROKE_WIDTH_BY_SIZE: Record<SizeKey, number> = {
  s: 1,
  m: 1.5,
  l: 2.5,
  xl: 4,
};

export const FONT_SIZE_BY_SIZE: Record<SizeKey, number> = {
  s: 22,
  m: 30,
  l: 40,
  xl: 52,
};

export const DEFAULT_SHAPE_STYLE: ShapeStyleState = {
  color: "black",
  fill: "paper",
  dash: "solid",
  size: "m",
  opacity: 1,
};

const LINE_LIKE_PRESETS = new Set([
  "arc",
  "semicircle",
  "quarterArc",
  "curve",
  "freeformScribble",
]);

function normalizeHex(value: string | undefined): string {
  return (value ?? "").trim().toUpperCase();
}

function mixWithWhite(hex: string, weight = 0.15): string {
  const cleaned = normalizeHex(hex).replace(/^#/, "");
  if (!/^[0-9A-F]{6}$/.test(cleaned)) return "#E2E8F0";
  const r = parseInt(cleaned.slice(0, 2), 16);
  const g = parseInt(cleaned.slice(2, 4), 16);
  const b = parseInt(cleaned.slice(4, 6), 16);
  const mr = Math.round(r * weight + 255 * (1 - weight));
  const mg = Math.round(g * weight + 255 * (1 - weight));
  const mb = Math.round(b * weight + 255 * (1 - weight));
  return `#${mr.toString(16).padStart(2, "0")}${mg.toString(16).padStart(2, "0")}${mb.toString(16).padStart(2, "0")}`.toUpperCase();
}

function clampOpacity(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.max(0.1, Math.min(1, Math.round(value * 100) / 100));
}

export function matchStyleColorKey(hex: string | undefined): StyleColorKey | null {
  const norm = normalizeHex(hex);
  if (!norm) return null;
  for (const token of STYLE_COLORS) {
    if (normalizeHex(token.stroke) === norm) return token.key;
  }
  return null;
}

export function dashArrayFor(dash: DashMode, strokeWidth: number): string | undefined {
  if (dash === "solid") return undefined;
  const w = Number.isFinite(strokeWidth) && strokeWidth > 0 ? strokeWidth : 1.5;
  if (dash === "dashed") {
    const dashLen = Math.max(6, Math.round(w * 4));
    const gapLen = Math.max(4, Math.round(w * 3));
    return `${dashLen} ${gapLen}`;
  }
  const dotLen = w <= 1.25 ? 1.5 : Math.max(1, Math.round(w));
  const gapLen = Math.max(3, Math.round(w * 2.2));
  return `${dotLen} ${gapLen}`;
}

export function parseDash(dasharray: string | undefined, strokeWidth: number): DashMode {
  const raw = (dasharray ?? "").trim();
  if (!raw) return "solid";
  const first = parseFloat(raw.split(/[\s,]+/)[0] ?? "");
  if (!Number.isFinite(first) || first <= 0) return "solid";
  const w = Number.isFinite(strokeWidth) && strokeWidth > 0 ? strokeWidth : 1.5;
  return first <= w * 1.6 ? "dotted" : "dashed";
}

function isPointShape(shape: EditorShape): boolean {
  return (
    shape.type === "circle" &&
    shape.strokeWidth === 0 &&
    Boolean(shape.fill) &&
    normalizeHex(shape.fill) === normalizeHex(shape.stroke)
  );
}

export function styleCapabilities(shape: EditorShape): StyleCapabilities {
  if (shape.locked) {
    return { color: false, fill: false, dash: false, size: false, opacity: false };
  }
  switch (shape.type) {
    case "rect":
      return { color: true, fill: true, dash: true, size: true, opacity: true };
    case "circle":
      return isPointShape(shape)
        ? { color: true, fill: false, dash: false, size: false, opacity: true }
        : { color: true, fill: true, dash: true, size: true, opacity: true };
    case "path":
      return {
        color: true,
        fill: !LINE_LIKE_PRESETS.has(shape.shapePreset ?? ""),
        dash: true,
        size: true,
        opacity: true,
      };
    case "line":
    case "connector":
      return { color: true, fill: false, dash: true, size: true, opacity: true };
    case "text":
    case "math":
      return { color: true, fill: false, dash: false, size: true, opacity: true };
    case "table":
      return { color: true, fill: true, dash: false, size: true, opacity: true };
    case "baseTenBlock":
      return { color: true, fill: false, dash: false, size: true, opacity: true };
    case "image":
      return { color: false, fill: false, dash: false, size: false, opacity: true };
    case "interactiveWidget":
      return { color: false, fill: false, dash: false, size: false, opacity: false };
  }
}

export function mergeStyleCapabilities(shapes: readonly EditorShape[]): StyleCapabilities {
  if (!shapes.length) {
    return { color: true, fill: true, dash: true, size: true, opacity: true };
  }
  const merged: StyleCapabilities = { color: false, fill: false, dash: false, size: false, opacity: false };
  for (const shape of shapes) {
    const caps = styleCapabilities(shape);
    if (caps.color) merged.color = true;
    if (caps.fill) merged.fill = true;
    if (caps.dash) merged.dash = true;
    if (caps.size) merged.size = true;
    if (caps.opacity) merged.opacity = true;
  }
  return merged;
}

export function readFillMode(shape: EditorShape): FillMode | null {
  if (!("fill" in shape)) return null;
  const raw = shape.fill;
  const norm = normalizeHex(raw);
  if (!norm || norm === "NONE" || norm === "TRANSPARENT") return "none";
  if (norm.startsWith("HATCH:")) return "hatch";
  if (norm === "#FFFFFF" || norm === "#FFF" || norm === "WHITE") return "paper";
  const stroke = "stroke" in shape ? shape.stroke : undefined;
  if (stroke && normalizeHex(stroke) === norm) return "solid";
  for (const token of STYLE_COLORS) {
    if (normalizeHex(token.tint) === norm) return "semi";
  }
  if (stroke && mixWithWhite(stroke, 0.15) === norm) return "semi";
  return null;
}

function resolveTintForColor(colorKey: StyleColorKey | null, fallbackStroke: string | undefined): string {
  if (colorKey) return COLOR_MAP[colorKey].tint;
  return fallbackStroke ? mixWithWhite(fallbackStroke, 0.15) : COLOR_MAP.black.tint;
}

function resolveFillValue(mode: FillMode, colorKey: StyleColorKey | null, strokeHex: string): string {
  switch (mode) {
    case "none":
      return "none";
    case "paper":
      return "#ffffff";
    case "solid":
      return strokeHex;
    case "semi":
      return resolveTintForColor(colorKey, strokeHex);
    case "hatch":
      return `hatch:${strokeHex}`;
  }
}

function nearestSizeKey(value: number, table: Record<SizeKey, number>): SizeKey {
  let best: SizeKey = "m";
  let bestDiff = Infinity;
  for (const key of ["s", "m", "l", "xl"] as const) {
    const diff = Math.abs(value - table[key]);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = key;
    }
  }
  return best;
}

export function applyStylePatch(shape: EditorShape, patch: Partial<ShapeStyleState>): EditorShape {
  const caps = styleCapabilities(shape);
  if (!caps.color && !caps.fill && !caps.dash && !caps.size && !caps.opacity) {
    return shape;
  }

  let next: Record<string, unknown> | null = null;
  const ensureNext = (): Record<string, unknown> => {
    if (!next) next = { ...shape };
    return next;
  };

  if (patch.opacity !== undefined && caps.opacity) {
    const clamped = clampOpacity(patch.opacity);
    ensureNext().opacity = clamped >= 0.995 ? undefined : clamped;
  }

  if (shape.type === "image") {
    return (next ?? shape) as EditorShape;
  }

  if (shape.type === "text") {
    if (patch.color !== undefined && caps.color) {
      ensureNext().fill = COLOR_MAP[patch.color].stroke;
    }
    if (patch.size !== undefined && caps.size) {
      ensureNext().fontSize = FONT_SIZE_BY_SIZE[patch.size];
    }
    return (next ?? shape) as EditorShape;
  }

  if (shape.type === "math") {
    if (patch.color !== undefined && caps.color) {
      ensureNext().color = COLOR_MAP[patch.color].stroke;
    }
    if (patch.size !== undefined && caps.size) {
      ensureNext().fontSize = FONT_SIZE_BY_SIZE[patch.size];
    }
    return (next ?? shape) as EditorShape;
  }

  if (shape.type === "baseTenBlock") {
    if (patch.color !== undefined && caps.color) {
      const stroke = COLOR_MAP[patch.color].stroke;
      const obj = ensureNext();
      obj.stroke = stroke;
      obj.fill = mixWithWhite(stroke, 0.32);
      obj.topFill = mixWithWhite(stroke, 0.16);
      obj.sideFill = mixWithWhite(stroke, 0.5);
    }
    if (patch.size !== undefined && caps.size) {
      ensureNext().strokeWidth = STROKE_WIDTH_BY_SIZE[patch.size];
    }
    return (next ?? shape) as EditorShape;
  }

  if (isPointShape(shape)) {
    if (patch.color !== undefined && caps.color) {
      const hex = COLOR_MAP[patch.color].stroke;
      const obj = ensureNext();
      obj.stroke = hex;
      obj.fill = hex;
    }
    return (next ?? shape) as EditorShape;
  }

  const currentStroke = ("stroke" in shape ? shape.stroke : undefined) ?? COLOR_MAP.black.stroke;
  const targetColorKey = patch.color !== undefined && caps.color
    ? patch.color
    : matchStyleColorKey(currentStroke);
  const targetStroke = patch.color !== undefined && caps.color
    ? COLOR_MAP[patch.color].stroke
    : currentStroke;

  if (patch.color !== undefined && caps.color) {
    ensureNext().stroke = targetStroke;
  }

  if (caps.fill) {
    if (patch.fill !== undefined) {
      ensureNext().fill = resolveFillValue(patch.fill, targetColorKey, targetStroke);
    } else if (patch.color !== undefined && caps.color) {
      const currentFillMode = readFillMode(shape);
      if (currentFillMode === "semi" || currentFillMode === "solid" || currentFillMode === "hatch") {
        ensureNext().fill = resolveFillValue(currentFillMode, targetColorKey, targetStroke);
      }
    }
  }

  const oldWidth = ("strokeWidth" in shape && typeof shape.strokeWidth === "number")
    ? shape.strokeWidth
    : STROKE_WIDTH_BY_SIZE.m;
  const nextWidth = patch.size !== undefined && caps.size
    ? STROKE_WIDTH_BY_SIZE[patch.size]
    : oldWidth;

  if (patch.size !== undefined && caps.size) {
    ensureNext().strokeWidth = nextWidth;
  }

  if (caps.dash) {
    const oldDashRaw = "strokeDasharray" in shape ? shape.strokeDasharray : undefined;
    if (patch.dash !== undefined) {
      ensureNext().strokeDasharray = dashArrayFor(patch.dash, nextWidth);
    } else if (patch.size !== undefined && caps.size) {
      const currentDash = parseDash(oldDashRaw, oldWidth);
      if (currentDash !== "solid") {
        ensureNext().strokeDasharray = dashArrayFor(currentDash, nextWidth);
      }
    }
  }

  return (next ?? shape) as EditorShape;
}

export function applyStyleToNewShape(shape: EditorShape, state: ShapeStyleState): EditorShape {
  return applyStylePatch(shape, state);
}

function reduceUniform<T extends string | number>(values: Array<T | null>): T | "mixed" | null {
  if (!values.length) return null;
  const first = values[0];
  if (first === null) return values.every((v) => v === null) ? null : "mixed";
  for (let i = 1; i < values.length; i += 1) {
    if (values[i] !== first) return "mixed";
  }
  return first;
}

export function readSelectionStyle(shapes: readonly EditorShape[]): SelectionStyleState {
  const colors: Array<StyleColorKey | null> = [];
  const fills: Array<FillMode | null> = [];
  const dashes: Array<DashMode | null> = [];
  const sizes: Array<SizeKey | null> = [];
  const opacities: Array<number | null> = [];

  for (const shape of shapes) {
    const caps = styleCapabilities(shape);
    if (caps.color) {
      const rawColor = shape.type === "text"
        ? shape.fill
        : shape.type === "math"
          ? shape.color
          : ("stroke" in shape ? shape.stroke : undefined);
      colors.push(matchStyleColorKey(rawColor));
    }
    if (caps.fill) {
      fills.push(readFillMode(shape));
    }
    if (caps.dash) {
      const rawDash = "strokeDasharray" in shape ? shape.strokeDasharray : undefined;
      const w = "strokeWidth" in shape && typeof shape.strokeWidth === "number"
        ? shape.strokeWidth
        : STROKE_WIDTH_BY_SIZE.m;
      dashes.push(parseDash(rawDash, w));
    }
    if (caps.size) {
      if (shape.type === "text" || shape.type === "math") {
        sizes.push(nearestSizeKey(shape.fontSize ?? FONT_SIZE_BY_SIZE.m, FONT_SIZE_BY_SIZE));
      } else {
        const w = "strokeWidth" in shape && typeof shape.strokeWidth === "number"
          ? shape.strokeWidth
          : STROKE_WIDTH_BY_SIZE.m;
        sizes.push(nearestSizeKey(w, STROKE_WIDTH_BY_SIZE));
      }
    }
    if (caps.opacity) {
      opacities.push(typeof shape.opacity === "number" ? clampOpacity(shape.opacity) : 1);
    }
  }

  return {
    color: reduceUniform(colors),
    fill: reduceUniform(fills),
    dash: reduceUniform(dashes),
    size: reduceUniform(sizes),
    opacity: reduceUniform(opacities),
  };
}
