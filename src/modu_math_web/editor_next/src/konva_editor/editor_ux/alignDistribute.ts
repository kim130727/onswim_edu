import type { EditorShape } from "../../types/editorShape";
import { getShapeBounds, round2 } from "./shapeBoundsUtil";

export type AlignMode = "left" | "centerH" | "right" | "top" | "centerV" | "bottom";
export type DistributeMode = "horizontal" | "vertical";

export function alignShapes(
  shapes: readonly EditorShape[],
  selectedIds: readonly string[],
  mode: AlignMode,
  canvas?: { width: number; height: number },
): EditorShape[] {
  const selectedSet = new Set(selectedIds);
  const targets = shapes.filter((s) => selectedSet.has(s.id) && !s.locked);
  if (targets.length === 0) return [];

  const entries = targets.map((shape) => ({ shape, bounds: getShapeBounds(shape) }));

  // Single selected shape aligns relative to the canvas when canvas dimensions are provided
  let refMinX = Math.min(...entries.map((e) => e.bounds.x));
  let refMaxX = Math.max(...entries.map((e) => e.bounds.x + e.bounds.width));
  let refMinY = Math.min(...entries.map((e) => e.bounds.y));
  let refMaxY = Math.max(...entries.map((e) => e.bounds.y + e.bounds.height));

  if (entries.length === 1 && canvas) {
    refMinX = 0;
    refMaxX = canvas.width;
    refMinY = 0;
    refMaxY = canvas.height;
  } else if (entries.length < 2) {
    return [];
  }

  const refMidX = (refMinX + refMaxX) / 2;
  const refMidY = (refMinY + refMaxY) / 2;

  return entries.map(({ shape, bounds }) => {
    let dx = 0;
    let dy = 0;
    switch (mode) {
      case "left":
        dx = refMinX - bounds.x;
        break;
      case "centerH":
        dx = refMidX - (bounds.x + bounds.width / 2);
        break;
      case "right":
        dx = refMaxX - (bounds.x + bounds.width);
        break;
      case "top":
        dy = refMinY - bounds.y;
        break;
      case "centerV":
        dy = refMidY - (bounds.y + bounds.height / 2);
        break;
      case "bottom":
        dy = refMaxY - (bounds.y + bounds.height);
        break;
    }
    return {
      ...shape,
      x: round2(shape.x + dx),
      y: round2(shape.y + dy),
    } as EditorShape;
  });
}

export function distributeShapes(
  shapes: readonly EditorShape[],
  selectedIds: readonly string[],
  mode: DistributeMode,
): EditorShape[] {
  const selectedSet = new Set(selectedIds);
  const targets = shapes.filter((s) => selectedSet.has(s.id) && !s.locked);
  if (targets.length < 3) return [];

  const entries = targets.map((shape) => ({ shape, bounds: getShapeBounds(shape) }));

  if (mode === "horizontal") {
    entries.sort((a, b) => a.bounds.x - b.bounds.x);
    const first = entries[0];
    const last = entries[entries.length - 1];
    const totalSpan = last.bounds.x + last.bounds.width - first.bounds.x;
    const sumWidths = entries.reduce((sum, e) => sum + e.bounds.width, 0);
    const gap = (totalSpan - sumWidths) / (entries.length - 1);

    let cursorX = first.bounds.x;
    return entries.map((entry, idx) => {
      if (idx === 0) {
        cursorX += entry.bounds.width + gap;
        return entry.shape;
      }
      if (idx === entries.length - 1) return entry.shape;
      const dx = cursorX - entry.bounds.x;
      cursorX += entry.bounds.width + gap;
      return {
        ...entry.shape,
        x: round2(entry.shape.x + dx),
      } as EditorShape;
    });
  }

  entries.sort((a, b) => a.bounds.y - b.bounds.y);
  const first = entries[0];
  const last = entries[entries.length - 1];
  const totalSpan = last.bounds.y + last.bounds.height - first.bounds.y;
  const sumHeights = entries.reduce((sum, e) => sum + e.bounds.height, 0);
  const gap = (totalSpan - sumHeights) / (entries.length - 1);

  let cursorY = first.bounds.y;
  return entries.map((entry, idx) => {
    if (idx === 0) {
      cursorY += entry.bounds.height + gap;
      return entry.shape;
    }
    if (idx === entries.length - 1) return entry.shape;
    const dy = cursorY - entry.bounds.y;
    cursorY += entry.bounds.height + gap;
    return {
      ...entry.shape,
      y: round2(entry.shape.y + dy),
    } as EditorShape;
  });
}
