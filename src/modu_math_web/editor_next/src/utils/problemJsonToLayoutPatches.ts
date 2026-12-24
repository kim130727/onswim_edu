import { avatarConfigToDslFields, isAvatarUri, parseAvatarUri } from "../konva_editor/avatar/avatarParts";
import { iconConfigToDslFields, isIconUri, parseIconUri } from "../konva_editor/icons/mathIconCatalog";
import type { LayoutPatch } from "../api/editorApi";
import type {
  BasicShapeObject,
  ImageObject,
  MathTextObject,
  PathObject,
  ProblemJson,
  ProblemObject,
  TableObject,
} from "../types/problem";
import { parseFractionLatex } from "../konva_editor/converters";
import { offsetPathData } from "./pathData";

export function problemJsonToLayoutPatches(base: ProblemJson, next: ProblemJson): LayoutPatch[] {
  const baseObjects = new Map(base.objects.map((object) => [object.id, object]));
  const nextObjects = new Map(next.objects.map((object) => [object.id, object]));
  const patches: LayoutPatch[] = canvasPatches(base, next);

  for (const object of next.objects) {
    const baseObject = baseObjects.get(object.id);
    patches.push(...objectPatches(baseObject, object, base.objects));
  }

  for (const object of base.objects) {
    if (!nextObjects.has(object.id)) {
      patches.push(...deletePatches(object));
    }
  }

  const before = base.editor_groups ?? {};
  const after = next.editor_groups ?? {};
  for (const target of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (!target.startsWith("editor.")) continue;
    const members = after[target];
    if (JSON.stringify(before[target]) === JSON.stringify(members)) continue;
    if (before[target]) patches.push({ target, op: "ungroup" });
    if (members) patches.push({ target, op: "group", value: { member_ids: members, role: "custom" } });
  }
  return patches;
}

function canvasPatches(base: ProblemJson, next: ProblemJson): LayoutPatch[] {
  if (base.canvas.width === next.canvas.width && base.canvas.height === next.canvas.height) return [];
  return [
    {
      target: "__canvas__",
      op: "update",
      value: {
        width: round(next.canvas.width),
        height: round(next.canvas.height),
      },
    },
  ];
}

function objectPatches(baseObject: ProblemObject | undefined, object: ProblemObject, baseObjects: ProblemObject[]): LayoutPatch[] {
  if (object.type === "table") {
    const regionId = inferRegionId(object, baseObjects);
    if (baseObject?.type === "table") return tableUpdatePatches(baseObject, object, regionId);
    return tableSlotPatches(object, new Set(), regionId);
  }
  if (!baseObject) return [addPatch(object, inferRegionId(object, baseObjects))];
  const patch = updatePatch(baseObject, object);
  return patch ? [patch] : [];
}

function deletePatches(object: ProblemObject): LayoutPatch[] {
  if (object.type === "table") {
    return (object.props.sourceSlotIds ?? tableSlotIds(object)).map((target) => ({ target, op: "delete" as const }));
  }
  if (object.type === "math_text" && Array.isArray(object.props.sourceSlotIds) && object.props.sourceSlotIds.length) {
    return object.props.sourceSlotIds.map((target) => ({ target, op: "delete" as const }));
  }
  return [{ target: object.id, op: "delete" }];
}

function updatePatch(baseObject: ProblemObject, object: ProblemObject): LayoutPatch | null {
  const nextFields = updateValue(baseObject, object);
  const value = changedFields(updateValue(baseObject, baseObject), nextFields);
  if (!Object.keys(value).length) return null;
  if (typeof value.semantic_role === "string" && value.semantic_role.trim() && !value.semantic_role_source) {
    value.semantic_role_source = "explicit";
  }
  // Composite fraction objects map to `.whole/.num/.bar/.den` sub-slots on the
  // backend, so send the full geometry and text whenever any field changes.
  const isCompositeFraction =
    baseObject.type === "math_text" &&
    Array.isArray(baseObject.props.sourceSlotIds) &&
    baseObject.props.sourceSlotIds.length > 0;
  const patchValue = isCompositeFraction ? { ...nextFields, ...value } : value;
  return {
    target: object.id,
    op: "update",
    value: patchValue,
  };
}

function addPatch(object: ProblemObject, regionId?: string): LayoutPatch {
  const value = addValue(object);
  if (regionId) value.region_id = regionId;
  return {
    target: object.id,
    op: "add",
    value,
  };
}

function inferRegionId(object: ProblemObject, baseObjects: ProblemObject[]): string | undefined {
  const explicit = sourceRegionId(object);
  if (explicit) return explicit;

  const center = objectCenter(object);
  let best: { regionId: string; distance: number } | null = null;
  for (const candidate of baseObjects) {
    const regionId = sourceRegionId(candidate);
    if (!regionId) continue;
    const candidateCenter = objectCenter(candidate);
    const dx = center.x - candidateCenter.x;
    const dy = center.y - candidateCenter.y;
    const distance = dx * dx + dy * dy;
    if (!best || distance < best.distance) best = { regionId, distance };
  }
  return best?.regionId;
}

function sourceRegionId(object: ProblemObject): string | undefined {
  const value = object.props.sourceRegionId;
  return typeof value === "string" && value ? value : undefined;
}

function objectCenter(object: ProblemObject): { x: number; y: number } {
  const box = objectBounds(object);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

function objectBounds(object: ProblemObject): { x: number; y: number; width: number; height: number } {
  switch (object.type) {
    case "math_text":
      return { x: object.x, y: object.y, width: object.props.width ?? 1, height: object.props.height ?? object.props.fontSize ?? 1 };
    case "basic_shape":
      return { x: object.x, y: object.y, width: object.props.width, height: object.props.height };
    case "image":
      return { x: object.x, y: object.y, width: object.props.width, height: object.props.height };
    case "path":
      return { x: object.x, y: object.y, width: object.props.width, height: object.props.height };
    case "table":
      return { x: object.x, y: object.y, width: sum(object.props.columnWidths), height: sum(object.props.rowHeights) };
    case "fraction_bar":
      return { x: object.x, y: object.y, width: object.props.width, height: object.props.height };
    case "number_line":
      return { x: object.x, y: object.y, width: object.props.width, height: 1 };
    case "group_objects":
      return { x: object.x, y: object.y, width: 1, height: 1 };
    case "interactive_widget":
      return { x: object.x, y: object.y, width: object.props.width, height: object.props.height };
  }
}

function updateValue(baseObject: ProblemObject, object: ProblemObject): Record<string, unknown> {
  switch (object.type) {
    case "math_text": {
      const isTextBoxTarget =
        object.props.sourceKind === "text_box" ||
        (baseObject.type === "math_text" && baseObject.props.sourceKind === "text_box");
      return mathTextFields(object, isTextBoxTarget);
    }
    case "basic_shape":
      return basicShapeFields(object);
    case "image":
      return imageFields(object);
    case "path":
      return pathFields(object);
    case "fraction_bar":
      return {
        x: round(object.x),
        y: round(object.y),
        denominator: object.props.denominator,
        colored: object.props.colored,
        width: round(object.props.width),
        height: round(object.props.height),
      };
    case "number_line":
      return {
        x: round(object.x),
        y: round(object.y),
        start: object.props.start,
        end: object.props.end,
        step: object.props.step,
        width: round(object.props.width),
      };
    case "group_objects":
      return {
        x: round(object.x),
        y: round(object.y),
        item: object.props.item,
        groups: object.props.groups,
        countPerGroup: object.props.countPerGroup,
        gap: object.props.gap,
      };
    case "table":
      return {
        move_dx: 0,
        move_dy: 0,
      };
    case "interactive_widget": {
      const fields: Record<string, unknown> = {
        x: round(object.x),
        y: round(object.y),
        width: round(object.props.width),
        height: round(object.props.height),
        widget: object.props.widget,
      };
      appendAnswerSlotFields(fields, object.props);
      return fields;
    }
  }
}

function addValue(object: ProblemObject): Record<string, unknown> {
  switch (object.type) {
    case "math_text": {
      const isTextBox =
        object.props.sourceKind === "text_box" ||
        Boolean(parseFractionLatex(object.props.latex || object.props.text));
      return {
        kind: isTextBox ? "text_box" : "text",
        content: mathTextFields(object, isTextBox),
      };
    }
    case "basic_shape":
      if (object.props.shape === "line") {
        return {
          kind: "line",
          content: basicShapeFields(object),
        };
      }
      if (object.props.shape === "ellipse") {
        return {
          kind: "circle",
          content: basicShapeFields(object),
        };
      }
      return {
        kind: "rect",
        content: basicShapeFields(object),
      };
    case "image":
      if (isIconUri(object.props.src)) {
        return {
          kind: "icon",
          content: iconFields(object),
        };
      }
      if (isAvatarUri(object.props.src)) {
        return {
          kind: "avatar",
          content: avatarFields(object),
        };
      }
      return {
        kind: "image",
        content: imageFields(object),
      };
    case "path":
      return {
        kind: "path",
        content: pathFields(object),
      };
    case "table":
      return {
        kind: "rect",
        content: tableOuterFields(object),
      };
    case "interactive_widget": {
      const fields: Record<string, unknown> = {
        x: round(object.x),
        y: round(object.y),
        width: round(object.props.width),
        height: round(object.props.height),
        widget: object.props.widget,
      };
      appendAnswerSlotFields(fields, object.props);
      return {
        kind: "interactive_widget",
        content: fields,
      };
    }
    default:
      return {
        kind: "text_box",
        content: {
          text: object.id,
          x: round(object.x),
          y: round(object.y),
          width: 180,
          height: 48,
          font_size: 24,
        },
      };
  }
}

function mathTextFields(object: MathTextObject, includeBoxSize: boolean): Record<string, unknown> {
  const isFraction = Boolean(parseFractionLatex(object.props.latex || object.props.text));
  const fontSize = object.props.fontSize;
  const width = object.props.width ?? 280;
  const textAlign = object.props.textAlign ?? "left";
  const anchorX = textAlign === "center" ? object.x + width / 2 : textAlign === "right" ? object.x + width : object.x;
  const fields: Record<string, unknown> = {
    text: object.props.latex || object.props.text,
    x: round(anchorX),
    y: round(object.y + fontSize),
    font_size: round(fontSize),
    fill: object.props.color ?? "#111111",
  };

  if (includeBoxSize || isFraction) {
    fields.x = round(object.x);
    fields.y = round(object.y);
    fields.width = round(width);
    fields.height = round(object.props.height ?? Math.max(24, fontSize * 1.25));
    fields.align = textAlign;
    if (object.props.verticalAlign) {
      fields.valign = object.props.verticalAlign;
    }
    fields.line_height = object.props.lineHeight ?? 1.25;
    if (object.props.sourceKind === "text_box") {
      fields.kind = "text_box";
    }
  } else {
    if (textAlign !== "left") {
      fields.anchor = textAlign === "center" ? "middle" : "end";
    }
    fields.max_width = null;
  }

  if (object.props.fontFamily) fields.font_family = object.props.fontFamily;
  if (typeof object.props.semantic_role === "string") {
    fields.semantic_role = object.props.semantic_role;
  }
  if (object.props.semantic_role_source === "explicit" || object.props.semantic_role_source === "inferred") {
    fields.semantic_role_source = object.props.semantic_role_source;
  }
  appendAnswerSlotFields(fields, object.props);
  return fields;
}

function basicShapeFields(object: BasicShapeObject): Record<string, unknown> {
  if (object.props.shape === "line") {
    const fields: Record<string, unknown> = {
      x1: round(object.x),
      y1: round(object.y),
      x2: round(object.x + object.props.width),
      y2: round(object.y + object.props.height),
      stroke: object.props.stroke ?? "#111827",
      stroke_width: round(object.props.strokeWidth ?? 1),
    };
    fields.stroke_dasharray = object.props.strokeDasharray || null;
    appendAnswerSlotFields(fields, object.props);
    return fields;
  }

  if (object.props.shape === "ellipse") {
    const radius = Math.min(object.props.width, object.props.height) / 2;
    const fields: Record<string, unknown> = {
      cx: round(object.x + object.props.width / 2),
      cy: round(object.y + object.props.height / 2),
      r: round(radius),
      fill: object.props.fill ?? "none",
      stroke: object.props.stroke ?? "#111827",
      stroke_width: round(object.props.strokeWidth ?? 1),
    };
    fields.stroke_dasharray = object.props.strokeDasharray || null;
    appendAnswerSlotFields(fields, object.props);
    return fields;
  }

  const fields: Record<string, unknown> = {
    x: round(object.x),
    y: round(object.y),
    width: round(object.props.width),
    height: round(object.props.height),
    fill: object.props.fill ?? "none",
    stroke: object.props.stroke ?? "#111827",
    stroke_width: round(object.props.strokeWidth ?? 1),
  };
  fields.stroke_dasharray = object.props.strokeDasharray || null;
  appendAnswerSlotFields(fields, object.props);
  return fields;
}

function iconFields(object: ImageObject): Record<string, unknown> {
  const config = parseIconUri(object.props.src);
  const fields: Record<string, unknown> = {
    ...iconConfigToDslFields(config),
    x: round(object.x),
    y: round(object.y),
    width: round(object.props.width),
    height: round(object.props.height),
    preserve_aspect_ratio: object.props.preserveAspectRatio ?? "xMidYMid meet",
  };
  appendAnswerSlotFields(fields, object.props);
  return fields;
}

function avatarFields(object: ImageObject): Record<string, unknown> {
  const config = parseAvatarUri(object.props.src);
  const fields: Record<string, unknown> = {
    ...avatarConfigToDslFields(config),
    x: round(object.x),
    y: round(object.y),
    width: round(object.props.width),
    height: round(object.props.height),
    preserve_aspect_ratio: object.props.preserveAspectRatio ?? "xMidYMid meet",
  };
  appendAnswerSlotFields(fields, object.props);
  return fields;
}

function imageFields(object: ImageObject): Record<string, unknown> {
  if (isIconUri(object.props.src)) {
    return iconFields(object);
  }
  if (isAvatarUri(object.props.src)) {
    return avatarFields(object);
  }
  const fields: Record<string, unknown> = {
    href: dslImageHref(object.props.src),
    x: round(object.x),
    y: round(object.y),
    width: round(object.props.width),
    height: round(object.props.height),
    preserve_aspect_ratio: object.props.preserveAspectRatio ?? "xMidYMid meet",
  };
  appendAnswerSlotFields(fields, object.props);
  return fields;
}

function pathFields(object: PathObject): Record<string, unknown> {
  const fields: Record<string, unknown> = {
    d: offsetPathData(object.props.d, object.x, object.y),
    fill: object.props.fill ?? "none",
    stroke: object.props.stroke ?? "#111827",
    stroke_width: round(object.props.strokeWidth ?? 1),
  };
  fields.stroke_dasharray = object.props.strokeDasharray || null;
  appendAnswerSlotFields(fields, object.props);
  return fields;
}

function appendAnswerSlotFields(fields: Record<string, unknown>, props: Record<string, unknown>): void {
  fields.interaction = isRecord(props.interaction) ? props.interaction : null;
  fields.input_style = isRecord(props.input_style) ? props.input_style : null;
  fields.flow_block = typeof props.flow_block === "string" && props.flow_block.trim() ? props.flow_block.trim() : null;
  fields.opacity =
    typeof props.opacity === "number" && Number.isFinite(props.opacity) && props.opacity >= 0 && props.opacity < 1
      ? Math.round(props.opacity * 1000) / 1000
      : null;
}

function changedFields(base: Record<string, unknown>, next: Record<string, unknown>): Record<string, unknown> {
  const value: Record<string, unknown> = {};
  for (const [key, nextValue] of Object.entries(next)) {
    if (!samePatchValue(base[key], nextValue)) value[key] = nextValue;
  }
  return value;
}

function samePatchValue(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function tableUpdatePatches(base: TableObject, next: TableObject, regionId?: string): LayoutPatch[] {
  if (!tableStructureChanged(base, next)) {
    const dx = next.x - base.x;
    const dy = next.y - base.y;
    if (Math.abs(dx) < 0.001 && Math.abs(dy) < 0.001) return [];
    return [
      {
        target: next.id,
        op: "update",
        value: {
          move_dx: round(dx),
          move_dy: round(dy),
        },
      },
    ];
  }

  const existingIds = new Set(base.props.sourceSlotIds ?? tableSlotIds(base));
  const patches = tableSlotPatches(next, existingIds, regionId);
  const nextIds = new Set(patches.map((patch) => patch.target));
  for (const id of existingIds) {
    if (!nextIds.has(id)) {
      patches.push({ target: id, op: "delete" });
    }
  }
  return patches;
}

function tableSlotPatches(object: TableObject, existingIds: Set<string>, regionId?: string): LayoutPatch[] {
  const patches: LayoutPatch[] = [];
  const pushSlot = (target: string, kind: "rect" | "line" | "text_box" | "text", content: Record<string, unknown>) => {
    if (existingIds.has(target)) {
      patches.push({ target, op: "update", value: content });
    } else {
      const value: Record<string, unknown> = { kind, content };
      if (regionId) value.region_id = regionId;
      patches.push({ target, op: "add", value });
    }
  };

  pushSlot(`${object.id}.outer`, "rect", tableOuterFields(object));

  const xEdges = tableEdges(object.x, object.props.columnWidths);
  const yEdges = tableEdges(object.y, object.props.rowHeights);
  const tableWidth = sum(object.props.columnWidths);
  const tableHeight = sum(object.props.rowHeights);

  // Per-cell background shading (rendered behind grid lines & cell text)
  for (const cell of object.props.cells) {
    if (!cell.fill || cell.fill === "none" || cell.fill === "transparent") continue;
    const left = xEdges[cell.col - 1];
    const right = xEdges[cell.col];
    const top = yEdges[cell.row - 1];
    const bottom = yEdges[cell.row];
    if (left === undefined || right === undefined || top === undefined || bottom === undefined) continue;
    pushSlot(`${object.id}.bg_r${cell.row}c${cell.col}`, "rect", {
      x: round(left),
      y: round(top),
      width: round(Math.max(1, right - left)),
      height: round(Math.max(1, bottom - top)),
      fill: cell.fill,
      stroke: "none",
      stroke_width: 0,
    });
  }

  for (let index = 1; index < xEdges.length - 1; index += 1) {
    const target = `${object.id}.v${index}`;
    const isRect = object.props.dividerKinds?.[target] === "rect";
    pushSlot(
      target,
      isRect ? "rect" : "line",
      isRect
        ? tableVerticalRectDividerFields(object, xEdges[index], tableHeight)
        : tableVerticalLineDividerFields(object, xEdges[index], tableHeight),
    );
  }

  for (let index = 1; index < yEdges.length - 1; index += 1) {
    const target = `${object.id}.h${index}`;
    const isRect = object.props.dividerKinds?.[target] === "rect";
    pushSlot(
      target,
      isRect ? "rect" : "line",
      isRect
        ? tableHorizontalRectDividerFields(object, yEdges[index], tableWidth)
        : tableHorizontalLineDividerFields(object, yEdges[index], tableWidth),
    );
  }

  for (const cell of object.props.cells) {
    const left = xEdges[cell.col - 1];
    const right = xEdges[cell.col];
    const top = yEdges[cell.row - 1];
    const bottom = yEdges[cell.row];
    if (left === undefined || right === undefined || top === undefined || bottom === undefined) continue;
    const fontSize = cell.fontSize || 20;
    const target = `${object.id}.r${cell.row}c${cell.col}`;
    const align = cell.align ?? "center";
    if (existingIds.has(target)) {
      const anchor = align === "left" ? "start" : align === "right" ? "end" : "middle";
      const anchorX = align === "left" ? left + 8 : align === "right" ? right - 8 : (left + right) / 2;
      patches.push({
        target,
        op: "update",
        value: {
          text: cell.text,
          x: round(anchorX),
          y: round(Math.max(top + fontSize, top + (bottom - top - fontSize) / 2 + fontSize)),
          font_size: round(fontSize),
          max_width: round(Math.max(8, right - left - 12)),
          anchor,
          align,
          fill: cell.color || "#111827",
        },
      });
    } else if (cell.text.trim() !== "") {
      pushSlot(target, "text_box", {
        text: cell.text,
        x: round(left + 4),
        y: round(top + 2),
        width: round(Math.max(12, right - left - 8)),
        height: round(Math.max(16, bottom - top - 4)),
        font_size: round(fontSize),
        align,
        valign: "middle",
        line_height: 1.25,
        fill: cell.color || "#111827",
      });
    }
  }

  return patches;
}

function tableOuterFields(object: TableObject): Record<string, unknown> {
  return {
    x: round(object.x),
    y: round(object.y),
    width: round(sum(object.props.columnWidths)),
    height: round(sum(object.props.rowHeights)),
    fill: object.props.fill ?? "#ffffff",
    stroke: object.props.stroke ?? "#111827",
    stroke_width: round(object.props.strokeWidth ?? 1),
  };
}

function tableVerticalLineDividerFields(object: TableObject, x: number, tableHeight: number): Record<string, unknown> {
  return {
    x1: round(x),
    y1: round(object.y),
    x2: round(x),
    y2: round(object.y + tableHeight),
    stroke: object.props.stroke ?? "#111827",
    stroke_width: round(object.props.strokeWidth ?? 1),
  };
}

function tableHorizontalLineDividerFields(object: TableObject, y: number, tableWidth: number): Record<string, unknown> {
  return {
    x1: round(object.x),
    y1: round(y),
    x2: round(object.x + tableWidth),
    y2: round(y),
    stroke: object.props.stroke ?? "#111827",
    stroke_width: round(object.props.strokeWidth ?? 1),
  };
}

function tableVerticalRectDividerFields(object: TableObject, x: number, tableHeight: number): Record<string, unknown> {
  const thickness = Math.max(1, object.props.strokeWidth ?? 1);
  return {
    x: round(x - thickness / 2),
    y: round(object.y),
    width: round(thickness),
    height: round(tableHeight),
    fill: object.props.stroke ?? "#111827",
    stroke: "none",
  };
}

function tableHorizontalRectDividerFields(object: TableObject, y: number, tableWidth: number): Record<string, unknown> {
  const thickness = Math.max(1, object.props.strokeWidth ?? 1);
  return {
    x: round(object.x),
    y: round(y - thickness / 2),
    width: round(tableWidth),
    height: round(thickness),
    fill: object.props.stroke ?? "#111827",
    stroke: "none",
  };
}

function tableSlotIds(object: TableObject): string[] {
  const ids = [`${object.id}.outer`];
  for (let col = 1; col < object.props.columnWidths.length; col += 1) ids.push(`${object.id}.v${col}`);
  for (let row = 1; row < object.props.rowHeights.length; row += 1) ids.push(`${object.id}.h${row}`);
  for (const cell of object.props.cells) {
    if (cell.fill && cell.fill !== "none" && cell.fill !== "transparent") {
      ids.push(`${object.id}.bg_r${cell.row}c${cell.col}`);
    }
    ids.push(`${object.id}.r${cell.row}c${cell.col}`);
  }
  return ids;
}

function tableStructureChanged(base: TableObject, next: TableObject): boolean {
  return (
    !numberArrayEqual(base.props.columnWidths, next.props.columnWidths) ||
    !numberArrayEqual(base.props.rowHeights, next.props.rowHeights) ||
    JSON.stringify(base.props.cells) !== JSON.stringify(next.props.cells) ||
    (base.props.fill ?? "#ffffff") !== (next.props.fill ?? "#ffffff") ||
    (base.props.stroke ?? "#111827") !== (next.props.stroke ?? "#111827") ||
    (base.props.strokeWidth ?? 1) !== (next.props.strokeWidth ?? 1)
  );
}

function tableEdges(start: number, spans: number[]): number[] {
  const edges = [start];
  for (const span of spans) edges.push(edges[edges.length - 1] + span);
  return edges;
}

function numberArrayEqual(left: number[], right: number[]): boolean {
  if (left.length !== right.length) return false;
  return left.every((value, index) => Math.abs(value - right[index]) < 0.001);
}

function sum(values: number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

function dslImageHref(src: string): string {
  if (!src.startsWith("/api/editor/assets/")) return src;
  const parts = src.split("/");
  return decodeURIComponent(parts[parts.length - 1] ?? src);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function round(value: number): number {
  return Math.round(value * 1000) / 1000;
}
