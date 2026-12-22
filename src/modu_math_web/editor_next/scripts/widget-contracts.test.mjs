import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import ts from "typescript";

const source = new URL("../../../../packages/student-renderer/src/widgets/interactionContracts.ts", import.meta.url);
const {outputText} = ts.transpileModule(readFileSync(source, "utf8"), {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
});
const rules = await import("data:text/javascript;base64," + Buffer.from(outputText).toString("base64"));

test("geometry drag preserves distinct vertices, nonzero area and fixed points", () => {
  const p = [{id:"a",x:0,y:0,draggable:false},{id:"b",x:4,y:0},{id:"c",x:0,y:3}];
  assert.equal(rules.movePoint("triangle", p, "c", {x:3,y:0}), p);
  assert.equal(rules.movePoint("triangle", p, "a", {x:1,y:3}), p);
  assert.equal(rules.movePoint("circle", p, "b", {x:0,y:0}), p);
  assert.equal(rules.movePoint("triangle", p, "b", {x:5,y:2})[1].x, 5);
});

test("graph values stay on valid ticks and within the range", () => {
  assert.equal(rules.tickValue(11, 0, 10, 6), 6);
  assert.equal(rules.tickValue(-1, -0.3, 1, 0.1), -0.3);
  assert.equal(rules.tickValue(0.29, 0, 1, 0.1), 0.3);
});

test("perpendicularity requires a nonzero line and an orthogonal direction", () => {
  const base = {x1:0,y1:0,x2:4,y2:0};
  assert(rules.perpendicular(base, 0, 10));
  assert(!rules.perpendicular(base, 0, 0));
  assert(!rules.perpendicular(base, 3, 3));
});

test("voxel coordinates respect the x,y,z grid and immutable base", () => {
  const spec = {gridCols:3,maxLayers:1,gridRows:2,baseBlocks:[[0,0,0]],extraBlocksLimit:1};
  const prev = [[1,0,0]];
  for (const bad of [[0,0,0],[-1,0,0],[3,0,0],[0,1,0],[1,0,2],[1.5,0,0]])
    assert.equal(rules.addVoxel(spec, prev, bad), prev);
  assert.deepEqual(rules.addVoxel(spec, prev, [0,0,1]), [[0,0,1]]);
});

test("unit cubes never approximate fractional or oversized cuboids", () => {
  const shape = (w, unit="cm") => ({shape:"cuboid",dimensions:{w,d:2,h:3,unit}});
  assert(rules.canFill([shape(2)]));
  assert(!rules.canFill([shape(2.5)]));
  assert(!rules.canFill([shape(2, "m")]));
  assert(!rules.canFill([shape(1000)]));
});
