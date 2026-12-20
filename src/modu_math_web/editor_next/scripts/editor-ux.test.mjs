import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";
import { fileURLToPath } from "node:url";
import { editorNodeEsbuildOptions } from "./node-esbuild-options.mjs";

const [polyBuild, alignBuild, layerBuild, groupBuild, convBuild, styleBuild] = await Promise.all([
  build({ entryPoints: [fileURLToPath(new URL("../src/konva_editor/editor_ux/polygonVertices.ts", import.meta.url))], bundle: true, write: false, format: "esm" }),
  build({ entryPoints: [fileURLToPath(new URL("../src/konva_editor/editor_ux/alignDistribute.ts", import.meta.url))], bundle: true, write: false, format: "esm" }),
  build({ entryPoints: [fileURLToPath(new URL("../src/konva_editor/editor_ux/layerOrder.ts", import.meta.url))], bundle: true, write: false, format: "esm" }),
  build({ entryPoints: [fileURLToPath(new URL("../src/konva_editor/editor_ux/editorGroups.ts", import.meta.url))], bundle: true, write: false, format: "esm" }),
  build({ ...editorNodeEsbuildOptions, entryPoints: [fileURLToPath(new URL("../src/konva_editor/converters.ts", import.meta.url))], bundle: true, write: false, format: "esm", platform: "browser" }),
  build({ entryPoints: [fileURLToPath(new URL("../src/konva_editor/editor_ux/shapeStyle.ts", import.meta.url))], bundle: true, write: false, format: "esm" }),
]);

const { extractPolygonVertices, updatePolygonVertex, insertPolygonVertex, removePolygonVertex } = await import(
  `data:text/javascript;base64,${Buffer.from(polyBuild.outputFiles[0].text).toString("base64")}`
);
const { alignShapes, distributeShapes } = await import(
  `data:text/javascript;base64,${Buffer.from(alignBuild.outputFiles[0].text).toString("base64")}`
);
const { reorderShapes } = await import(
  `data:text/javascript;base64,${Buffer.from(layerBuild.outputFiles[0].text).toString("base64")}`
);
const { groupShapeIds, ungroupShapeIds, expandSelectionWithGroups, pruneDeletedFromGroups } = await import(
  `data:text/javascript;base64,${Buffer.from(groupBuild.outputFiles[0].text).toString("base64")}`
);
const { editorDocumentToProblemJson } = await import(
  `data:text/javascript;base64,${Buffer.from(convBuild.outputFiles[0].text).toString("base64")}`
);
const {
  DEFAULT_SHAPE_STYLE,
  STYLE_COLORS,
  applyStylePatch,
  applyStyleToNewShape,
  parseDash,
  readSelectionStyle,
} = await import(
  `data:text/javascript;base64,${Buffer.from(styleBuild.outputFiles[0].text).toString("base64")}`
);

test("polygonVertices extracts, updates, inserts, and removes vertices cleanly", () => {
  const tri = {
    id: "tri_1",
    type: "path",
    x: 100,
    y: 100,
    width: 100,
    height: 80,
    d: "M 50 0 L 100 80 L 0 80 Z",
  };
  const extracted = extractPolygonVertices(tri);
  assert.ok(extracted);
  assert.equal(extracted.closed, true);
  assert.equal(extracted.vertices.length, 3);

  const moved = updatePolygonVertex(tri, 0, { x: 150, y: 60 });
  assert.equal(moved.y, 60);
  assert.equal(moved.height, 120);

  const inserted = insertPolygonVertex(moved, 0, { x: 190, y: 120 });
  const parsed4 = extractPolygonVertices(inserted);
  assert.equal(parsed4?.vertices.length, 4);

  const removed = removePolygonVertex(inserted, 1);
  assert.ok(removed);
  assert.equal(extractPolygonVertices(removed)?.vertices.length, 3);
  assert.equal(removePolygonVertex(removed, 0), null); // cannot remove below 3 vertices
});

test("alignShapes and distributeShapes compute exact coordinates", () => {
  const shapes = [
    { id: "a", type: "rect", x: 10, y: 20, width: 40, height: 20 },
    { id: "b", type: "rect", x: 100, y: 60, width: 60, height: 20 },
    { id: "c", type: "rect", x: 250, y: 40, width: 40, height: 20 },
  ];

  const leftAligned = alignShapes(shapes, ["a", "b", "c"], "left");
  assert.deepEqual(leftAligned.map((s) => s.x), [10, 10, 10]);

  const topAligned = alignShapes(shapes, ["a", "b", "c"], "top");
  assert.deepEqual(topAligned.map((s) => s.y), [20, 20, 20]);

  // Distribute horizontally: span 10..290 (280px), sum widths=140, gap=(280-140)/2=70 => b.x = 10+40+70 = 120
  const distH = distributeShapes(shapes, ["a", "b", "c"], "horizontal");
  assert.deepEqual(distH.map((s) => s.x), [10, 120, 250]);
});

test("reorderShapes supports front, forward, backward, back", () => {
  const shapes = [{ id: "1" }, { id: "2" }, { id: "3" }, { id: "4" }];
  assert.deepEqual(reorderShapes(shapes, ["2"], "front").map((s) => s.id), ["1", "3", "4", "2"]);
  assert.deepEqual(reorderShapes(shapes, ["2"], "forward").map((s) => s.id), ["1", "3", "2", "4"]);
  assert.deepEqual(reorderShapes(shapes, ["3"], "backward").map((s) => s.id), ["1", "3", "2", "4"]);
  assert.deepEqual(reorderShapes(shapes, ["3"], "back").map((s) => s.id), ["3", "1", "2", "4"]);
});

test("editorGroups manages grouping, isolation, and deletion pruning without mutating shapes", () => {
  const { groups, groupId } = groupShapeIds({}, ["s1", "s2"]);
  assert.ok(groupId);
  assert.deepEqual(expandSelectionWithGroups(groups, ["s1"]), ["s1", "s2"]);
  assert.deepEqual(expandSelectionWithGroups(groups, ["s1"], groupId), ["s1"]);

  const pruned = pruneDeletedFromGroups(groups, new Set(["s1"]));
  assert.deepEqual(pruned, {});

  const ungrouped = ungroupShapeIds(groups, ["s2"]);
  assert.deepEqual(ungrouped, {});
});

test("editorDocumentToProblemJson leaks zero editor-only overlay, snap, or group metadata", () => {
  const baseProblem = {
    id: "iso_test",
    title: "Isolation Check",
    canvas: { width: 640, height: 640 },
    objects: [],
  };
  const editorDoc = {
    id: "iso_test",
    title: "Isolation Check",
    canvas: { width: 640, height: 640 },
    shapes: [
      { id: "r1", type: "rect", x: 50, y: 50, width: 100, height: 60, fill: "#ffffff", stroke: "#1E293B", strokeWidth: 1.5 },
      { id: "l1", type: "line", x: 50, y: 150, points: [0, 0, 100, 0], stroke: "#2F6FED", strokeWidth: 2 },
    ],
  };
  const exported = editorDocumentToProblemJson(editorDoc, baseProblem);
  const raw = JSON.stringify(exported);
  assert.equal(raw.includes("snapGuide"), false);
  assert.equal(raw.includes("editorGroup"), false);
  assert.equal(raw.includes("selectionRect"), false);
  assert.equal(raw.includes("hover"), false);
  assert.equal(exported.objects.length, 2);
});

test("shapeStyle applies default, semi-fill tint recalculation, dash scaling, text, locked/widgets, and mixed selection", () => {
  const colorByKey = Object.fromEntries(STYLE_COLORS.map((c) => [c.key, c]));

  // 1. Default style on new rect & text
  const newRect = applyStyleToNewShape(
    { id: "r_new", type: "rect", x: 10, y: 10, width: 80, height: 50 },
    DEFAULT_SHAPE_STYLE,
  );
  assert.equal(newRect.stroke, "#1E293B");
  assert.equal(newRect.strokeWidth, 1.5);
  assert.equal(newRect.fill, "#ffffff");
  assert.equal(newRect.strokeDasharray, undefined);

  const newText = applyStyleToNewShape(
    { id: "t_new", type: "text", x: 10, y: 10, text: "Hi", fontSize: 16 },
    DEFAULT_SHAPE_STYLE,
  );
  assert.equal(newText.fontSize, 30);
  assert.equal(newText.fill, "#1E293B");

  // 2. Semi fill recalculates tint on subsequent color change
  const blueSemi = applyStylePatch(newRect, { color: "blue", fill: "semi" });
  assert.equal(blueSemi.stroke, colorByKey.blue.stroke);
  assert.equal(blueSemi.fill, colorByKey.blue.tint);
  const redSemi = applyStylePatch(blueSemi, { color: "red" });
  assert.equal(redSemi.stroke, colorByKey.red.stroke);
  assert.equal(redSemi.fill, colorByKey.red.tint);

  // 3. Line ignores fill, dotted xl computes based on strokeWidth 4
  const lineBase = { id: "l1", type: "line", x: 0, y: 0, points: [0, 0, 100, 0], stroke: "#1E293B", strokeWidth: 1.5 };
  const lineNoFill = applyStylePatch(lineBase, { fill: "solid" });
  assert.equal("fill" in lineNoFill, false);
  const dottedLine = applyStylePatch(lineBase, { dash: "dotted", size: "xl" });
  assert.equal(dottedLine.strokeWidth, 4);
  assert.equal(parseDash(dottedLine.strokeDasharray, 4), "dotted");

  // 4. Text maps color->fill, size l->fontSize 40; Math maps color->color, size xl->fontSize 52
  const styledText = applyStylePatch(newText, { color: "green", size: "l" });
  assert.equal(styledText.fill, colorByKey.green.stroke);
  assert.equal(styledText.fontSize, 40);

  const styledMath = applyStylePatch(
    { id: "m1", type: "math", x: 0, y: 0, latex: "\\frac{1}{2}", width: 60, height: 60, fontSize: 30 },
    { color: "blue", size: "xl" },
  );
  assert.equal(styledMath.color, colorByKey.blue.stroke);
  assert.equal(styledMath.fontSize, 52);
  assert.equal(readSelectionStyle([styledMath]).color, "blue");

  // 5. Locked & interactiveWidget remain unchanged; table, baseTenBlock, image support their mapped style props
  const nonEditable = [
    { id: "locked_r", type: "rect", x: 0, y: 0, width: 20, height: 20, locked: true },
    { id: "w1", type: "interactiveWidget", x: 0, y: 0, width: 100, height: 100, widget: { kind: "graph_2d" } },
  ];
  for (const s of nonEditable) {
    assert.strictEqual(applyStylePatch(s, { color: "red", fill: "solid", dash: "dashed", size: "xl", opacity: 0.5 }), s);
  }

  // Hatch fill + opacity + color recalculation
  const hatchedBlue = applyStylePatch(newRect, { color: "blue", fill: "hatch", opacity: 0.6 });
  assert.equal(hatchedBlue.fill, `hatch:${colorByKey.blue.stroke}`);
  assert.equal(hatchedBlue.opacity, 0.6);
  const hatchedGreen = applyStylePatch(hatchedBlue, { color: "green" });
  assert.equal(hatchedGreen.fill, `hatch:${colorByKey.green.stroke}`);
  assert.equal(readSelectionStyle([hatchedGreen]).fill, "hatch");
  assert.equal(readSelectionStyle([hatchedGreen]).opacity, 0.6);

  // Table, BaseTenBlock, Image support
  const styledTable = applyStylePatch(
    { id: "tb1", type: "table", x: 0, y: 0, columnWidths: [50], rowHeights: [30], cells: [] },
    { color: "blue", fill: "semi", size: "l", opacity: 0.8 },
  );
  assert.equal(styledTable.stroke, colorByKey.blue.stroke);
  assert.equal(styledTable.fill, colorByKey.blue.tint);
  assert.equal(styledTable.strokeWidth, 2.5);
  assert.equal(styledTable.opacity, 0.8);

  const styledBlock = applyStylePatch(
    { id: "b1", type: "baseTenBlock", kind: "ten", x: 0, y: 0, width: 20, height: 60, depth: 10 },
    { color: "green", size: "l", opacity: 0.7 },
  );
  assert.equal(styledBlock.stroke, colorByKey.green.stroke);
  assert.ok(styledBlock.fill && styledBlock.topFill && styledBlock.sideFill);
  assert.equal(styledBlock.opacity, 0.7);

  const styledImg = applyStylePatch(
    { id: "img1", type: "image", x: 0, y: 0, src: "x.png", width: 50, height: 50 },
    { opacity: 0.5 },
  );
  assert.equal(styledImg.opacity, 0.5);

  // 6. readSelectionStyle handles mixed, uniform, and unsupported selections
  const mixed = readSelectionStyle([blueSemi, redSemi]);
  assert.equal(mixed.color, "mixed");
  assert.equal(mixed.fill, "semi");

  const uniform = readSelectionStyle([blueSemi, { ...blueSemi, id: "r2" }]);
  assert.equal(uniform.color, "blue");
  assert.equal(uniform.fill, "semi");

  const unsupported = readSelectionStyle(nonEditable);
  assert.deepEqual(unsupported, { color: null, fill: null, dash: null, size: null, opacity: null });

  // 7. Legacy "6 4" and "8 7" parse as dashed
  assert.equal(parseDash("6 4", 1.5), "dashed");
  assert.equal(parseDash("8 7", 1.5), "dashed");
});
