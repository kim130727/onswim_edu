import type { LayoutPatch } from "../api/editorApi";
import type { ProblemJson, ProblemObject } from "../types/problem";

export type ContractPhase = "requires" | "ensures" | "invariants";

export interface ContractViolation {
  phase: ContractPhase;
  rule: string;
  target: string;
  message: string;
}

export class EditorContractError extends Error {
  readonly violations: ContractViolation[];

  constructor(violations: ContractViolation[]) {
    super(
      violations
        .map((v) => `[${v.phase}:${v.rule}] ${v.target}: ${v.message}`)
        .join("; "),
    );
    this.name = "EditorContractError";
    this.violations = violations;
  }
}

export function objectSourceSlotIds(object: ProblemObject): string[] | undefined {
  const raw = (object.props as { sourceSlotIds?: unknown }).sourceSlotIds;
  if (!Array.isArray(raw) || raw.length === 0) return undefined;
  return raw.filter((id): id is string => typeof id === "string" && id.length > 0);
}

/**
 * Invariant: any ProblemObject whose `id` is synthesized from multiple layout
 * slots (not directly present in `layoutSlotIds`) MUST declare `sourceSlotIds`
 * pointing to existing layout slots.
 */
export function checkCompositeOwnershipInvariant(
  objects: ProblemObject[],
  layoutSlotIds: ReadonlySet<string>,
): ContractViolation[] {
  const violations: ContractViolation[] = [];
  for (const obj of objects) {
    if (layoutSlotIds.has(obj.id)) continue;
    const sourceIds = objectSourceSlotIds(obj);
    if (!sourceIds || sourceIds.length === 0) {
      violations.push({
        phase: "invariants",
        rule: "COMPOSITE_SOURCE_SLOT_IDS",
        target: obj.id,
        message: `Virtual object '${obj.id}' (type=${obj.type}) is not in layout.slots and is missing sourceSlotIds`,
      });
      continue;
    }
    const missing = sourceIds.filter((sid) => !layoutSlotIds.has(sid));
    if (missing.length > 0) {
      violations.push({
        phase: "invariants",
        rule: "COMPOSITE_SOURCE_SLOT_EXISTS",
        target: obj.id,
        message: `Virtual object '${obj.id}' references missing layout slot(s): ${missing.join(", ")}`,
      });
    }
  }
  return violations;
}

/**
 * Invariant: loading a problem into EditorDocument and converting it back to
 * ProblemJson without user edits MUST emit zero layout patches.
 */
export function checkZeroDiffRoundTripInvariant(
  problemId: string,
  patches: LayoutPatch[],
): ContractViolation[] {
  if (patches.length === 0) return [];
  const summary = patches
    .map((p) => `${p.op}(${p.target}:${p.value ? Object.keys(p.value).join(",") : ""})`)
    .join(", ");
  return [
    {
      phase: "invariants",
      rule: "ZERO_DIFF_ROUND_TRIP",
      target: problemId,
      message: `Unmodified editor round-trip emitted ${patches.length} spurious patch(es): ${summary}`,
    },
  ];
}

/**
 * Requires: every `update` / `delete` patch emitted by the editor MUST target
 * either `__canvas__`, an existing slot in `layoutSlotIds`, or a composite
 * object whose `sourceSlotIds` all exist in `layoutSlotIds`.
 */
export function checkPatchTargetsRequires(
  patches: LayoutPatch[],
  layoutSlotIds: ReadonlySet<string>,
  baseObjects: ProblemObject[],
): ContractViolation[] {
  const violations: ContractViolation[] = [];
  const baseById = new Map(baseObjects.map((o) => [o.id, o]));
  const addedIds = new Set<string>();

  for (const patch of patches) {
    if (patch.op === "add") {
      addedIds.add(patch.target);
      continue;
    }
    if (patch.op === "group" || patch.op === "ungroup") {
      continue;
    }
    if (patch.target === "__canvas__") continue;
    if (layoutSlotIds.has(patch.target) || addedIds.has(patch.target)) continue;

    const baseObj = baseById.get(patch.target);
    const sourceIds = baseObj ? objectSourceSlotIds(baseObj) : undefined;
    if (sourceIds && sourceIds.every((sid) => layoutSlotIds.has(sid))) {
      continue;
    }

    violations.push({
      phase: "requires",
      rule: "PATCH_TARGET_RESOLVABLE",
      target: patch.target,
      message: `${patch.op} patch targets '${patch.target}', which is neither in layout.slots nor a valid composite object`,
    });
  }
  return violations;
}

/**
 * Ensures: after deleting an object (direct or composite), neither its id nor
 * any of its `sourceSlotIds` may remain in the resulting layout.
 */
export function checkPostDeleteEnsures(
  deletedObject: ProblemObject,
  remainingSlotIds: ReadonlySet<string>,
): ContractViolation[] {
  const expectedRemoved = objectSourceSlotIds(deletedObject) ?? [deletedObject.id];
  const orphaned = expectedRemoved.filter((sid) => remainingSlotIds.has(sid));
  if (orphaned.length === 0) return [];
  return [
    {
      phase: "ensures",
      rule: "NO_ORPHANED_SUB_SLOTS",
      target: deletedObject.id,
      message: `Deleting '${deletedObject.id}' left orphaned slot(s): ${orphaned.join(", ")}`,
    },
  ];
}

/**
 * Convenience helper to assert that no contract violations occurred.
 */
export function assertNoContractViolations(violations: ContractViolation[]): void {
  if (violations.length > 0) {
    throw new EditorContractError(violations);
  }
}

/**
 * Runtime guard for `problemDetailToCanonicalProblem`: any object synthesized
 * from `consumedSlotIds` must declare `sourceSlotIds`.
 */
export function assertMergedObjectsTrackSources(
  mergedObjects: ProblemObject[],
  consumedSlotIds: ReadonlySet<string>,
): void {
  if (consumedSlotIds.size === 0) return;
  const violations: ContractViolation[] = [];
  for (const obj of mergedObjects) {
    const sourceIds = objectSourceSlotIds(obj);
    if (!sourceIds || sourceIds.length === 0) {
      violations.push({
        phase: "invariants",
        rule: "COMPOSITE_SOURCE_SLOT_IDS",
        target: obj.id,
        message: `Merged object '${obj.id}' (type=${obj.type}) must declare sourceSlotIds`,
      });
    }
  }
  assertNoContractViolations(violations);
}

export function extractLayoutSlotIds(problem: ProblemJson): Set<string> {
  const ids = new Set<string>();
  for (const obj of problem.objects) {
    const sourceIds = objectSourceSlotIds(obj);
    if (sourceIds) {
      for (const sid of sourceIds) ids.add(sid);
    } else {
      ids.add(obj.id);
    }
  }
  return ids;
}
