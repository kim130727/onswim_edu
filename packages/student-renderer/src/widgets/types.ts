import { ONS_MATH_TOKENS } from "../mathTokens";

export type InteractiveWidgetKind =
  | "protractor_2d"
  | "graph_2d"
  | "geometry_2d"
  | "voxel_3d"
  | "solid_3d";

export type InteractiveWidgetMode = "sandbox" | "graded";

export type WidgetCategory =
  | "arithmetic"
  | "geometry"
  | "measurement"
  | "algebra"
  | "statistics";

export interface WidgetInteractionState {
  kind: InteractiveWidgetKind;
  version: number;
  payload: Record<string, unknown>;
}

export interface WidgetEvaluationResult {
  status: "passed" | "failed" | "unevaluated";
  reason?: string;
}

export interface InteractiveWidgetComponentProps {
  width: number;
  height: number;
  rawProps?: Record<string, unknown>;
  interactive?: boolean;
  mode?: InteractiveWidgetMode;
  evaluation?: Record<string, unknown> | null;
  onStateChange?: (state: WidgetInteractionState) => void;
}

export interface ProtractorLineSpec {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface ProtractorToolSpec {
  initialX: number;
  initialY: number;
  initialAngle: number;
  radius: number;
  opacity?: number;
}

export interface ProtractorWidgetProps {
  baseLine: ProtractorLineSpec;
  showBaseLine?: boolean;
  anchorPoint?: { x: number; y: number };
  protractor: ProtractorToolSpec;
  allowDrawPerpendicular?: boolean;
  snapToleranceDeg?: number;
  snapTolerancePx?: number;
}

export interface GraphWidgetProps {
  chartType: "bar" | "line" | "overlay_compare";
  title?: string;
  xAxis: { label: string; categories: string[] };
  yAxis: {
    label: string;
    unit?: string;
    min: number;
    max: number;
    majorStep: number;
    minorStep: number;
    waveBreak?: { from: number; to: number };
  };
  series: Array<{
    id: string;
    type: "bar" | "line";
    color: string;
    values: Array<number | null>;
    editable?: boolean;
  }>;
  allowOverlayDrag?: boolean;
}

export interface Voxel3DWidgetProps {
  baseBlocks: Array<[number, number, number]>;
  gridCols?: number;
  gridRows?: number;
  maxLayers?: number;
  blockColor?: string;
  extraBlocksLimit?: number;
  compareShapes?: Array<{
    label: string;
    blocks: Array<[number, number, number]>;
  }>;
  cameraPreset?: "isometric" | "top" | "front" | "side";
  showViewButtons?: boolean;
  showProjectionGrid?: boolean;
  allowOverlayCompare?: boolean;
}

export interface Solid3DItemSpec {
  id: string;
  label?: string;
  shape: "cuboid" | "cube" | "cylinder" | "prism" | "pyramid" | "cone" | "sphere" | "slanted_prism";
  baseSides?: number;
  /** Optional custom 2D base polygon [[x, z], ...] for trapezoidal / irregular prisms. */
  basePolygon?: Array<[number, number]>;
  baseAttachIndex?: number;
  topAttachIndex?: number;
  bottomAttachIndex?: number;
  lateralWidths?: number[];
  netVertexLabels?: string[];
  rotationY?: number;
  rotation?: { x?: number; y?: number; z?: number };
  vertexLabels?: string[];
  dimensions: { w: number; d: number; h: number; unit?: string };
  position?: { x: number; y: number; z: number };
  color?: string;
  showDimensions?: boolean;
  showHiddenEdges?: boolean;
}

export interface Solid3DWidgetProps {
  solids: Solid3DItemSpec[];
  allowOverlayCompare?: boolean;
  allowUnitCubeFill?: boolean;
  allowUnfoldNet?: boolean;
  /** Optional initial camera angle in degrees (e.g. { yaw: 34, pitch: 24 }). */
  cameraAngles?: { yaw: number; pitch: number };
  /** Lock 3D orbit/view controls (for fixed textbook diagrams with external callout arrows). */
  lockCamera?: boolean;
  /** Start in 3D view or 2D net view. */
  initialView?: "3d" | "net";
  /** Prevent toggling between 3D and 2D net (e.g. "name this solid from its net" questions). */
  lockView?: boolean;
}

export interface Geometry2DPointSpec {
  id: string;
  label?: string;
  x: number;
  y: number;
  draggable?: boolean;
}

export type Geometry2DPreset = "triangle" | "angle" | "circle" | "reflection";
export type Geometry2DSymmetryAxis = "vertical" | "horizontal" | "point";

export interface Geometry2DWidgetProps {
  preset: Geometry2DPreset;
  points: Geometry2DPointSpec[];
  showGrid?: boolean;
  snapStep?: number;
  showAngles?: boolean;
  showLengths?: boolean;
  showClassification?: boolean;
  symmetryAxis?: Geometry2DSymmetryAxis;
}

export interface InteractiveWidgetSpec {
  kind: InteractiveWidgetKind;
  version?: number;
  mode?: InteractiveWidgetMode;
  props?: Record<string, unknown>;
  interactions?: Record<string, unknown>;
  evaluation?: Record<string, unknown> | null;
}

export function defaultProtractorProps(width = 420, height = 280): ProtractorWidgetProps {
  const cx = Math.round(width * 0.5);
  const cy = Math.round(height * 0.72);
  const dx = Math.round(width * 0.38);
  const dy = Math.round(height * 0.14);
  return {
    baseLine: {
      x1: cx - dx,
      y1: cy + dy,
      x2: cx + dx,
      y2: cy - dy,
    },
    showBaseLine: false,
    anchorPoint: { x: cx, y: cy },
    protractor: {
      initialX: cx,
      initialY: cy,
      initialAngle: 0,
      radius: Math.max(60, Math.min(130, Math.round(Math.min(width, height) * 0.36))),
      opacity: 0.78,
    },
    allowDrawPerpendicular: true,
    snapToleranceDeg: 4,
    snapTolerancePx: 14,
  };
}

export function normalizeProtractorProps(
  raw: Record<string, unknown> | undefined,
  width: number,
  height: number,
): ProtractorWidgetProps {
  const fallback = defaultProtractorProps(width, height);
  if (!raw || typeof raw !== "object") return fallback;

  const num = (v: unknown, fb: number) =>
    typeof v === "number" && Number.isFinite(v) ? v : fb;

  const rawLine = (raw.baseLine && typeof raw.baseLine === "object"
    ? raw.baseLine
    : {}) as Record<string, unknown>;
  const rawAnchor = (raw.anchorPoint && typeof raw.anchorPoint === "object"
    ? raw.anchorPoint
    : null) as Record<string, unknown> | null;
  const rawTool = (raw.protractor && typeof raw.protractor === "object"
    ? raw.protractor
    : {}) as Record<string, unknown>;

  const baseLine: ProtractorLineSpec = {
    x1: num(rawLine.x1, fallback.baseLine.x1),
    y1: num(rawLine.y1, fallback.baseLine.y1),
    x2: num(rawLine.x2, fallback.baseLine.x2),
    y2: num(rawLine.y2, fallback.baseLine.y2),
  };

  const anchorPoint = rawAnchor
    ? {
        x: num(rawAnchor.x, (baseLine.x1 + baseLine.x2) / 2),
        y: num(rawAnchor.y, (baseLine.y1 + baseLine.y2) / 2),
      }
    : {
        x: (baseLine.x1 + baseLine.x2) / 2,
        y: (baseLine.y1 + baseLine.y2) / 2,
      };

  return {
    baseLine,
    showBaseLine:
      typeof raw.showBaseLine === "boolean"
        ? raw.showBaseLine
        : fallback.showBaseLine ?? false,
    anchorPoint,
    protractor: {
      initialX: num(rawTool.initialX, fallback.protractor.initialX),
      initialY: num(rawTool.initialY, fallback.protractor.initialY),
      initialAngle: num(rawTool.initialAngle, fallback.protractor.initialAngle),
      radius: Math.max(40, num(rawTool.radius, fallback.protractor.radius)),
      opacity: Math.max(0.25, Math.min(1, num(rawTool.opacity, fallback.protractor.opacity ?? 0.78))),
    },
    allowDrawPerpendicular:
      typeof raw.allowDrawPerpendicular === "boolean"
        ? raw.allowDrawPerpendicular
        : fallback.allowDrawPerpendicular,
    snapToleranceDeg: num(raw.snapToleranceDeg, fallback.snapToleranceDeg ?? 4),
    snapTolerancePx: num(raw.snapTolerancePx, fallback.snapTolerancePx ?? 14),
  };
}

export function defaultVoxel3DProps(): Voxel3DWidgetProps {
  return {
    baseBlocks: [
      [0, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
      [1, 0, 1],
    ],
    extraBlocksLimit: 1,
    cameraPreset: "isometric",
    showViewButtons: true,
    showProjectionGrid: true,
    allowOverlayCompare: true,
  };
}

export function normalizeVoxel3DProps(raw: Record<string, unknown> | undefined): Voxel3DWidgetProps {
  const fallback = defaultVoxel3DProps();
  if (!raw || typeof raw !== "object") return fallback;

  const parseBlocks = (input: unknown): Array<[number, number, number]> => {
    if (!Array.isArray(input)) return [];
    const result: Array<[number, number, number]> = [];
    for (const item of input) {
      if (
        Array.isArray(item) &&
        item.length >= 3 &&
        typeof item[0] === "number" &&
        typeof item[1] === "number" &&
        typeof item[2] === "number"
      ) {
        result.push([Math.round(item[0]), Math.round(item[1]), Math.round(item[2])]);
      }
    }
    return result;
  };

  const baseBlocks = parseBlocks(raw.baseBlocks);
  const compareShapes = Array.isArray(raw.compareShapes)
    ? raw.compareShapes
        .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === "object"))
        .map((s, idx) => ({
          label: typeof s.label === "string" && s.label.trim() ? s.label : String(idx + 1),
          blocks: parseBlocks(s.blocks),
        }))
        .filter((s) => s.blocks.length > 0)
    : undefined;

  const clampGrid = (v: unknown, fb: number, min: number, max: number) =>
    typeof v === "number" && Number.isFinite(v) ? Math.max(min, Math.min(max, Math.trunc(v))) : fb;

  const resolvedBlocks = baseBlocks.length > 0 ? baseBlocks : fallback.baseBlocks;
  const maxBlockX = Math.max(0, ...resolvedBlocks.map((b) => b[0]));
  const maxBlockY = Math.max(0, ...resolvedBlocks.map((b) => b[1]));
  const maxBlockZ = Math.max(0, ...resolvedBlocks.map((b) => b[2]));

  return {
    baseBlocks: resolvedBlocks,
    gridCols: clampGrid(raw.gridCols, Math.max(3, maxBlockX + 1), 2, 6),
    gridRows: clampGrid(raw.gridRows, Math.max(3, maxBlockZ + 1), 2, 6),
    maxLayers: clampGrid(raw.maxLayers, Math.max(3, maxBlockY + 1), 1, 6),
    blockColor: typeof raw.blockColor === "string" && raw.blockColor.trim() ? raw.blockColor : ONS_MATH_TOKENS.light.widget3D.voxelDefault,
    extraBlocksLimit:
      typeof raw.extraBlocksLimit === "number" && Number.isFinite(raw.extraBlocksLimit)
        ? Math.max(0, Math.min(20, Math.trunc(raw.extraBlocksLimit)))
        : fallback.extraBlocksLimit,
    compareShapes,
    cameraPreset:
      raw.cameraPreset === "top" || raw.cameraPreset === "front" || raw.cameraPreset === "side"
        ? raw.cameraPreset
        : "isometric",
    showViewButtons: typeof raw.showViewButtons === "boolean" ? raw.showViewButtons : true,
    showProjectionGrid: typeof raw.showProjectionGrid === "boolean" ? raw.showProjectionGrid : true,
    allowOverlayCompare: typeof raw.allowOverlayCompare === "boolean" ? raw.allowOverlayCompare : true,
  };
}

export function defaultSolid3DProps(): Solid3DWidgetProps {
  return {
    solids: [
      {
        id: "solid_ga",
        label: "가",
        shape: "cuboid",
        dimensions: { w: 3, d: 2, h: 5, unit: "cm" },
        color: ONS_MATH_TOKENS.light.widget3D.solidPrimary,
        showDimensions: true,
        showHiddenEdges: true,
      },
      {
        id: "solid_na",
        label: "나",
        shape: "cuboid",
        dimensions: { w: 3, d: 2, h: 3, unit: "cm" },
        color: ONS_MATH_TOKENS.light.widget3D.solidSecondary,
        showDimensions: true,
        showHiddenEdges: true,
      },
    ],
    allowOverlayCompare: true,
    allowUnitCubeFill: true,
    allowUnfoldNet: false,
  };
}

export function normalizeSolid3DProps(raw: Record<string, unknown> | undefined): Solid3DWidgetProps {
  const fallback = defaultSolid3DProps();
  if (!raw || typeof raw !== "object") return fallback;

  const num = (v: unknown, fb: number) =>
    typeof v === "number" && Number.isFinite(v) && v > 0 ? v : fb;

  const validShapes = new Set(["cuboid", "cube", "cylinder", "prism", "pyramid", "cone", "sphere", "slanted_prism"]);
  const solids: Solid3DItemSpec[] = Array.isArray(raw.solids)
    ? raw.solids
        .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === "object"))
        .map((s, idx) => {
          const dims = (s.dimensions && typeof s.dimensions === "object" ? s.dimensions : {}) as Record<string, unknown>;
          const rawPos = (s.position && typeof s.position === "object" ? s.position : null) as Record<string, unknown> | null;
          const posNum = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
          const shape = typeof s.shape === "string" && validShapes.has(s.shape)
            ? (s.shape as Solid3DItemSpec["shape"])
            : "cuboid";
          const rawSides = s.baseSides;
          const baseSides =
            typeof rawSides === "number" && Number.isFinite(rawSides)
              ? Math.max(3, Math.min(12, Math.round(rawSides)))
              : shape === "prism"
                ? 3
                : shape === "pyramid"
                  ? 4
                  : undefined;
          const baseAttachIndex =
            typeof s.baseAttachIndex === "number" && Number.isFinite(s.baseAttachIndex)
              ? Math.max(0, Math.trunc(s.baseAttachIndex))
              : undefined;
          const topAttachIndex =
            typeof s.topAttachIndex === "number" && Number.isFinite(s.topAttachIndex)
              ? Math.max(0, Math.trunc(s.topAttachIndex))
              : undefined;
          const bottomAttachIndex =
            typeof s.bottomAttachIndex === "number" && Number.isFinite(s.bottomAttachIndex)
              ? Math.max(0, Math.trunc(s.bottomAttachIndex))
              : undefined;
          const basePolygon = Array.isArray(s.basePolygon)
            ? s.basePolygon
                .filter(
                  (pt): pt is [number, number] =>
                    Array.isArray(pt) &&
                    pt.length >= 2 &&
                    typeof pt[0] === "number" &&
                    Number.isFinite(pt[0]) &&
                    typeof pt[1] === "number" &&
                    Number.isFinite(pt[1]),
                )
                .map((pt) => [pt[0], pt[1]] as [number, number])
            : undefined;
          const lateralWidths = Array.isArray(s.lateralWidths)
            ? s.lateralWidths.filter((v): v is number => typeof v === "number" && Number.isFinite(v) && v > 0)
            : undefined;
          const netVertexLabels = Array.isArray(s.netVertexLabels)
            ? s.netVertexLabels.filter((v): v is string => typeof v === "string")
            : undefined;
          const vertexLabels = Array.isArray(s.vertexLabels)
            ? s.vertexLabels.filter((v): v is string => typeof v === "string" && v.trim().length > 0)
            : undefined;
          const rotationY =
            typeof s.rotationY === "number" && Number.isFinite(s.rotationY) ? s.rotationY : undefined;
          const rawRot = s.rotation && typeof s.rotation === "object" ? (s.rotation as Record<string, unknown>) : null;
          const rotation = rawRot
            ? {
                ...(typeof rawRot.x === "number" && Number.isFinite(rawRot.x) ? { x: rawRot.x } : {}),
                ...(typeof rawRot.y === "number" && Number.isFinite(rawRot.y) ? { y: rawRot.y } : {}),
                ...(typeof rawRot.z === "number" && Number.isFinite(rawRot.z) ? { z: rawRot.z } : {}),
              }
            : undefined;
          const w = num(dims.w, 3);
          const radial = shape === "cube" || shape === "cylinder" || shape === "prism" || shape === "pyramid" || shape === "cone" || shape === "sphere";
          const d = radial ? w : num(dims.d, 2);
          const h = shape === "cube" || shape === "sphere" ? w : num(dims.h, 3);
          return {
            id: typeof s.id === "string" && s.id ? s.id : `solid_${idx + 1}`,
            label: typeof s.label === "string" ? s.label : undefined,
            shape,
            ...(baseSides !== undefined ? { baseSides } : {}),
            ...(basePolygon && basePolygon.length >= 3 ? { basePolygon } : {}),
            ...(baseAttachIndex !== undefined ? { baseAttachIndex } : {}),
            ...(topAttachIndex !== undefined ? { topAttachIndex } : {}),
            ...(bottomAttachIndex !== undefined ? { bottomAttachIndex } : {}),
            ...(lateralWidths && lateralWidths.length > 0 ? { lateralWidths } : {}),
            ...(netVertexLabels && netVertexLabels.length > 0 ? { netVertexLabels } : {}),
            ...(rotationY !== undefined ? { rotationY } : {}),
            ...(rotation && Object.keys(rotation).length > 0 ? { rotation } : {}),
            ...(vertexLabels && vertexLabels.length > 0 ? { vertexLabels } : {}),
            dimensions: {
              w,
              d,
              h,
              unit: typeof dims.unit === "string" ? dims.unit : "cm",
            },
            position: rawPos
              ? { x: posNum(rawPos.x), y: posNum(rawPos.y), z: posNum(rawPos.z) }
              : { x: 0, y: 0, z: 0 },
            color: typeof s.color === "string" ? s.color : idx % 2 === 0 ? ONS_MATH_TOKENS.light.widget3D.solidPrimary : ONS_MATH_TOKENS.light.widget3D.solidSecondary,
            showDimensions: typeof s.showDimensions === "boolean" ? s.showDimensions : true,
            showHiddenEdges: typeof s.showHiddenEdges === "boolean" ? s.showHiddenEdges : true,
          };
        })
    : [];

  const rawAngles =
    raw.cameraAngles && typeof raw.cameraAngles === "object"
      ? (raw.cameraAngles as Record<string, unknown>)
      : null;
  const cameraAngles =
    rawAngles &&
    typeof rawAngles.yaw === "number" &&
    Number.isFinite(rawAngles.yaw) &&
    typeof rawAngles.pitch === "number" &&
    Number.isFinite(rawAngles.pitch)
      ? { yaw: rawAngles.yaw, pitch: Math.max(-85, Math.min(85, rawAngles.pitch)) }
      : undefined;

  return {
    solids: solids.length > 0 ? solids : fallback.solids,
    allowOverlayCompare: typeof raw.allowOverlayCompare === "boolean" ? raw.allowOverlayCompare : true,
    allowUnitCubeFill: typeof raw.allowUnitCubeFill === "boolean" ? raw.allowUnitCubeFill : true,
    allowUnfoldNet: typeof raw.allowUnfoldNet === "boolean" ? raw.allowUnfoldNet : false,
    ...(cameraAngles ? { cameraAngles } : {}),
    ...(typeof raw.lockCamera === "boolean" ? { lockCamera: raw.lockCamera } : {}),
    ...(raw.initialView === "net" || raw.initialView === "3d" ? { initialView: raw.initialView } : {}),
    ...(typeof raw.lockView === "boolean" ? { lockView: raw.lockView } : {}),
  };
}

export function defaultGraph2DProps(): GraphWidgetProps {
  return {
    chartType: "line",
    title: "100m 달리기 기록",
    xAxis: { label: "대회", categories: ["1차", "2차", "3차", "4차"] },
    yAxis: {
      label: "기록",
      unit: "초",
      min: 17,
      max: 20,
      majorStep: 1,
      minorStep: 0.2,
      waveBreak: { from: 0, to: 16.6 },
    },
    series: [
      {
        id: "record_line",
        type: "line",
        color: ONS_MATH_TOKENS.light.palette.coral.stroke,
        values: [19.2, 18.4, 17.8, 17.4],
        editable: true,
      },
    ],
    allowOverlayDrag: true,
  };
}

export function normalizeGraph2DProps(raw: Record<string, unknown> | undefined): GraphWidgetProps {
  const fallback = defaultGraph2DProps();
  if (!raw || typeof raw !== "object") return fallback;

  const num = (v: unknown, fb: number) =>
    typeof v === "number" && Number.isFinite(v) ? v : fb;

  const chartType =
    raw.chartType === "bar" || raw.chartType === "line" || raw.chartType === "overlay_compare"
      ? raw.chartType
      : fallback.chartType;

  const rawX = (raw.xAxis && typeof raw.xAxis === "object" ? raw.xAxis : {}) as Record<string, unknown>;
  const rawY = (raw.yAxis && typeof raw.yAxis === "object" ? raw.yAxis : {}) as Record<string, unknown>;
  const categories = Array.isArray(rawX.categories) && rawX.categories.length > 0
    ? rawX.categories.map((c) => String(c))
    : fallback.xAxis.categories;

  const rawWave = rawY.waveBreak && typeof rawY.waveBreak === "object"
    ? (rawY.waveBreak as Record<string, unknown>)
    : null;

  const waveBreak = rawWave
    ? { from: num(rawWave.from, 0), to: num(rawWave.to, num(rawY.min, fallback.yAxis.min)) }
    : raw.yAxis !== undefined
      ? undefined
      : fallback.yAxis.waveBreak;

  const min = num(rawY.min, fallback.yAxis.min);
  const max = Math.max(min + 0.1, num(rawY.max, fallback.yAxis.max));
  const majorStep = Math.max(0.1, num(rawY.majorStep, fallback.yAxis.majorStep));
  const minorStep = Math.max(0.05, Math.min(majorStep, num(rawY.minorStep, fallback.yAxis.minorStep)));

  const series = Array.isArray(raw.series) && raw.series.length > 0
    ? raw.series
        .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === "object"))
        .map((s, idx) => ({
          id: typeof s.id === "string" && s.id ? s.id : `series_${idx + 1}`,
          type: (s.type === "bar" ? "bar" : "line") as "bar" | "line",
          color: typeof s.color === "string" && s.color ? s.color : idx === 0 ? ONS_MATH_TOKENS.light.palette.coral.stroke : ONS_MATH_TOKENS.light.palette.amber.stroke,
          values: categories.map((_, ci) => {
            const val = Array.isArray(s.values) ? s.values[ci] : null;
            return typeof val === "number" && Number.isFinite(val) ? val : null;
          }),
          editable: typeof s.editable === "boolean" ? s.editable : true,
        }))
    : fallback.series;

  return {
    chartType,
    title: typeof raw.title === "string" ? raw.title : fallback.title,
    xAxis: {
      label: typeof rawX.label === "string" ? rawX.label : fallback.xAxis.label,
      categories,
    },
    yAxis: {
      label: typeof rawY.label === "string" ? rawY.label : fallback.yAxis.label,
      unit: typeof rawY.unit === "string" ? rawY.unit : fallback.yAxis.unit,
      min,
      max,
      majorStep,
      minorStep,
      waveBreak,
    },
    series,
    allowOverlayDrag: typeof raw.allowOverlayDrag === "boolean" ? raw.allowOverlayDrag : true,
  };
}

export function defaultGeometry2DProps(
  width = 440,
  height = 280,
  preset: Geometry2DPreset = "triangle",
): Geometry2DWidgetProps {
  const cx = Math.round(width * 0.5);
  const cy = Math.round(height * 0.54);
  if (preset === "angle") {
    return {
      preset: "angle",
      points: [
        { id: "A", label: "A", x: Math.round(width * 0.78), y: Math.round(height * 0.72), draggable: true },
        { id: "O", label: "O", x: Math.round(width * 0.28), y: Math.round(height * 0.72), draggable: false },
        { id: "B", label: "B", x: Math.round(width * 0.66), y: Math.round(height * 0.28), draggable: true },
      ],
      showGrid: true,
      snapStep: 10,
      showAngles: true,
      showLengths: false,
      showClassification: false,
    };
  }
  if (preset === "circle") {
    return {
      preset: "circle",
      points: [
        { id: "O", label: "O", x: cx, y: cy, draggable: true },
        { id: "P", label: "P", x: cx + Math.round(Math.min(width, height) * 0.3), y: cy, draggable: true },
      ],
      showGrid: true,
      snapStep: 10,
      showAngles: false,
      showLengths: true,
      showClassification: false,
    };
  }
  if (preset === "reflection") {
    return {
      preset: "reflection",
      points: [
        { id: "A", label: "A", x: Math.round(width * 0.22), y: Math.round(height * 0.74), draggable: true },
        { id: "B", label: "B", x: Math.round(width * 0.4), y: Math.round(height * 0.74), draggable: true },
        { id: "C", label: "C", x: Math.round(width * 0.36), y: Math.round(height * 0.26), draggable: true },
      ],
      showGrid: true,
      snapStep: 10,
      showAngles: false,
      showLengths: false,
      showClassification: false,
      symmetryAxis: "vertical",
    };
  }
  return {
    preset: "triangle",
    points: [
      { id: "A", label: "A", x: cx, y: Math.round(height * 0.2), draggable: true },
      { id: "B", label: "B", x: Math.round(width * 0.24), y: Math.round(height * 0.78), draggable: true },
      { id: "C", label: "C", x: Math.round(width * 0.76), y: Math.round(height * 0.78), draggable: true },
    ],
    showGrid: true,
    snapStep: 10,
    showAngles: true,
    showLengths: true,
    showClassification: true,
  };
}

export function normalizeGeometry2DProps(
  raw: Record<string, unknown> | undefined,
  width = 440,
  height = 280,
): Geometry2DWidgetProps {
  const preset: Geometry2DPreset =
    raw?.preset === "angle" || raw?.preset === "circle" || raw?.preset === "reflection"
      ? raw.preset
      : "triangle";
  const fallback = defaultGeometry2DProps(width, height, preset);
  if (!raw || typeof raw !== "object") return fallback;

  const minPoints = preset === "circle" ? 2 : 3;
  const parsedPoints: Geometry2DPointSpec[] = Array.isArray(raw.points)
    ? raw.points
        .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === "object"))
        .map((p, idx) => ({
          id: typeof p.id === "string" && p.id.trim() ? p.id : `P${idx + 1}`,
          label: typeof p.label === "string" ? p.label : undefined,
          x: typeof p.x === "number" && Number.isFinite(p.x) ? p.x : (fallback.points[idx]?.x ?? width / 2),
          y: typeof p.y === "number" && Number.isFinite(p.y) ? p.y : (fallback.points[idx]?.y ?? height / 2),
          draggable: typeof p.draggable === "boolean" ? p.draggable : true,
        }))
    : [];

  const points = parsedPoints.length >= minPoints ? parsedPoints : fallback.points;
  const symmetryAxis: Geometry2DSymmetryAxis =
    raw.symmetryAxis === "horizontal" || raw.symmetryAxis === "point"
      ? raw.symmetryAxis
      : fallback.symmetryAxis ?? "vertical";

  return {
    preset,
    points,
    showGrid: typeof raw.showGrid === "boolean" ? raw.showGrid : fallback.showGrid,
    snapStep:
      typeof raw.snapStep === "number" && Number.isFinite(raw.snapStep)
        ? Math.max(0, Math.min(40, Math.round(raw.snapStep)))
        : fallback.snapStep,
    showAngles: typeof raw.showAngles === "boolean" ? raw.showAngles : fallback.showAngles,
    showLengths: typeof raw.showLengths === "boolean" ? raw.showLengths : fallback.showLengths,
    showClassification:
      typeof raw.showClassification === "boolean" ? raw.showClassification : fallback.showClassification,
    symmetryAxis,
  };
}
