import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";
import { fileURLToPath } from "node:url";

const [cmdBuild, histBuild, regBuild, convBuild, mcpBuild] = await Promise.all([
  build({ entryPoints: [fileURLToPath(new URL("../src/editor_v2/core/commands.ts", import.meta.url))], bundle: true, write: false, format: "esm" }),
  build({ entryPoints: [fileURLToPath(new URL("../src/editor_v2/core/history.ts", import.meta.url))], bundle: true, write: false, format: "esm" }),
  build({ entryPoints: [fileURLToPath(new URL("../src/editor_v2/widgets/registry.ts", import.meta.url))], bundle: true, write: false, format: "esm" }),
  build({ entryPoints: [fileURLToPath(new URL("../src/konva_editor/converters.ts", import.meta.url))], bundle: true, write: false, format: "esm" }),
  build({ entryPoints: [fileURLToPath(new URL("../src/editor_v2/adapters/mcpCommandBridge.ts", import.meta.url))], bundle: true, write: false, format: "esm" }),
]);

const { executeCommand } = await import(`data:text/javascript;base64,${Buffer.from(cmdBuild.outputFiles[0].text).toString("base64")}`);
const { canRedo, canUndo, commitHistory, createHistory, redoHistory, undoHistory } = await import(
  `data:text/javascript;base64,${Buffer.from(histBuild.outputFiles[0].text).toString("base64")}`
);
const { defaultWidgetRegistry } = await import(`data:text/javascript;base64,${Buffer.from(regBuild.outputFiles[0].text).toString("base64")}`);
const { editorDocumentToProblemJson } = await import(`data:text/javascript;base64,${Buffer.from(convBuild.outputFiles[0].text).toString("base64")}`);
const { commandToMcpPatches, validateMcpStageEnvelope, isConflictError } = await import(
  `data:text/javascript;base64,${Buffer.from(mcpBuild.outputFiles[0].text).toString("base64")}`
);

function makeBaseDoc() {
  return {
    id: "test_problem_001",
    title: "테스트 문항",
    canvas: { width: 640, height: 640 },
    shapes: [],
  };
}

test("WidgetRegistry creates and searches representative widgets cleanly", () => {
  const frac = defaultWidgetRegistry.get("proper_fraction");
  assert.ok(frac, "proper_fraction should be registered");
  const shapes = frac.create({ x: 100, y: 120, idSeed: "t1" });
  assert.equal(shapes.length, 1);
  assert.equal(shapes[0].type, "math");
  assert.equal(shapes[0].latex, "\\frac{1}{2}");

  const va = defaultWidgetRegistry.get("vertical_arithmetic");
  assert.ok(va);
  assert.equal(va.create({ idSeed: "va1" }).length, 4);

  const searchHits = defaultWidgetRegistry.search("분수");
  assert.ok(searchHits.some((w) => w.id === "proper_fraction"));
  assert.ok(searchHits.some((w) => w.id === "mixed_fraction"));
});

test("executeCommand supports insert, move, resize, update, lock guard, group, and batch atomicity", () => {
  let doc = makeBaseDoc();
  const rect = defaultWidgetRegistry.get("rect").create({ x: 100, y: 100, idSeed: "r1" })[0];
  const circle = defaultWidgetRegistry.get("circle").create({ x: 240, y: 200, idSeed: "c1" })[0];

  const ins = executeCommand(doc, { type: "widget.insert", shapes: [rect, circle] });
  assert.equal(ins.ok, true);
  assert.equal(ins.document.shapes.length, 2);
  doc = ins.document;

  const moved = executeCommand(doc, { type: "widget.move", ids: [rect.id], dx: 25, dy: -10 });
  assert.equal(moved.ok, true);
  assert.equal(moved.document.shapes[0].x, 125);
  assert.equal(moved.document.shapes[0].y, 90);
  doc = moved.document;

  const locked = executeCommand(doc, { type: "widget.toggleLock", ids: [rect.id], locked: true });
  assert.equal(locked.ok, true);
  doc = locked.document;

  const blockedUpdate = executeCommand(doc, {
    type: "widget.update",
    id: rect.id,
    patch: { x: 999 },
  });
  assert.equal(blockedUpdate.ok, false);
  assert.equal(blockedUpdate.issues[0].code, "LOCKED");

  const failedBatch = executeCommand(doc, {
    type: "widget.batch",
    commands: [
      { type: "widget.move", ids: [circle.id], dx: 50, dy: 50 },
      { type: "widget.update", id: rect.id, patch: { x: 500 } },
    ],
  });
  assert.equal(failedBatch.ok, false);
  assert.equal(failedBatch.document.shapes[1].x, 240);

  const grouped = executeCommand(doc, {
    type: "widget.group",
    ids: [rect.id, circle.id],
    groupId: "g_test",
  });
  assert.equal(grouped.ok, true);
  assert.deepEqual(grouped.document.editorGroups?.g_test, [rect.id, circle.id]);

  const ungrouped = executeCommand(grouped.document, {
    type: "widget.ungroup",
    groupId: "g_test",
  });
  assert.equal(ungrouped.ok, true);
  assert.equal(ungrouped.document.editorGroups, undefined);
});

test("History engine supports commit, undo, redo, and future truncation", () => {
  const base = makeBaseDoc();
  let hist = createHistory(base);
  assert.equal(canUndo(hist), false);
  assert.equal(canRedo(hist), false);

  const shape1 = defaultWidgetRegistry.get("text").create({ idSeed: "txt1" })[0];
  const step1 = executeCommand(hist.present, { type: "widget.insert", shapes: [shape1] });
  hist = commitHistory(hist, step1.document, "insert text");
  assert.equal(canUndo(hist), true);
  assert.equal(hist.present.shapes.length, 1);

  const step2 = executeCommand(hist.present, { type: "widget.move", ids: [shape1.id], dx: 40, dy: 20 });
  hist = commitHistory(hist, step2.document, "move text");
  assert.equal(hist.present.shapes[0].x, 160);

  hist = undoHistory(hist);
  assert.equal(hist.present.shapes[0].x, 120);
  assert.equal(canRedo(hist), true);

  hist = redoHistory(hist);
  assert.equal(hist.present.shapes[0].x, 160);
  assert.equal(canRedo(hist), false);
});

test("Lossless round-trip preserves unsupported ProblemObject types when saving V2 edits", () => {
  const baseProblem = {
    id: "lossless_001",
    title: "무손실 검증",
    canvas: { width: 640, height: 640 },
    objects: [
      { id: "fb_1", type: "fraction_bar", x: 40, y: 40, props: { denominator: 4, colored: 3, width: 200, height: 40 } },
      { id: "nl_1", type: "number_line", x: 40, y: 120, props: { start: 0, end: 10, step: 1, width: 300 } },
    ],
  };
  let doc = makeBaseDoc();
  const table = defaultWidgetRegistry.get("table_2x2").create({ idSeed: "t_save" })[0];
  doc = executeCommand(doc, { type: "widget.insert", shapes: [table] }).document;

  const saved = editorDocumentToProblemJson(doc, baseProblem);
  assert.ok(saved.objects.some((o) => o.id === "fb_1" && o.type === "fraction_bar"));
  assert.ok(saved.objects.some((o) => o.id === "nl_1" && o.type === "number_line"));
  assert.ok(saved.objects.some((o) => o.id === table.id && o.type === "table"));
});

test("MCP command bridge converts V2 commands to LayoutPatch[] and enforces envelope + conflict guards", () => {
  const baseProblem = {
    id: "mcp_001",
    title: "MCP 브리지 검증",
    canvas: { width: 640, height: 640 },
    objects: [],
  };
  const doc = makeBaseDoc();
  const textShape = defaultWidgetRegistry.get("text").create({ x: 80, y: 90, idSeed: "m1" })[0];

  const bridged = commandToMcpPatches(doc, baseProblem, {
    type: "widget.insert",
    shapes: [textShape],
  });
  assert.equal(bridged.ok, true);
  assert.ok(bridged.patches.length > 0, "should produce layout patches for MCP/server");

  const validIssues = validateMcpStageEnvelope({
    editor_id: "mcp_001",
    parent_revision: 1,
    expected_version: "a".repeat(32),
    actor_type: "mcp",
    patches: bridged.patches,
  });
  assert.equal(validIssues.length, 0);

  const invalidIssues = validateMcpStageEnvelope({
    editor_id: "",
    parent_revision: -1,
    expected_version: 123,
    patches: Array.from({ length: 81 }, () => ({ op: "update", target: "x", value: {} })),
  });
  assert.ok(invalidIssues.some((i) => i.code === "MISSING_EDITOR_ID"));
  assert.ok(invalidIssues.some((i) => i.code === "INVALID_PARENT_REVISION"));
  assert.ok(invalidIssues.some((i) => i.code === "TOO_MANY_PATCHES"));

  assert.equal(isConflictError({ status: 409 }), true);
  assert.equal(isConflictError(new Error("HTTP 409 Conflict")), true);
  assert.equal(isConflictError(new Error("Network timeout")), false);
});
