import type {
  CanvasPresentation,
  LayoutDocument,
  RendererDocument,
  RendererElement,
} from "../api/editorApi";
import type { EditorShape } from "../types/editorShape";

interface EditorDocumentLike {
  canvas: { width: number; height: number };
  shapes: readonly EditorShape[];
}
import type { AnswerReviewSettings } from "./answerReview";
import type { StudentProblemContent } from "@modu/student-renderer";

interface PreviewArtifactsInput {
  semantic?: Record<string, unknown> | null;
  solvable?: Record<string, unknown> | null;
  layout?: LayoutDocument | null;
  renderer?: RendererDocument | null;
  canvas_presentation?: CanvasPresentation | null;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function applyShapeToElement(base: RendererElement | undefined, shape: EditorShape): RendererElement {
  const attrs: Record<string, unknown> = { ...(base?.attributes ?? {}) };

  if (shape.rotation !== undefined) {
    attrs.rotation = shape.rotation;
  }
  if (shape.opacity !== undefined) {
    attrs.opacity = shape.opacity;
  }

  switch (shape.type) {
    case "rect":
      attrs.x = shape.x;
      attrs.y = shape.y;
      attrs.width = shape.width;
      attrs.height = shape.height;
      if (shape.fill !== undefined) attrs.fill = shape.fill;
      if (shape.stroke !== undefined) attrs.stroke = shape.stroke;
      if (shape.strokeWidth !== undefined) attrs.stroke_width = shape.strokeWidth;
      if (shape.cornerRadius !== undefined) {
        attrs.rx = shape.cornerRadius;
        attrs.ry = shape.cornerRadius;
      }
      if (shape.strokeDasharray !== undefined) attrs.stroke_dasharray = shape.strokeDasharray;
      return {
        ...(base ?? { id: shape.id, type: "rect", source_ref: shape.id }),
        attributes: attrs,
      };

    case "circle":
      attrs.cx = shape.x;
      attrs.cy = shape.y;
      attrs.r = shape.radius;
      if (shape.fill !== undefined) attrs.fill = shape.fill;
      if (shape.stroke !== undefined) attrs.stroke = shape.stroke;
      if (shape.strokeWidth !== undefined) attrs.stroke_width = shape.strokeWidth;
      if (shape.strokeDasharray !== undefined) attrs.stroke_dasharray = shape.strokeDasharray;
      return {
        ...(base ?? { id: shape.id, type: "circle", source_ref: shape.id }),
        attributes: attrs,
      };

    case "line": {
      const [dx1 = 0, dy1 = 0, dx2 = 0, dy2 = 0] = shape.points;
      attrs.x1 = shape.x + dx1;
      attrs.y1 = shape.y + dy1;
      attrs.x2 = shape.x + dx2;
      attrs.y2 = shape.y + dy2;
      if (shape.stroke !== undefined) attrs.stroke = shape.stroke;
      if (shape.strokeWidth !== undefined) attrs.stroke_width = shape.strokeWidth;
      if (shape.strokeDasharray !== undefined) attrs.stroke_dasharray = shape.strokeDasharray;
      return {
        ...(base ?? { id: shape.id, type: "line", source_ref: shape.id }),
        attributes: attrs,
      };
    }

    case "path":
      attrs.d = shape.d;
      if (shape.fill !== undefined) attrs.fill = shape.fill;
      if (shape.stroke !== undefined) attrs.stroke = shape.stroke;
      if (shape.strokeWidth !== undefined) attrs.stroke_width = shape.strokeWidth;
      if (shape.strokeDasharray !== undefined) attrs.stroke_dasharray = shape.strokeDasharray;
      return {
        ...(base ?? { id: shape.id, type: "path", source_ref: shape.id }),
        attributes: attrs,
      };

    case "text":
      attrs.x = shape.x;
      attrs.y = shape.y;
      if (shape.width !== undefined) attrs.width = shape.width;
      if (shape.height !== undefined) attrs.height = shape.height;
      if (shape.fontSize !== undefined) attrs.font_size = shape.fontSize;
      if (shape.fontFamily !== undefined) attrs.font_family = shape.fontFamily;
      if (shape.fill !== undefined) attrs.fill = shape.fill;
      if (shape.align !== undefined) attrs.align = shape.align;
      return {
        ...(base ?? { id: shape.id, type: "text", source_ref: shape.id }),
        text: shape.text,
        attributes: attrs,
      };

    case "math":
      attrs.x = shape.x;
      attrs.y = shape.y;
      if (shape.width !== undefined) attrs.width = shape.width;
      if (shape.height !== undefined) attrs.height = shape.height;
      if (shape.fontSize !== undefined) attrs.font_size = shape.fontSize;
      if (shape.fill !== undefined) attrs.fill = shape.fill;
      attrs.latex = shape.latex;
      return {
        ...(base ?? { id: shape.id, type: "math", source_ref: shape.id }),
        text: shape.latex,
        attributes: attrs,
      };

    case "image":
      attrs.x = shape.x;
      attrs.y = shape.y;
      attrs.width = shape.width;
      attrs.height = shape.height;
      attrs.href = shape.src;
      if (shape.preserveAspectRatio !== undefined) {
        attrs.preserve_aspect_ratio = shape.preserveAspectRatio;
      }
      return {
        ...(base ?? { id: shape.id, type: "image", source_ref: shape.id }),
        attributes: attrs,
      };

    default:
      if (base) {
        return { ...base, attributes: attrs };
      }
      return {
        id: shape.id,
        type: shape.type,
        source_ref: shape.id,
        attributes: attrs,
      };
  }
}

function buildLocalInputSchema(
  semantic: Record<string, unknown>,
  review?: AnswerReviewSettings,
): { fields: Array<Record<string, unknown>> } {
  const answer = asRecord(semantic.answer);
  const choices = review?.choices?.length
    ? review.choices.map((c) => ({
        choice_id: c.id,
        label: c.label || c.text,
        value: c.text || c.label || c.id,
      }))
    : Array.isArray(answer.choices)
      ? answer.choices.map((entry) => {
          const item = asRecord(entry);
          return {
            choice_id: item.id != null ? String(item.id) : undefined,
            label: String(item.label ?? item.text ?? ""),
            value: String(item.text ?? item.label ?? item.id ?? ""),
          };
        })
      : [];

  if (choices.length > 0) {
    const correctCount = review?.choices?.filter((c) => c.correct).length ?? 1;
    return {
      fields: [
        {
          id: "answer",
          type: correctCount > 1 ? "multi_choice" : "choice",
          choices,
        },
      ],
    };
  }

  const blanks = Array.isArray(answer.blanks) ? answer.blanks : [];
  if (blanks.length > 0) {
    return {
      fields: blanks.map((entry, idx) => {
        const item = asRecord(entry);
        return {
          id: String(item.id ?? `answer_${idx + 1}`),
          type: "text",
          label: typeof item.label === "string" ? item.label : undefined,
          unit: typeof item.unit === "string" ? item.unit : undefined,
        };
      }),
    };
  }

  return {
    fields: [
      {
        id: "answer",
        type: "text",
        unit: typeof answer.unit === "string" ? answer.unit : undefined,
      },
    ],
  };
}

/**
 * Synthesizes an optimistic local StudentProblemContent directly from the
 * editor's current document and loaded artifacts so student preview opens in
 * 0ms while background save/build synchronizes the authoritative server view.
 */
export function buildLocalStudentPreviewContent(
  problemId: string,
  document: EditorDocumentLike,
  artifacts: PreviewArtifactsInput,
  review?: AnswerReviewSettings,
): StudentProblemContent | null {
  const renderer = artifacts.renderer;
  if (!renderer || !Array.isArray(renderer.elements)) {
    return null;
  }

  const semantic = asRecord(artifacts.semantic);
  const metadata = asRecord(semantic.metadata);
  const baseById = new Map<string, RendererElement>();
  const baseBySourceRef = new Map<string, RendererElement>();
  for (const el of renderer.elements) {
    if (el.id) baseById.set(el.id, el);
    if (el.source_ref && !baseBySourceRef.has(el.source_ref)) {
      baseBySourceRef.set(el.source_ref, el);
    }
  }

  const matchedBaseIds = new Set<string>();
  const nextElements: RendererElement[] = [];

  for (const shape of document.shapes) {
    const base = baseById.get(shape.id) ?? baseBySourceRef.get(shape.id);
    if (base?.id) matchedBaseIds.add(base.id);
    nextElements.push(applyShapeToElement(base, shape));
  }

  // Keep non-shape renderer elements (e.g., background/answer-only interactive overlays)
  // that were not represented directly as editable shapes.
  for (const el of renderer.elements) {
    if (el.id && matchedBaseIds.has(el.id)) continue;
    if (el.interaction || el.widget) {
      nextElements.push(el);
    }
  }

  const question = typeof metadata.question === "string" ? metadata.question.trim() : "";
  const instruction = typeof metadata.instruction === "string" ? metadata.instruction.trim() : "";
  const prompt = [question, instruction].filter(Boolean).join("\n");
  const title =
    (typeof metadata.title === "string" && metadata.title.trim()) ||
    (typeof artifacts.layout?.title === "string" && artifacts.layout.title.trim()) ||
    problemId;

  const hiddenSlotIds = artifacts.canvas_presentation?.hidden_slot_ids ?? [];
  const viewport = artifacts.canvas_presentation?.viewport;

  return {
    problem_id: String(semantic.problem_id ?? renderer.problem_id ?? problemId),
    title,
    prompt,
    revision: "",
    language: typeof metadata.language === "string" ? metadata.language : undefined,
    problem_type: typeof semantic.problem_type === "string" ? semantic.problem_type : undefined,
    semantic_data: semantic,
    layout_data: (artifacts.layout ?? {}) as Record<string, unknown>,
    renderer_data: {
      ...renderer,
      canvas: { width: document.canvas.width, height: document.canvas.height },
      view_box: viewport
        ? {
            ...(renderer.view_box ?? {}),
            x: viewport.x,
            y: viewport.y,
            width: viewport.width,
            height: viewport.height,
          }
        : renderer.view_box,
      elements: nextElements as unknown as NonNullable<StudentProblemContent["renderer_data"]>["elements"],
    },
    input_schema: buildLocalInputSchema(semantic, review),
    presentation: {
      ...(hiddenSlotIds.length ? { hidden_slot_ids: hiddenSlotIds } : {}),
      ...(review ? { show_canvas: review.show_canvas } : {}),
      ...(review?.panel_layout ? { panel_layout: review.panel_layout } : {}),
      ...(review?.panel_blocks?.length ? { panel_blocks: review.panel_blocks } : {}),
    },
  };
}
