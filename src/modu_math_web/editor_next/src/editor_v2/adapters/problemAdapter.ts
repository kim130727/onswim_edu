import {
  applyLayoutPatches,
  buildProblem,
  checkStudentPreview,
  listProblems,
  loadProblem,
  loadStudentPreview,
  problemDetailToCanonicalProblem,
  type BuildProblemResponse,
  type LayoutPatch,
  type ProblemDetailResponse,
  type ProblemSummary,
} from "../../api/editorApi";
import {
  editorDocumentToProblemJson,
  problemJsonToEditorDocument,
} from "../../konva_editor/converters";
import { buildLocalStudentPreviewContent } from "../../konva_editor/localStudentPreview";
import type { EditorShapeDocument } from "../../types/editorShape";
import type { ProblemJson, ProblemObject } from "../../types/problem";
import { problemJsonToLayoutPatches } from "../../utils/problemJsonToLayoutPatches";

export const STANDARD_CANVAS_SIZE = 640;

const UNSUPPORTED_OBJECT_TYPES = new Set(["fraction_bar", "number_line", "group_objects"]);

export interface LoadedProblemBundle {
  problemId: string;
  detail: ProblemDetailResponse;
  baseProblemJson: ProblemJson;
  document: EditorShapeDocument;
  preservedObjects: ProblemObject[];
}

export async function fetchProblemCatalog(force = false): Promise<ProblemSummary[]> {
  const response = await listProblems({ force });
  return response.problems ?? [];
}

export async function loadProblemBundle(problemId: string): Promise<LoadedProblemBundle> {
  const detail = await loadProblem(problemId);
  const baseProblemJson = problemDetailToCanonicalProblem(detail);
  const document = problemJsonToEditorDocument(baseProblemJson);
  const preservedObjects = (baseProblemJson.objects ?? []).filter((obj) =>
    UNSUPPORTED_OBJECT_TYPES.has(obj.type),
  );
  return {
    problemId: detail.problem_id || problemId,
    detail,
    baseProblemJson,
    document,
    preservedObjects,
  };
}

export function buildProblemPatches(
  document: EditorShapeDocument,
  baseProblemJson: ProblemJson,
): { nextProblemJson: ProblemJson; patches: LayoutPatch[] } {
  const nextProblemJson = editorDocumentToProblemJson(document, baseProblemJson);
  const patches = problemJsonToLayoutPatches(baseProblemJson, nextProblemJson);
  return { nextProblemJson, patches };
}

export async function saveAndBuildProblem(
  problemId: string,
  document: EditorShapeDocument,
  baseProblemJson: ProblemJson,
  options?: { rebuild?: boolean },
): Promise<{
  patches: LayoutPatch[];
  nextProblemJson: ProblemJson;
  buildResult?: BuildProblemResponse;
  bankRevision?: number;
  bankDigest?: string;
}> {
  const { nextProblemJson, patches } = buildProblemPatches(document, baseProblemJson);
  let bankRevision: number | undefined;
  let bankDigest: string | undefined;
  if (patches.length > 0) {
    const patchRes = await applyLayoutPatches(problemId, patches);
    bankRevision = patchRes.bank_revision ?? bankRevision;
    bankDigest = patchRes.bank_digest ?? bankDigest;
  }
  let buildResult: BuildProblemResponse | undefined;
  if (options?.rebuild !== false) {
    buildResult = await buildProblem(problemId);
  }
  return {
    patches,
    nextProblemJson,
    buildResult,
    bankRevision,
    bankDigest,
  };
}

export function computeLocalPreview(
  document: EditorShapeDocument,
  _baseProblemJson: ProblemJson,
  detail: ProblemDetailResponse,
): Record<string, unknown> | null {
  try {
    return buildLocalStudentPreviewContent(detail.problem_id, document, {
      renderer: detail.renderer,
      semantic: detail.semantic,
      solvable: detail.solvable,
      layout: detail.layout,
      canvas_presentation: detail.canvas_presentation,
    }) as Record<string, unknown> | null;
  } catch {
    return null;
  }
}

export { loadStudentPreview, checkStudentPreview };
