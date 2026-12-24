import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { build } from "esbuild";
import { editorNodeEsbuildOptions } from "./node-esbuild-options.mjs";

const bundle = await build({
  ...editorNodeEsbuildOptions,
  stdin: {
    contents: `
      export { problemDetailToCanonicalProblem } from "./src/api/editorApi";
      export { problemJsonToEditorDocument, editorDocumentToProblemJson } from "./src/konva_editor/converters";
      export { problemJsonToLayoutPatches } from "./src/utils/problemJsonToLayoutPatches";
      export {
        EditorContractError,
        assertMergedObjectsTrackSources,
        assertNoContractViolations,
        checkCompositeOwnershipInvariant,
        checkPatchTargetsRequires,
        checkPostDeleteEnsures,
        checkZeroDiffRoundTripInvariant,
      } from "./src/utils/editorBoundaryContracts";
    `,
    resolveDir: fileURLToPath(new URL("..", import.meta.url)),
  },
  bundle: true,
  write: false,
  format: "esm",
  platform: "browser",
});

const {
  EditorContractError,
  assertMergedObjectsTrackSources,
  assertNoContractViolations,
  checkCompositeOwnershipInvariant,
  checkPatchTargetsRequires,
  checkPostDeleteEnsures,
  checkZeroDiffRoundTripInvariant,
  editorDocumentToProblemJson,
  problemDetailToCanonicalProblem,
  problemJsonToEditorDocument,
  problemJsonToLayoutPatches,
} = await import(
  `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString("base64")}`
);

function makeFractionSlots(prefix, { whole, num, den, x = 200, y = 200 }) {
  const slots = [];
  if (whole) {
    slots.push({
      id: `${prefix}.whole`,
      kind: "text",
      content: { text: whole, x: x - 30, y: y + 8, font_size: 28, anchor: "middle", fill: "#111827" },
    });
  }
  slots.push(
    { id: `${prefix}.num`, kind: "text", content: { text: num, x, y: y - 10, font_size: 28, anchor: "middle", fill: "#111827" } },
    { id: `${prefix}.bar`, kind: "line", content: { x1: x - 16, y1: y, x2: x + 16, y2: y, stroke: "#111827", stroke_width: 2 } },
    { id: `${prefix}.den`, kind: "text", content: { text: den, x, y: y + 26, font_size: 28, anchor: "middle", fill: "#111827" } },
  );
  return slots;
}

test("invariants + requires: mixed fraction, proper fraction, text_box, and shapes satisfy all boundary contracts", () => {
  const slots = [
    ...makeFractionSlots("slot.math.mixed_fraction", { whole: "1", num: "2", den: "5", x: 200, y: 180 }),
    ...makeFractionSlots("slot.math.proper_fraction", { num: "3", den: "8", x: 360, y: 180 }),
    { id: "slot.box", kind: "text_box", content: { text: "설명 텍스트", x: 40, y: 40, width: 220, height: 48, font_size: 22, align: "left", valign: "middle", line_height: 1.25 } },
    { id: "slot.rect", kind: "rect", content: { x: 40, y: 260, width: 120, height: 60, fill: "#FFFFFF", stroke: "#111827", stroke_width: 2 } },
    { id: "slot.circle", kind: "circle", content: { cx: 300, cy: 300, r: 28, fill: "#E2E8F0", stroke: "#111827", stroke_width: 2 } },
    { id: "slot.line", kind: "line", content: { x1: 400, y1: 280, x2: 520, y2: 280, stroke: "#111827", stroke_width: 2 } },
  ];
  const layoutSlotIds = new Set(slots.map((s) => s.id));
  const detail = {
    problem_id: "contract_all_shapes",
    layout: {
      canvas: { width: 800, height: 480 },
      regions: [{ id: "region.diagram", role: "diagram", slot_ids: [...layoutSlotIds] }],
      slots,
    },
  };

  // Invariant 1: composite ownership
  const base = problemDetailToCanonicalProblem(detail);
  assertNoContractViolations(checkCompositeOwnershipInvariant(base.objects, layoutSlotIds));

  // Invariant 2: zero-diff round-trip
  const doc = problemJsonToEditorDocument(base);
  const unchanged = editorDocumentToProblemJson(doc, base);
  const unchangedPatches = problemJsonToLayoutPatches(base, unchanged);
  assertNoContractViolations(checkZeroDiffRoundTripInvariant(base.id, unchangedPatches));

  // Requires: moving every shape emits only resolvable targets
  for (let i = 0; i < doc.shapes.length; i++) {
    const movedDoc = {
      ...doc,
      shapes: doc.shapes.map((s, idx) => (idx === i ? { ...s, x: s.x + 15, y: s.y + 10 } : s)),
    };
    const movedPatches = problemJsonToLayoutPatches(base, editorDocumentToProblemJson(movedDoc, base));
    assert.ok(movedPatches.length > 0, `moving shape ${doc.shapes[i].id} should emit a patch`);
    assertNoContractViolations(checkPatchTargetsRequires(movedPatches, layoutSlotIds, base.objects));
  }

  // Requires + Ensures: deleting every shape targets valid slots and leaves no orphans
  for (let i = 0; i < doc.shapes.length; i++) {
    const targetId = doc.shapes[i].id;
    const deletedObj = base.objects.find((o) => o.id === targetId);
    const deletedDoc = { ...doc, shapes: doc.shapes.filter((_, idx) => idx !== i) };
    const delPatches = problemJsonToLayoutPatches(base, editorDocumentToProblemJson(deletedDoc, base));
    assertNoContractViolations(checkPatchTargetsRequires(delPatches, layoutSlotIds, base.objects));
    const remaining = new Set(layoutSlotIds);
    for (const p of delPatches) remaining.delete(p.target);
    assertNoContractViolations(checkPostDeleteEnsures(deletedObj, remaining));
  }
});

test("counterexamples: contract guards reject missing sourceSlotIds, spurious diffs, unknown targets, and orphaned deletes", () => {
  const layoutSlotIds = new Set(["slot.a.num", "slot.a.bar", "slot.a.den"]);

  // Counterexample 1: merged object without sourceSlotIds
  const brokenMerged = {
    id: "slot.a",
    type: "math_text",
    x: 10,
    y: 10,
    props: { latex: "\\frac{1}{2}", text: "\\frac{1}{2}", fontSize: 24 },
  };
  assert.throws(
    () => assertMergedObjectsTrackSources([brokenMerged], layoutSlotIds),
    (err) => err instanceof EditorContractError && err.violations[0].rule === "COMPOSITE_SOURCE_SLOT_IDS",
  );
  assert.equal(checkCompositeOwnershipInvariant([brokenMerged], layoutSlotIds)[0].rule, "COMPOSITE_SOURCE_SLOT_IDS");

  // Counterexample 2: spurious patch on unmodified round-trip
  const rtViolations = checkZeroDiffRoundTripInvariant("p1", [
    { target: "slot.a", op: "update", value: { align: "left" } },
  ]);
  assert.equal(rtViolations[0].phase, "invariants");
  assert.equal(rtViolations[0].rule, "ZERO_DIFF_ROUND_TRIP");

  // Counterexample 3: patch targeting nonexistent slot
  const reqViolations = checkPatchTargetsRequires(
    [{ target: "slot.ghost", op: "update", value: { x: 10 } }],
    layoutSlotIds,
    [brokenMerged],
  );
  assert.equal(reqViolations[0].phase, "requires");
  assert.equal(reqViolations[0].rule, "PATCH_TARGET_RESOLVABLE");

  // Counterexample 4: orphaned sub-slots after delete
  const validComposite = {
    ...brokenMerged,
    props: { ...brokenMerged.props, sourceSlotIds: ["slot.a.num", "slot.a.bar", "slot.a.den"] },
  };
  const ensViolations = checkPostDeleteEnsures(validComposite, new Set(["slot.a.bar"]));
  assert.equal(ensViolations[0].phase, "ensures");
  assert.equal(ensViolations[0].rule, "NO_ORPHANED_SUB_SLOTS");
});
