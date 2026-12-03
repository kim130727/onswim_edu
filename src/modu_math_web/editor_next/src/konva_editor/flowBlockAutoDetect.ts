import type { EditorShape } from "../types/editorShape";

export interface AutoFlowBlockSuggestion {
  id: string;
  shapeIds: string[];
}

export interface SimpleBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

const MIN_HORIZONTAL_GAP = 16;
const MIN_CLUSTER_WIDTH = 36;
const MAX_AUTO_BLOCKS = 6;

/**
 * Detects horizontally separated independent diagram clusters (e.g., side-by-side
 * base-10 block models) that can safely reflow into multiple rows on narrow screens.
 * Any shape spanning across the gap automatically merges clusters so connected
 * diagrams (number lines, arrows, tables) are never split.
 */
export function detectAutoFlowBlocks(
  shapes: EditorShape[],
  getBounds: (shape: EditorShape) => SimpleBounds,
): AutoFlowBlockSuggestion[] | null {
  if (shapes.length < 2) return null;

  for (const shape of shapes) {
    if (
      shape.type === "interactiveWidget" ||
      shape.type === "connector" ||
      shape.interaction?.role === "answer"
    ) {
      return null;
    }
  }

  const items: Array<{ id: string; minX: number; maxX: number }> = [];
  for (const shape of shapes) {
    const b = getBounds(shape);
    if (!Number.isFinite(b.x) || !Number.isFinite(b.width) || b.width <= 0 || b.height <= 0) {
      continue;
    }
    items.push({ id: shape.id, minX: b.x, maxX: b.x + b.width });
  }

  if (items.length < 2) return null;

  items.sort((a, b) => a.minX - b.minX || a.maxX - b.maxX);

  const clusters: Array<{ minX: number; maxX: number; shapeIds: string[] }> = [];
  for (const item of items) {
    const last = clusters[clusters.length - 1];
    if (!last || item.minX - last.maxX >= MIN_HORIZONTAL_GAP) {
      clusters.push({ minX: item.minX, maxX: item.maxX, shapeIds: [item.id] });
    } else {
      last.maxX = Math.max(last.maxX, item.maxX);
      last.shapeIds.push(item.id);
    }
  }

  if (clusters.length < 2 || clusters.length > MAX_AUTO_BLOCKS) return null;
  if (clusters.some((cluster) => cluster.maxX - cluster.minX < MIN_CLUSTER_WIDTH)) {
    return null;
  }

  return clusters.map((cluster, index) => ({
    id: `block_${index + 1}`,
    shapeIds: cluster.shapeIds,
  }));
}
