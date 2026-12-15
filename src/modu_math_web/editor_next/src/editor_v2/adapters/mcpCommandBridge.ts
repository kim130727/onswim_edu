import type { LayoutPatch } from "../../api/editorApi";
import type { EditorShapeDocument } from "../../types/editorShape";
import type { ProblemJson } from "../../types/problem";
import { executeCommand, type StudioCommand, type ValidationIssue } from "../core/commands";
import { editorDocumentToProblemJson } from "../../konva_editor/converters";
import { problemJsonToLayoutPatches } from "../../utils/problemJsonToLayoutPatches";

export const MCP_MAX_PATCHES_PER_REQUEST = 80;

export interface McpStageDraftEnvelope {
  editor_id: string;
  parent_revision: number;
  expected_version: string | null;
  actor_type: "mcp" | "editor";
  patches: LayoutPatch[];
}

export interface McpBridgeResult {
  ok: boolean;
  document: EditorShapeDocument;
  patches: LayoutPatch[];
  issues: ValidationIssue[];
}

export function commandToMcpPatches(
  document: EditorShapeDocument,
  baseProblemJson: ProblemJson,
  command: StudioCommand,
): McpBridgeResult {
  const exec = executeCommand(document, command);
  if (!exec.ok) {
    return {
      ok: false,
      document,
      patches: [],
      issues: exec.issues,
    };
  }
  const nextProblemJson = editorDocumentToProblemJson(exec.document, baseProblemJson);
  const patches = problemJsonToLayoutPatches(baseProblemJson, nextProblemJson);
  return {
    ok: true,
    document: exec.document,
    patches,
    issues: exec.issues,
  };
}

export function validateMcpStageEnvelope(envelope: Partial<McpStageDraftEnvelope>): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  if (!envelope.editor_id || !envelope.editor_id.trim()) {
    issues.push({ severity: "error", code: "MISSING_EDITOR_ID", message: "editor_id가 필요합니다." });
  }
  if (typeof envelope.parent_revision !== "number" || !Number.isInteger(envelope.parent_revision) || envelope.parent_revision < 0) {
    issues.push({
      severity: "error",
      code: "INVALID_PARENT_REVISION",
      message: "낙관적 잠금을 위해 유효한 parent_revision이 필요합니다.",
    });
  }
  if (envelope.expected_version !== null && typeof envelope.expected_version !== "string") {
    issues.push({
      severity: "error",
      code: "INVALID_EXPECTED_VERSION",
      message: "expected_version은 문자열 또는 null이어야 합니다.",
    });
  }
  if (!Array.isArray(envelope.patches)) {
    issues.push({ severity: "error", code: "INVALID_PATCHES", message: "patches 배열이 필요합니다." });
    return issues;
  }
  if (envelope.patches.length > MCP_MAX_PATCHES_PER_REQUEST) {
    issues.push({
      severity: "error",
      code: "TOO_MANY_PATCHES",
      message: `한 번에 최대 ${MCP_MAX_PATCHES_PER_REQUEST}개의 패치만 허용됩니다.`,
    });
  }
  for (const patch of envelope.patches) {
    if (!patch || !["add", "update", "delete"].includes(patch.op) || !patch.target) {
      issues.push({
        severity: "error",
        code: "INVALID_PATCH_ENTRY",
        message: "각 패치는 유효한 op(add/update/delete)와 target을 가져야 합니다.",
      });
      break;
    }
  }
  return issues;
}

export function isConflictError(err: unknown): boolean {
  if (!err) return false;
  if (typeof err === "object" && "status" in err && (err as { status?: number }).status === 409) {
    return true;
  }
  const msg = err instanceof Error ? err.message : String(err);
  return msg.includes("409") || msg.toLowerCase().includes("conflict") || msg.includes("충돌");
}
