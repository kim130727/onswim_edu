export type MathSeriesKey = "blue" | "forest" | "coral" | "amber" | "violet" | "slate";

export interface MathSeriesToken {
  stroke: string;
  fill: string;
  softFill: string;
  label: string;
}

export interface MathSurfaceTokens {
  ink: string;
  inkMuted: string;
  axis: string;
  gridMajor: string;
  gridMinor: string;
  surface: string;
  axisHeaderBg: string;
  border: string;
  palette: Record<MathSeriesKey, MathSeriesToken>;
  angle: {
    arcStroke: string;
    arcFill: string;
    rightAngleStroke: string;
    rightAngleFill: string;
  };
  strokeWidths: {
    hairline: number;
    gridMinor: number;
    gridMajor: number;
    axis: number;
    geometry: number;
    emphasis: number;
  };
  lineCap: "round";
  lineJoin: "round";
  baseTen: {
    front: string;
    top: string;
    side: string;
    stroke: string;
  };
  fractionBar: {
    fill: string;
    empty: string;
    stroke: string;
    divider: string;
  };
  numberLine: {
    axis: string;
    majorTick: string;
    minorTick: string;
    highlight: string;
    pointFill: string;
  };
  widget3D: {
    voxelDefault: string;
    voxelExtra: string;
    voxelExtraEdge: string;
    solidPrimary: string;
    solidSecondary: string;
    edge: string;
    hiddenEdge: string;
  };
  swatches: Array<{
    key: MathSeriesKey;
    label: string;
    stroke: string;
    fill: string;
  }>;
}

const LIGHT_PALETTE: Record<MathSeriesKey, MathSeriesToken> = {
  blue: {
    stroke: "#2F6FED",
    fill: "rgba(47, 111, 237, 0.14)",
    softFill: "#EAF1FE",
    label: "파랑",
  },
  forest: {
    stroke: "#2C7A63",
    fill: "rgba(44, 122, 99, 0.14)",
    softFill: "#E8F4EF",
    label: "초록",
  },
  coral: {
    stroke: "#D64F6B",
    fill: "rgba(214, 79, 107, 0.14)",
    softFill: "#FCECEF",
    label: "코랄",
  },
  amber: {
    stroke: "#C9821E",
    fill: "rgba(201, 130, 30, 0.16)",
    softFill: "#FEF5E7",
    label: "앰버",
  },
  violet: {
    stroke: "#6D5BD0",
    fill: "rgba(109, 91, 208, 0.14)",
    softFill: "#F1EEFC",
    label: "바이올렛",
  },
  slate: {
    stroke: "#334155",
    fill: "rgba(51, 65, 85, 0.08)",
    softFill: "#F1F5F9",
    label: "슬레이트",
  },
};

const DARK_PALETTE: Record<MathSeriesKey, MathSeriesToken> = {
  blue: {
    stroke: "#60A5FA",
    fill: "rgba(96, 165, 250, 0.18)",
    softFill: "#1E3A5F",
    label: "파랑",
  },
  forest: {
    stroke: "#6EE7B7",
    fill: "rgba(110, 231, 183, 0.16)",
    softFill: "#1E3B31",
    label: "초록",
  },
  coral: {
    stroke: "#FB7185",
    fill: "rgba(251, 113, 133, 0.18)",
    softFill: "#4A1E2B",
    label: "코랄",
  },
  amber: {
    stroke: "#FBBF24",
    fill: "rgba(251, 191, 36, 0.18)",
    softFill: "#473314",
    label: "앰버",
  },
  violet: {
    stroke: "#A78BFA",
    fill: "rgba(167, 139, 250, 0.18)",
    softFill: "#312456",
    label: "바이올렛",
  },
  slate: {
    stroke: "#CBD5E1",
    fill: "rgba(203, 213, 225, 0.12)",
    softFill: "#2A3644",
    label: "슬레이트",
  },
};

export const ONS_MATH_TOKENS: { light: MathSurfaceTokens; dark: MathSurfaceTokens } = {
  light: {
    ink: "#1E293B",
    inkMuted: "#475569",
    axis: "#334155",
    gridMajor: "#CBD5E1",
    gridMinor: "#E6ECF2",
    surface: "#FFFFFF",
    axisHeaderBg: "#EDF5F0",
    border: "#CBD5E1",
    palette: LIGHT_PALETTE,
    angle: {
      arcStroke: "#2C7A63",
      arcFill: "rgba(44, 122, 99, 0.14)",
      rightAngleStroke: "#2F6FED",
      rightAngleFill: "rgba(47, 111, 237, 0.12)",
    },
    strokeWidths: {
      hairline: 0.7,
      gridMinor: 0.65,
      gridMajor: 1.0,
      axis: 1.5,
      geometry: 1.8,
      emphasis: 2.2,
    },
    lineCap: "round",
    lineJoin: "round",
    baseTen: {
      front: "#BFE0B2",
      top: "#D9EFCF",
      side: "#9BC68B",
      stroke: "#5D8A57",
    },
    fractionBar: {
      fill: "rgba(47, 111, 237, 0.20)",
      empty: "#FFFFFF",
      stroke: "#334155",
      divider: "#64748B",
    },
    numberLine: {
      axis: "#1E293B",
      majorTick: "#1E293B",
      minorTick: "#64748B",
      highlight: "#2F6FED",
      pointFill: "#FFFFFF",
    },
    widget3D: {
      voxelDefault: "#E8BC84",
      voxelExtra: "#60A5FA",
      voxelExtraEdge: "#1D4ED8",
      solidPrimary: "#88C9F2",
      solidSecondary: "#F3BC84",
      edge: "#334155",
      hiddenEdge: "#64748B",
    },
    swatches: (["slate", "blue", "forest", "coral", "amber", "violet"] as MathSeriesKey[]).map((key) => ({
      key,
      label: LIGHT_PALETTE[key].label,
      stroke: LIGHT_PALETTE[key].stroke,
      fill: LIGHT_PALETTE[key].softFill,
    })),
  },
  dark: {
    ink: "#E6EDF3",
    inkMuted: "#94A3B8",
    axis: "#94A3B8",
    gridMajor: "#334155",
    gridMinor: "#243038",
    surface: "#1E293B",
    axisHeaderBg: "#24342C",
    border: "#3F506B",
    palette: DARK_PALETTE,
    angle: {
      arcStroke: "#6EE7B7",
      arcFill: "rgba(110, 231, 183, 0.16)",
      rightAngleStroke: "#60A5FA",
      rightAngleFill: "rgba(96, 165, 250, 0.16)",
    },
    strokeWidths: {
      hairline: 0.7,
      gridMinor: 0.65,
      gridMajor: 1.0,
      axis: 1.5,
      geometry: 1.8,
      emphasis: 2.2,
    },
    lineCap: "round",
    lineJoin: "round",
    baseTen: {
      front: "#4E7A4B",
      top: "#62945E",
      side: "#3C603A",
      stroke: "#90C28C",
    },
    fractionBar: {
      fill: "rgba(96, 165, 250, 0.28)",
      empty: "#1E293B",
      stroke: "#94A3B8",
      divider: "#64748B",
    },
    numberLine: {
      axis: "#E6EDF3",
      majorTick: "#E6EDF3",
      minorTick: "#94A3B8",
      highlight: "#60A5FA",
      pointFill: "#1E293B",
    },
    widget3D: {
      voxelDefault: "#D9A96E",
      voxelExtra: "#60A5FA",
      voxelExtraEdge: "#93C5FD",
      solidPrimary: "#60A5FA",
      solidSecondary: "#F59E0B",
      edge: "#CBD5E1",
      hiddenEdge: "#64748B",
    },
    swatches: (["slate", "blue", "forest", "coral", "amber", "violet"] as MathSeriesKey[]).map((key) => ({
      key,
      label: DARK_PALETTE[key].label,
      stroke: DARK_PALETTE[key].stroke,
      fill: DARK_PALETTE[key].softFill,
    })),
  },
};

export function getMathTokens(theme: "light" | "dark" = "light"): MathSurfaceTokens {
  return theme === "dark" ? ONS_MATH_TOKENS.dark : ONS_MATH_TOKENS.light;
}

/**
 * Snapshot of pre-Modern visual colors retained strictly for side-by-side
 * comparison inside the development Math UI Gallery.
 */
export const LEGACY_MATH_TOKENS = {
  ink: "#111827",
  axis: "#0f172a",
  gridMajor: "#64748b",
  gridMinor: "#cbd5e1",
  axisHeaderBg: "#d1fae5",
  primaryLine: "#db2777",
  protractorFill: "#e0f2fe",
  protractorStroke: "#0284c7",
  protractorAlignedFill: "#dcfce7",
  protractorAlignedStroke: "#059669",
  baseTenFront: "#b9dd9f",
  baseTenTop: "#d2edbf",
  baseTenSide: "#9fcd86",
  baseTenStroke: "#7ea86f",
  fractionFill: "#93c5fd",
  numberLineHighlight: "#0ea5e9",
  solidPrimary: "#7dd3fc",
  solidSecondary: "#fdba74",
} as const;
