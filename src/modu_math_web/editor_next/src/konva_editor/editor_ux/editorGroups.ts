import type { EditorShape } from "../../types/editorShape";
import { getShapeBounds, paddedRect, type CanvasRect } from "./shapeBoundsUtil";

export type EditorGroupMap = Record<string, string[]>;

export function findGroupForShape(groups: EditorGroupMap, shapeId: string): string | null {
  for (const [groupId, memberIds] of Object.entries(groups)) {
    if (memberIds.includes(shapeId)) return groupId;
  }
  return null;
}

export function groupShapeIds(
  groups: EditorGroupMap,
  selectedIds: readonly string[],
): { groups: EditorGroupMap; groupId: string | null } {
  const uniqueIds = Array.from(new Set(selectedIds));
  if (uniqueIds.length < 2) return { groups, groupId: null };

  const next: EditorGroupMap = {};
  const selectedSet = new Set(uniqueIds);
  for (const [gid, members] of Object.entries(groups)) {
    const remaining = members.filter((id) => !selectedSet.has(id));
    if (remaining.length >= 2) next[gid] = remaining;
  }

  let idx = 1;
  while (next[`group_${idx}`]) idx += 1;
  const groupId = `group_${idx}`;
  next[groupId] = uniqueIds;
  return { groups: next, groupId };
}

export function ungroupShapeIds(
  groups: EditorGroupMap,
  selectedIds: readonly string[],
): EditorGroupMap {
  if (!selectedIds.length) return groups;
  const selectedSet = new Set(selectedIds);
  const next: EditorGroupMap = {};
  for (const [gid, members] of Object.entries(groups)) {
    if (members.some((id) => selectedSet.has(id))) continue;
    next[gid] = members;
  }
  return next;
}

export function expandSelectionWithGroups(
  groups: EditorGroupMap,
  clickedIds: readonly string[],
  isolatedGroupId?: string | null,
): string[] {
  const result = new Set<string>();
  for (const id of clickedIds) {
    const gid = findGroupForShape(groups, id);
    if (gid && gid !== isolatedGroupId) {
      for (const member of groups[gid]) result.add(member);
    } else {
      result.add(id);
    }
  }
  return Array.from(result);
}

export function pruneDeletedFromGroups(
  groups: EditorGroupMap,
  validIds: ReadonlySet<string>,
): EditorGroupMap {
  const next: EditorGroupMap = {};
  let changed = false;
  for (const [gid, members] of Object.entries(groups)) {
    const kept = members.filter((id) => validIds.has(id));
    if (kept.length !== members.length) changed = true;
    if (kept.length >= 2) {
      next[gid] = kept;
    } else if (members.length > 0) {
      changed = true;
    }
  }
  return changed ? next : groups;
}

export function hasGroupedSelection(groups: EditorGroupMap, selectedIds: readonly string[]): boolean {
  return selectedIds.some((id) => findGroupForShape(groups, id) !== null);
}

export function getGroupBoundsList(
  groups: EditorGroupMap,
  shapes: readonly EditorShape[],
): Array<{ groupId: string; shapeIds: string[]; bounds: CanvasRect }> {
  const byId = new Map(shapes.map((s) => [s.id, s]));
  const result: Array<{ groupId: string; shapeIds: string[]; bounds: CanvasRect }> = [];
  for (const [groupId, memberIds] of Object.entries(groups)) {
    const boxes: CanvasRect[] = [];
    const activeIds: string[] = [];
    for (const id of memberIds) {
      const s = byId.get(id);
      if (!s || s.visible === false) continue;
      boxes.push(getShapeBounds(s));
      activeIds.push(id);
    }
    if (boxes.length < 2) continue;
    const minX = Math.min(...boxes.map((b) => b.x));
    const minY = Math.min(...boxes.map((b) => b.y));
    const maxX = Math.max(...boxes.map((b) => b.x + b.width));
    const maxY = Math.max(...boxes.map((b) => b.y + b.height));
    result.push({
      groupId,
      shapeIds: activeIds,
      bounds: paddedRect({ x: minX, y: minY, width: maxX - minX, height: maxY - minY }, 4),
    });
  }
  return result;
}
