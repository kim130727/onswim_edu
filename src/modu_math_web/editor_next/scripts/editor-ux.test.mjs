import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";
import { fileURLToPath } from "node:url";

const [polyBuild, alignBuild, layerBuild, groupBuild, convBuild] = await Promise.all([
  build({ entryPoints: [fileURLToPath(new URL("../src/konva_editor/editor_ux/polygonVertices.ts", import.meta.url))], bundle: true, write: false, format: "esm" }),
  build({ entryPoints: [fileURLToPath(new URL("../src/konva_editor/editor_ux/alignDistribute.ts", import.meta.url))], bundle: true, write: false, format: "esm" }),
  build({ entryPoints: [fileURLToPath(new URL("../src/konva_editor/editor_ux/layerOrder.ts", import.meta.url))], bundle: true, write: false, format: "esm" }),
  build({ entryPoints: [fileURLToPath(new URL("../src/konva_editor/editor_ux/editorGroups.ts", import.meta.url))], bundle: true, write: false, format: "esm" }),
  build({ entryPoints: [fileURLToPath(new URL("../src/konva_editor/converters.ts", import.meta.url))], bundle: true, write: false, format: "esm" }),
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
