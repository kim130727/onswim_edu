import type { EditorShape } from "../../types/editorShape";

export type LayerOrderAction = "front" | "forward" | "backward" | "back";

export function reorderShapes(
  allShapes: readonly EditorShape[],
  selectedIds: readonly string[],
  action: LayerOrderAction,
): EditorShape[] {
  if (!selectedIds.length || allShapes.length < 2) return [...allShapes];
  const selectedSet = new Set(selectedIds);
  const list = [...allShapes];

  if (action === "front") {
    const rest = list.filter((s) => !selectedSet.has(s.id));
    const sel = list.filter((s) => selectedSet.has(s.id));
    return [...rest, ...sel];
  }

  if (action === "back") {
    const sel = list.filter((s) => selectedSet.has(s.id));
    const rest = list.filter((s) => !selectedSet.has(s.id));
    return [...sel, ...rest];
  }

  if (action === "forward") {
    for (let i = list.length - 2; i >= 0; i--) {
      if (selectedSet.has(list[i].id) && !selectedSet.has(list[i + 1].id)) {
        const tmp = list[i];
        list[i] = list[i + 1];
        list[i + 1] = tmp;
      }
    }
    return list;
  }

  // backward
  for (let i = 1; i < list.length; i++) {
    if (selectedSet.has(list[i].id) && !selectedSet.has(list[i - 1].id)) {
      const tmp = list[i];
      list[i] = list[i - 1];
      list[i - 1] = tmp;
    }
  }
  return list;
}
