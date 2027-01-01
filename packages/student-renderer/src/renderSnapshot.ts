import { classifyLayoutType, type ReviewLayoutType } from "./problemScreenshot";

export const RENDER_SNAPSHOT_SCHEMA_VERSION = "render_snapshot.v1" as const;
export const MAX_RENDER_SNAPSHOT_BYTES = 65_536;
const MAX_SNAPSHOT_NODES = 200;
const MAX_FIGURE_SVGS = 16;
const MAX_FIGURE_SVG_CHARS = 16_000;
const MAX_OVERLAP_PAIRS = 30;
const MIN_OVERLAP_AREA_PX = 4;

export type RenderSnapshotNodeKind =
  | "prompt_area"
  | "canvas_area"
  | "answer_area"
  | "text_box"
  | "flow_block"
  | "canvas_choice"
  | "figure_svg"
  | "input_control"
  | "choice_control";

export interface RenderSnapshotBBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface RenderSnapshotNode {
  id: string;
  kind: RenderSnapshotNodeKind;
  bbox: RenderSnapshotBBox;
  font_size: number | null;
  clipped: boolean;
  overflow_x: boolean;
  overflow_y: boolean;
  scrollable_x?: boolean;
  text_preview?: string;
  source_ref?: string;
}

export interface RenderSnapshotFigureSvg {
  id: string;
  view_box: string | null;
  bbox: RenderSnapshotBBox;
  svg: string;
}

export interface RenderSnapshotOverlapPair {
  a: string;
  b: string;
  area_px: number;
}

export interface RenderSnapshotMetrics {
  node_count: number;
  figure_svg_count: number;
  overlap_count: number;
  overflow_count: number;
  clipped_count: number;
  overlap_pairs: RenderSnapshotOverlapPair[];
  broken_image_count?: number;
  broken_images?: string[];
}

export interface RenderSnapshotProblemMeta {
  problem_key?: string;
  language?: string;
  version?: string | number | null;
  studio_revision_id?: number | null;
}

export interface ProblemRenderSnapshot {
  schema_version: typeof RENDER_SNAPSHOT_SCHEMA_VERSION;
  captured_at: string;
  problem_meta?: RenderSnapshotProblemMeta;
  viewport: {
    layout_type: ReviewLayoutType;
    container_width: number;
    viewport_width: number;
    viewport_height: number;
    device_pixel_ratio: number;
  };
  root_bounds: {
    width: number;
    height: number;
  };
  nodes: RenderSnapshotNode[];
  figure_svgs: RenderSnapshotFigureSvg[];
  metrics: RenderSnapshotMetrics;
}

export interface CaptureRenderSnapshotOptions {
  problemMeta?: RenderSnapshotProblemMeta;
  viewport?: { width: number; height: number; devicePixelRatio?: number };
  includeFigureSvgs?: boolean;
}

function round1(value: number): number {
  return Number.isFinite(value) ? Math.round(value * 10) / 10 : 0;
}

function isExcludedElement(el: Element): boolean {
  if (el.closest(".modu-student-credits")) return true;
  if (el.closest('[data-screenshot-ignore="true"]')) return true;
  return false;
}

function normalizeTextPreview(raw: string | null | undefined): string | undefined {
  if (!raw) return undefined;
  const compact = raw.replace(/\s+/g, " ").trim();
  if (!compact) return undefined;
  return compact.length > 120 ? `${compact.slice(0, 117)}...` : compact;
}

function parseFontSize(el: Element): number | null {
  try {
    const size = parseFloat(window.getComputedStyle(el).fontSize);
    return Number.isFinite(size) && size > 0 ? round1(size) : null;
  } catch {
    return null;
  }
}

function toRelativeBBox(rect: DOMRect, rootRect: DOMRect): RenderSnapshotBBox {
  return {
    x: round1(rect.left - rootRect.left),
    y: round1(rect.top - rootRect.top),
    w: round1(Math.max(0, rect.width)),
    h: round1(Math.max(0, rect.height)),
  };
}

/**
 * Intersects an element's rect with any overflow:hidden/clip ancestors inside root
 * so cropped SVG canvas wrappers (which offset empty viewBox margins outside the
 * container) report their actual visible box instead of false-positive clipping/overlaps.
 */
function toVisibleRectInRoot(el: Element, root: HTMLElement): DOMRect {
  const raw = el.getBoundingClientRect();
  let left = raw.left;
  let top = raw.top;
  let right = raw.right;
  let bottom = raw.bottom;

  let cur = el.parentElement;
  while (cur && cur !== root && root.contains(cur)) {
    try {
      const style = window.getComputedStyle(cur);
      const ov = style.overflow;
      const clipsX = ov === "hidden" || ov === "clip" || style.overflowX === "hidden" || style.overflowX === "clip";
      const clipsY = ov === "hidden" || ov === "clip" || style.overflowY === "hidden" || style.overflowY === "clip";
      if (clipsX || clipsY) {
        const cr = cur.getBoundingClientRect();
        if (cr.width > 0 && cr.height > 0) {
          if (clipsX) {
            left = Math.max(left, cr.left);
            right = Math.min(right, cr.right);
          }
          if (clipsY) {
            top = Math.max(top, cr.top);
            bottom = Math.min(bottom, cr.bottom);
          }
        }
      }
    } catch {
      // Ignore computedStyle errors in mocked DOM environments
    }
    cur = cur.parentElement;
  }

  const w = Math.max(0, right - left);
  const h = Math.max(0, bottom - top);
  return {
    x: left,
    y: top,
    left,
    top,
    right: left + w,
    bottom: top + h,
    width: w,
    height: h,
    toJSON: () => ({}),
  } as DOMRect;
}

function hasHorizontalScrollAncestor(el: Element, root: HTMLElement): boolean {
  let cur = el.parentElement;
  while (cur && cur !== root && root.contains(cur)) {
    try {
      const style = window.getComputedStyle(cur);
      const ox = style.overflowX || style.overflow;
      if ((ox === "auto" || ox === "scroll") && cur.clientWidth > 0 && cur.scrollWidth > cur.clientWidth + 2) {
        return true;
      }
    } catch {
      // Ignore computedStyle errors in mocked DOM
    }
    cur = cur.parentElement;
  }
  return false;
}
function isClippedOutsideRoot(bbox: RenderSnapshotBBox, rootW: number, rootH: number): boolean {
  if (bbox.w <= 0 || bbox.h <= 0) return false;
  const tolerance = 2;
  return (
    bbox.x < -tolerance ||
    bbox.y < -tolerance ||
    (rootW > 0 && bbox.x + bbox.w > rootW + tolerance) ||
    (rootH > 0 && bbox.y + bbox.h > rootH + tolerance)
  );
}

function sanitizeSvgMarkup(svgEl: SVGElement): string {
  const clone = svgEl.cloneNode(true) as SVGElement;
  for (const forbidden of Array.from(clone.querySelectorAll("script, foreignObject, iframe"))) {
    forbidden.remove();
  }
  const allNodes = [clone, ...Array.from(clone.querySelectorAll("*"))];
  for (const node of allNodes) {
    for (const attr of Array.from(node.attributes)) {
      const name = attr.name.toLowerCase();
      const val = attr.value;
      if (name.startsWith("on")) {
        node.removeAttribute(attr.name);
        continue;
      }
      if (/data:image\//i.test(val)) {
        node.setAttribute(attr.name, "__omitted_data_uri__");
      }
    }
  }
  let serialized = new XMLSerializer().serializeToString(clone);
  serialized = serialized.replace(/\s+/g, " ").trim();
  if (serialized.length > MAX_FIGURE_SVG_CHARS) {
    return "";
  }
  return serialized;
}

const AREA_KINDS = new Set<RenderSnapshotNodeKind>(["prompt_area", "canvas_area", "answer_area"]);

function computeOverlapArea(a: RenderSnapshotBBox, b: RenderSnapshotBBox): number {
  const xOverlap = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const yOverlap = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  if (xOverlap <= 1 || yOverlap <= 1) return 0;
  return round1(xOverlap * yOverlap);
}

function isContainedPair(a: RenderSnapshotBBox, b: RenderSnapshotBBox): boolean {
  const tol = 2;
  const aInsideB =
    a.x >= b.x - tol &&
    a.y >= b.y - tol &&
    a.x + a.w <= b.x + b.w + tol &&
    a.y + a.h <= b.y + b.h + tol;
  const bInsideA =
    b.x >= a.x - tol &&
    b.y >= a.y - tol &&
    b.x + b.w <= a.x + a.w + tol &&
    b.y + b.h <= a.y + a.h + tol;
  return aInsideB || bInsideA;
}

export function computeRenderSnapshotMetrics(
  nodes: RenderSnapshotNode[],
  figureSvgs: RenderSnapshotFigureSvg[],
  brokenImages: string[] = [],
): RenderSnapshotMetrics {
  const overlapPairs: RenderSnapshotOverlapPair[] = [];
  let overflowCount = 0;
  let clippedCount = 0;

  for (const node of nodes) {
    if (node.overflow_x || node.overflow_y) overflowCount += 1;
    if (node.clipped) clippedCount += 1;
  }

  for (let i = 0; i < nodes.length; i += 1) {
    const a = nodes[i];
    if (a.bbox.w <= 0 || a.bbox.h <= 0) continue;
    const aIsArea = AREA_KINDS.has(a.kind);
    for (let j = i + 1; j < nodes.length; j += 1) {
      const b = nodes[j];
      if (b.bbox.w <= 0 || b.bbox.h <= 0) continue;
      const bIsArea = AREA_KINDS.has(b.kind);
      // Compare area-to-area or leaf-to-leaf only (avoid parent area vs child node false positives)
      if (aIsArea !== bIsArea) continue;
      if (isContainedPair(a.bbox, b.bbox)) continue;

      const area = computeOverlapArea(a.bbox, b.bbox);
      if (area >= MIN_OVERLAP_AREA_PX) {
        overlapPairs.push({ a: a.id, b: b.id, area_px: area });
      }
    }
  }

  overlapPairs.sort((left, right) => right.area_px - left.area_px);
  const trimmedPairs = overlapPairs.slice(0, MAX_OVERLAP_PAIRS);

  return {
    node_count: nodes.length,
    figure_svg_count: figureSvgs.length,
    overlap_count: overlapPairs.length,
    overflow_count: overflowCount,
    clipped_count: clippedCount,
    overlap_pairs: trimmedPairs,
    ...(brokenImages.length > 0
      ? { broken_image_count: brokenImages.length, broken_images: brokenImages.slice(0, 20) }
      : { broken_image_count: 0 }),
  };
}

function buildNodeId(el: Element, kind: RenderSnapshotNodeKind, index: number): string {
  const raw =
    el.getAttribute("data-area-id") ||
    el.getAttribute("data-element-id") ||
    el.getAttribute("data-canvas-text-box") ||
    el.getAttribute("data-flow-block") ||
    el.getAttribute("data-slot-id") ||
    el.getAttribute("data-testid") ||
    el.getAttribute("id") ||
    el.getAttribute("name");
  if (raw && raw.trim()) {
    return raw.trim().slice(0, 120);
  }
  return `${kind}_${index}`;
}

export function captureProblemRenderSnapshot(
  targetElement: HTMLElement,
  options: CaptureRenderSnapshotOptions = {},
): ProblemRenderSnapshot {
  const rootRect = targetElement.getBoundingClientRect();
  const rootWidth = round1(Math.max(0, rootRect.width || targetElement.clientWidth || 0));
  const rootHeight = round1(Math.max(0, rootRect.height || targetElement.clientHeight || 0));

  const containerWidth = Math.max(1, Math.round(rootWidth || window.innerWidth || 390));
  const viewportWidth = Math.max(1, Math.round(options.viewport?.width || window.innerWidth || containerWidth));
  const viewportHeight = Math.max(1, Math.round(options.viewport?.height || window.innerHeight || 1));
  const rawDpr =
    options.viewport?.devicePixelRatio ??
    (Number.isFinite(window.devicePixelRatio) && window.devicePixelRatio > 0 ? window.devicePixelRatio : 1);
  const dpr = Math.round(Math.min(6, Math.max(0.5, rawDpr)) * 100) / 100;

  const seen = new WeakSet<Element>();
  const usedIds = new Map<string, number>();
  const nodes: RenderSnapshotNode[] = [];
  const figureSvgs: RenderSnapshotFigureSvg[] = [];

  const uniqueId = (base: string): string => {
    const count = usedIds.get(base) ?? 0;
    usedIds.set(base, count + 1);
    return count === 0 ? base : `${base}#${count}`;
  };

  const registerElement = (el: Element, kind: RenderSnapshotNodeKind, captureText: boolean) => {
    if (nodes.length >= MAX_SNAPSHOT_NODES) return;
    if (seen.has(el) || isExcludedElement(el)) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 && rect.height <= 0) return;
    seen.add(el);

    const bbox = toRelativeBBox(rect, rootRect);
    const htmlEl = el as HTMLElement;
    const overflowX = typeof htmlEl.scrollWidth === "number" && typeof htmlEl.clientWidth === "number"
      ? htmlEl.clientWidth > 0 && htmlEl.scrollWidth > htmlEl.clientWidth + 2
      : false;
    const overflowY = typeof htmlEl.scrollHeight === "number" && typeof htmlEl.clientHeight === "number"
      ? htmlEl.clientHeight > 0 && htmlEl.scrollHeight > htmlEl.clientHeight + 2
      : false;

    const clipped = isClippedOutsideRoot(bbox, rootWidth, rootHeight);
    const scrollableX = clipped && hasHorizontalScrollAncestor(el, targetElement);
    const id = uniqueId(buildNodeId(el, kind, nodes.length));
    const node: RenderSnapshotNode = {
      id,
      kind,
      bbox,
      font_size: parseFontSize(el),
      clipped,
      overflow_x: overflowX,
      overflow_y: overflowY,
      ...(scrollableX ? { scrollable_x: true } : {}),
    };
    const sourceRef = el.getAttribute("data-source-ref")?.trim();
    if (sourceRef) {
      node.source_ref = sourceRef.slice(0, 120);
    }
    if (captureText) {
      const preview = normalizeTextPreview(el.textContent);
      if (preview) node.text_preview = preview;
    }
    nodes.push(node);
  };

  const selectors: Array<[string, RenderSnapshotNodeKind, boolean]> = [
    [".modu-student-area-prompt", "prompt_area", true],
    [".modu-student-area-canvas", "canvas_area", false],
    [".modu-student-area-answer", "answer_area", false],
    ["[data-canvas-text-box]", "text_box", true],
    ["[data-flow-block]", "flow_block", false],
    ['[data-testid^="canvas-choice-"]', "canvas_choice", true],
    ['input:not([type="hidden"]), textarea, select', "input_control", false],
    ['[role="radio"], [role="checkbox"], .modu-choice-btn, .modu-panel-choice', "choice_control", true],
  ];

  for (const [selector, kind, captureText] of selectors) {
    for (const el of Array.from(targetElement.querySelectorAll(selector))) {
      registerElement(el, kind, captureText);
    }
  }

  const includeFigureSvgs = options.includeFigureSvgs !== false;
  const canvasSvgs = Array.from(targetElement.querySelectorAll(".modu-student-area-canvas svg, svg"));
  for (const svgEl of canvasSvgs) {
    if (seen.has(svgEl) || isExcludedElement(svgEl)) continue;
    // Skip nested SVGs inside an already-captured figure SVG
    if (svgEl.parentElement?.closest("svg")) continue;
    const rect = svgEl.getBoundingClientRect();
    // Skip small UI icons (e.g. 16x16 checkmarks)
    if (rect.width <= 24 && rect.height <= 24) continue;
    if (rect.width <= 0 || rect.height <= 0) continue;
    // Skip empty background <svg/> layers with no drawable primitives
    if (!svgEl.querySelector("path, rect, circle, ellipse, line, polyline, polygon, text, image, use")) {
      continue;
    }

    seen.add(svgEl);
    const visibleRect = toVisibleRectInRoot(svgEl, targetElement);
    const bbox = toRelativeBBox(visibleRect, rootRect);
    const id = uniqueId(buildNodeId(svgEl, "figure_svg", nodes.length));

    if (nodes.length < MAX_SNAPSHOT_NODES) {
      const clipped = isClippedOutsideRoot(bbox, rootWidth, rootHeight);
      const scrollableX = clipped && hasHorizontalScrollAncestor(svgEl, targetElement);
      nodes.push({
        id,
        kind: "figure_svg",
        bbox,
        font_size: null,
        clipped,
        overflow_x: false,
        overflow_y: false,
        ...(scrollableX ? { scrollable_x: true } : {}),
      });
    }

    if (includeFigureSvgs && figureSvgs.length < MAX_FIGURE_SVGS) {
      const sanitized = sanitizeSvgMarkup(svgEl as SVGElement);
      if (sanitized) {
        figureSvgs.push({
          id,
          view_box: svgEl.getAttribute("viewBox"),
          bbox,
          svg: sanitized,
        });
      }
    }
  }

  const brokenImages: string[] = [];
  for (const img of Array.from(targetElement.querySelectorAll("img"))) {
    if (isExcludedElement(img)) continue;
    const htmlImg = img as HTMLImageElement;
    const src = htmlImg.getAttribute("src") || htmlImg.getAttribute("alt") || "img";
    if (htmlImg.complete && htmlImg.naturalWidth === 0) {
      brokenImages.push(src.slice(0, 120));
    }
  }
  for (const svgImg of Array.from(targetElement.querySelectorAll("svg image"))) {
    if (isExcludedElement(svgImg)) continue;
    const href = (svgImg.getAttribute("href") || svgImg.getAttribute("xlink:href") || "").trim();
    if (!href || svgImg.getAttribute("data-load-error") === "true") {
      const id = svgImg.getAttribute("data-element-id") || href || "svg_image";
      brokenImages.push(id.slice(0, 120));
    }
  }

  const metrics = computeRenderSnapshotMetrics(nodes, figureSvgs, brokenImages);
  const snapshot: ProblemRenderSnapshot = {
    schema_version: RENDER_SNAPSHOT_SCHEMA_VERSION,
    captured_at: new Date().toISOString(),
    ...(options.problemMeta ? { problem_meta: options.problemMeta } : {}),
    viewport: {
      layout_type: classifyLayoutType(containerWidth),
      container_width: containerWidth,
      viewport_width: viewportWidth,
      viewport_height: viewportHeight,
      device_pixel_ratio: dpr,
    },
    root_bounds: {
      width: rootWidth,
      height: rootHeight,
    },
    nodes,
    figure_svgs: figureSvgs,
    metrics,
  };

  // Enforce byte budget by dropping large figure SVGs first if needed
  let serialized = JSON.stringify(snapshot);
  while (serialized.length > MAX_RENDER_SNAPSHOT_BYTES && snapshot.figure_svgs.length > 0) {
    snapshot.figure_svgs.pop();
    snapshot.metrics.figure_svg_count = snapshot.figure_svgs.length;
    serialized = JSON.stringify(snapshot);
  }

  return snapshot;
}

function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Restores a lightweight wireframe + figure SVG preview directly from a stored
 * ProblemRenderSnapshot, highlighting overlapping or clipped nodes for inspection.
 */
export function renderSnapshotToDebugSvg(snapshot: ProblemRenderSnapshot): string {
  const width = Math.max(1, Math.ceil(snapshot.root_bounds.width || snapshot.viewport.container_width));
  const height = Math.max(1, Math.ceil(snapshot.root_bounds.height || 300));
  const overlappedIds = new Set<string>();
  for (const pair of snapshot.metrics.overlap_pairs) {
    overlappedIds.add(pair.a);
    overlappedIds.add(pair.b);
  }

  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">`,
    `<rect x="0" y="0" width="${width}" height="${height}" fill="#ffffff" stroke="#e2e8f0" stroke-width="1"/>`,
  ];

  for (const fig of snapshot.figure_svgs) {
    parts.push(
      `<g data-figure-id="${escapeXml(fig.id)}" transform="translate(${fig.bbox.x} ${fig.bbox.y})">${fig.svg}</g>`,
    );
  }

  for (const node of snapshot.nodes) {
    const isWarn = overlappedIds.has(node.id) || node.clipped || node.overflow_x || node.overflow_y;
    const stroke = isWarn ? "#dc2626" : AREA_KINDS.has(node.kind) ? "#94a3b8" : "#2563eb";
    const fill = isWarn ? "rgba(220,38,38,0.08)" : AREA_KINDS.has(node.kind) ? "none" : "rgba(37,99,235,0.04)";
    const dash = AREA_KINDS.has(node.kind) ? ' stroke-dasharray="4 3"' : "";
    parts.push(
      `<rect x="${node.bbox.x}" y="${node.bbox.y}" width="${node.bbox.w}" height="${node.bbox.h}" fill="${fill}" stroke="${stroke}" stroke-width="1"${dash}/>`,
    );
    if (!AREA_KINDS.has(node.kind) && node.bbox.w >= 24 && node.bbox.h >= 14) {
      parts.push(
        `<text x="${round1(node.bbox.x + 3)}" y="${round1(node.bbox.y + 11)}" font-size="10" fill="${stroke}" font-family="monospace">${escapeXml(node.id)}</text>`,
      );
    }
  }

  parts.push("</svg>");
  return parts.join("");
}

/**
 * Produces a clean, AI- and rule-friendly Structured SVG grouped by
 * prompt_area / canvas_area / answer_area with sanitized vector figures
 * and stable element IDs / source_ref attributes. Pure on-demand utility.
 */
export function renderSnapshotToStructuredSvg(snapshot: ProblemRenderSnapshot): string {
  const width = Math.max(1, Math.ceil(snapshot.root_bounds.width || snapshot.viewport.container_width));
  const height = Math.max(1, Math.ceil(snapshot.root_bounds.height || 300));

  const areaByKind = new Map<RenderSnapshotNodeKind, RenderSnapshotNode>();
  for (const node of snapshot.nodes) {
    if (AREA_KINDS.has(node.kind) && !areaByKind.has(node.kind)) {
      areaByKind.set(node.kind, node);
    }
  }

  const promptNodes: RenderSnapshotNode[] = [];
  const canvasNodes: RenderSnapshotNode[] = [];
  const answerNodes: RenderSnapshotNode[] = [];

  for (const node of snapshot.nodes) {
    if (AREA_KINDS.has(node.kind)) continue;
    if (node.kind === "input_control" || node.kind === "choice_control") {
      answerNodes.push(node);
    } else if (
      node.kind === "figure_svg" ||
      node.kind === "text_box" ||
      node.kind === "flow_block" ||
      node.kind === "canvas_choice"
    ) {
      canvasNodes.push(node);
    } else {
      promptNodes.push(node);
    }
  }

  const renderNodeTag = (node: RenderSnapshotNode): string => {
    const srcAttr = node.source_ref ? ` data-source-ref="${escapeXml(node.source_ref)}"` : "";
    const fontSize = node.font_size ?? 14;
    if (node.kind === "text_box" || node.kind === "canvas_choice" || node.kind === "choice_control") {
      const label = node.text_preview ? escapeXml(node.text_preview) : "";
      return [
        `<rect id="${escapeXml(node.id)}" data-kind="${node.kind}"${srcAttr} x="${node.bbox.x}" y="${node.bbox.y}" width="${node.bbox.w}" height="${node.bbox.h}" fill="none" stroke="#cbd5e1" stroke-width="1"/>`,
        label
          ? `<text data-for="${escapeXml(node.id)}"${srcAttr} x="${round1(node.bbox.x + 4)}" y="${round1(node.bbox.y + Math.min(node.bbox.h, fontSize + 2))}" font-size="${fontSize}" fill="#0f172a">${label}</text>`
          : "",
      ].join("");
    }
    if (node.kind === "input_control") {
      return `<rect id="${escapeXml(node.id)}" data-kind="${node.kind}"${srcAttr} x="${node.bbox.x}" y="${node.bbox.y}" width="${node.bbox.w}" height="${node.bbox.h}" rx="4" fill="#f8fafc" stroke="#475569" stroke-width="1.2"/>`;
    }
    return `<rect id="${escapeXml(node.id)}" data-kind="${node.kind}"${srcAttr} x="${node.bbox.x}" y="${node.bbox.y}" width="${node.bbox.w}" height="${node.bbox.h}" fill="none" stroke="#94a3b8" stroke-width="1"/>`;
  };

  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
  ];

  // 1. prompt_area
  const promptArea = areaByKind.get("prompt_area");
  parts.push(`<g id="prompt_area">`);
  if (promptArea) {
    parts.push(
      `<rect data-area-box="prompt_area" x="${promptArea.bbox.x}" y="${promptArea.bbox.y}" width="${promptArea.bbox.w}" height="${promptArea.bbox.h}" fill="none" stroke="#e2e8f0" stroke-width="1"/>`,
    );
    if (promptArea.text_preview) {
      const fs = promptArea.font_size ?? 16;
      parts.push(
        `<text id="prompt.question" x="${round1(promptArea.bbox.x + 6)}" y="${round1(promptArea.bbox.y + fs + 4)}" font-size="${fs}" fill="#0f172a">${escapeXml(promptArea.text_preview)}</text>`,
      );
    }
  }
  for (const node of promptNodes) parts.push(renderNodeTag(node));
  parts.push(`</g>`);

  // 2. canvas_area
  const canvasArea = areaByKind.get("canvas_area");
  parts.push(`<g id="canvas_area">`);
  if (canvasArea) {
    parts.push(
      `<rect data-area-box="canvas_area" x="${canvasArea.bbox.x}" y="${canvasArea.bbox.y}" width="${canvasArea.bbox.w}" height="${canvasArea.bbox.h}" fill="none" stroke="#e2e8f0" stroke-width="1"/>`,
    );
  }
  for (const fig of snapshot.figure_svgs) {
    parts.push(
      `<g id="${escapeXml(fig.id)}" data-kind="figure_svg" transform="translate(${fig.bbox.x} ${fig.bbox.y})">${fig.svg}</g>`,
    );
  }
  for (const node of canvasNodes) {
    if (node.kind === "figure_svg") continue;
    parts.push(renderNodeTag(node));
  }
  parts.push(`</g>`);

  // 3. answer_area
  const answerArea = areaByKind.get("answer_area");
  parts.push(`<g id="answer_area">`);
  if (answerArea) {
    parts.push(
      `<rect data-area-box="answer_area" x="${answerArea.bbox.x}" y="${answerArea.bbox.y}" width="${answerArea.bbox.w}" height="${answerArea.bbox.h}" fill="none" stroke="#e2e8f0" stroke-width="1"/>`,
    );
  }
  for (const node of answerNodes) parts.push(renderNodeTag(node));
  parts.push(`</g>`);

  parts.push(`</svg>`);
  return parts.join("");
}

/**
 * Deterministic hash of a render snapshot (ignoring captured_at) for deduplication.
 */
export function computeRenderSnapshotHash(snapshot: ProblemRenderSnapshot): string {
  const { captured_at: _ignored, ...stable } = snapshot;
  const text = JSON.stringify(stable);
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${(h2 >>> 0).toString(16).padStart(8, "0")}${(h1 >>> 0).toString(16).padStart(8, "0")}`;
}
