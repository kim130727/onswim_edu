export type MathIconCategory = "capacity" | "weight" | "food" | "school";

export type MathIconName =
  // Capacity & Containers (들이)
  | "water_bottle"
  | "milk_bottle"
  | "shampoo_bottle"
  | "shampoo_refill"
  | "beaker"
  | "measuring_cylinder"
  | "cup"
  | "bowl"
  | "thermos"
  | "juice_bottle"
  | "pitcher"
  | "bucket"
  // Weight & Scales (무게·저울)
  | "balance_scale"
  | "spring_scale"
  | "digital_scale"
  | "weight_block"
  // Food & Produce (식재료·과일)
  | "cherry_box"
  | "meat_pack"
  | "sweet_potato"
  | "corn"
  | "potato"
  | "watermelon"
  | "apple"
  // School & Everyday (학용품·생활)
  | "notebook"
  | "pencil_case"
  | "pencil"
  | "backpack"
  | "truck";

export interface MathIconMeta {
  id: MathIconName;
  label: string;
  category: MathIconCategory;
  defaultColor: string;
  supportsFill?: boolean;
  supportsTilt?: boolean;
  keywords: string[];
}

export interface MathIconConfig {
  name: MathIconName;
  color: string;
  label: string;
  fillLevel: number; // 0..1 for container icons
  tilt: -1 | 0 | 1; // -1 left heavy, 0 balanced, 1 right heavy
}

export const ICON_CATEGORIES: Array<{ id: MathIconCategory | "all"; label: string }> = [
  { id: "all", label: "전체" },
  { id: "capacity", label: "들이·용기" },
  { id: "weight", label: "무게·저울" },
  { id: "food", label: "과일·식품" },
  { id: "school", label: "학용품·생활" },
];

export const ICON_COLOR_PALETTE: Array<{ id: string; name: string; color: string }> = [
  { id: "blue", name: "스카이 블루", color: "#38BDF8" },
  { id: "indigo", name: "인디고", color: "#6366F1" },
  { id: "emerald", name: "에메랄드", color: "#10B981" },
  { id: "amber", name: "앰버", color: "#F59E0B" },
  { id: "rose", name: "로즈", color: "#F43F5E" },
  { id: "purple", name: "포도 퍼플", color: "#8B5CF6" },
  { id: "slate", name: "슬레이트", color: "#64748B" },
];

export const MATH_ICON_CATALOG: MathIconMeta[] = [
  // Capacity
  { id: "water_bottle", label: "생수병", category: "capacity", defaultColor: "#38BDF8", supportsFill: true, keywords: ["물병", "생수", "페트병", "500mL", "들이"] },
  { id: "milk_bottle", label: "우유병", category: "capacity", defaultColor: "#E0F2FE", supportsFill: true, keywords: ["우유", "병", "들이"] },
  { id: "beaker", label: "비커", category: "capacity", defaultColor: "#38BDF8", supportsFill: true, keywords: ["계량컵", "눈금", "비커", "mL", "L"] },
  { id: "measuring_cylinder", label: "눈금 실린더", category: "capacity", defaultColor: "#0EA5E9", supportsFill: true, keywords: ["실린더", "메스실린더", "눈금", "들이"] },
  { id: "cup", label: "물컵", category: "capacity", defaultColor: "#38BDF8", supportsFill: true, keywords: ["컵", "유리컵", "물", "들이"] },
  { id: "bowl", label: "그릇", category: "capacity", defaultColor: "#38BDF8", supportsFill: true, keywords: ["대접", "사발", "그릇", "들이"] },
  { id: "shampoo_bottle", label: "샴푸통", category: "capacity", defaultColor: "#14B8A6", keywords: ["샴푸", "펌프", "용기", "들이"] },
  { id: "shampoo_refill", label: "리필 파우치", category: "capacity", defaultColor: "#2DD4BF", keywords: ["리필", "샴푸", "파우치", "들이"] },
  { id: "thermos", label: "보온병", category: "capacity", defaultColor: "#F97316", keywords: ["텀블러", "보온병", "물통", "들이"] },
  { id: "juice_bottle", label: "주스병", category: "capacity", defaultColor: "#8B5CF6", supportsFill: true, keywords: ["포도주스", "주스", "음료수", "들이"] },
  { id: "pitcher", label: "물주전자", category: "capacity", defaultColor: "#60A5FA", supportsFill: true, keywords: ["주전자", "피처", "물병", "들이"] },
  { id: "bucket", label: "양동이", category: "capacity", defaultColor: "#3B82F6", supportsFill: true, keywords: ["바구니", "양동이", "물통", "들이"] },
  // Weight & Scales
  { id: "balance_scale", label: "양팔저울", category: "weight", defaultColor: "#F59E0B", supportsTilt: true, keywords: ["저울", "양팔저울", "무게", "비교"] },
  { id: "spring_scale", label: "앉은뱅이 저울", category: "weight", defaultColor: "#10B981", keywords: ["저울", "바늘저울", "kg", "g", "무게"] },
  { id: "digital_scale", label: "전자저울", category: "weight", defaultColor: "#6366F1", keywords: ["저울", "디지털", "전자저울", "무게"] },
  { id: "weight_block", label: "분동 (추)", category: "weight", defaultColor: "#475569", keywords: ["분동", "추", "1kg", "100g", "무게"] },
  // Food & Produce
  { id: "cherry_box", label: "체리 상자", category: "food", defaultColor: "#E11D48", keywords: ["체리", "과일", "상자", "무게", "g"] },
  { id: "meat_pack", label: "소고기 팩", category: "food", defaultColor: "#DC2626", keywords: ["고기", "소고기", "팩", "g", "무게"] },
  { id: "sweet_potato", label: "고구마", category: "food", defaultColor: "#9333EA", keywords: ["고구마", "채소", "무게"] },
  { id: "corn", label: "옥수수", category: "food", defaultColor: "#FACC15", keywords: ["옥수수", "채소", "무게"] },
  { id: "potato", label: "감자", category: "food", defaultColor: "#D97706", keywords: ["감자", "채소", "무게"] },
  { id: "watermelon", label: "수박", category: "food", defaultColor: "#16A34A", keywords: ["수박", "과일", "kg", "무게"] },
  { id: "apple", label: "사과", category: "food", defaultColor: "#EF4444", keywords: ["사과", "과일", "g", "무게"] },
  // School & Everyday
  { id: "notebook", label: "공책", category: "school", defaultColor: "#3B82F6", keywords: ["노트", "공책", "책", "무게"] },
  { id: "pencil_case", label: "필통", category: "school", defaultColor: "#EC4899", keywords: ["필통", "학용품", "무게"] },
  { id: "pencil", label: "연필", category: "school", defaultColor: "#F59E0B", keywords: ["연필", "학용품", "무게"] },
  { id: "backpack", label: "책가방", category: "school", defaultColor: "#6366F1", keywords: ["가방", "책가방", "kg", "무게"] },
  { id: "truck", label: "화물 트럭", category: "school", defaultColor: "#0EA5E9", keywords: ["트럭", "화물차", "t", "톤", "무게"] },
];

export const ICON_URI_PREFIX = "icon://v1";

export function getMathIconMeta(name: string): MathIconMeta {
  return MATH_ICON_CATALOG.find((item) => item.id === name) ?? MATH_ICON_CATALOG[0];
}

export function normalizeMathIconConfig(
  input: Partial<MathIconConfig> | Record<string, unknown>,
): MathIconConfig {
  const raw = input as Record<string, unknown>;
  const meta = getMathIconMeta(String(raw.name ?? "beaker"));
  const colorRaw = String(raw.color ?? "").trim();
  const color = /^#[0-9a-fA-F]{6}$/.test(colorRaw) ? colorRaw : meta.defaultColor;
  const label = typeof raw.label === "string" ? raw.label.trim().slice(0, 20) : "";
  const fillRaw = Number(raw.fillLevel ?? raw.fill_level ?? (meta.supportsFill ? 0.65 : 0));
  const fillLevel = Number.isFinite(fillRaw) ? Math.max(0, Math.min(1, Math.round(fillRaw * 100) / 100)) : 0.65;
  const tiltRaw = Number(raw.tilt ?? 0);
  const tilt: -1 | 0 | 1 = tiltRaw < 0 ? -1 : tiltRaw > 0 ? 1 : 0;
  return {
    name: meta.id,
    color,
    label,
    fillLevel,
    tilt,
  };
}

export function isIconUri(value: string | undefined | null): value is string {
  return typeof value === "string" && value.startsWith(ICON_URI_PREFIX);
}

export function encodeIconUri(config: Partial<MathIconConfig>): string {
  const c = normalizeMathIconConfig(config);
  const meta = getMathIconMeta(c.name);
  const params = new URLSearchParams();
  params.set("name", c.name);
  if (c.color.toLowerCase() !== meta.defaultColor.toLowerCase()) params.set("color", c.color);
  if (c.label) params.set("label", c.label);
  if (meta.supportsFill && c.fillLevel !== 0.65) params.set("fill_level", String(c.fillLevel));
  if (meta.supportsTilt && c.tilt !== 0) params.set("tilt", String(c.tilt));
  return `${ICON_URI_PREFIX}?${params.toString()}`;
}

export function parseIconUri(uri: string): MathIconConfig {
  if (!isIconUri(uri)) return normalizeMathIconConfig({ name: "beaker" });
  const qIdx = uri.indexOf("?");
  if (qIdx < 0) return normalizeMathIconConfig({ name: "beaker" });
  const params = new URLSearchParams(uri.slice(qIdx + 1));
  return normalizeMathIconConfig({
    name: (params.get("name") ?? "beaker") as MathIconName,
    color: params.get("color") ?? undefined,
    label: params.get("label") ?? "",
    fillLevel: params.has("fill_level") ? Number(params.get("fill_level")) : undefined,
    tilt: params.has("tilt") ? (Number(params.get("tilt")) as -1 | 0 | 1) : 0,
  });
}

export function iconConfigToDslFields(config: Partial<MathIconConfig>): Record<string, unknown> {
  const c = normalizeMathIconConfig(config);
  const meta = getMathIconMeta(c.name);
  const out: Record<string, unknown> = {
    name: c.name,
  };
  if (c.color.toLowerCase() !== meta.defaultColor.toLowerCase()) out.color = c.color;
  if (c.label) out.label = c.label;
  if (meta.supportsFill && c.fillLevel !== 0.65) out.fill_level = c.fillLevel;
  if (meta.supportsTilt && c.tilt !== 0) out.tilt = c.tilt;
  return out;
}
