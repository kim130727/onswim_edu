// Lucian UX/UI Prompt #015 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#015
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { CanvasDigitInput } from "./CanvasDigitInput";
import { InlineMathText } from "./inlineMath";
import { MathKeypad } from "./MathKeypad";
import { ONS_MATH_TOKENS } from "./mathTokens";
import { ResponsiveTableCard, extractResponsiveTable } from "./ResponsiveTableCard";
import { translateStudent } from "./strings";
import { InteractiveWidgetHost } from "./widgets/InteractiveWidgetHost";
import { evaluateInteractiveWidget, summarizeWidgetEvaluations } from "./widgets/registry";
import type { WidgetEvaluationResult, WidgetInteractionState } from "./widgets/types";
import {
  asRecord,
  computeCanvasMetrics,
  elementVisualBounds,
  readNumber,
  resolveImageHref,
} from "./presentation";
import {
  boundedInputPadding,
  collectFieldValuesFromSlots,
  computeSlotFontSize,
  extractInputSlots,
  looksLikeInputTextBox,
  rendererVisibleElements,
  splitFieldValuesToSlots,
} from "./slots";
import type { AssignmentField, CanvasChoiceSpec, InputSlot, RendererData, RendererElement, StudentLocale } from "./types";

const FONT_STACK =
  '"Pretendard Variable", "Pretendard", -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Noto Sans KR", "Noto Sans", "Segoe UI Symbol", "Segoe UI", "Malgun Gothic", sans-serif';

function isSingleDigitSlot(slot: InputSlot | undefined): boolean {
  return Boolean(slot?.digitsOnly && slot.maxLength === 1 && !slot.operatorOnly);
}

function isCarrySlot(slot: InputSlot | undefined): boolean {
  if (!slot) return false;
  return !slot.contributesToAnswer || slot.id.toLowerCase().includes("carry");
}

const DEFAULT_SANS_RE =
  /^(?:noto\s*sans(?:\s*kr)?|malgun\s*gothic|apple\s*sd\s*gothic\s*neo|segoe\s*ui(?:\s*symbol)?|arial|helvetica|sans-serif|pretendard(?:\s*variable)?)$/i;

function sanitizeFontFamily(raw: unknown): string {
  if (!raw) return FONT_STACK;
  const parts = String(raw)
    .split(",")
    .map((f) => f.trim().replace(/^["']|["']$/g, ""))
    .filter((f) => f && !/poor\s*story/i.test(f));
  const custom = parts.filter((p) => !DEFAULT_SANS_RE.test(p));
  return custom.length > 0 ? `${custom.map((p) => `"${p}"`).join(", ")}, ${FONT_STACK}` : FONT_STACK;
}

function elementRenderPriority(el: RendererElement): number {
  const type = String(el.type ?? "").toLowerCase();
  if (type === "text" || type === "text_box" || type === "math") return 2;
  if (type === "line" || type === "connector") return 1;
  return 0;
}

function normalizePoints(raw: unknown): string {
  if (typeof raw === "string") return raw;
  if (Array.isArray(raw)) {
    return raw
      .filter((p): p is unknown[] => Array.isArray(p) && p.length >= 2)
      .map((p) => `${p[0]},${p[1]}`)
      .join(" ");
  }
  return "";
}

function normalizeTextContent(raw: unknown): string {
  return String(raw ?? "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/^\n+|\n+$/g, "")
    .split("\n")
    .map((l) => l.trimEnd())
    .join("\n");
}

function parseSvgTransformToCss(raw: string, scale: number): string | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const ops: string[] = [];
  const opRegex = /([a-zA-Z]+)\s*\(([^)]*)\)/g;
  let match: RegExpExecArray | null;
  while ((match = opRegex.exec(trimmed)) !== null) {
    const op = match[1].toLowerCase();
    const nums = (match[2].match(/[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/g) ?? []).map(Number);
    if (op === "translate" && nums.length >= 1) {
      ops.push(`translate(${nums[0] * scale}px, ${(nums[1] ?? 0) * scale}px)`);
    } else if (op === "scale" && nums.length >= 1) {
      ops.push(`scale(${nums[0]}, ${nums[1] ?? nums[0]})`);
    } else if (op === "rotate" && nums.length >= 1) {
      if (nums.length >= 3) {
        const cx = nums[1] * scale;
        const cy = nums[2] * scale;
        ops.push(`translate(${cx}px, ${cy}px) rotate(${nums[0]}deg) translate(${-cx}px, ${-cy}px)`);
      } else {
        ops.push(`rotate(${nums[0]}deg)`);
      }
    } else if (op === "skewx" && nums.length >= 1) {
      ops.push(`skewX(${nums[0]}deg)`);
    } else if (op === "skewy" && nums.length >= 1) {
      ops.push(`skewY(${nums[0]}deg)`);
    } else if (op === "matrix" && nums.length >= 6) {
      ops.push(`matrix(${nums[0]}, ${nums[1]}, ${nums[2]}, ${nums[3]}, ${nums[4] * scale}, ${nums[5] * scale})`);
    }
  }
  return ops.length > 0 ? ops.join(" ") : undefined;
}

function canvasTextWeight(weight: unknown) {
  return String(weight ?? 400) === "400" ? "480" : String(weight);
}

function CanvasTextBox({ element, scale, onFit }: {
  element: RendererElement;
  scale: number;
  onFit?: (element: RendererElement, fit: number) => void;
}) {
  const textRef = useRef<HTMLSpanElement>(null);
  const [fit, setFit] = useState(1);
  const attributes = asRecord(element.attributes);
  const fontSize = readNumber(attributes["font-size"]) ?? 18;
  const fontFamily = sanitizeFontFamily(attributes["font-family"]);
  const fontWeight = String(attributes["font-weight"] ?? 400);
  const lineHeight = readNumber(attributes["data-line-height"]) ?? readNumber(attributes["line-height"]) ?? 1.35;
  const width = readNumber(attributes.width) ?? readNumber(attributes.max_width) ?? 860;
  const height = readNumber(attributes.height) ?? fontSize * lineHeight;
  const text = normalizeTextContent(element.text);
  const wrap = !text.includes("\n") && height >= fontSize * lineHeight * 1.7;
  const hAlign = attributes["data-text-align"] === "center" ? "center"
    : attributes["data-text-align"] === "right" ? "right" : "left";
  const vAlign = attributes["data-vertical-align"] === "middle" ? "center"
    : attributes["data-vertical-align"] === "bottom" ? "bottom" : "top";

  useLayoutEffect(() => {
    const span = textRef.current;
    if (!span) return;
    // Measure the unscaled layout so touch-screen zoom and authored transforms
    // never affect the font fitting or move a neighboring answer slot.
    const fitText = () => {
      const style = getComputedStyle(span);
      const measuredWidth = Math.max(span.scrollWidth, parseFloat(style.width) || 0);
      const measuredHeight = Math.max(span.scrollHeight, parseFloat(style.height) || 0);
      const nextFit = Math.min(1, width / (measuredWidth || width), height / (measuredHeight || height));
      setFit(nextFit);
      onFit?.(element, nextFit);
    };
    fitText();
    // A fallback font can be replaced after layout. Watch the text itself.
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(fitText);
    observer.observe(span);
    return () => observer.disconnect();
  }, [element, onFit, fontFamily, fontSize, fontWeight, height, lineHeight, text, width, wrap]);

  const transform = parseSvgTransformToCss(String(attributes.transform ?? ""), scale);
  return (
    <div
      data-canvas-text-box={element.id}
      data-source-ref={element.source_ref || undefined}
      style={{
        position: "absolute",
        left: (readNumber(attributes.x) ?? 0) * scale,
        top: (readNumber(attributes.y) ?? 0) * scale,
        width,
        height,
        display: "flex",
        alignItems: vAlign === "center" ? "center" : vAlign === "bottom" ? "flex-end" : "flex-start",
        justifyContent: hAlign === "center" ? "center" : hAlign === "right" ? "flex-end" : "flex-start",
        pointerEvents: "none",
        transform: `${transform ? transform + " " : ""}scale(${scale})`,
        transformOrigin: "top left",
      }}
    >
      <span
        ref={textRef}
        style={{
          flexShrink: 0,
          width: "max-content",
          maxWidth: wrap ? width : undefined,
          color: String(attributes.fill ?? "#1e293b"),
          fontSize,
          fontWeight: canvasTextWeight(fontWeight),
          fontFamily,
          fontVariantNumeric: "tabular-nums",
          letterSpacing: "-0.02em",
          WebkitFontSmoothing: "antialiased",
          lineHeight,
          textAlign: hAlign,
          whiteSpace: wrap ? "break-spaces" : "pre",
          overflowWrap: wrap ? "anywhere" : undefined,
          transform: fit < 1 ? `scale(${fit})` : undefined,
          transformOrigin: `${hAlign} ${vAlign}`,
        }}
      >
        <InlineMathText text={text} />
      </span>
    </div>
  );
}

export interface RendererCanvasProps {
  renderer: RendererData;
  fieldValues: string[] | null;
  inputsEnabled: boolean;
  fields?: AssignmentField[];
  locale?: StudentLocale;
  onFieldsChanged?: (values: string[], selected?: boolean) => void;
  canvasChoices?: CanvasChoiceSpec[];
  selectedChoices?: Set<string>;
  onChoiceTap?: (choiceValue: string) => void;
  assetBaseUrl?: string;
  maxCanvasHeight?: number;
  fitMode?: "square" | "natural";
  onCanvasWidthChange?: (width: number) => void;
  onRenderedFontSizeChange?: (fontSize: number | null, containerWidth?: number) => void;
  onWidgetStateChange?: (elementId: string, state: WidgetInteractionState) => void;
  onWidgetEvaluationChange?: (
    results: Record<string, WidgetEvaluationResult>,
    summary: WidgetEvaluationResult,
  ) => void;
}

export const RendererCanvas: React.FC<RendererCanvasProps> = ({
  renderer,
  fieldValues,
  inputsEnabled,
  fields = [],
  locale = "ko",
  onFieldsChanged,
  canvasChoices = [],
  selectedChoices = new Set(),
  onChoiceTap,
  assetBaseUrl,
  maxCanvasHeight,
  fitMode = "square",
  onCanvasWidthChange,
  onRenderedFontSizeChange,
  onWidgetStateChange,
  onWidgetEvaluationChange,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const widgetEvaluationsRef = useRef<Record<string, WidgetEvaluationResult>>({});
  const [containerWidth, setContainerWidth] = useState<number>(640);
  const [viewportHeight, setViewportHeight] = useState<number>(() =>
    typeof window !== "undefined" ? window.innerHeight : 900,
  );
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const operatorRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    let lastWidth = 0;
    let prevWidth = 0;
    let lastChangeAt = 0;
    const update = () => {
      const w = Math.floor(el.clientWidth);
      if (w > 0 && w !== lastWidth) {
        const now = Date.now();
        // Break scrollbar-induced width oscillation (e.g. 350 <-> 335px):
        // if width bounces back to the previous value within 250ms, stay at the narrower width.
        if (w === prevWidth && now - lastChangeAt < 250 && w > lastWidth) {
          return;
        }
        prevWidth = lastWidth;
        lastWidth = w;
        lastChangeAt = now;
        setContainerWidth(w);
      }
      if (typeof window !== "undefined") setViewportHeight(window.innerHeight);
    };
    update();
    window.addEventListener("resize", update);
    if (typeof ResizeObserver !== "undefined") {
      const ro = new ResizeObserver(update);
      ro.observe(el);
      return () => {
        ro.disconnect();
        window.removeEventListener("resize", update);
      };
    }
    return () => window.removeEventListener("resize", update);
  }, []);

  const suppressInputs = fieldValues === null;
  const slots = useMemo(
    () => extractInputSlots(renderer, { suppressInputs }),
    [renderer, suppressInputs],
  );
  const hasOperatorSlots = useMemo(() => slots.some((s) => s.operatorOnly), [slots]);
  const u406SlotIds = new Set(slots.filter((slot) => !slot.operatorOnly).map((slot) => slot.id).filter(Boolean));

  const effectiveMaxHeight = useMemo(() => {
    if (typeof maxCanvasHeight === "number" && Number.isFinite(maxCanvasHeight)) {
      return Math.max(120, maxCanvasHeight);
    }
    if (typeof window !== "undefined" && viewportHeight <= 520 && window.innerWidth > viewportHeight) {
      return Math.max(150, viewportHeight - 175);
    }
    if (containerWidth <= 440) {
      return Math.min(hasOperatorSlots ? 320 : 350, Math.max(220, Math.round(viewportHeight * 0.42)));
    }
    if (containerWidth <= 560) {
      return Math.min(hasOperatorSlots ? 420 : 460, Math.max(280, Math.round(viewportHeight * 0.56)));
    }
    return Math.min(hasOperatorSlots ? 480 : 540, Math.max(320, Math.round(viewportHeight * 0.62)));
  }, [containerWidth, hasOperatorSlots, maxCanvasHeight, viewportHeight]);

  const hasInteractiveWidgets = useMemo(
    () =>
      Array.isArray(renderer.elements) &&
      renderer.elements.some((el) => el && typeof el === "object" && el.type === "interactive_widget"),
    [renderer.elements],
  );
  const resolvedFitMode = fitMode === "natural" && !hasInteractiveWidgets ? "natural" : "square";

  const squareSide = useMemo(
    () => Math.max(120, Math.min(containerWidth, effectiveMaxHeight)),
    [containerWidth, effectiveMaxHeight],
  );

  const metrics = useMemo(
    () =>
      resolvedFitMode === "natural"
        ? computeCanvasMetrics(renderer, Math.max(120, containerWidth), effectiveMaxHeight)
        : computeCanvasMetrics(renderer, squareSide, squareSide),
    [containerWidth, effectiveMaxHeight, renderer, resolvedFitMode, squareSide],
  );

  useEffect(() => {
    if (onCanvasWidthChange && Number.isFinite(metrics.canvasWidth) && metrics.canvasWidth > 0) {
      onCanvasWidthChange(Math.round(metrics.canvasWidth));
    }
  }, [metrics.canvasWidth, onCanvasWidthChange]);

  useEffect(() => {
    if (onRenderedFontSizeChange) {
      onRenderedFontSizeChange(
        metrics.renderedFontSize && Number.isFinite(metrics.renderedFontSize)
          ? metrics.renderedFontSize
          : null,
        containerWidth,
      );
    }
  }, [metrics.renderedFontSize, containerWidth, onRenderedFontSizeChange]);

  const bindings = renderer.field_bindings;
  const externalSlotTexts = useMemo(() => {
    if (!fieldValues) return [];
    return splitFieldValuesToSlots(slots, bindings, fieldValues);
  }, [slots, bindings, fieldValues]);

  const [slotTexts, setSlotTexts] = useState<string[]>(externalSlotTexts);
  const lastEmitted = useRef<string[] | null>(null);

  useEffect(() => {
    if (lastEmitted.current && fieldValues?.every((value, index) => value === lastEmitted.current?.[index])) {
      return;
    }
    lastEmitted.current = null;
    setSlotTexts(externalSlotTexts);
  }, [externalSlotTexts, fieldValues]);

  useEffect(() => {
    setActiveIndex(null);
  }, [renderer]);

  const emitSlotTexts = (nextTexts: string[], selected = false) => {
    setSlotTexts(nextTexts);
    if (fieldValues !== null && onFieldsChanged) {
      const nextFields = collectFieldValuesFromSlots(slots, bindings, nextTexts, fieldValues.length);
      lastEmitted.current = nextFields;
      onFieldsChanged(nextFields, selected);
    }
  };

  const handleSlotInput = (index: number, rawNext: string, advance = true) => {
    const slot = slots[index];
    if (!slot || !inputsEnabled) return;

    let filtered = rawNext;
    if (slot.digitsOnly) {
      filtered = filtered.replace(/[^0-9]/g, "");
    }
    if (isSingleDigitSlot(slot) && filtered) setActiveIndex(null);

    const nextTexts = [...slotTexts];
    while (nextTexts.length < slots.length) nextTexts.push("");

    if (slot.digitsOnly && slot.maxLength === 1 && slot.autoAdvance && filtered.length > 1) {
      // Distribute multi-character / pasted digits across consecutive single-digit carry/answer slots.
      nextTexts[index] = filtered[0];
      let last = index;
      for (let offset = 1; offset < filtered.length; offset++) {
        const target = index + offset;
        if (target >= slots.length || !slots[target].digitsOnly || slots[target].maxLength !== 1) {
          break;
        }
        nextTexts[target] = filtered[offset];
        last = target;
      }
      emitSlotTexts(nextTexts);
      const nextFocus = Math.min(last + 1, slots.length - 1);
      inputRefs.current[nextFocus]?.focus();
      return;
    }

    const clamped = filtered.slice(0, slot.maxLength);
    nextTexts[index] = clamped;
    emitSlotTexts(nextTexts);

    if (advance && slot.autoAdvance && clamped.length >= slot.maxLength && index + 1 < slots.length) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handleSlotKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    const slot = slots[index];
    if (!slot) return;
    if (e.key === "Escape") setActiveIndex(null);
    if (isSingleDigitSlot(slot) && !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
      const direction = e.key === "ArrowLeft" || (e.key === "Backspace" && !slotTexts[index]) ? -1
        : e.key === "ArrowRight" ? 1 : 0;
      const adjacentIndex = index + direction;
      const adjacentInput = inputRefs.current[adjacentIndex];
      if (direction && adjacentInput && isSingleDigitSlot(slots[adjacentIndex])) {
        e.preventDefault();
        if (e.key === "Backspace") handleSlotInput(adjacentIndex, "", false);
        adjacentInput.focus();
        return;
      }
    }
    if (e.key === "Backspace" && !slotTexts[index] && index > 0 && slot.maxLength === 1) {
      inputRefs.current[index - 1]?.focus();
    }
  };

  const visibleElements = useMemo(() => {
    const visible = rendererVisibleElements(renderer.elements);
    return [...visible].sort((a, b) => elementRenderPriority(a) - elementRenderPriority(b));
  }, [renderer.elements]);

  // Text boxes can shrink after the browser measures the actual font.
  const [rowFits, setRowFits] = useState(() => new Map<RendererElement, number>());
  const recordRowFit = useCallback((element: RendererElement, fit: number) => {
    setRowFits(previous => {
      if ((previous.get(element) ?? 1) === fit) return previous;
      const next = new Map([...previous].filter(([key]) => visibleElements.includes(key)));
      next.set(element, fit);
      return next;
    });
  }, [visibleElements]);

  const slotTypography = useMemo(() => {
    const labels = visibleElements.flatMap((element) => {
      if ((element.type !== "text" && element.type !== "text_box") ||
        element.interaction?.type === "input" || !element.text?.trim()) return [];
      const attributes = element.attributes ?? {};
      const x = readNumber(attributes.x);
      const y = readNumber(attributes.y);
      const size = readNumber(attributes["font-size"]) ?? 18;
      if (x === null || y === null || size <= 0) return [];
      const box = element.type === "text_box" ? elementVisualBounds(element) : null;
      return [{
        x: box ? (box[0] + box[2]) / 2 : x,
        y: box ? (box[1] + box[3]) / 2 : y,
        size,
        numeric: /^[+−-]?\d[\d ,.]*$/.test(element.text.trim()),
        element,
        family: sanitizeFontFamily(attributes["font-family"]),
        weight: readNumber(canvasTextWeight(attributes["font-weight"])),
        equationNumber: /^=?\s*[+−-]?\d[\d ,.]*$/.test(element.text.trim()),
      }];
    });
    return slots.map((slot) => {
      if (slot.operatorOnly || !slot.digitsOnly && !["integer", "decimal", "fraction"].includes(String(slot.inputStyle._value_type))) return undefined;
      const midX = slot.rect.left + slot.rect.width / 2;
      const midY = slot.rect.top + slot.rect.height / 2;
      let best = Infinity;
      let size: number | undefined;
      let row: (typeof labels)[number] | undefined;
      let rowDistance = Infinity;
      const multiDigit = slot.maxLength > 1 && !slot.transform && slot.inputStyle.font_size_mode !== "fixed" &&
        ["", "integer", "number", "digits"].includes(String(slot.inputStyle._value_type ?? ""));
      for (const label of labels) {
        const distance = Math.hypot(label.x - midX, (label.y - midY) * 1.5) * (label.numeric ? 1 : 2);
        // A nearby operator can be smaller than the printed number in the same equation.
        const dx = Math.abs(label.x - midX);
        if (multiDigit && label.equationNumber && Math.abs(label.y - midY) <= label.size * 0.6 &&
            dx <= label.size * 8 && dx < rowDistance) {
          rowDistance = dx;
          row = label;
        }
        if (distance >= best) continue;
        best = distance;
        size = label.size;
      }
      return { size: row ? row.size * (rowFits.get(row.element) ?? 1) : size, row };
    });
  }, [visibleElements, slots, rowFits]);

  const displaySlotRects = useMemo(() => {
    const artwork = visibleElements.flatMap((element) => {
      if (!["text", "text_box", "line"].includes(element.type ?? "") || element.interaction?.type === "input") return [];
      const bounds = elementVisualBounds(element);
      return bounds ? [bounds] : [];
    });
    return slots.map((slot, index) => {
      const rect = slot.rect;
      const typography = slotTypography[index];
      const nearbySize = typography?.size;
      if (!nearbySize || (!isSingleDigitSlot(slot) && !typography.row) || slot.transform || slot.inputStyle.font_size_mode === "fixed") return rect;

      const fontSize = Math.min(nearbySize, readNumber(slot.inputStyle.max_font_size) ?? nearbySize);
      const target = Math.ceil(fontSize * (typography.row ? 1.4 : 1.16));
      const offset = typography.row ? typography.row.y - (rect.top + rect.height / 2) : 0;
      const shift = Math.abs(offset) <= fontSize * 0.12 ? offset : 0;
      const right = rect.left + rect.width;
      const bottom = rect.top + rect.height;
      let growX = typography.row ? 0 : Math.max(0, Math.min((target - rect.width) / 2, rect.left - metrics.originX,
        metrics.originX + metrics.logicalWidth - right));
      let growY = Math.max(0, Math.min((target - rect.height) / 2 + Math.abs(shift), rect.top - metrics.originY,
        metrics.originY + metrics.logicalHeight - bottom));

      // Adjacent blanks each get half the available gap. Printed content stays in place.
      const reserve = (left: number, top: number, nextRight: number, nextBottom: number, share: number) => {
        const gapX = Math.max(left - right, rect.left - nextRight);
        const gapY = Math.max(top - bottom, rect.top - nextBottom);
        if (gapX >= 0 && gapY < growY * share) {
          growX = Math.max(0, Math.min(growX, (gapX - 2) / share));
        }
        if (gapY >= 0 && gapX < growX * share) {
          growY = Math.max(0, Math.min(growY, (gapY - 2) / share));
        }
      };
      for (const other of slots) {
        if (other === slot) continue;
        const box = other.rect;
        reserve(box.left, box.top, box.left + box.width, box.top + box.height, 2);
      }
      for (const bounds of artwork) reserve(...bounds, 1);
      const align = growY >= Math.abs(shift) ? shift : 0;
      growY -= Math.abs(align);
      return {
        left: rect.left - growX,
        top: rect.top - growY + align,
        width: rect.width + 2 * growX,
        height: rect.height + 2 * growY,
      };
    });
  }, [metrics, slotTypography, slots, visibleElements]);

  const textBoxElements = useMemo(
    () =>
      visibleElements.filter(
        (el) => el.type === "text_box" && !looksLikeInputTextBox(el),
      ),
    [visibleElements],
  );

  const widgetElements = useMemo(
    () => visibleElements.filter((el) => el.type === "interactive_widget"),
    [visibleElements],
  );

  const { canvasChoiceOverlays, choiceContainerRectIds } = useMemo(() => {
    const empty = {
      canvasChoiceOverlays: [] as Array<{
        left: number;
        top: number;
        width: number;
        height: number;
        choiceValue: string;
        label: string;
        selected: boolean;
        hasContainerRect: boolean;
        borderRadius?: number;
      }>,
      choiceContainerRectIds: new Set<string>(),
    };
    if (canvasChoices.length === 0) return empty;
    const byId = new Map<string, RendererElement>();
    for (const el of renderer.elements ?? []) {
      if (el?.id) byId.set(String(el.id), el);
    }

    const candidateRects = visibleElements
      .filter((el) => {
        if (el.type !== "rect" || !el.id || u406SlotIds.has(el.id)) return false;
        const a = asRecord(el.attributes);
        if (a.transform && String(a.transform).trim()) return false;
        const w = readNumber(a.width) ?? 0;
        const h = readNumber(a.height) ?? 0;
        return w >= 24 && h >= 24;
      })
      .map((el) => ({ el, bounds: elementVisualBounds(el) }))
      .filter((item): item is { el: RendererElement; bounds: [number, number, number, number] } => Boolean(item.bounds));

    const containerRectIds = new Set<string>();
    const rawChoiceBoxes = canvasChoices.map((choice) => {
      const boxes: Array<[number, number, number, number]> = [];
      const directRects: Array<{ el: RendererElement; bounds: [number, number, number, number] }> = [];
      let hasBareText = false;
      for (const id of choice.element_ids ?? []) {
        const el = byId.get(String(id));
        if (!el) continue;
        if (el.type === "text") hasBareText = true;
        const b = elementVisualBounds(el);
        if (!b) continue;
        boxes.push(b);
        if (el.type === "rect" && el.id) {
          const a = asRecord(el.attributes);
          if (!a.transform || !String(a.transform).trim()) {
            directRects.push({ el, bounds: b });
          }
        }
      }
      if (boxes.length === 0) return null;
      const minX = Math.min(...boxes.map((b) => b[0]));
      const minY = Math.min(...boxes.map((b) => b[1]));
      const maxX = Math.max(...boxes.map((b) => b[2]));
      const maxY = Math.max(...boxes.map((b) => b[3]));
      return { choice, minX, minY, maxX, maxY, hasBareText, directRects };
    });

    const entries: Array<{
      choice: CanvasChoiceSpec;
      minX: number;
      minY: number;
      maxX: number;
      maxY: number;
      basePad: number;
      hasContainerRect: boolean;
      rectRx?: number;
    }> = [];

    for (let idx = 0; idx < rawChoiceBoxes.length; idx++) {
      const item = rawChoiceBoxes[idx];
      if (!item) continue;

      let matchedRect = item.directRects.find(
        ({ bounds }) =>
          bounds[0] <= item.minX + 2 &&
          bounds[1] <= item.minY + 2 &&
          bounds[2] >= item.maxX - 2 &&
          bounds[3] >= item.maxY - 2 &&
          bounds[2] - bounds[0] >= 24 &&
          bounds[3] - bounds[1] >= 24,
      );

      if (!matchedRect) {
        matchedRect = candidateRects.find(({ el, bounds }) => {
          if (!el.id || containerRectIds.has(el.id)) return false;
          const enclosesSelf =
            bounds[0] <= item.minX + 2 &&
            bounds[1] <= item.minY + 2 &&
            bounds[2] >= item.maxX - 2 &&
            bounds[3] >= item.maxY - 2;
          if (!enclosesSelf) return false;
          const tightFit =
            item.minX - bounds[0] <= 28 &&
            bounds[2] - item.maxX <= 28 &&
            item.minY - bounds[1] <= 28 &&
            bounds[3] - item.maxY <= 28;
          if (!tightFit) return false;
          const enclosesOther = rawChoiceBoxes.some((other, otherIdx) => {
            if (!other || otherIdx === idx) return false;
            const cx = (other.minX + other.maxX) / 2;
            const cy = (other.minY + other.maxY) / 2;
            return cx >= bounds[0] && cx <= bounds[2] && cy >= bounds[1] && cy <= bounds[3];
          });
          return !enclosesOther;
        });
      }

      if (matchedRect?.el.id) {
        containerRectIds.add(matchedRect.el.id);
        const rx = readNumber(asRecord(matchedRect.el.attributes).rx);
        entries.push({
          choice: item.choice,
          minX: matchedRect.bounds[0],
          minY: matchedRect.bounds[1],
          maxX: matchedRect.bounds[2],
          maxY: matchedRect.bounds[3],
          basePad: 0,
          hasContainerRect: true,
          rectRx: rx ?? undefined,
        });
      } else {
        entries.push({
          choice: item.choice,
          minX: item.minX,
          minY: item.minY,
          maxX: item.maxX,
          maxY: item.maxY,
          basePad: item.hasBareText ? 4 : 2.5,
          hasContainerRect: false,
        });
      }
    }

    const minGap = 4;
    const overlays = entries.map((entry, i) => {
      let padLeft = entry.basePad;
      let padRight = entry.basePad;
      let padTop = entry.basePad;
      let padBottom = entry.basePad;

      for (let j = 0; j < entries.length; j++) {
        if (i === j) continue;
        const other = entries[j];
        const yOverlap = entry.minY < other.maxY && entry.maxY > other.minY;
        if (yOverlap) {
          if (other.minX >= entry.maxX) {
            padRight = Math.min(padRight, Math.max(0, (other.minX - entry.maxX - minGap) / 2));
          } else if (entry.minX >= other.maxX) {
            padLeft = Math.min(padLeft, Math.max(0, (entry.minX - other.maxX - minGap) / 2));
          }
        }
        const xOverlap = entry.minX < other.maxX && entry.maxX > other.minX;
        if (xOverlap) {
          if (other.minY >= entry.maxY) {
            padBottom = Math.min(padBottom, Math.max(0, (other.minY - entry.maxY - minGap) / 2));
          } else if (entry.minY >= other.maxY) {
            padTop = Math.min(padTop, Math.max(0, (entry.minY - other.maxY - minGap) / 2));
          }
        }
      }

      const rawWidth = (entry.maxX - entry.minX + padLeft + padRight) * metrics.scale;
      const rawHeight = (entry.maxY - entry.minY + padTop + padBottom) * metrics.scale;
      const width = entry.hasContainerRect ? rawWidth : Math.max(32, rawWidth);
      const height = entry.hasContainerRect ? rawHeight : Math.max(32, rawHeight);
      const rawLeft = (entry.minX - padLeft) * metrics.scale - (width - rawWidth) / 2;
      const rawTop = (entry.minY - padTop) * metrics.scale - (height - rawHeight) / 2;
      const frameLeft = metrics.originX * metrics.scale;
      const frameTop = metrics.originY * metrics.scale;
      const left = Math.max(frameLeft, Math.min(frameLeft + metrics.canvasWidth - width, rawLeft));
      const top = Math.max(frameTop, Math.min(frameTop + metrics.canvasHeight - height, rawTop));
      const choiceValue = String(entry.choice.value ?? entry.choice.choice_id ?? "");
      const choiceId = String(entry.choice.choice_id ?? "");
      const label = String(entry.choice.label ?? choiceValue);
      const selected =
        selectedChoices.has(choiceValue) || (choiceId !== "" && selectedChoices.has(choiceId));
      const borderRadius = entry.hasContainerRect
        ? entry.rectRx !== undefined && entry.rectRx > 0
          ? Math.round(entry.rectRx * metrics.scale)
          : Math.min(10, Math.round(Math.min(width, height) * 0.14))
        : undefined;

      return { left, top, width, height, choiceValue, label, selected, hasContainerRect: entry.hasContainerRect, borderRadius };
    });

    return { canvasChoiceOverlays: overlays, choiceContainerRectIds: containerRectIds };
  }, [
    canvasChoices,
    renderer.elements,
    visibleElements,
    u406SlotIds,
    metrics.scale,
    metrics.originX,
    metrics.originY,
    metrics.canvasWidth,
    metrics.canvasHeight,
    selectedChoices,
  ]);

  const wrappedChoiceCards = useMemo(() => {
    if (
      canvasChoices.length < 2 ||
      slots.length > 0 ||
      widgetElements.length > 0 ||
      textBoxElements.length > 0 ||
      metrics.scale >= 0.85
    ) {
      return null;
    }

    const elements = Array.isArray(renderer.elements) ? renderer.elements : [];
    const rawCards: Array<{
      choiceValue: string;
      label: string;
      selected: boolean;
      minX: number;
      minY: number;
      maxX: number;
      maxY: number;
      elements: RendererElement[];
    }> = [];

    for (const choice of canvasChoices) {
      const ids = new Set((choice.element_ids ?? []).map(String));
      if (ids.size === 0) return null;
      const boxes: Array<[number, number, number, number]> = [];
      for (const el of elements) {
        const eid = String(el.id ?? "");
        const sref = String(el.source_ref ?? "");
        if (!ids.has(eid) && !ids.has(sref)) continue;
        const b = elementVisualBounds(el);
        if (b) boxes.push(b);
      }
      if (boxes.length === 0) return null;
      const choiceValue = String(choice.value ?? choice.choice_id ?? "");
      const choiceId = String(choice.choice_id ?? "");
      const label = String(choice.label ?? choiceValue);
      const selected =
        selectedChoices.has(choiceValue) || (choiceId !== "" && selectedChoices.has(choiceId));
      rawCards.push({
        choiceValue,
        label,
        selected,
        minX: Math.min(...boxes.map((b) => b[0])),
        minY: Math.min(...boxes.map((b) => b[1])),
        maxX: Math.max(...boxes.map((b) => b[2])),
        maxY: Math.max(...boxes.map((b) => b[3])),
        elements: [],
      });
    }

    // Require non-overlapping choice boxes so each card is an independent visual region.
    for (let i = 0; i < rawCards.length; i += 1) {
      for (let j = i + 1; j < rawCards.length; j += 1) {
        const a = rawCards[i];
        const b = rawCards[j];
        if (a.maxX > b.minX && a.minX < b.maxX && a.maxY > b.minY && a.minY < b.maxY) {
          return null;
        }
      }
    }

    // Partition all visible SVG elements into their containing choice card; abort if any visual sits outside.
    const tol = 6;
    for (const el of visibleElements) {
      const b = elementVisualBounds(el);
      if (!b) continue;
      const cx = (b[0] + b[2]) / 2;
      const cy = (b[1] + b[3]) / 2;
      const owner = rawCards.find(
        (card) => cx >= card.minX - tol && cx <= card.maxX + tol && cy >= card.minY - tol && cy <= card.maxY + tol,
      );
      if (!owner) return null;
      owner.elements.push(el);
    }

    const maxLogicalW = Math.max(...rawCards.map((c) => Math.max(1, c.maxX - c.minX)));
    const availW = Math.max(180, containerWidth);
    const twoColW = Math.floor((availW - 12) / 2);
    const targetScale =
      twoColW >= 120 && maxLogicalW <= 210
        ? Math.min(1, twoColW / maxLogicalW)
        : Math.min(1, (availW - 4) / maxLogicalW);

    return rawCards.map((card) => {
      const viewBoxW = Math.max(1, card.maxX - card.minX);
      const viewBoxH = Math.max(1, card.maxY - card.minY);
      return {
        choiceValue: card.choiceValue,
        label: card.label,
        selected: card.selected,
        viewBoxX: card.minX,
        viewBoxY: card.minY,
        viewBoxW,
        viewBoxH,
        displayWidth: Math.round(viewBoxW * targetScale),
        displayHeight: Math.round(viewBoxH * targetScale),
        elements: card.elements,
      };
    });
  }, [
    canvasChoices,
    slots.length,
    widgetElements.length,
    textBoxElements.length,
    metrics.scale,
    renderer.elements,
    visibleElements,
    selectedChoices,
    containerWidth,
  ]);

  const wrappedFlowBlocks = useMemo(() => {
    const isNarrowViewport = containerWidth > 0 && containerWidth <= 460;
    if (
      wrappedChoiceCards ||
      canvasChoices.length > 0 ||
      slots.length > 0 ||
      widgetElements.length > 0 ||
      (metrics.scale >= 0.72 && !isNarrowViewport)
    ) {
      return null;
    }

    const blockMap = new Map<
      string,
      {
        id: string;
        minX: number;
        minY: number;
        maxX: number;
        maxY: number;
        svgElements: RendererElement[];
        textBoxes: RendererElement[];
      }
    >();

    const register = (el: RendererElement, isTextBox: boolean): boolean => {
      const bounds = elementVisualBounds(el);
      if (!bounds) return true;
      const attrs = asRecord(el.attributes);
      const blockId = typeof attrs["data-flow-block"] === "string" ? attrs["data-flow-block"].trim() : "";
      if (!blockId) return false;

      const existing = blockMap.get(blockId);
      if (existing) {
        existing.minX = Math.min(existing.minX, bounds[0]);
        existing.minY = Math.min(existing.minY, bounds[1]);
        existing.maxX = Math.max(existing.maxX, bounds[2]);
        existing.maxY = Math.max(existing.maxY, bounds[3]);
        if (isTextBox) existing.textBoxes.push(el);
        else existing.svgElements.push(el);
      } else {
        blockMap.set(blockId, {
          id: blockId,
          minX: bounds[0],
          minY: bounds[1],
          maxX: bounds[2],
          maxY: bounds[3],
          svgElements: isTextBox ? [] : [el],
          textBoxes: isTextBox ? [el] : [],
        });
      }
      return true;
    };

    for (const el of visibleElements) {
      if (!register(el, false)) return null;
    }
    for (const tb of textBoxElements) {
      if (!register(tb, true)) return null;
    }

    if (blockMap.size < 2) return null;

    const pad = 6;
    const rawBlocks = Array.from(blockMap.values())
      .map((block) => ({
        ...block,
        minX: block.minX - pad,
        minY: block.minY - pad,
        maxX: block.maxX + pad,
        maxY: block.maxY + pad,
      }))
      .sort((a, b) => {
        const rowDiff = Math.round(a.minY / 40) - Math.round(b.minY / 40);
        return rowDiff !== 0 ? rowDiff : a.minX - b.minX;
      });

    const maxLogicalW = Math.max(...rawBlocks.map((b) => Math.max(1, b.maxX - b.minX)));
    const availW = Math.max(180, containerWidth);
    const gap = 12;
    const twoColW = Math.floor((availW - gap) / 2);
    const canFitTwoCols = twoColW >= 220 && twoColW / maxLogicalW >= 0.72;
    const maxScale = maxLogicalW < 260 ? 1.5 : 1;
    // Use one shared scale across all blocks so relative model sizes stay identical.
    const targetScale = canFitTwoCols
      ? Math.min(1, twoColW / maxLogicalW)
      : Math.min(maxScale, (availW - 4) / maxLogicalW);

    return {
      singleColumn: !canFitTwoCols,
      blocks: rawBlocks.map((block) => {
        const viewBoxW = Math.max(1, block.maxX - block.minX);
        const viewBoxH = Math.max(1, block.maxY - block.minY);
        return {
          id: block.id,
          viewBoxX: block.minX,
          viewBoxY: block.minY,
          viewBoxW,
          viewBoxH,
          scale: targetScale,
          displayWidth: Math.round(viewBoxW * targetScale),
          displayHeight: Math.round(viewBoxH * targetScale),
          svgElements: block.svgElements,
          textBoxes: block.textBoxes,
        };
      }),
    };
  }, [
    wrappedChoiceCards,
    canvasChoices.length,
    slots.length,
    widgetElements.length,
    metrics.scale,
    visibleElements,
    textBoxElements,
    containerWidth,
  ]);

  const parseHatchColor = (raw: unknown): string | null => {
    if (typeof raw !== "string") return null;
    const trimmed = raw.trim();
    if (!trimmed.toLowerCase().startsWith("hatch:")) return null;
    return trimmed.slice(6).trim() || "#1E293B";
  };

  const hatchPatternId = (color: string) =>
    `onswim-hatch-${color.replace(/[^0-9a-zA-Z]/g, "").toLowerCase() || "ink"}`;

  const resolveSvgFill = (raw: unknown): string => {
    const hatchColor = parseHatchColor(raw);
    if (hatchColor) return `url(#${hatchPatternId(hatchColor)})`;
    return String(raw ?? "none");
  };

  const renderHatchDefs = (elements: RendererElement[]) => {
    const map = new Map<string, string>();
    for (const el of elements) {
      const attrs = asRecord(el.attributes);
      const color = parseHatchColor(attrs.fill);
      if (color) map.set(hatchPatternId(color), color);
    }
    if (map.size === 0) return null;
    return (
      <defs>
        {Array.from(map.entries()).map(([id, color]) => (
          <pattern
            key={id}
            id={id}
            width={8}
            height={8}
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <line x1={0} y1={0} x2={0} y2={8} stroke={color} strokeWidth={1.6} strokeOpacity={0.65} />
          </pattern>
        ))}
      </defs>
    );
  };

  const renderSvgElement = (el: RendererElement, idx: number) => {
    const a = asRecord(el.attributes);
    const key = `${el.id ?? el.type ?? "el"}-${idx}`;
    const transform = typeof a.transform === "string" ? a.transform : undefined;
    const rawOpacity = readNumber(a.opacity);
    const opacity = rawOpacity !== null && rawOpacity >= 0 && rawOpacity < 1 ? rawOpacity : undefined;
    const metaAttrs = {
      "data-element-id": el.id || undefined,
      "data-source-ref": el.source_ref || undefined,
    };

    if (el.type === "image") {
      const rawHref = String(
        a.href ?? a["xlink:href"] ?? a.src ?? a.url ?? a.path ?? el.href ?? el.src ?? "",
      ).trim();
      const href = resolveImageHref(rawHref, assetBaseUrl);
      const x = readNumber(a.x) ?? 0;
      const y = readNumber(a.y) ?? 0;
      const w = readNumber(a.width) ?? 0;
      const h = readNumber(a.height) ?? 0;
      if (!href || w <= 0 || h <= 0) return null;
      return (
        <image
          key={key}
          {...metaAttrs}
          href={href}
          x={x}
          y={y}
          width={w}
          height={h}
          preserveAspectRatio={href.includes("svg") ? "xMidYMid meet" : "none"}
          opacity={opacity}
          transform={transform}
        />
      );
    }

    if (el.type === "rect") {
      if (el.id && u406SlotIds.has(el.id)) return null;
      if (el.id && choiceContainerRectIds.has(el.id)) {
        const fillStr = String(a.fill ?? "none").trim().toLowerCase();
        if (!fillStr || fillStr === "none" || fillStr === "transparent" || fillStr === "#fff" || fillStr === "#ffffff" || fillStr === "white") {
          return null;
        }
        const rw = readNumber(a.width) ?? 0;
        const rh = readNumber(a.height) ?? 0;
        const radius = readNumber(a.rx) ?? Math.min(10, Math.round(Math.min(rw, rh) * 0.14));
        return (
          <rect
            key={key}
            {...metaAttrs}
            x={readNumber(a.x) ?? 0}
            y={readNumber(a.y) ?? 0}
            width={rw}
            height={rh}
            rx={radius}
            ry={radius}
            fill={resolveSvgFill(a.fill)}
            stroke="none"
            opacity={opacity}
            transform={transform}
          />
        );
      }
      return (
        <rect
          key={key}
          {...metaAttrs}
          x={readNumber(a.x) ?? 0}
          y={readNumber(a.y) ?? 0}
          width={readNumber(a.width) ?? 0}
          height={readNumber(a.height) ?? 0}
          rx={readNumber(a.rx) ?? undefined}
          ry={readNumber(a.ry) ?? undefined}
          fill={resolveSvgFill(a.fill)}
          stroke={String(a.stroke ?? "none")}
          strokeWidth={readNumber(a["stroke-width"]) ?? 1}
          strokeLinejoin="round"
          strokeDasharray={a["stroke-dasharray"] ? String(a["stroke-dasharray"]) : undefined}
          opacity={opacity}
          transform={transform}
        />
      );
    }

    if (el.type === "circle") {
      return (
        <circle
          key={key}
          {...metaAttrs}
          cx={readNumber(a.cx) ?? 0}
          cy={readNumber(a.cy) ?? 0}
          r={readNumber(a.r) ?? 0}
          fill={resolveSvgFill(a.fill)}
          stroke={String(a.stroke ?? "none")}
          strokeWidth={readNumber(a["stroke-width"]) ?? 1}
          strokeDasharray={a["stroke-dasharray"] ? String(a["stroke-dasharray"]) : undefined}
          opacity={opacity}
          transform={transform}
        />
      );
    }

    if (el.type === "line") {
      const stroke = String(a.stroke ?? ONS_MATH_TOKENS.light.ink);
      if (stroke.toLowerCase() === "none") return null;
      return (
        <line
          key={key}
          {...metaAttrs}
          x1={readNumber(a.x1) ?? 0}
          y1={readNumber(a.y1) ?? 0}
          x2={readNumber(a.x2) ?? 0}
          y2={readNumber(a.y2) ?? 0}
          stroke={stroke}
          strokeWidth={readNumber(a["stroke-width"]) ?? 1}
          strokeLinecap="round"
          strokeDasharray={a["stroke-dasharray"] ? String(a["stroke-dasharray"]) : undefined}
          opacity={opacity}
          transform={transform}
        />
      );
    }

    if (el.type === "polygon") {
      const pts = normalizePoints(a.points ?? el.points);
      if (!pts) return null;
      return (
        <polygon
          key={key}
          {...metaAttrs}
          points={pts}
          fill={resolveSvgFill(a.fill)}
          stroke={String(a.stroke ?? "none")}
          strokeWidth={readNumber(a["stroke-width"]) ?? 1}
          strokeLinejoin="round"
          strokeDasharray={a["stroke-dasharray"] ? String(a["stroke-dasharray"]) : undefined}
          opacity={opacity}
          transform={transform}
        />
      );
    }

    if (el.type === "path") {
      const d = String(a.d ?? el.d ?? "");
      if (!d) return null;
      return (
        <path
          key={key}
          {...metaAttrs}
          d={d}
          fill={resolveSvgFill(a.fill)}
          stroke={String(a.stroke ?? "none")}
          strokeWidth={readNumber(a["stroke-width"]) ?? 1}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray={a["stroke-dasharray"] ? String(a["stroke-dasharray"]) : undefined}
          opacity={opacity}
          transform={transform}
        />
      );
    }

    if (el.type === "text") {
      const text = normalizeTextContent(el.text);
      if (!text) return null;
      const x = readNumber(a.x) ?? 0;
      const y = readNumber(a.y) ?? 0;
      const fontSize = readNumber(a["font-size"]) ?? 18;
      const fill = String(a.fill ?? ONS_MATH_TOKENS.light.ink);
      const anchor = String(a["text-anchor"] ?? "start");
      const fontWeight = a["font-weight"] ? String(a["font-weight"]) : undefined;
      const lines = text.split("\n");
      return (
        <text
          key={key}
          {...metaAttrs}
          x={x}
          y={y}
          fill={fill}
          fontSize={fontSize}
          fontWeight={fontWeight}
          fontFamily={sanitizeFontFamily(a["font-family"])}
          style={{ fontVariantNumeric: "tabular-nums" }}
          textAnchor={anchor === "middle" || anchor === "end" ? anchor : "start"}
          opacity={opacity}
          transform={transform}
        >
          {lines.length === 1
            ? text
            : lines.map((line, li) => (
                <tspan key={li} x={x} dy={li === 0 ? 0 : fontSize * 1.25}>
                  {line}
                </tspan>
              ))}
        </text>
      );
    }

    return null;
  };

  const fieldForSlot = (slot: InputSlot) => fields[bindings?.[slot.id] ?? -1];
  const kindForSlot = (slot: InputSlot): string => {
    const field = fieldForSlot(slot);
    const kind = String(slot.inputStyle._value_type ?? "");
    if (slot.operatorOnly) {
      return kind === "comparison_operator" || field?.type === "comparison_operator"
        ? "comparison_operator" : "operator";
    }
    if (slot.digitsOnly || field?.maxLength != null) return "digit";
    if (field && field.type !== "text") return field.type;
    return ["integer", "decimal", "number", "fraction", "expression"].includes(kind) ? kind : "text";
  };
  const activeSlot = activeIndex === null ? undefined : slots[activeIndex];
  const closeKeypad = () => {
    setActiveIndex(null);
    if (activeIndex !== null && activeSlot?.operatorOnly) operatorRefs.current[activeIndex]?.focus();
  };

  const responsiveTable = useMemo(() => {
    if (containerWidth <= 0 || containerWidth > 600) return null;
    if (wrappedChoiceCards || wrappedFlowBlocks) return null;
    return extractResponsiveTable(visibleElements, slots, canvasChoices, selectedChoices);
  }, [containerWidth, wrappedChoiceCards, wrappedFlowBlocks, visibleElements, slots, canvasChoices, selectedChoices]);

  const canvas = (
    <div ref={containerRef} className="modu-keypad-subject">
      {responsiveTable ? (
        <ResponsiveTableCard
          model={responsiveTable}
          inputsEnabled={inputsEnabled}
          onChoiceTap={onChoiceTap}
        />
      ) : wrappedChoiceCards ? (
        <div className="modu-student-canvas-frame modu-canvas-choice-grid" style={{ background: metrics.background }}>
          {wrappedChoiceCards.map((card, idx) => (
            <button
              key={`wrapped-choice-${card.choiceValue}-${idx}`}
              type="button"
              className="modu-canvas-choice is-wrapped-card"
              data-testid={`canvas-choice-${card.choiceValue}`}
              aria-pressed={card.selected}
              aria-label={card.label}
              disabled={!inputsEnabled}
              onClick={() => inputsEnabled && onChoiceTap?.(card.choiceValue)}
              style={{
                width: card.displayWidth,
                height: card.displayHeight,
              }}
            >
              <svg
                width={card.displayWidth}
                height={card.displayHeight}
                viewBox={`${card.viewBoxX} ${card.viewBoxY} ${card.viewBoxW} ${card.viewBoxH}`}
                style={{ display: "block", width: "100%", height: "100%", pointerEvents: "none" }}
              >
                {renderHatchDefs(card.elements)}
                {card.elements.map((el, elIdx) => renderSvgElement(el, elIdx))}
              </svg>
              {card.selected && (
                <span className="modu-canvas-choice-badge" aria-hidden="true">
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                    <path
                      d="M3.5 8.2L6.6 11.3L12.7 4.9"
                      stroke="currentColor"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </span>
              )}
            </button>
          ))}
        </div>
      ) : wrappedFlowBlocks ? (
        <div
          className={`modu-student-canvas-frame modu-canvas-flow-grid${wrappedFlowBlocks.singleColumn ? " is-single-col" : ""}`}
          data-testid="canvas-flow-grid"
          style={{ background: metrics.background }}
        >
          {wrappedFlowBlocks.blocks.map((block) => (
            <div
              key={block.id}
              className="modu-canvas-flow-block"
              data-flow-block={block.id}
              style={{
                width: block.displayWidth,
                height: block.displayHeight,
              }}
            >
              <svg
                width={block.displayWidth}
                height={block.displayHeight}
                viewBox={`${block.viewBoxX} ${block.viewBoxY} ${block.viewBoxW} ${block.viewBoxH}`}
                style={{ display: "block", width: "100%", height: "100%", pointerEvents: "none" }}
              >
                {renderHatchDefs(block.svgElements)}
                {block.svgElements.map((el, elIdx) => renderSvgElement(el, elIdx))}
              </svg>
              {block.textBoxes.length > 0 && (
                <div
                  style={{
                    position: "absolute",
                    left: -block.viewBoxX * block.scale,
                    top: -block.viewBoxY * block.scale,
                    pointerEvents: "none",
                  }}
                >
                  {block.textBoxes.map((tb, tbIdx) => (
                    <CanvasTextBox key={tb.id ?? tbIdx} element={tb} scale={block.scale} />
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      ) : (
      <>
      <div className={`modu-student-canvas-scroll${metrics.overflowX ? " is-scrollable" : ""}`}>
      <div
        className={`modu-student-canvas-square${metrics.overflowX ? " is-overflow-x" : ""}${resolvedFitMode === "natural" ? " is-natural-fit" : ""}`}
        data-fit-mode={resolvedFitMode}
        style={{
          width: metrics.overflowX
            ? "100%"
            : resolvedFitMode === "natural"
              ? Math.max(120, Math.min(containerWidth, Math.ceil(metrics.canvasWidth)))
              : squareSide,
          height: resolvedFitMode === "natural" ? metrics.canvasHeight : Math.max(squareSide, metrics.canvasHeight),
          background: metrics.background,
        }}
      >
      <div
        className="modu-student-canvas-frame"
        style={{
          width: metrics.canvasWidth,
          height: metrics.canvasHeight,
          margin: metrics.overflowX ? "0" : "0 auto",
          position: "relative",
          overflow: "hidden",
          background: metrics.background,
          flexShrink: 0,
        }}
      >
        <div
          style={{
            position: "absolute",
            left: -metrics.originX * metrics.scale,
            top: -metrics.originY * metrics.scale,
            width: metrics.originalWidth * metrics.scale,
            height: metrics.originalHeight * metrics.scale,
          }}
        >
          {/* SVG Vector + Image + Text layer */}
          <svg
            width={metrics.originalWidth * metrics.scale}
            height={metrics.originalHeight * metrics.scale}
            viewBox={`0 0 ${metrics.originalWidth} ${metrics.originalHeight}`}
            style={{ display: "block", position: "absolute", inset: 0, overflow: "visible", pointerEvents: "none" }}
          >
            {renderHatchDefs(visibleElements)}
            {visibleElements.map((el, idx) => renderSvgElement(el, idx))}
          </svg>

          {textBoxElements.map((element, index) => (
            <CanvasTextBox key={element.id ?? index} element={element} scale={metrics.scale}
              onFit={slotTypography.some(t => t?.row?.element === element) ? recordRowFit : undefined} />
          ))}

          {/* Interactive Manipulative Widgets (2D/3D) */}
          {widgetElements.map((element, index) => {
            const widgetId = element.id ?? `widget-${index}`;
            const rawWidget = (element.widget ?? asRecord(element.attributes).widget) as
              | import("./widgets/types").InteractiveWidgetSpec
              | undefined;
            const handleWidgetState =
              onWidgetStateChange || onWidgetEvaluationChange
                ? (elementId: string, state: WidgetInteractionState) => {
                    onWidgetStateChange?.(elementId, state);
                    if (onWidgetEvaluationChange && rawWidget?.mode === "graded") {
                      widgetEvaluationsRef.current = {
                        ...widgetEvaluationsRef.current,
                        [elementId]: evaluateInteractiveWidget(rawWidget, state),
                      };
                      const snapshot = { ...widgetEvaluationsRef.current };
                      onWidgetEvaluationChange(snapshot, summarizeWidgetEvaluations(snapshot));
                    }
                  }
                : undefined;
            return (
              <InteractiveWidgetHost
                key={widgetId}
                element={element}
                scale={metrics.scale}
                interactive={inputsEnabled}
                onStateChange={handleWidgetState}
              />
            );
          })}

          {/* Interactive Canvas Input Slots */}
          {slots.map((slot, index) => {
            const val = slotTexts[index] ?? "";
            const label = translateStudent(locale, "answer", { number: index + 1 });
            const shownValue = fieldForSlot(slot)?.choices.find((choice) => choice.value === val)?.label ?? val;
            const rect = displaySlotRects[index];
            const typography = slotTypography[index];
            const fontSize = computeSlotFontSize({ ...slot, rect }, metrics.scale, [...shownValue].length, typography?.size, Boolean(typography?.row));
            const isDigit = isSingleDigitSlot(slot);
            const inset = slot.operatorOnly ? boundedInputPadding(slot) * metrics.scale : 0;
            const left = rect.left * metrics.scale + inset;
            const top = rect.top * metrics.scale + inset;
            const width = Math.max(8, rect.width * metrics.scale - inset * 2);
            const height = Math.max(8, rect.height * metrics.scale - inset * 2);
            const cssTransform = parseSvgTransformToCss(slot.transform, metrics.scale);

            if (slot.operatorOnly) {
              const selected = activeIndex === index && inputsEnabled;
              return (
                <button
                  key={`op-slot-${slot.id || index}`}
                  type="button"
                  ref={(element) => { operatorRefs.current[index] = element; }}
                  className="modu-canvas-symbol"
                  data-testid={`operator-slot-${index}`}
                  data-slot-id={slot.id}
                  disabled={!inputsEnabled}
                  aria-label={shownValue ? `${label} ${shownValue}` : label}
                  aria-expanded={selected}
                  onClick={() => setActiveIndex(selected ? null : index)}
                  style={{
                    position: "absolute",
                    left,
                    top,
                    width,
                    height,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize,
                    fontWeight: 800,
                    color: "var(--mm-color-text-primary)",
                    fontFamily: FONT_STACK,
                    padding: 0,
                    cursor: inputsEnabled ? "pointer" : "default",
                    transform: cssTransform,
                    transformOrigin: "top left",
                  }}
                >
                  {shownValue || slot.placeholder || ""}
                </button>
              );
            }

            const hAlign = kindForSlot(slot) === "text" ? String(slot.inputStyle.horizontal_align ?? "center") : "center";
            const fontWeight = typography?.row?.weight ?? readNumber(slot.inputStyle.font_weight) ?? 700;
            const position: React.CSSProperties = {
              position: "absolute",
              left,
              top,
              width,
              height,
              fontSize,
              lineHeight: 1,
              fontFamily: typography?.row?.family ?? FONT_STACK,
              letterSpacing: typography?.row ? "-0.02em" : undefined,
              transform: cssTransform,
              transformOrigin: "top left",
            };

            const kind = kindForSlot(slot);
            const key = `input-slot-${slot.id || index}`;
            const selectDigit = (element: HTMLInputElement) => {
              if (slot.maxLength === 1 && element.value) element.select();
            };
            const inputProps = {
              ref: (el: HTMLInputElement | null) => { inputRefs.current[index] = el; },
              type: "text",
              inputMode: kind === "text" ? ("text" as const) : ("none" as const),
              autoComplete: "off",
              spellCheck: false,
              "data-testid": `renderer-input-slot-${index}`,
              "data-slot-id": slot.id,
              "aria-label": label,
              "data-keypad-open": activeIndex === index && inputsEnabled,
              disabled: !inputsEnabled,
              value: val,
              placeholder: slot.placeholder ?? "",
              onFocus: (e: React.FocusEvent<HTMLInputElement>) => {
                // Focus also moves during typing and paste. Only a direct click opens the keypad.
                setActiveIndex((current) => current === index ? current : null);
                selectDigit(e.currentTarget);
              },
              onClick: (e: React.MouseEvent<HTMLInputElement>) => {
                if (kind !== "text") setActiveIndex(index);
                selectDigit(e.currentTarget);
              },
              onChange: (e: React.ChangeEvent<HTMLInputElement>) => handleSlotInput(index, e.target.value),
              onKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => handleSlotKeyDown(index, e),
            };

            return (
              <CanvasDigitInput
                key={key}
                {...inputProps}
                variant={isCarrySlot(slot) ? "carry" : "answer"}
                multiChar={!isDigit}
                textAlign={hAlign === "left" ? "left" : hAlign === "right" ? "right" : "center"}
                fontWeight={fontWeight}
                position={position}
                onPaste={
                  isDigit
                    ? (e) => {
                        e.preventDefault();
                        const digits = e.clipboardData.getData("text").replace(/[^0-9]/g, "");
                        if (digits) handleSlotInput(index, digits);
                      }
                    : undefined
                }
              />
            );
          })}

          {/* Interactive Canvas Choice Overlays (canvas_select · Lucian #015) */}
          {canvasChoiceOverlays.map((c, idx) => (
            <button
              key={`choice-overlay-${c.choiceValue}-${idx}`}
              type="button"
              className={`modu-canvas-choice${c.hasContainerRect ? " is-rect-card" : ""}`}
              data-testid={`canvas-choice-${c.choiceValue}`}
              aria-pressed={c.selected}
              aria-label={c.label}
              disabled={!inputsEnabled}
              onClick={() => inputsEnabled && onChoiceTap?.(c.choiceValue)}
              style={{
                left: c.left,
                top: c.top,
                width: c.width,
                height: c.height,
                ...(c.borderRadius !== undefined ? { borderRadius: c.borderRadius } : {}),
              }}
            >
              {c.selected && (
                <span className="modu-canvas-choice-badge" aria-hidden="true">
                  <svg width="13" height="13" viewBox="0 0 16 16" fill="none">
                    <path
                      d="M3.5 8.2L6.6 11.3L12.7 4.9"
                      stroke="currentColor"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </span>
              )}
            </button>
          ))}
        </div>
      </div>
      </div>
      </div>
      {metrics.overflowX ? (
        <div className="modu-student-canvas-scroll-hint" aria-hidden="true">
          ← 좌우로 밀어서 전체 보기 →
        </div>
      ) : null}
      </>
      )}

    </div>
  );

  return (
    <div className="modu-student-canvas-root modu-keypad-layout">
      {canvas}
      {inputsEnabled && activeIndex !== null && activeSlot && (
        <MathKeypad
          key={activeSlot.id}
          locale={locale}
          label={translateStudent(locale, "answer", { number: activeIndex + 1 })}
          kind={kindForSlot(activeSlot)}
          value={slotTexts[activeIndex] ?? ""}
          choices={fieldForSlot(activeSlot)?.choices}
          maxLength={Math.min(activeSlot.maxLength, fieldForSlot(activeSlot)?.maxLength ?? Infinity)}
          onClose={closeKeypad}
          onChange={(next) => {
            if (activeSlot.operatorOnly) {
              const nextTexts = [...slotTexts];
              nextTexts[activeIndex] = next;
              emitSlotTexts(nextTexts, true);
              closeKeypad();
            } else {
              const singleDigit = isSingleDigitSlot(activeSlot);
              if (singleDigit && next) inputRefs.current[activeIndex]?.focus({ preventScroll: true });
              const advance = !singleDigit &&
                (next.length > (slotTexts[activeIndex] ?? "").length || activeSlot.maxLength === 1);
              handleSlotInput(activeIndex, next, advance);
            }
          }}
        />
      )}
    </div>
  );
};
