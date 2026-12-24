/**
 * Cross-boundary contract bridge for Python <-> TypeScript editor tests.
 * Reads a JSON array of `{ name, detail, action }` items from stdin, runs the
 * real bundled Konva editor conversion + patch + contract code on each item,
 * and writes JSON results to stdout.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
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
        checkCompositeOwnershipInvariant,
        checkZeroDiffRoundTripInvariant,
        checkPatchTargetsRequires,
        objectSourceSlotIds,
      } from "./src/utils/editorBoundaryContracts";
    `,
    resolveDir: fileURLToPath(new URL("..", import.meta.url)),
  },
  bundle: true,
  write: false,
  format: "esm",
  platform: "browser",
});

const mod = await import(
  `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString("base64")}`
);

const input = JSON.parse(readFileSync(0, "utf8"));
const results = [];

for (const item of input) {
  const { name, detail, targetShapeIndex = 0 } = item;
  const layoutSlotIds = new Set(
    (detail.layout?.slots ?? []).map((s) => s.id).filter((id) => typeof id === "string"),
  );

  const base = mod.problemDetailToCanonicalProblem(detail);
  const ownershipViolations = mod.checkCompositeOwnershipInvariant(base.objects, layoutSlotIds);

  const doc = mod.problemJsonToEditorDocument(base);
  const unchanged = mod.editorDocumentToProblemJson(doc, base);
  const roundTripPatches = mod.problemJsonToLayoutPatches(base, unchanged);
  const roundTripViolations = mod.checkZeroDiffRoundTripInvariant(base.id, roundTripPatches);

  let movePatches = [];
  let moveRequiresViolations = [];
  let deletePatches = [];
  let deleteRequiresViolations = [];
  let deletedObject = null;

  const resolvedTargetIndex =
    typeof item.targetShapeIndex === "number"
      ? item.targetShapeIndex
      : Math.max(
          0,
          doc.shapes.findIndex((s) => s.id !== "slot.question" && !s.id.startsWith("slot.question.")),
        );

  if (doc.shapes.length > resolvedTargetIndex) {
    const targetShapeId = doc.shapes[resolvedTargetIndex].id;
    // If target is part of a number_line (e.g. `slot.nl.axis`), move all sibling
    // `slot.nl.*` shapes together so mathematical tick-spacing invariants hold.
    const nlMatch = targetShapeId.match(/^(.*)\.(axis|tick_\d+|label_\d+)$/);
    const moveIds = nlMatch
      ? new Set(doc.shapes.filter((s) => s.id.startsWith(`${nlMatch[1]}.`)).map((s) => s.id))
      : new Set([targetShapeId]);

    // Move test
    const movedDoc = {
      ...doc,
      shapes: doc.shapes.map((s) =>
        moveIds.has(s.id) ? { ...s, x: s.x + 20, y: s.y + 10 } : s,
      ),
    };
    const movedProblem = mod.editorDocumentToProblemJson(movedDoc, base);
    movePatches = mod.problemJsonToLayoutPatches(base, movedProblem);
    moveRequiresViolations = mod.checkPatchTargetsRequires(movePatches, layoutSlotIds, base.objects);

    // Delete test
    deletedObject = base.objects.find((o) => o.id === targetShapeId) ?? null;
    const deletedDoc = {
      ...doc,
      shapes: doc.shapes.filter((_, idx) => idx !== resolvedTargetIndex),
    };
    const deletedProblem = mod.editorDocumentToProblemJson(deletedDoc, base);
    deletePatches = mod.problemJsonToLayoutPatches(base, deletedProblem);
    deleteRequiresViolations = mod.checkPatchTargetsRequires(deletePatches, layoutSlotIds, base.objects);
  }

  results.push({
    name,
    shapeCount: doc.shapes.length,
    ownershipViolations,
    roundTripViolations,
    movePatches,
    moveRequiresViolations,
    deletePatches,
    deleteRequiresViolations,
    deletedSlotIds: deletedObject
      ? (mod.objectSourceSlotIds(deletedObject) ?? [deletedObject.id])
      : [],
  });
}

process.stdout.write(JSON.stringify(results));
