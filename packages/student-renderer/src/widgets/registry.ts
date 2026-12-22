import { lazy, type ComponentType } from "react";
import { Geometry2DWidget } from "./geometry/Geometry2DWidget";
import { Graph2DWidget } from "./graph/Graph2DWidget";
import { Protractor2DWidget } from "./protractor/Protractor2DWidget";
import {
  defaultGeometry2DProps,
  defaultGraph2DProps,
  defaultProtractorProps,
  defaultSolid3DProps,
  defaultVoxel3DProps,
  normalizeGeometry2DProps,
  normalizeGraph2DProps,
  normalizeProtractorProps,
  normalizeSolid3DProps,
  normalizeVoxel3DProps,
  type InteractiveWidgetComponentProps,
  type InteractiveWidgetKind,
  type InteractiveWidgetMode,
  type InteractiveWidgetSpec,
  type WidgetCategory,
  type WidgetEvaluationResult,
  type WidgetInteractionState,
} from "./types";

const LazyVoxel3DWidget = lazy(() =>
  import("./three/Voxel3DWidget").then((m) => ({ default: m.Voxel3DWidget })),
);
const LazySolid3DWidget = lazy(() =>
  import("./three/Solid3DWidget").then((m) => ({ default: m.Solid3DWidget })),
);

export interface InteractiveWidgetDefinition {
  kind: InteractiveWidgetKind;
  category: WidgetCategory;
  label: string;
  version: number;
  supportsGraded: boolean;
  defaultProps: (width?: number, height?: number) => Record<string, unknown>;
  normalizeProps: (
    raw: Record<string, unknown> | undefined,
    width: number,
    height: number,
  ) => unknown;
  evaluate?: (
    state: WidgetInteractionState,
    evaluation: Record<string, unknown>,
  ) => WidgetEvaluationResult;
  Component: ComponentType<InteractiveWidgetComponentProps>;
}

function evaluateProtractor(
  state: WidgetInteractionState,
  evaluation: Record<string, unknown>,
): WidgetEvaluationResult {
  const payload = state.payload;
  if (evaluation.requirePerpendicular === true) {
    const drawnLines = Array.isArray(payload.drawnLines) ? payload.drawnLines : [];
    const hasPerpendicular = drawnLines.some(
      (line) =>
        Boolean(line && typeof line === "object") &&
        (line as Record<string, unknown>).isPerpendicular === true,
    );
    return hasPerpendicular
      ? { status: "passed" }
      : { status: "failed", reason: "perpendicular_not_drawn" };
  }

  if (typeof evaluation.targetAngleDeg === "number" && Number.isFinite(evaluation.targetAngleDeg)) {
    const angleDeg = payload.angleDeg;
    if (typeof angleDeg !== "number" || !Number.isFinite(angleDeg)) {
      return { status: "failed", reason: "angle_missing" };
    }
    const tolerance =
      typeof evaluation.toleranceDeg === "number" && Number.isFinite(evaluation.toleranceDeg)
        ? Math.max(0, evaluation.toleranceDeg)
        : 2;
    const diff = Math.abs((((angleDeg - evaluation.targetAngleDeg) % 360) + 540) % 360 - 180);
    return diff <= tolerance
      ? { status: "passed" }
      : { status: "failed", reason: "angle_out_of_tolerance" };
  }

  return { status: "unevaluated", reason: "unsupported_evaluation_rule" };
}

function evaluateGraph2D(
  state: WidgetInteractionState,
  evaluation: Record<string, unknown>,
): WidgetEvaluationResult {
  const targetValues = evaluation.targetValues;
  if (!Array.isArray(targetValues) || targetValues.length === 0) {
    return { status: "unevaluated", reason: "target_values_missing" };
  }
  const submitted = state.payload.values;
  if (!Array.isArray(submitted) || submitted.length !== targetValues.length) {
    return { status: "failed", reason: "value_count_mismatch" };
  }
  const tolerance =
    typeof evaluation.tolerance === "number" && Number.isFinite(evaluation.tolerance)
      ? Math.max(0, evaluation.tolerance)
      : 1e-6;
  for (let i = 0; i < targetValues.length; i += 1) {
    const expected = targetValues[i];
    const actual = submitted[i];
    if (expected === null) {
      if (actual !== null) return { status: "failed", reason: "unexpected_value" };
      continue;
    }
    if (
      typeof expected !== "number" ||
      typeof actual !== "number" ||
      !Number.isFinite(actual) ||
      Math.abs(actual - expected) > tolerance
    ) {
      return { status: "failed", reason: "value_mismatch" };
    }
  }
  return { status: "passed" };
}

function evaluateGeometry2D(
  state: WidgetInteractionState,
  evaluation: Record<string, unknown>,
): WidgetEvaluationResult {
  const payload = state.payload;
  if (typeof evaluation.targetAngleDeg === "number" && Number.isFinite(evaluation.targetAngleDeg)) {
    const angleDeg = payload.angleDeg;
    if (typeof angleDeg !== "number" || !Number.isFinite(angleDeg)) {
      return { status: "failed", reason: "angle_missing" };
    }
    const tol =
      typeof evaluation.toleranceDeg === "number" && Number.isFinite(evaluation.toleranceDeg)
        ? Math.max(0, evaluation.toleranceDeg)
        : 2;
    return Math.abs(angleDeg - evaluation.targetAngleDeg) <= tol
      ? { status: "passed" }
      : { status: "failed", reason: "angle_out_of_tolerance" };
  }

  if (typeof evaluation.targetTriangleType === "string" && evaluation.targetTriangleType.trim()) {
    const expected = evaluation.targetTriangleType.trim();
    const match = payload.byAngle === expected || payload.bySide === expected;
    return match
      ? { status: "passed" }
      : { status: "failed", reason: "triangle_type_mismatch" };
  }

  if (typeof evaluation.targetRadius === "number" && Number.isFinite(evaluation.targetRadius)) {
    const radius = payload.radius;
    if (typeof radius !== "number" || !Number.isFinite(radius)) {
      return { status: "failed", reason: "radius_missing" };
    }
    const tol =
      typeof evaluation.tolerance === "number" && Number.isFinite(evaluation.tolerance)
        ? Math.max(0, evaluation.tolerance)
        : 0.2;
    return Math.abs(radius - evaluation.targetRadius) <= tol
      ? { status: "passed" }
      : { status: "failed", reason: "radius_out_of_tolerance" };
  }

  return { status: "unevaluated", reason: "unsupported_evaluation_rule" };
}

export const INTERACTIVE_WIDGET_REGISTRY: Readonly<
  Record<InteractiveWidgetKind, InteractiveWidgetDefinition>
> = Object.freeze({
  protractor_2d: {
    kind: "protractor_2d",
    category: "measurement",
    label: "각도기",
    version: 1,
    supportsGraded: true,
    defaultProps: (width, height) =>
      defaultProtractorProps(width, height) as unknown as Record<string, unknown>,
    normalizeProps: (raw, width, height) => normalizeProtractorProps(raw, width, height),
    evaluate: evaluateProtractor,
    Component: Protractor2DWidget,
  },
  graph_2d: {
    kind: "graph_2d",
    category: "statistics",
    label: "그래프",
    version: 1,
    supportsGraded: true,
    defaultProps: () => defaultGraph2DProps() as unknown as Record<string, unknown>,
    normalizeProps: (raw) => normalizeGraph2DProps(raw),
    evaluate: evaluateGraph2D,
    Component: Graph2DWidget,
  },
  geometry_2d: {
    kind: "geometry_2d",
    category: "geometry",
    label: "동적 도형",
    version: 1,
    supportsGraded: true,
    defaultProps: (width, height) =>
      defaultGeometry2DProps(width, height) as unknown as Record<string, unknown>,
    normalizeProps: (raw, width, height) => normalizeGeometry2DProps(raw, width, height),
    evaluate: evaluateGeometry2D,
    Component: Geometry2DWidget,
  },
  voxel_3d: {
    kind: "voxel_3d",
    category: "geometry",
    label: "쌓기나무 3D",
    version: 1,
    supportsGraded: true,
    defaultProps: () => defaultVoxel3DProps() as unknown as Record<string, unknown>,
    normalizeProps: (raw) => normalizeVoxel3DProps(raw),
    Component: LazyVoxel3DWidget,
  },
  solid_3d: {
    kind: "solid_3d",
    category: "geometry",
    label: "입체도형 3D",
    version: 1,
    supportsGraded: false,
    defaultProps: () => defaultSolid3DProps() as unknown as Record<string, unknown>,
    normalizeProps: (raw) => normalizeSolid3DProps(raw),
    Component: LazySolid3DWidget,
  },
});

export function isInteractiveWidgetKind(value: unknown): value is InteractiveWidgetKind {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(INTERACTIVE_WIDGET_REGISTRY, value);
}

export function getInteractiveWidgetDefinition(
  kind: string,
): InteractiveWidgetDefinition | null {
  if (!isInteractiveWidgetKind(kind)) return null;
  return INTERACTIVE_WIDGET_REGISTRY[kind];
}

export function listInteractiveWidgetDefinitions(
  category?: WidgetCategory,
): InteractiveWidgetDefinition[] {
  const all = Object.values(INTERACTIVE_WIDGET_REGISTRY);
  return category ? all.filter((def) => def.category === category) : all;
}

export function createDefaultWidgetSpec(
  kind: InteractiveWidgetKind,
  width?: number,
  height?: number,
  mode: InteractiveWidgetMode = "sandbox",
): InteractiveWidgetSpec {
  const def = INTERACTIVE_WIDGET_REGISTRY[kind];
  return {
    kind: def.kind,
    version: def.version,
    mode,
    props: def.defaultProps(width, height),
  };
}

export function evaluateInteractiveWidget(
  spec: InteractiveWidgetSpec,
  state: WidgetInteractionState,
): WidgetEvaluationResult {
  if (spec.mode !== "graded" || !spec.evaluation) {
    return { status: "unevaluated", reason: "not_graded" };
  }
  const def = getInteractiveWidgetDefinition(spec.kind);
  if (!def || !def.supportsGraded || !def.evaluate) {
    return { status: "unevaluated", reason: "evaluator_not_registered" };
  }
  if (state.kind !== spec.kind) {
    return { status: "failed", reason: "widget_kind_mismatch" };
  }
  return def.evaluate(state, spec.evaluation);
}

export function summarizeWidgetEvaluations(
  results: Record<string, WidgetEvaluationResult>,
): WidgetEvaluationResult {
  const entries = Object.values(results);
  if (entries.length === 0) {
    return { status: "unevaluated", reason: "no_graded_widgets" };
  }
  const failed = entries.find((r) => r.status === "failed");
  if (failed) return failed;
  if (entries.every((r) => r.status === "passed")) {
    return { status: "passed" };
  }
  return { status: "unevaluated", reason: "pending_evaluation" };
}
