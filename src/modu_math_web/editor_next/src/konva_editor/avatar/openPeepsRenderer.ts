import { createAvatar } from "@dicebear/core";
import { openPeeps } from "@dicebear/collection";
import rawIllustrationManifest from "../../../../../modu_math/avatar/illustrations/manifest.json";

export const AVATAR_PEEPS_PREFIX = "avatar://peeps";
export const ILLUS_URI_PREFIX = "illus://";

export interface OpenPeepsConfig {
  seed: string;
  head: string;
  face: string;
  accessories: string;
  clothingColor: string;
  skinColor: string;
  flip?: boolean;
  hasSpeechBubble?: boolean;
  speechText?: string;
  bubblePosition?: "top-right" | "top-left" | "right";
}

export const DEFAULT_PEEPS_CONFIG: OpenPeepsConfig = {
  seed: "student",
  head: "short1",
  face: "smile",
  accessories: "none",
  clothingColor: "ffffff",
  skinColor: "ffffff",
  flip: false,
  hasSpeechBubble: false,
  speechText: "",
  bubblePosition: "top-right",
};

export interface PeepsOption {
  id: string;
  label: string;
  group?: "boy" | "girl" | "unisex";
}

export const PEEPS_HEAD_OPTIONS: PeepsOption[] = [
  { id: "short1", label: "단정한 숏컷 1", group: "boy" },
  { id: "short2", label: "단정한 숏컷 2", group: "boy" },
  { id: "short3", label: "자연스러운 숏컷", group: "boy" },
  { id: "short4", label: "앞머리 숏컷", group: "boy" },
  { id: "short5", label: "스포츠 숏컷", group: "boy" },
  { id: "medium1", label: "미디엄 1", group: "boy" },
  { id: "medium2", label: "미디엄 2", group: "boy" },
  { id: "hatBeanie", label: "비니 모자", group: "unisex" },
  { id: "hatHip", label: "캡 모자", group: "unisex" },
  { id: "bangs", label: "앞머리 단발 1", group: "girl" },
  { id: "bangs2", label: "앞머리 단발 2", group: "girl" },
  { id: "mediumBangs", label: "미디엄 앞머리", group: "girl" },
  { id: "mediumStraight", label: "생머리 단발", group: "girl" },
  { id: "long", label: "긴 생머리", group: "girl" },
  { id: "longBangs", label: "긴 앞머리", group: "girl" },
  { id: "bun", label: "올림머리", group: "girl" },
  { id: "buns", label: "양갈래 만두머리", group: "girl" },
];

export const PEEPS_FACE_OPTIONS: PeepsOption[] = [
  { id: "smile", label: "미소" },
  { id: "smileBig", label: "활짝 웃음" },
  { id: "cute", label: "귀여운 표정" },
  { id: "calm", label: "차분한 표정" },
  { id: "explaining", label: "설명하는 표정" },
  { id: "cheeky", label: "장난스러운 표정" },
  { id: "awe", label: "놀란 표정" },
  { id: "driven", label: "집중한 표정" },
  { id: "serious", label: "진지한 표정" },
  { id: "concerned", label: "고민하는 표정" },
  { id: "smileTeethGap", label: "개구쟁이 웃음" },
  { id: "eatingHappy", label: "행복한 표정" },
];

export const PEEPS_ACCESSORY_OPTIONS: PeepsOption[] = [
  { id: "none", label: "없음" },
  { id: "glasses", label: "둥근 안경" },
  { id: "glasses2", label: "사각 안경" },
  { id: "glasses3", label: "클래식 안경" },
  { id: "glasses4", label: "얇은 안경" },
  { id: "glasses5", label: "뿔테 안경" },
  { id: "sunglasses", label: "선글라스" },
];

export const PEEPS_CLOTHING_PALETTES: { id: string; label: string; hex: string }[] = [
  { id: "ffffff", label: "흑백 라인아트", hex: "#ffffff" },
  { id: "8fa7df", label: "스카이 블루", hex: "#8fa7df" },
  { id: "9ddadb", label: "민트", hex: "#9ddadb" },
  { id: "78e185", label: "소프트 그린", hex: "#78e185" },
  { id: "ffcf77", label: "따뜻한 노랑", hex: "#ffcf77" },
  { id: "e78276", label: "코랄", hex: "#e78276" },
];

export const PEEPS_SKIN_PALETTES: { id: string; label: string; hex: string }[] = [
  { id: "ffffff", label: "흑백(순백)", hex: "#ffffff" },
  { id: "ffdbb4", label: "밝은 살구", hex: "#ffdbb4" },
  { id: "edb98a", label: "따뜻한 베이지", hex: "#edb98a" },
  { id: "d08b5b", label: "건강한 톤", hex: "#d08b5b" },
];

export interface IllustrationCatalogItem {
  id: string;
  uri: string;
  label: string;
  category: "props" | "scenes";
  file: string;
  width: number;
  height: number;
  tags: string[];
}

interface ManifestEntry {
  id: string;
  uri: string;
  label?: string;
  category: string;
  file: string;
  width: number;
  height: number;
  tags?: string[];
}

export const ILLUSTRATION_CATALOG: IllustrationCatalogItem[] = Object.values(
  rawIllustrationManifest as Record<string, ManifestEntry>,
).map((entry) => {
  const maxDefaultW = entry.category === "scenes" ? 280 : 180;
  const scale = entry.width > maxDefaultW ? maxDefaultW / entry.width : 1;
  return {
    id: entry.id,
    uri: entry.uri,
    label: entry.label || entry.id,
    category: entry.category === "scenes" ? "scenes" : "props",
    file: entry.file,
    width: Math.max(40, Math.round(entry.width * scale)),
    height: Math.max(40, Math.round(entry.height * scale)),
    tags: entry.tags || [],
  };
});

const ILLUSTRATION_BY_SLUG = new Map<string, IllustrationCatalogItem>(
  ILLUSTRATION_CATALOG.map((item) => [item.id, item]),
);

export function isPeepsUri(value: unknown): value is string {
  return typeof value === "string" && value.startsWith(AVATAR_PEEPS_PREFIX);
}

export function isIllustrationUri(value: unknown): value is string {
  return typeof value === "string" && value.startsWith(ILLUS_URI_PREFIX);
}

export function resolveIllustrationStaticUrl(uri: string): string {
  if (!isIllustrationUri(uri)) return uri;
  const slug = uri.slice(ILLUS_URI_PREFIX.length).split("/").filter(Boolean).pop() || "";
  const entry = ILLUSTRATION_BY_SLUG.get(slug);
  const fileName = entry ? entry.file : `${slug}.webp`;
  return `/static/editor_next/konva_assets/illustrations/${encodeURIComponent(fileName)}`;
}

export function normalizePeepsConfig(raw?: Partial<OpenPeepsConfig> | null): OpenPeepsConfig {
  const data = raw ?? {};
  return {
    seed: (data.seed || DEFAULT_PEEPS_CONFIG.seed).trim() || "student",
    head: data.head || DEFAULT_PEEPS_CONFIG.head,
    face: data.face || DEFAULT_PEEPS_CONFIG.face,
    accessories: data.accessories || "none",
    clothingColor: (data.clothingColor || DEFAULT_PEEPS_CONFIG.clothingColor).replace(/^#/, ""),
    skinColor: (data.skinColor || DEFAULT_PEEPS_CONFIG.skinColor).replace(/^#/, ""),
    flip: Boolean(data.flip),
    hasSpeechBubble: Boolean(data.hasSpeechBubble),
    speechText: data.speechText || "",
    bubblePosition: data.bubblePosition || "top-right",
  };
}

export function encodePeepsUri(raw?: Partial<OpenPeepsConfig> | null): string {
  const cfg = normalizePeepsConfig(raw);
  const params = new URLSearchParams();
  params.set("seed", cfg.seed);
  if (cfg.head) params.set("head", cfg.head);
  if (cfg.face && cfg.face !== DEFAULT_PEEPS_CONFIG.face) params.set("face", cfg.face);
  if (cfg.accessories && cfg.accessories !== "none") params.set("accessories", cfg.accessories);
  if (cfg.clothingColor && cfg.clothingColor !== DEFAULT_PEEPS_CONFIG.clothingColor) {
    params.set("clothingColor", cfg.clothingColor);
  }
  if (cfg.skinColor && cfg.skinColor !== DEFAULT_PEEPS_CONFIG.skinColor) {
    params.set("skinColor", cfg.skinColor);
  }
  if (cfg.flip) params.set("flip", "1");
  return `${AVATAR_PEEPS_PREFIX}?${params.toString()}`;
}

export function parsePeepsUri(uri: string): OpenPeepsConfig {
  if (!isPeepsUri(uri)) return { ...DEFAULT_PEEPS_CONFIG };
  const idx = uri.indexOf("?");
  if (idx === -1) return { ...DEFAULT_PEEPS_CONFIG };
  const params = new URLSearchParams(uri.slice(idx + 1));
  return normalizePeepsConfig({
    seed: params.get("seed") || DEFAULT_PEEPS_CONFIG.seed,
    head: params.get("head") || DEFAULT_PEEPS_CONFIG.head,
    face: params.get("face") || DEFAULT_PEEPS_CONFIG.face,
    accessories: params.get("accessories") || "none",
    clothingColor: params.get("clothingColor") || params.get("clothing") || DEFAULT_PEEPS_CONFIG.clothingColor,
    skinColor: params.get("skinColor") || params.get("skin") || DEFAULT_PEEPS_CONFIG.skinColor,
    flip: params.get("flip") === "1" || params.get("flip") === "true",
  });
}

export function generateRandomPeepsConfig(prev?: OpenPeepsConfig): OpenPeepsConfig {
  const pick = <T,>(arr: T[]) => arr[Math.floor(Math.random() * arr.length)];
  const randomSeed = `kid_${Math.random().toString(36).slice(2, 7)}`;
  const useGlasses = Math.random() < 0.35;
  return normalizePeepsConfig({
    seed: randomSeed,
    head: pick(PEEPS_HEAD_OPTIONS).id,
    face: pick(PEEPS_FACE_OPTIONS).id,
    accessories: useGlasses ? pick(PEEPS_ACCESSORY_OPTIONS.slice(1)).id : "none",
    clothingColor: prev?.clothingColor || "ffffff",
    skinColor: prev?.skinColor || "ffffff",
    hasSpeechBubble: prev?.hasSpeechBubble,
    speechText: prev?.speechText,
    bubblePosition: prev?.bubblePosition,
  });
}

const peepsCache = new Map<string, string>();

export function renderOpenPeepsSvg(raw?: Partial<OpenPeepsConfig> | null): string {
  const cfg = normalizePeepsConfig(raw);
  const options: Record<string, unknown> = {
    seed: cfg.seed,
    facialHairProbability: 0,
    maskProbability: 0,
    accessoriesProbability: cfg.accessories !== "none" ? 100 : 0,
    head: [cfg.head],
    face: [cfg.face],
    clothingColor: [cfg.clothingColor],
    skinColor: [cfg.skinColor],
  };
  if (cfg.accessories !== "none") {
    options.accessories = [cfg.accessories];
  }
  if (cfg.flip) {
    options.flip = true;
  }
  return createAvatar(openPeeps, options as Parameters<typeof createAvatar>[1]).toString();
}

export function renderOpenPeepsDataUri(raw?: Partial<OpenPeepsConfig> | null): string {
  const key = encodePeepsUri(raw);
  const hit = peepsCache.get(key);
  if (hit) return hit;
  const svg = renderOpenPeepsSvg(raw);
  const uri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  if (peepsCache.size > 200) {
    const oldest = peepsCache.keys().next().value;
    if (oldest) peepsCache.delete(oldest);
  }
  peepsCache.set(key, uri);
  return uri;
}
