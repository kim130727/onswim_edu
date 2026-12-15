import type { EditorShape, EditorShapeDocument } from "../../types/editorShape";

export interface ValidationIssue {
  severity: "error" | "warning";
  code: string;
  message: string;
  shapeId?: string;
}

export type ReorderDirection = "front" | "forward" | "backward" | "back";
export type AlignMode = "left" | "center" | "right" | "top" | "middle" | "bottom";

export type StudioCommand =
  | { type: "widget.insert"; shapes: EditorShape[] }
  | { type: "widget.update"; id: string; patch: Partial<EditorShape> }
  | { type: "widget.move"; ids: string[]; dx: number; dy: number }
  | { type: "widget.resize"; id: string; width: number; height: number }
  | { type: "widget.remove"; ids: string[] }
  | { type: "widget.reorder"; id: string; direction: ReorderDirection }
  | { type: "widget.toggleLock"; ids: string[]; locked?: boolean }
  | { type: "widget.toggleVisible"; ids: string[]; visible?: boolean }
  | { type: "widget.group"; ids: string[]; groupId?: string }
  | { type: "widget.ungroup"; groupId: string }
  | { type: "widget.align"; ids: string[]; mode: AlignMode }
  | { type: "widget.batch"; commands: StudioCommand[] };

export interface CommandResult {
  ok: boolean;
  document: EditorShapeDocument;
  issues: ValidationIssue[];
  changedIds: string[];
}

function isFiniteNumber(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

export function validateShape(shape: EditorShape): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  if (!shape.id || typeof shape.id !== "string") {
    issues.push({ severity: "error", code: "INVALID_ID", message: "도형 ID가 비어 있습니다." });
  }
  if (!isFiniteNumber(shape.x) || !isFiniteNumber(shape.y)) {
    issues.push({
      severity: "error",
      code: "INVALID_COORD",
      message: "좌표는 유한한 숫자여야 합니다.",
      shapeId: shape.id,
    });
  }
  if (shape.type === "rect" || shape.type === "image" || shape.type === "interactiveWidget") {
    if (!isFiniteNumber(shape.width) || shape.width <= 0 || !isFiniteNumber(shape.height) || shape.height <= 0) {
      issues.push({
        severity: "error",
        code: "INVALID_SIZE",
        message: "너비와 높이는 0보다 커야 합니다.",
        shapeId: shape.id,
      });
    }
  }
  if (shape.type === "circle" && (!isFiniteNumber(shape.radius) || shape.radius <= 0)) {
    issues.push({
      severity: "error",
      code: "INVALID_RADIUS",
      message: "원의 반지름은 0보다 커야 합니다.",
      shapeId: shape.id,
    });
  }
  if (shape.type === "table") {
    if (!shape.columnWidths.length || !shape.rowHeights.length) {
      issues.push({
        severity: "error",
        code: "INVALID_TABLE",
        message: "표는 최소 1행 1열이 필요합니다.",
        shapeId: shape.id,
      });
    }
  }
  if (shape.type === "math" && !shape.latex.trim()) {
    issues.push({
      severity: "warning",
      code: "EMPTY_LATEX",
      message: "수식 LaTeX가 비어 있습니다.",
      shapeId: shape.id,
    });
  }
  return issues;
}

function pruneGroups(
  groups: Record<string, string[]> | undefined,
  existingIds: Set<string>,
): Record<string, string[]> | undefined {
  if (!groups) return undefined;
  const next: Record<string, string[]> = {};
  for (const [gid, members] of Object.entries(groups)) {
    const kept = members.filter((id) => existingIds.has(id));
    if (kept.length >= 2) {
      next[gid] = kept;
    }
  }
  return Object.keys(next).length > 0 ? next : undefined;
}

function shapeWidth(shape: EditorShape): number {
  if ("width" in shape && isFiniteNumber(shape.width)) return shape.width;
  if (shape.type === "circle") return shape.radius * 2;
  if (shape.type === "table") return shape.columnWidths.reduce((a, b) => a + b, 0);
  return 80;
}

function shapeHeight(shape: EditorShape): number {
  if ("height" in shape && isFiniteNumber(shape.height)) return shape.height;
  if (shape.type === "circle") return shape.radius * 2;
  if (shape.type === "table") return shape.rowHeights.reduce((a, b) => a + b, 0);
  return 40;
}

export function executeCommand(doc: EditorShapeDocument, command: StudioCommand): CommandResult {
  switch (command.type) {
    case "widget.batch": {
      let current = doc;
      const allIssues: ValidationIssue[] = [];
      const changed = new Set<string>();
      for (const sub of command.commands) {
        const res = executeCommand(current, sub);
        allIssues.push(...res.issues);
        if (!res.ok) {
          return { ok: false, document: doc, issues: allIssues, changedIds: [] };
        }
        current = res.document;
        res.changedIds.forEach((id) => changed.add(id));
      }
      return { ok: true, document: current, issues: allIssues, changedIds: [...changed] };
    }

    case "widget.insert": {
      if (command.shapes.length === 0) {
        return { ok: true, document: doc, issues: [], changedIds: [] };
      }
      const existing = new Set(doc.shapes.map((s) => s.id));
      const issues: ValidationIssue[] = [];
      for (const s of command.shapes) {
        if (existing.has(s.id)) {
          issues.push({
            severity: "error",
            code: "DUPLICATE_ID",
            message: `이미 존재하는 ID입니다: ${s.id}`,
            shapeId: s.id,
          });
        }
        issues.push(...validateShape(s));
      }
      if (issues.some((i) => i.severity === "error")) {
        return { ok: false, document: doc, issues, changedIds: [] };
      }
      return {
        ok: true,
        document: { ...doc, shapes: [...doc.shapes, ...command.shapes] },
        issues,
        changedIds: command.shapes.map((s) => s.id),
      };
    }

    case "widget.update": {
      const idx = doc.shapes.findIndex((s) => s.id === command.id);
      if (idx < 0) {
        return {
          ok: false,
          document: doc,
          issues: [{ severity: "error", code: "NOT_FOUND", message: `객체를 찾을 수 없습니다: ${command.id}`, shapeId: command.id }],
          changedIds: [],
        };
      }
      const target = doc.shapes[idx];
      if (target.locked) {
        return {
          ok: false,
          document: doc,
          issues: [{ severity: "error", code: "LOCKED", message: "잠긴 객체는 수정할 수 없습니다.", shapeId: target.id }],
          changedIds: [],
        };
      }
      const updated = { ...target, ...command.patch, id: target.id, type: target.type } as EditorShape;
      const issues = validateShape(updated);
      if (issues.some((i) => i.severity === "error")) {
        return { ok: false, document: doc, issues, changedIds: [] };
      }
      const nextShapes = doc.shapes.slice();
      nextShapes[idx] = updated;
      return { ok: true, document: { ...doc, shapes: nextShapes }, issues, changedIds: [target.id] };
    }

    case "widget.move": {
      if (!isFiniteNumber(command.dx) || !isFiniteNumber(command.dy)) {
        return {
          ok: false,
          document: doc,
          issues: [{ severity: "error", code: "INVALID_DELTA", message: "이동 거리가 유효하지 않습니다." }],
          changedIds: [],
        };
      }
      const idSet = new Set(command.ids);
      const changedIds: string[] = [];
      const nextShapes = doc.shapes.map((s) => {
        if (!idSet.has(s.id) || s.locked) return s;
        changedIds.push(s.id);
        return { ...s, x: Math.round((s.x + command.dx) * 100) / 100, y: Math.round((s.y + command.dy) * 100) / 100 };
      });
      return { ok: true, document: { ...doc, shapes: nextShapes }, issues: [], changedIds };
    }

    case "widget.resize": {
      if (!isFiniteNumber(command.width) || command.width <= 0 || !isFiniteNumber(command.height) || command.height <= 0) {
        return {
          ok: false,
          document: doc,
          issues: [{ severity: "error", code: "INVALID_SIZE", message: "크기는 0보다 커야 합니다.", shapeId: command.id }],
          changedIds: [],
        };
      }
      const idx = doc.shapes.findIndex((s) => s.id === command.id);
      if (idx < 0) {
        return {
          ok: false,
          document: doc,
          issues: [{ severity: "error", code: "NOT_FOUND", message: `객체를 찾을 수 없습니다: ${command.id}`, shapeId: command.id }],
          changedIds: [],
        };
      }
      const target = doc.shapes[idx];
      if (target.locked) {
        return {
          ok: false,
          document: doc,
          issues: [{ severity: "error", code: "LOCKED", message: "잠긴 객체는 크기를 바꿀 수 없습니다.", shapeId: target.id }],
          changedIds: [],
        };
      }
      let next: EditorShape = target;
      if (target.type === "circle") {
        next = { ...target, radius: Math.max(4, Math.round(Math.min(command.width, command.height) / 2)) };
      } else if (target.type === "table") {
        const oldW = target.columnWidths.reduce((a, b) => a + b, 0) || 1;
        const oldH = target.rowHeights.reduce((a, b) => a + b, 0) || 1;
        next = {
          ...target,
          columnWidths: target.columnWidths.map((w) => Math.max(12, Math.round((w / oldW) * command.width))),
          rowHeights: target.rowHeights.map((h) => Math.max(12, Math.round((h / oldH) * command.height))),
        };
      } else if ("width" in target && "height" in target) {
        next = { ...target, width: Math.round(command.width), height: Math.round(command.height) } as EditorShape;
      }
      const nextShapes = doc.shapes.slice();
      nextShapes[idx] = next;
      return { ok: true, document: { ...doc, shapes: nextShapes }, issues: [], changedIds: [target.id] };
    }

    case "widget.remove": {
      const idSet = new Set(command.ids);
      const removed: string[] = [];
      const kept = doc.shapes.filter((s) => {
        if (idSet.has(s.id) && !s.locked) {
          removed.push(s.id);
          return false;
        }
        return true;
      });
      const existingIds = new Set(kept.map((s) => s.id));
      return {
        ok: true,
        document: { ...doc, shapes: kept, editorGroups: pruneGroups(doc.editorGroups, existingIds) },
        issues: [],
        changedIds: removed,
      };
    }

    case "widget.reorder": {
      const idx = doc.shapes.findIndex((s) => s.id === command.id);
      if (idx < 0) return { ok: false, document: doc, issues: [], changedIds: [] };
      const nextShapes = doc.shapes.slice();
      const [item] = nextShapes.splice(idx, 1);
      if (command.direction === "front") nextShapes.push(item);
      else if (command.direction === "back") nextShapes.unshift(item);
      else if (command.direction === "forward") nextShapes.splice(Math.min(nextShapes.length, idx + 1), 0, item);
      else if (command.direction === "backward") nextShapes.splice(Math.max(0, idx - 1), 0, item);
      return { ok: true, document: { ...doc, shapes: nextShapes }, issues: [], changedIds: [command.id] };
    }

    case "widget.toggleLock": {
      const idSet = new Set(command.ids);
      const changedIds: string[] = [];
      const nextShapes = doc.shapes.map((s) => {
        if (!idSet.has(s.id)) return s;
        changedIds.push(s.id);
        return { ...s, locked: command.locked !== undefined ? command.locked : !s.locked };
      });
      return { ok: true, document: { ...doc, shapes: nextShapes }, issues: [], changedIds };
    }

    case "widget.toggleVisible": {
      const idSet = new Set(command.ids);
      const changedIds: string[] = [];
      const nextShapes = doc.shapes.map((s) => {
        if (!idSet.has(s.id)) return s;
        changedIds.push(s.id);
        const currentVisible = s.visible !== false;
        return { ...s, visible: command.visible !== undefined ? command.visible : !currentVisible };
      });
      return { ok: true, document: { ...doc, shapes: nextShapes }, issues: [], changedIds };
    }

    case "widget.group": {
      const existingIds = new Set(doc.shapes.map((s) => s.id));
      const validIds = [...new Set(command.ids.filter((id) => existingIds.has(id)))];
      if (validIds.length < 2) {
        return {
          ok: false,
          document: doc,
          issues: [{ severity: "error", code: "GROUP_MIN_2", message: "그룹화하려면 2개 이상의 객체가 필요합니다." }],
          changedIds: [],
        };
      }
      const groupId = command.groupId || `grp_${Date.now().toString(36)}`;
      const nextGroups = { ...(doc.editorGroups ?? {}), [groupId]: validIds };
      return { ok: true, document: { ...doc, editorGroups: nextGroups }, issues: [], changedIds: validIds };
    }

    case "widget.ungroup": {
      if (!doc.editorGroups || !doc.editorGroups[command.groupId]) {
        return { ok: false, document: doc, issues: [], changedIds: [] };
      }
      const members = doc.editorGroups[command.groupId];
      const nextGroups = { ...doc.editorGroups };
      delete nextGroups[command.groupId];
      return {
        ok: true,
        document: { ...doc, editorGroups: Object.keys(nextGroups).length > 0 ? nextGroups : undefined },
        issues: [],
        changedIds: members,
      };
    }

    case "widget.align": {
      const targets = doc.shapes.filter((s) => command.ids.includes(s.id) && !s.locked);
      if (targets.length < 2) return { ok: true, document: doc, issues: [], changedIds: [] };
      const minX = Math.min(...targets.map((s) => s.x));
      const maxX = Math.max(...targets.map((s) => s.x + shapeWidth(s)));
      const minY = Math.min(...targets.map((s) => s.y));
      const maxY = Math.max(...targets.map((s) => s.y + shapeHeight(s)));
      const centerX = (minX + maxX) / 2;
      const middleY = (minY + maxY) / 2;

      const idSet = new Set(targets.map((t) => t.id));
      const nextShapes = doc.shapes.map((s) => {
        if (!idSet.has(s.id)) return s;
        const w = shapeWidth(s);
        const h = shapeHeight(s);
        if (command.mode === "left") return { ...s, x: Math.round(minX) };
        if (command.mode === "right") return { ...s, x: Math.round(maxX - w) };
        if (command.mode === "center") return { ...s, x: Math.round(centerX - w / 2) };
        if (command.mode === "top") return { ...s, y: Math.round(minY) };
        if (command.mode === "bottom") return { ...s, y: Math.round(maxY - h) };
        return { ...s, y: Math.round(middleY - h / 2) };
      });
      return { ok: true, document: { ...doc, shapes: nextShapes }, issues: [], changedIds: [...idSet] };
    }
  }
}
