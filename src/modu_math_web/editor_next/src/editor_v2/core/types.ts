export type LeftRailTab =
  | "catalog"
  | "widgets"
  | "layers"
  | "source"
  | "review"
  | "i18n"
  | "advanced";

export type CenterViewMode = "canvas" | "preview" | "split";

export type PreviewViewportPreset = "mobile" | "tablet" | "desktop";

export interface PreviewViewportConfig {
  preset: PreviewViewportPreset;
  label: string;
  layoutType: string;
  width: number;
}

export const PREVIEW_VIEWPORTS: Record<PreviewViewportPreset, PreviewViewportConfig> = {
  mobile: {
    preset: "mobile",
    label: "모바일 (390px)",
    layoutType: "유형 3 · 세로 1단",
    width: 390,
  },
  tablet: {
    preset: "tablet",
    label: "태블릿 (768px)",
    layoutType: "유형 2 · 2단",
    width: 768,
  },
  desktop: {
    preset: "desktop",
    label: "PC (1024px)",
    layoutType: "유형 1 · 가로 3단",
    width: 1024,
  },
};

export type SaveLifecycleState = "idle" | "dirty" | "saving" | "saved" | "conflict" | "error";

export interface V2AccountInfo {
  local: boolean;
  authenticated: boolean;
  username?: string;
  role?: string;
  busy: boolean;
  canLocalRelogin: boolean;
  onLogout: () => void;
  onLocalRelogin: () => void;
}
