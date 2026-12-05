/* Lucian UX/UI Prompt #015 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#015 */
/* Combined with UI-UX-Pro-Max Dimensional Layering & Soft Tactile Card aesthetics */
import type { EditorShape, RectShape, TextShape } from "../types/editorShape";

export type NumberCardTheme = "lucian_indigo" | "pastel_clay" | "cobalt_edu" | "editorial_slate";

export interface NumberCardsConfig {
  cards: string[]; // 2..8 card values (e.g. ["6", "8", "9", "7"])
  theme: NumberCardTheme;
  cardWidth: number;
  cardHeight: number;
  gap: number;
  showTopPip: boolean;
}

export interface NumberCardsBuildResult {
  shapes: EditorShape[];
  width: number;
  height: number;
}

interface CardPalette {
  fill: string;
  stroke: string;
  shadow: string;
  pip: string;
  text: string;
}

const PASTEL_PALETTES: CardPalette[] = [
  { fill: "#EFF6FF", stroke: "#3B82F6", shadow: "#BFDBFE", pip: "#3B82F6", text: "#0F172A" },
  { fill: "#FFF1F2", stroke: "#F43F5E", shadow: "#FECDD3", pip: "#F43F5E", text: "#0F172A" },
  { fill: "#FFFBEB", stroke: "#F59E0B", shadow: "#FDE68A", pip: "#F59E0B", text: "#0F172A" },
  { fill: "#ECFDF5", stroke: "#10B981", shadow: "#A7F3D0", pip: "#10B981", text: "#0F172A" },
  { fill: "#F5F3FF", stroke: "#8B5CF6", shadow: "#DDD6FE", pip: "#8B5CF6", text: "#0F172A" },
  { fill: "#F0F9FF", stroke: "#0EA5E9", shadow: "#BAE6FD", pip: "#0EA5E9", text: "#0F172A" },
];

export const NUMBER_CARD_THEMES: Array<{
  id: NumberCardTheme;
  label: string;
  desc: string;
  swatch: string;
}> = [
  { id: "lucian_indigo", label: "루샨 인디고", desc: "깔끔한 화이트 + 인디고 입체 그림자", swatch: "#4F46E5" },
  { id: "pastel_clay", label: "파스텔 클레이", desc: "카드별 부드러운 파스텔 컬러", swatch: "#F43F5E" },
  { id: "cobalt_edu", label: "코발트 에듀", desc: "은은한 블루 틴트 학습 카드", swatch: "#2563EB" },
  { id: "editorial_slate", label: "에디토리얼 모노", desc: "세련된 슬레이트 입체 카드", swatch: "#334155" },
];

function paletteForCard(theme: NumberCardTheme, index: number): CardPalette {
  switch (theme) {
    case "pastel_clay":
      return PASTEL_PALETTES[index % PASTEL_PALETTES.length];
    case "cobalt_edu":
      return {
        fill: "#F0F6FF",
        stroke: "#2563EB",
        shadow: "#BFDBFE",
        pip: "#3B82F6",
        text: "#0F172A",
      };
    case "editorial_slate":
      return {
        fill: "#FFFFFF",
        stroke: "#1E293B",
        shadow: "#CBD5E1",
        pip: "#64748B",
        text: "#0F172A",
      };
    case "lucian_indigo":
    default:
      return {
        fill: "#FFFFFF",
        stroke: "#4F46E5",
        shadow: "#C7D2FE",
        pip: "#6366F1",
        text: "#0F172A",
      };
  }
}

export function buildNumberCardShapes(
  config: NumberCardsConfig,
  origin: { x: number; y: number },
  nextId: (prefix: string) => string,
): NumberCardsBuildResult {
  const cards = config.cards.slice(0, 8);
  const shapes: EditorShape[] = [];
  if (cards.length === 0) {
    return { shapes, width: 0, height: 0 };
  }

  const w = Math.max(48, Math.min(110, config.cardWidth || 68));
  const h = Math.max(58, Math.min(130, config.cardHeight || 82));
  const gap = Math.max(8, Math.min(48, config.gap || 20));
  const shadowOffsetY = 4;

  cards.forEach((rawValue, idx) => {
    const val = rawValue.trim() || "0";
    const pal = paletteForCard(config.theme, idx);
    const x = origin.x + idx * (w + gap);
    const y = origin.y;

    // 1. Dimensional bottom tactile lip / shadow layer
    const shadowRect: RectShape = {
      id: nextId(`ncard_${idx}_lip`),
      type: "rect",
      x,
      y: y + shadowOffsetY,
      width: w,
      height: h,
      fill: pal.shadow,
      stroke: pal.stroke,
      strokeWidth: 1.5,
      cornerRadius: 14,
    };
    shapes.push(shadowRect);

    // 2. Main elevated card surface
    const faceRect: RectShape = {
      id: nextId(`ncard_${idx}_face`),
      type: "rect",
      x,
      y,
      width: w,
      height: h,
      fill: pal.fill,
      stroke: pal.stroke,
      strokeWidth: 2,
      cornerRadius: 14,
    };
    shapes.push(faceRect);

    // 3. Optional refined top accent pill (Lucian editorial detail)
    if (config.showTopPip) {
      const pipW = Math.round(w * 0.34);
      const pipRect: RectShape = {
        id: nextId(`ncard_${idx}_pip`),
        type: "rect",
        x: x + Math.round((w - pipW) / 2),
        y: y + 8,
        width: pipW,
        height: 4,
        fill: pal.pip,
        stroke: "none",
        strokeWidth: 0,
        cornerRadius: 99,
      };
      shapes.push(pipRect);
    }

    // 4. Crisp centered numeral
    const fontSize = val.length >= 3 ? Math.round(w * 0.36) : val.length === 2 ? Math.round(w * 0.44) : Math.round(w * 0.52);
    const textY = y + Math.round((h - fontSize * 1.15) / 2) + (config.showTopPip ? 3 : 0);
    const digitText: TextShape = {
      id: nextId(`ncard_${idx}_txt`),
      type: "text",
      x,
      y: textY,
      width: w,
      height: Math.round(fontSize * 1.3),
      text: val,
      fontSize,
      fontFamily: '"Noto Sans KR", "Pretendard", sans-serif',
      fill: pal.text,
      align: "center",
      lineHeight: 1.2,
      sourceKind: "text",
    };
    shapes.push(digitText);
  });

  const totalWidth = cards.length * w + (cards.length - 1) * gap;
  return {
    shapes,
    width: totalWidth,
    height: h + shadowOffsetY,
  };
}
