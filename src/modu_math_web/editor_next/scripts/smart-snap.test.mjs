import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";
import { fileURLToPath } from "node:url";

const indexBuild = await build({
  entryPoints: [fileURLToPath(new URL("../src/konva_editor/editor_ux/spatialIndex.ts", import.meta.url))],
  bundle: true,
  write: false,
  format: "esm",
});
const snapBuild = await build({
  entryPoints: [fileURLToPath(new URL("../src/konva_editor/editor_ux/smartSnap.ts", import.meta.url))],
  bundle: true,
  write: false,
  format: "esm",
});

const { SpatialSnapIndex } = await import(
  `data:text/javascript;base64,${Buffer.from(indexBuild.outputFiles[0].text).toString("base64")}`
);
const {
  DEFAULT_SMART_SNAP_CONFIG,
  computeWorldTolerance,
  snapPoint,
  snapRotationAngle,
  snapShapeTranslation,
} = await import(
  `data:text/javascript;base64,${Buffer.from(snapBuild.outputFiles[0].text).toString("base64")}`
);

const fixtureShapes = [
  { id: "rect_1", type: "rect", x: 100, y: 100, width: 100, height: 80 },
  { id: "line_h", type: "line", x: 50, y: 250, points: [0, 0, 200, 0] },
  { id: "line_v", type: "line", x: 150, y: 190, points: [0, 0, 0, 140] },
  { id: "circle_1", type: "circle", x: 400, y: 200, radius: 50 },
  { id: "line_diag", type: "line", x: 340, y: 200, points: [0, 0, 120, 0] },
];

test("computeWorldTolerance scales inversely with zoom and clamps cleanly", () => {
  assert.equal(computeWorldTolerance(1, 7), 7);
  assert.equal(computeWorldTolerance(2, 7), 3.5);
  assert.equal(computeWorldTolerance(0.2, 7), 24); // clamped max
  assert.equal(computeWorldTolerance(5, 7), 2); // clamped min
});

test("snapPoint snaps to vertex, endpoint, midpoint, center, intersection, and circumference", () => {
  const index = new SpatialSnapIndex(fixtureShapes);

  // Vertex (100, 100)
  const vSnap = snapPoint({ x: 103, y: 98 }, index, DEFAULT_SMART_SNAP_CONFIG, 1, new Set());
  assert.equal(vSnap.snapped, true);
  assert.equal(vSnap.x, 100);
  assert.equal(vSnap.y, 100);
  assert.equal(vSnap.kind, "vertex");

  // Endpoint (250, 250)
  const eSnap = snapPoint({ x: 247, y: 252 }, index, DEFAULT_SMART_SNAP_CONFIG, 1, new Set());
  assert.equal(eSnap.snapped, true);
  assert.equal(eSnap.x, 250);
  assert.equal(eSnap.y, 250);
  assert.equal(eSnap.kind, "endpoint");

  // Segment-segment intersection of line_h (y=250) & line_v (x=150)
  const iSnap = snapPoint({ x: 152, y: 248 }, index, DEFAULT_SMART_SNAP_CONFIG, 1, new Set());
  assert.equal(iSnap.snapped, true);
  assert.equal(iSnap.x, 150);
  assert.equal(iSnap.y, 250);
  assert.equal(iSnap.kind, "intersection");

  // Segment-circle intersection: line_diag crosses circle_1 (center 400,200 r=50) at (350,200) and (450,200)
  const ciSnap = snapPoint({ x: 352, y: 202 }, index, DEFAULT_SMART_SNAP_CONFIG, 1, new Set());
  assert.equal(ciSnap.snapped, true);
  assert.equal(ciSnap.x, 350);
  assert.equal(ciSnap.y, 200);
  assert.equal(ciSnap.kind, "intersection");

  // Center of rect_1 (150, 140)
  const cSnap = snapPoint({ x: 148, y: 142 }, index, DEFAULT_SMART_SNAP_CONFIG, 1, new Set());
  assert.equal(cSnap.snapped, true);
  assert.equal(cSnap.x, 150);
  assert.equal(cSnap.y, 140);
  assert.equal(cSnap.kind, "center");

  // Midpoint of rect_1 top edge (150, 100)
  const mSnap = snapPoint({ x: 151, y: 102 }, index, DEFAULT_SMART_SNAP_CONFIG, 1, new Set());
  assert.equal(mSnap.snapped, true);
  assert.equal(mSnap.x, 150);
  assert.equal(mSnap.y, 100);
  assert.equal(mSnap.kind, "midpoint");

  // Circumference of circle_1 at 45 deg: (400 + 50*cos(45), 200 + 50*sin(45)) ~= (435.36, 235.36)
  const circSnap = snapPoint({ x: 436, y: 236 }, index, DEFAULT_SMART_SNAP_CONFIG, 1, new Set());
  assert.equal(circSnap.snapped, true);
  assert.equal(circSnap.kind, "circumference");
  assert.ok(Math.abs(Math.hypot(circSnap.x - 400, circSnap.y - 200) - 50) < 0.05);
});

test("snapPoint supports parallel, perpendicular, angle, H/V, and grid snaps", () => {
  const angledShapes = [
    { id: "sloped", type: "line", x: 100, y: 100, points: [0, 0, 100, 50] },
  ];
  const index = new SpatialSnapIndex(angledShapes);
  const anchor = { x: 100, y: 200 };

  // Parallel to sloped (dx=100, dy=50 -> slope 0.5)
  const par = snapPoint({ x: 200, y: 251 }, index, DEFAULT_SMART_SNAP_CONFIG, 1, new Set(), { anchorPoint: anchor });
  assert.equal(par.snapped, true);
  assert.equal(par.kind, "parallel");

  // Perpendicular to sloped (dx=-50, dy=100 -> slope -2)
  const perp = snapPoint({ x: 51, y: 300 }, index, DEFAULT_SMART_SNAP_CONFIG, 1, new Set(), { anchorPoint: anchor });
  assert.equal(perp.snapped, true);
  assert.equal(perp.kind, "perpendicular");

  // 45 deg forced angle snap
  const ang = snapPoint({ x: 195, y: 288 }, index, DEFAULT_SMART_SNAP_CONFIG, 1, new Set(), {
    anchorPoint: anchor,
    forceAngleStep: true,
  });
  assert.equal(ang.snapped, true);
  assert.equal(ang.kind, "angle");
  assert.equal(ang.badge, "45°");

  // Grid snap when isolated
  const gSnap = snapPoint({ x: 31, y: 49 }, null, { ...DEFAULT_SMART_SNAP_CONFIG, shapeSnap: false, mathSnap: false }, 1, new Set());
  assert.equal(gSnap.snapped, true);
  assert.equal(gSnap.x, 32);
  assert.equal(gSnap.y, 48);

  // Bypass with enabled=false or bypass=true
  const bypassed = snapPoint({ x: 103, y: 98 }, index, DEFAULT_SMART_SNAP_CONFIG, 1, new Set(), { bypass: true });
  assert.equal(bypassed.snapped, false);
});

test("snapShapeTranslation aligns shape edges and centers", () => {
  const index = new SpatialSnapIndex(fixtureShapes);
  const moving = { x: 250, y: 104, width: 60, height: 40 };
  // Moving left=250 + rawDx=-148 => 102, snaps to rect_1 left=100; top=104 + rawDy=-2 => 102, snaps to rect_1 top=100
  const res = snapShapeTranslation(moving, -148, -2, index, DEFAULT_SMART_SNAP_CONFIG, 1, new Set());
  assert.equal(res.snappedX, true);
  assert.equal(res.snappedY, true);
  assert.equal(moving.x + res.dx, 100);
  assert.equal(moving.y + res.dy, 100);
  assert.ok(res.guides.length >= 2);
});

test("snapRotationAngle snaps near 15-degree increments", () => {
  assert.deepEqual(snapRotationAngle(44.2, false, 15, 3.5), { rotation: 45, snapped: true });
  assert.deepEqual(snapRotationAngle(37.5, false, 15, 3.5), { rotation: 37.5, snapped: false });
  assert.deepEqual(snapRotationAngle(37.5, true, 15, 3.5), { rotation: 45, snapped: true });
});

test("SpatialSnapIndex 150-shape stress benchmark stays under 2ms per query", () => {
  const manyShapes = [];
  for (let i = 0; i < 150; i++) {
    const col = i % 15;
    const row = Math.floor(i / 15);
    manyShapes.push({
      id: `stress_${i}`,
      type: i % 3 === 0 ? "line" : "rect",
      x: col * 42,
      y: row * 42,
      width: 30,
      height: 24,
      points: [0, 0, 30, 24],
    });
  }
  const index = new SpatialSnapIndex(manyShapes);
  const t0 = performance.now();
  const iterations = 200;
  for (let i = 0; i < iterations; i++) {
    snapPoint({ x: (i * 19) % 600, y: (i * 13) % 400 }, index, DEFAULT_SMART_SNAP_CONFIG, 1, new Set(["stress_0"]));
  }
  const elapsed = performance.now() - t0;
  const avgMs = elapsed / iterations;
  assert.ok(avgMs < 2, `Expected average snap query < 2ms, got ${avgMs.toFixed(3)}ms`);
});

test("editorGroups persists, reloads, normalizes, and prunes deleted shapes across sessions", async () => {
  const groupsBuild = await build({
    entryPoints: [fileURLToPath(new URL("../src/konva_editor/editor_ux/editorGroups.ts", import.meta.url))],
    bundle: true,
    write: false,
    format: "esm",
  });
  const {
    groupShapeIds,
    loadPersistedEditorGroups,
    savePersistedEditorGroups,
    ungroupShapeIds,
  } = await import(
    `data:text/javascript;base64,${Buffer.from(groupsBuild.outputFiles[0].text).toString("base64")}`
  );

  const backing = new Map();
  const mockStorage = {
    getItem: (k) => (backing.has(k) ? backing.get(k) : null),
    setItem: (k, v) => { backing.set(k, String(v)); },
    removeItem: (k) => { backing.delete(k); },
    clear: () => { backing.clear(); },
    key: (i) => Array.from(backing.keys())[i] ?? null,
    get length() { return backing.size; },
  };

  const grouped = groupShapeIds({}, ["tri_1", "label_a", "angle_1"]);
  assert.ok(grouped.groupId);
  savePersistedEditorGroups("grade3/p001", grouped.groups, mockStorage);

  // Reload with all shapes still present
  const reloaded = loadPersistedEditorGroups("grade3/p001", new Set(["tri_1", "label_a", "angle_1"]), mockStorage);
  assert.deepEqual(reloaded, grouped.groups);

  // Reload when one shape was deleted — remaining 2 stay grouped
  const pruned = loadPersistedEditorGroups("grade3/p001", new Set(["tri_1", "label_a"]), mockStorage);
  assert.deepEqual(pruned[grouped.groupId], ["tri_1", "label_a"]);

  // Reload when only 1 shape remains — group is automatically dropped
  const dropped = loadPersistedEditorGroups("grade3/p001", new Set(["tri_1"]), mockStorage);
  assert.deepEqual(dropped, {});

  // Ungrouping and saving clears persisted storage for that problem
  const ungrouped = ungroupShapeIds(grouped.groups, ["tri_1"]);
  savePersistedEditorGroups("grade3/p001", ungrouped, mockStorage);
  assert.deepEqual(loadPersistedEditorGroups("grade3/p001", undefined, mockStorage), {});
});
