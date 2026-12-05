export type AvatarGender = "boy" | "girl";

export type AvatarFraming = "head" | "upper" | "full";

export type HairCategory = "all" | "short" | "long" | "covered";

export type AvatarHairStyle =
  // Short
  | "dandy"
  | "spiky"
  | "parted"
  | "curls"
  | "afro"
  | "buzz"
  // Long
  | "bob"
  | "ponytail"
  | "twintail"
  | "wavy_long"
  | "braids"
  | "buns"
  // Covered / Headwear
  | "cap"
  | "beanie"
  | "hijab"
  | "headband";

export type AvatarEyes =
  | "gentle"
  | "sparkle"
  | "smile"
  | "wink"
  | "thinking"
  | "focus"
  | "round"
  | "sleepy";

export type AvatarEyebrows =
  | "soft"
  | "straight"
  | "raised"
  | "worried"
  | "bold"
  | "none";

export type AvatarNose = "curve" | "dot" | "round" | "line" | "none";

export type AvatarMouth =
  | "smile"
  | "grin"
  | "talking"
  | "curious"
  | "smirk"
  | "shy"
  | "quiet";

export type AvatarGlasses = "none" | "round" | "square" | "sunglasses" | "cat_eye";

export type AvatarAccessory =
  | "none"
  | "freckles"
  | "star_pin"
  | "flower_clip"
  | "ribbon"
  | "headphones"
  | "bandaid";

export type AvatarPose =
  | "thinking"
  | "pencil"
  | "pointing"
  | "cheering"
  | "waving"
  | "standing";

export type AvatarBackdrop = "none" | "cream" | "sky" | "mint" | "lavender" | "peach";

export interface AvatarConfig {
  framing: AvatarFraming;
  skin: string;
  hair: AvatarHairStyle;
  hairColor: string;
  eyes: AvatarEyes;
  eyebrows: AvatarEyebrows;
  nose: AvatarNose;
  mouth: AvatarMouth;
  glasses: AvatarGlasses;
  accessory: AvatarAccessory;
  pose: AvatarPose;
  clothColor: string;
  backdrop: AvatarBackdrop;
  // Optional editor-only speech bubble settings (never baked into avatar SVG)
  hasSpeechBubble?: boolean;
  speechText?: string;
  bubblePosition?: "top-right" | "top-left" | "right";
}

export interface PaletteItem {
  id: string;
  name: string;
  color: string;
  blush?: string;
  shadow?: string;
  accent?: string;
}

export const SKIN_TONE_PALETTES: PaletteItem[] = [
  { id: "porcelain", name: "포슬린", color: "#FFF1E6", blush: "#FDA4AF", shadow: "#F3D6C4" },
  { id: "warm_peach", name: "웜 피치", color: "#FED7AA", blush: "#FB7185", shadow: "#EAB683" },
  { id: "golden_tan", name: "골든 탠", color: "#E7B17A", blush: "#F43F5E", shadow: "#CE9358" },
  { id: "olive_honey", name: "올리브 허니", color: "#D4A373", blush: "#E11D48", shadow: "#B88555" },
  { id: "caramel", name: "카라멜", color: "#A87146", blush: "#BE123C", shadow: "#8B5833" },
  { id: "espresso", name: "에스프레소", color: "#6C432B", blush: "#9F1239", shadow: "#52301C" },
];

export const HAIR_COLOR_PALETTES: PaletteItem[] = [
  { id: "ink", name: "잉크 블랙", color: "#1E293B" },
  { id: "espresso", name: "다크 브라운", color: "#3B1F14" },
  { id: "chestnut", name: "체스넛", color: "#6D3B1E" },
  { id: "blonde", name: "허니 블론드", color: "#EAB308" },
  { id: "ginger", name: "진저 오렌지", color: "#EA580C" },
  { id: "slate", name: "애쉬 실버", color: "#94A3B8" },
  { id: "navy", name: "미드나잇 네이비", color: "#1E3A8A" },
  { id: "plum", name: "딥 플럼", color: "#6B21A8" },
];

export const CLOTH_COLOR_PALETTES: PaletteItem[] = [
  { id: "indigo", name: "인디고", color: "#4F46E5", shadow: "#3730A3", accent: "#E0E7FF" },
  { id: "sky", name: "스카이 블루", color: "#0EA5E9", shadow: "#0369A1", accent: "#E0F2FE" },
  { id: "rose", name: "로즈 핑크", color: "#EC4899", shadow: "#BE185D", accent: "#FCE7F3" },
  { id: "mint", name: "민트 그린", color: "#10B981", shadow: "#047857", accent: "#D1FAE5" },
  { id: "amber", name: "머스타드", color: "#F59E0B", shadow: "#B45309", accent: "#FEF3C7" },
  { id: "violet", name: "라벤더", color: "#8B5CF6", shadow: "#5B21B6", accent: "#EDE9FE" },
  { id: "coral", name: "코랄", color: "#F97316", shadow: "#C2410C", accent: "#FFEDD5" },
  { id: "charcoal", name: "차콜", color: "#334155", shadow: "#1E293B", accent: "#E2E8F0" },
];

export const BACKDROP_PALETTES: Array<{ id: AvatarBackdrop; name: string; color: string }> = [
  { id: "none", name: "투명", color: "transparent" },
  { id: "cream", name: "크림", color: "#FEF9EE" },
  { id: "sky", name: "스카이", color: "#EFF6FF" },
  { id: "mint", name: "민트", color: "#ECFDF5" },
  { id: "lavender", name: "라벤더", color: "#F5F3FF" },
  { id: "peach", name: "피치", color: "#FFF1F2" },
];

export const HAIR_OPTIONS: Array<{ id: AvatarHairStyle; label: string; category: Exclude<HairCategory, "all"> }> = [
  { id: "dandy", label: "댄디 숏컷", category: "short" },
  { id: "spiky", label: "스파이키", category: "short" },
  { id: "parted", label: "웨이브 가르마", category: "short" },
  { id: "curls", label: "컬리 숏", category: "short" },
  { id: "afro", label: "아프로 펌", category: "short" },
  { id: "buzz", label: "깔끔 숏컷", category: "short" },
  { id: "bob", label: "소프트 단발", category: "long" },
  { id: "ponytail", label: "하이 포니테일", category: "long" },
  { id: "twintail", label: "양갈래 묶음", category: "long" },
  { id: "wavy_long", label: "웨이브 긴머리", category: "long" },
  { id: "braids", label: "땋은 양갈래", category: "long" },
  { id: "buns", label: "더블 번", category: "long" },
  { id: "cap", label: "스냅백 캡", category: "covered" },
  { id: "beanie", label: "웜 비니", category: "covered" },
  { id: "headband", label: "헤어밴드", category: "covered" },
  { id: "hijab", label: "히잡", category: "covered" },
];

export const EYES_OPTIONS: Array<{ id: AvatarEyes; label: string }> = [
  { id: "gentle", label: "또렷한 눈" },
  { id: "sparkle", label: "초롱초롱" },
  { id: "smile", label: "반달 미소" },
  { id: "wink", label: "윙크" },
  { id: "thinking", label: "생각 중" },
  { id: "focus", label: "자신만만" },
  { id: "round", label: "동그란 눈" },
  { id: "sleepy", label: "편안한 눈" },
];

export const EYEBROWS_OPTIONS: Array<{ id: AvatarEyebrows; label: string }> = [
  { id: "soft", label: "부드러운" },
  { id: "straight", label: "일자 눈썹" },
  { id: "raised", label: "호기심" },
  { id: "worried", label: "고민 중" },
  { id: "bold", label: "씩씩한" },
  { id: "none", label: "없음" },
];

export const NOSE_OPTIONS: Array<{ id: AvatarNose; label: string }> = [
  { id: "curve", label: "부드러운 곡선" },
  { id: "dot", label: "작은 점" },
  { id: "round", label: "둥근 코" },
  { id: "line", label: "심플 라인" },
  { id: "none", label: "없음" },
];

export const MOUTH_OPTIONS: Array<{ id: AvatarMouth; label: string }> = [
  { id: "smile", label: "은은한 미소" },
  { id: "grin", label: "활짝 웃음" },
  { id: "talking", label: "말하는 입" },
  { id: "curious", label: "호기심 오!" },
  { id: "smirk", label: "자신감" },
  { id: "shy", label: "수줍은 미소" },
  { id: "quiet", label: "단정한 입" },
];

export const GLASSES_OPTIONS: Array<{ id: AvatarGlasses; label: string }> = [
  { id: "none", label: "없음" },
  { id: "round", label: "라운드 안경" },
  { id: "square", label: "스퀘어 뿔테" },
  { id: "sunglasses", label: "선글라스" },
  { id: "cat_eye", label: "세미 캣아이" },
];

export const ACCESSORY_OPTIONS: Array<{ id: AvatarAccessory; label: string }> = [
  { id: "none", label: "없음" },
  { id: "freckles", label: "주근깨" },
  { id: "star_pin", label: "별 헤어핀" },
  { id: "flower_clip", label: "꽃 헤어핀" },
  { id: "ribbon", label: "리본 핀" },
  { id: "headphones", label: "헤드폰" },
  { id: "bandaid", label: "귀여운 밴드" },
];

export const POSE_OPTIONS: Array<{ id: AvatarPose; label: string }> = [
  { id: "thinking", label: "턱 괴고 생각" },
  { id: "pencil", label: "연필 들기" },
  { id: "pointing", label: "손가락 가리키기" },
  { id: "cheering", label: "만세 / 응원" },
  { id: "waving", label: "안녕 손인사" },
  { id: "standing", label: "기본 자세" },
];

export const FRAMING_OPTIONS: Array<{ id: AvatarFraming; label: string }> = [
  { id: "head", label: "얼굴" },
  { id: "upper", label: "상반신" },
  { id: "full", label: "전신" },
];

export const DEFAULT_AVATAR_CONFIG: AvatarConfig = {
  framing: "upper",
  skin: "warm_peach",
  hair: "dandy",
  hairColor: "chestnut",
  eyes: "gentle",
  eyebrows: "soft",
  nose: "curve",
  mouth: "smile",
  glasses: "none",
  accessory: "none",
  pose: "thinking",
  clothColor: "indigo",
  backdrop: "none",
  hasSpeechBubble: false,
  speechText: "함께 풀어보자!",
  bubblePosition: "top-right",
};

const LEGACY_HAIR_MAP: Record<string, AvatarHairStyle> = {
  boy_dandy: "dandy",
  boy_spiky: "spiky",
  boy_afro: "afro",
  boy_wavy: "parted",
  boy_curls: "curls",
  boy_fade: "buzz",
  boy_cap: "cap",
  boy_beanie: "beanie",
  girl_twintail: "twintail",
  girl_braids: "braids",
  girl_ponytail: "ponytail",
  girl_wavy_long: "wavy_long",
  girl_bob: "bob",
  girl_curly_buns: "buns",
  girl_headband: "headband",
  girl_hijab: "hijab",
};

export function resolveSkinPalette(value: string): PaletteItem {
  const lower = (value || "").toLowerCase();
  return (
    SKIN_TONE_PALETTES.find((p) => p.id === lower || p.color.toLowerCase() === lower) ??
    SKIN_TONE_PALETTES[1]
  );
}

export function resolveHairColorPalette(value: string): PaletteItem {
  const lower = (value || "").toLowerCase();
  return (
    HAIR_COLOR_PALETTES.find((p) => p.id === lower || p.color.toLowerCase() === lower) ??
    HAIR_COLOR_PALETTES[2]
  );
}

export function resolveClothPalette(value: string): PaletteItem {
  const lower = (value || "").toLowerCase();
  return (
    CLOTH_COLOR_PALETTES.find((p) => p.id === lower || p.color.toLowerCase() === lower) ??
    CLOTH_COLOR_PALETTES[0]
  );
}

export function normalizeAvatarConfig(input: Partial<AvatarConfig> | Record<string, unknown>): AvatarConfig {
  const raw = input as Record<string, unknown>;
  const framing = FRAMING_OPTIONS.some((o) => o.id === raw.framing)
    ? (raw.framing as AvatarFraming)
    : DEFAULT_AVATAR_CONFIG.framing;

  const rawHair = String(raw.hair ?? DEFAULT_AVATAR_CONFIG.hair);
  const mappedHair = LEGACY_HAIR_MAP[rawHair] ?? rawHair;
  const hair = HAIR_OPTIONS.some((o) => o.id === mappedHair)
    ? (mappedHair as AvatarHairStyle)
    : DEFAULT_AVATAR_CONFIG.hair;

  const skinRaw = String(raw.skin ?? raw.skinTone ?? DEFAULT_AVATAR_CONFIG.skin);
  const skin = resolveSkinPalette(skinRaw).id;

  const hairColorRaw = String(raw.hairColor ?? raw.hair_color ?? DEFAULT_AVATAR_CONFIG.hairColor);
  const hairColor = resolveHairColorPalette(hairColorRaw).id;

  const clothRaw = String(raw.clothColor ?? raw.cloth_color ?? DEFAULT_AVATAR_CONFIG.clothColor);
  const clothColor = resolveClothPalette(clothRaw).id;

  const eyes = EYES_OPTIONS.some((o) => o.id === raw.eyes)
    ? (raw.eyes as AvatarEyes)
    : DEFAULT_AVATAR_CONFIG.eyes;

  const eyebrows = EYEBROWS_OPTIONS.some((o) => o.id === raw.eyebrows)
    ? (raw.eyebrows as AvatarEyebrows)
    : DEFAULT_AVATAR_CONFIG.eyebrows;

  const nose = NOSE_OPTIONS.some((o) => o.id === raw.nose)
    ? (raw.nose as AvatarNose)
    : DEFAULT_AVATAR_CONFIG.nose;

  const mouth = MOUTH_OPTIONS.some((o) => o.id === raw.mouth)
    ? (raw.mouth as AvatarMouth)
    : DEFAULT_AVATAR_CONFIG.mouth;

  const glasses = GLASSES_OPTIONS.some((o) => o.id === raw.glasses)
    ? (raw.glasses as AvatarGlasses)
    : DEFAULT_AVATAR_CONFIG.glasses;

  const accessory = ACCESSORY_OPTIONS.some((o) => o.id === raw.accessory)
    ? (raw.accessory as AvatarAccessory)
    : DEFAULT_AVATAR_CONFIG.accessory;

  const pose = POSE_OPTIONS.some((o) => o.id === raw.pose)
    ? (raw.pose as AvatarPose)
    : DEFAULT_AVATAR_CONFIG.pose;

  const backdrop = BACKDROP_PALETTES.some((o) => o.id === raw.backdrop)
    ? (raw.backdrop as AvatarBackdrop)
    : DEFAULT_AVATAR_CONFIG.backdrop;

  return {
    framing,
    skin,
    hair,
    hairColor,
    eyes,
    eyebrows,
    nose,
    mouth,
    glasses,
    accessory,
    pose,
    clothColor,
    backdrop,
    hasSpeechBubble: Boolean(raw.hasSpeechBubble),
    speechText: typeof raw.speechText === "string" ? raw.speechText : DEFAULT_AVATAR_CONFIG.speechText,
    bubblePosition:
      raw.bubblePosition === "top-left" || raw.bubblePosition === "right"
        ? raw.bubblePosition
        : "top-right",
  };
}

export function getDefaultAvatarConfig(preset: AvatarGender = "boy"): AvatarConfig {
  if (preset === "girl") {
    return {
      ...DEFAULT_AVATAR_CONFIG,
      hair: "bob",
      clothColor: "rose",
      pose: "waving",
    };
  }
  return { ...DEFAULT_AVATAR_CONFIG };
}

function pick<T>(items: readonly T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

export function generateRandomAvatarConfig(keep?: Partial<Pick<AvatarConfig, "framing" | "backdrop" | "hasSpeechBubble" | "speechText" | "bubblePosition">>): AvatarConfig {
  return {
    framing: keep?.framing ?? "upper",
    skin: pick(SKIN_TONE_PALETTES).id,
    hair: pick(HAIR_OPTIONS).id,
    hairColor: pick(HAIR_COLOR_PALETTES).id,
    eyes: pick(EYES_OPTIONS).id,
    eyebrows: pick(EYEBROWS_OPTIONS).id,
    nose: pick(NOSE_OPTIONS).id,
    mouth: pick(MOUTH_OPTIONS).id,
    glasses: Math.random() < 0.35 ? pick(GLASSES_OPTIONS.slice(1)).id : "none",
    accessory: Math.random() < 0.4 ? pick(ACCESSORY_OPTIONS.slice(1)).id : "none",
    pose: pick(POSE_OPTIONS).id,
    clothColor: pick(CLOTH_COLOR_PALETTES).id,
    backdrop: keep?.backdrop ?? "none",
    hasSpeechBubble: keep?.hasSpeechBubble ?? false,
    speechText: keep?.speechText ?? "함께 풀어보자!",
    bubblePosition: keep?.bubblePosition ?? "top-right",
  };
}

/**
 * Ultra-compact canonical URI representation for AvatarConfig (typically 40~140 bytes).
 * Only non-default parameters are serialized to keep the state minimal.
 */
export const AVATAR_URI_PREFIX = "avatar://v1";

export function isAvatarUri(value: string | undefined | null): value is string {
  return typeof value === "string" && value.startsWith(AVATAR_URI_PREFIX);
}

export function encodeAvatarUri(config: AvatarConfig): string {
  const c = normalizeAvatarConfig(config);
  const params = new URLSearchParams();
  if (c.framing !== DEFAULT_AVATAR_CONFIG.framing) params.set("framing", c.framing);
  if (c.skin !== DEFAULT_AVATAR_CONFIG.skin) params.set("skin", c.skin);
  if (c.hair !== DEFAULT_AVATAR_CONFIG.hair) params.set("hair", c.hair);
  if (c.hairColor !== DEFAULT_AVATAR_CONFIG.hairColor) params.set("hair_color", c.hairColor);
  if (c.eyes !== DEFAULT_AVATAR_CONFIG.eyes) params.set("eyes", c.eyes);
  if (c.eyebrows !== DEFAULT_AVATAR_CONFIG.eyebrows) params.set("eyebrows", c.eyebrows);
  if (c.nose !== DEFAULT_AVATAR_CONFIG.nose) params.set("nose", c.nose);
  if (c.mouth !== DEFAULT_AVATAR_CONFIG.mouth) params.set("mouth", c.mouth);
  if (c.glasses !== DEFAULT_AVATAR_CONFIG.glasses) params.set("glasses", c.glasses);
  if (c.accessory !== DEFAULT_AVATAR_CONFIG.accessory) params.set("accessory", c.accessory);
  if (c.pose !== DEFAULT_AVATAR_CONFIG.pose) params.set("pose", c.pose);
  if (c.clothColor !== DEFAULT_AVATAR_CONFIG.clothColor) params.set("cloth_color", c.clothColor);
  if (c.backdrop !== DEFAULT_AVATAR_CONFIG.backdrop) params.set("backdrop", c.backdrop);
  const qs = params.toString();
  return qs ? `${AVATAR_URI_PREFIX}?${qs}` : AVATAR_URI_PREFIX;
}

export function parseAvatarUri(uri: string): AvatarConfig {
  if (!isAvatarUri(uri)) return { ...DEFAULT_AVATAR_CONFIG };
  const queryStart = uri.indexOf("?");
  if (queryStart < 0) return { ...DEFAULT_AVATAR_CONFIG };
  const params = new URLSearchParams(uri.slice(queryStart + 1));
  return normalizeAvatarConfig({
    framing: (params.get("framing") ?? undefined) as AvatarFraming | undefined,
    skin: params.get("skin") ?? undefined,
    hair: (params.get("hair") ?? undefined) as AvatarHairStyle | undefined,
    hairColor: params.get("hair_color") ?? params.get("hairColor") ?? undefined,
    eyes: (params.get("eyes") ?? undefined) as AvatarEyes | undefined,
    eyebrows: (params.get("eyebrows") ?? undefined) as AvatarEyebrows | undefined,
    nose: (params.get("nose") ?? undefined) as AvatarNose | undefined,
    mouth: (params.get("mouth") ?? undefined) as AvatarMouth | undefined,
    glasses: (params.get("glasses") ?? undefined) as AvatarGlasses | undefined,
    accessory: (params.get("accessory") ?? undefined) as AvatarAccessory | undefined,
    pose: (params.get("pose") ?? undefined) as AvatarPose | undefined,
    clothColor: params.get("cloth_color") ?? params.get("clothColor") ?? undefined,
    backdrop: (params.get("backdrop") ?? undefined) as AvatarBackdrop | undefined,
  });
}

export function avatarConfigToDslFields(config: AvatarConfig): Record<string, string> {
  const c = normalizeAvatarConfig(config);
  const out: Record<string, string> = {
    framing: c.framing,
    skin: c.skin,
    hair: c.hair,
    hair_color: c.hairColor,
    eyes: c.eyes,
    eyebrows: c.eyebrows,
    nose: c.nose,
    mouth: c.mouth,
    pose: c.pose,
    cloth_color: c.clothColor,
  };
  if (c.glasses !== "none") out.glasses = c.glasses;
  if (c.accessory !== "none") out.accessory = c.accessory;
  if (c.backdrop !== "none") out.backdrop = c.backdrop;
  return out;
}
