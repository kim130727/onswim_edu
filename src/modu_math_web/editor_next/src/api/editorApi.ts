import type { ProblemJson, ProblemObject } from "../types/problem";
import { encodeAvatarUri, isAvatarUri, normalizeAvatarConfig } from "../konva_editor/avatar/avatarParts";
import { isIllustrationUri, isPeepsUri } from "../konva_editor/avatar/openPeepsRenderer";
import { encodeIconUri, isIconUri, normalizeMathIconConfig } from "../konva_editor/icons/mathIconCatalog";
import { editorAuthHeaders } from "../auth/session";
import { localizePathData } from "../utils/pathData";
import { assertMergedObjectsTrackSources } from "../utils/editorBoundaryContracts";

export interface ProblemSummary {
  problem_id: string;
  offline_draft?: { source_id: string; prompt: string; title: string; modified: number };
  root: string;
  path: string;
  language: "ko" | "uk" | string | null;
  canonical_problem_id: string | null;
  equivalent_problem_ids: Record<string, string>;
  has_input_png: boolean;
  has_dsl: boolean;
  has_semantic: boolean;
  has_solvable: boolean;
  has_layout: boolean;
  has_renderer: boolean;
  has_svg: boolean;
}

export interface ProblemsListResponse {
  problems: ProblemSummary[];
}

export interface ProblemRevisionSummary {
  revision: number;
  created_at: string;
  reason: string;
}

export interface ProblemDetailResponse {
  bank_revision?: number;
  bank_digest?: string;
  bank_revisions?: ProblemRevisionSummary[];
  problem_id: string;
  base_dir: string;
  dsl: string;
  dsl_storage?: "source" | "locale_delta";
  source_problem_id?: string;
  translation_review_paths?: (string | number)[][];
  layout: LayoutDocument | null;
  renderer: RendererDocument | null;
  semantic: Record<string, unknown> | null;
  solvable: Record<string, unknown> | null;
  svg: string | null;
  canvas_presentation?: CanvasPresentation | null;
}

export interface CanvasPresentation {
  hidden_slot_ids: string[];
  viewport: { x: number; y: number; width: number; height: number };
}

export interface LayoutDocument {
  problem_id?: string;
  title?: string;
  canvas?: { width: number; height: number };
  regions?: LayoutRegion[];
  groups?: { id: string; member_ids: string[]; role?: string }[];
  slots?: LayoutSlot[];
}

export interface LayoutRegion {
  id: string;
  role?: string;
  flow?: string;
  slot_ids?: string[];
}

export interface LayoutSlot {
  id: string;
  kind: string;
  content: Record<string, unknown>;
}

export interface RendererDocument {
  problem_id?: string;
  canvas?: { width: number; height: number };
  view_box?: { width: number; height: number; background?: string };
  elements?: RendererElement[];
  tutor_flow?: TutorRendererStep[];
}

export interface RendererElement {
  id: string;
  type: string;
  attributes: Record<string, unknown>;
  source_ref?: string;
  text?: string;
  interaction?: Record<string, unknown>;
  input_style?: Record<string, unknown>;
  widget?: Record<string, unknown>;
}

export interface TutorRendererStep {
  step_id: string;
  phase?: string;
  title?: string;
  text?: string;
  overlays?: TutorRendererOverlay[];
  frames?: TutorRendererFrame[];
}

export interface TutorRendererFrame {
  id: string;
  overlays: TutorRendererOverlay[];
}

export interface TutorRendererOverlay {
  type: string;
  target_ref?: string;
  text?: string;
  x?: number;
  y?: number;
  style?: Record<string, unknown>;
}

export interface LayoutPatch {
  target: string;
  op: "add" | "update" | "delete" | "group" | "ungroup";
  value?: Record<string, unknown>;
}

export interface LayoutPatchResponse {
  bank_revision?: number;
  bank_digest?: string;
  ok: boolean;
  problem_id: string;
  applied: Array<{ target: string; op: string; fields: string[] }>;
  dsl: string;
}

export interface TutorFlowSaveResponse {
  ok: boolean;
  problem_id: string;
  tutor_flow: TutorRendererStep[];
  dsl: string;
  built: boolean;
  artifacts: {
    semantic?: Record<string, unknown> | null;
    solvable?: Record<string, unknown> | null;
    layout?: LayoutDocument | null;
    renderer?: RendererDocument | null;
  };
  stdout?: string;
  stderr?: string;
}

export interface BuildProblemResponse {
  canvas_presentation?: CanvasPresentation | null;
  ok: boolean;
  problem_id: string;
  stdout: string;
  stderr: string;
  artifacts: Record<string, unknown>;
  error?: string;
}

export type TutorPreviewMode = "rule" | "mock" | "openai";

export interface TutorPreviewMessage {
  role: "user" | "assistant";
  content: string;
}

export interface TutorPreviewCheck {
  level: "ok" | "warn" | "error" | string;
  message: string;
}

export interface TutorPreviewStatusResponse {
  ok: boolean;
  openai_configured: boolean;
  model: string;
  tts_configured?: boolean;
  tts_model?: string;
}

export interface TutorPreviewResponse extends TutorPreviewStatusResponse {
  reply: string;
  choices?: string[];
  current_step_id?: string | null;
  checks: TutorPreviewCheck[];
}

function encodedProblemPath(problemId: string, suffix = ""): string {
  const safe = problemId
    .split("/")
    .map((part) => encodeURIComponent(part))
    .join("/");
  const prefix = trialMode() ? "/api/editor/problem-bank/editor" : "/api/editor/problems";
  return `${prefix}/${safe}${suffix}`;
}

export function trialMode(): boolean {
  if (typeof window === "undefined") return false;
  if (document.getElementById("root")?.dataset.problemBank === "true") return true;
  const localEditor = document.getElementById("root")?.dataset.localEditor;
  return localEditor !== "false" && new URLSearchParams(window.location.search).get("problemBank") === "trial";
}

const trialRevisions = new Map<string, { expected_revision: number; expected_digest: string }>();

function rememberTrialRevision(problemId: string, detail: Pick<ProblemDetailResponse, "bank_revision" | "bank_digest">) {
  if (detail.bank_revision !== undefined && detail.bank_digest) {
    trialRevisions.set(problemId, { expected_revision: detail.bank_revision, expected_digest: detail.bank_digest });
  }
}

function getCookie(name: string): string {
  return (
    document.cookie
      .split(";")
      .map((part) => part.trim())
      .find((part) => part.startsWith(`${name}=`))
      ?.slice(name.length + 1) ?? ""
  );
}

function csrfHeaders(method: string): Record<string, string> {
  if (method.toUpperCase() === "GET") return {};
  const token = getCookie("csrftoken");
  return token ? { "X-CSRFToken": decodeURIComponent(token) } : {};
}

export class EditorRequestError extends Error {
  constructor(public readonly status: number, message: string) {
    super(`HTTP ${status}: ${message}`);
  }
}

let studioDraftProblem: string | null = null;
let studioSession: string | null = null;
export function studioEditSession() {
  studioSession ??= crypto.randomUUID();
  return studioSession;
}
export function setStudioDraftProblem(problemId: string | null) {
  studioDraftProblem = problemId;
}

function previewPath(problemId: string) {
  if (studioDraftProblem === problemId) {
    return `/api/editor/studio/problems/${problemId.split("/").map(encodeURIComponent).join("/")}/draft-preview/`;
  }
  return encodedProblemPath(problemId, "/student-preview/");
}

async function fetchEditorResponse(url: string, init: RequestInit, retryRead: boolean) {
  const delays = [300, 1000];
  for (;;) {
    try {
      const response = await fetch(url, init);
      return { response, responseText: await response.text() };
    } catch (error) {
      if (!retryRead || !(error instanceof TypeError) || init.signal?.aborted) throw error;
      const delay = delays.shift();
      if (delay === undefined) {
        throw new Error("로컬 웹에디터에 연결하지 못했습니다. Docker가 실행 중인지 확인한 뒤 문항을 다시 열어 주세요.");
      }
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }
}

export async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const method = init?.method ?? "GET";
  if (studioDraftProblem && method.toUpperCase() !== "GET"
    && (url.startsWith("/api/editor/problems/") || url.startsWith("/api/editor/problem-bank/editor/"))) {
    throw new Error("Studio 초안 편집 중입니다. 검토 패널에서 Studio 초안에 저장하거나 초안을 닫아 주세요.");
  }
  const hostedEditor = document.getElementById("root")?.dataset.localEditor === "false";
  const useEditorSession = hostedEditor || !trialMode()
    || url.startsWith("/api/editor/reviews/") || url.startsWith("/api/editor/studio/");
  const retryRead = method.toUpperCase() === "GET" && url.startsWith("/api/editor/problem-bank/editor/");
  const { response, responseText } = await fetchEditorResponse(url, {
    ...init,
    headers: {
      Accept: "application/json",
      ...(useEditorSession ? editorAuthHeaders() : {}),
      ...(url.startsWith("/api/editor/studio/problems/") ? { "X-Studio-Edit-Session": studioEditSession() } : {}),
      ...csrfHeaders(method),
      ...init?.headers,
    },
  }, retryRead);
  let body: unknown = responseText;
  if (responseText) {
    try {
      body = JSON.parse(responseText) as unknown;
    } catch {
      // Keep the response text so non-JSON server errors still have context.
    }
  }
  if (!response.ok || (isRecord(body) && body.ok === false)) {
    throw new EditorRequestError(response.status, apiErrorMessage(body));
  }
  return body as T;
}

function apiErrorMessage(body: unknown): string {
  const candidates: unknown[] = [];
  if (isRecord(body)) {
    candidates.push(body.error, body.detail, body.message, body.stderr);
    if (isRecord(body.build)) {
      candidates.push(body.build.error, body.build.stderr);
    }
  } else {
    candidates.push(body);
  }

  const message = candidates.find((value) => typeof value === "string" && value.trim()) as string | undefined;
  if (!message) return "The server could not complete the request.";
  const normalized = message.trim();
  return normalized.length > 2000 ? `${normalized.slice(0, 2000)}…` : normalized;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const KNOWN_STYLE_SEMANTIC_ROLES: Record<string, string> = {
  question: "question",
  instruction: "instruction",
  answer_prompt: "answer_prompt",
  choice: "choice",
  choices: "choice",
  option: "choice",
  options: "choice",
};

function slotRoleMap(layout: LayoutDocument | null | undefined): Map<string, { role: string; source: "explicit" | "inferred" }> {
  const map = new Map<string, { role: string; source: "explicit" | "inferred" }>();
  for (const slot of layout?.slots ?? []) {
    const content = isRecord(slot.content) ? slot.content : {};
    const explicitRole = typeof content.semantic_role === "string" && content.semantic_role ? content.semantic_role : undefined;
    const rawStyleRole = typeof content.style_role === "string" ? content.style_role.toLowerCase() : "";
    const styleRole = KNOWN_STYLE_SEMANTIC_ROLES[rawStyleRole];
    const role = explicitRole ?? styleRole;
    if (!role) continue;
    const source =
      content.semantic_role_source === "explicit" || content.semantic_role_source === "inferred"
        ? content.semantic_role_source
        : explicitRole
          ? "explicit"
          : "inferred";
    map.set(slot.id, { role, source });
  }
  return map;
}

function answerElementProps(
  element: RendererElement,
  fallbackRole?: { role: string; source: "explicit" | "inferred" },
): Record<string, unknown> {
  const semanticRole =
    typeof element.attributes["data-semantic-role"] === "string" && element.attributes["data-semantic-role"]
      ? element.attributes["data-semantic-role"]
      : fallbackRole?.role;
  const semanticRoleSource =
    element.attributes["data-semantic-role-source"] === "explicit" || element.attributes["data-semantic-role-source"] === "inferred"
      ? element.attributes["data-semantic-role-source"]
      : semanticRole
        ? fallbackRole?.source
        : undefined;
  const flowBlock =
    typeof element.attributes["data-flow-block"] === "string" && element.attributes["data-flow-block"].trim()
      ? element.attributes["data-flow-block"].trim()
      : undefined;
  return {
    ...(semanticRole ? { semantic_role: semanticRole } : {}),
    ...(semanticRoleSource ? { semantic_role_source: semanticRoleSource } : {}),
    ...(flowBlock ? { flow_block: flowBlock } : {}),
    ...(isRecord(element.interaction) ? { interaction: element.interaction } : {}),
    ...(isRecord(element.input_style) ? { input_style: element.input_style } : {}),
  };
}

function answerContentProps(content: Record<string, unknown>): Record<string, unknown> {
  const rawStyleRole = typeof content.style_role === "string" ? content.style_role.toLowerCase() : "";
  const explicitSemanticRole =
    typeof content.semantic_role === "string" && content.semantic_role
      ? content.semantic_role
      : undefined;
  const semanticRole = explicitSemanticRole ?? KNOWN_STYLE_SEMANTIC_ROLES[rawStyleRole];
  const semanticRoleSource =
    content.semantic_role_source === "explicit" || content.semantic_role_source === "inferred"
      ? content.semantic_role_source
      : explicitSemanticRole
        ? "explicit"
        : semanticRole
          ? "inferred"
          : undefined;
  const flowBlock =
    typeof content.flow_block === "string" && content.flow_block.trim()
      ? content.flow_block.trim()
      : undefined;
  return {
    ...(semanticRole ? { semantic_role: semanticRole } : {}),
    ...(semanticRoleSource ? { semantic_role_source: semanticRoleSource } : {}),
    ...(flowBlock ? { flow_block: flowBlock } : {}),
    ...(isRecord(content.interaction) ? { interaction: content.interaction } : {}),
    ...(isRecord(content.input_style) ? { input_style: content.input_style } : {}),
  };
}

const PROBLEM_LIST_CACHE_TTL_MS = 15_000;
let problemListCache: { path: string; data: ProblemsListResponse; expiresAt: number } | null = null;
let problemListInFlight: { path: string; promise: Promise<ProblemsListResponse> } | null = null;

export function invalidateProblemListCache(): void {
  problemListCache = null;
  problemListInFlight = null;
}

export function listProblems(options?: { force?: boolean }): Promise<ProblemsListResponse> {
  const path = trialMode() ? "/api/editor/problem-bank/editor/" : "/api/editor/problems/";
  const now = Date.now();
  if (!options?.force && problemListCache && problemListCache.path === path && problemListCache.expiresAt > now) {
    return Promise.resolve(problemListCache.data);
  }
  if (!options?.force && problemListInFlight && problemListInFlight.path === path) {
    return problemListInFlight.promise;
  }
  const promise = requestJson<ProblemsListResponse>(path)
    .then((data) => {
      if (problemListInFlight?.promise === promise) {
        problemListCache = { path, data, expiresAt: Date.now() + PROBLEM_LIST_CACHE_TTL_MS };
      }
      return data;
    })
    .finally(() => {
      if (problemListInFlight?.promise === promise) {
        problemListInFlight = null;
      }
    });
  problemListInFlight = { path, promise };
  return promise;
}

export async function loadProblem(problemId: string): Promise<ProblemDetailResponse> {
  const detail = await requestJson<ProblemDetailResponse>(encodedProblemPath(problemId, "/"));
  rememberTrialRevision(problemId, detail);
  return detail;
}

export function loadStudentPreview(problemId: string): Promise<Record<string, unknown>> {
  return requestJson(previewPath(problemId));
}

export function checkStudentPreview(problemId: string, answer: unknown, revision: string): Promise<{ correct: boolean }> {
  return requestJson(previewPath(problemId), {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ answer, revision }),
  });
}

export async function createProblem(problemId: string, title?: string): Promise<ProblemDetailResponse> {
  const path = trialMode() ? "/api/editor/problem-bank/editor/create/" : "/api/editor/problems/create/";
  const detail = await requestJson<ProblemDetailResponse>(path, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ problem_id: problemId, title }),
  });
  rememberTrialRevision(detail.problem_id, detail);
  invalidateProblemListCache();
  return detail;
}

export async function applyLayoutPatches(
  problemId: string,
  patches: LayoutPatch[],
  options: { format?: boolean; fast?: boolean } = {},
): Promise<LayoutPatchResponse> {
  const revision = trialRevisions.get(problemId);
  if (trialMode() && !revision) throw new Error("Reopen the problem to load its problem bank revision.");
  const response = await requestJson<LayoutPatchResponse>(encodedProblemPath(problemId, "/layout-patch/"), {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      patches,
      format: options.format ?? false,
      fast: options.fast ?? false,
      ...revision,
    }),
  });
  rememberTrialRevision(problemId, response);
  return response;
}

export async function saveTutorFlow(
  problemId: string,
  tutorFlow: TutorRendererStep[],
  options: { format?: boolean; build?: boolean } = {},
): Promise<TutorFlowSaveResponse> {
  const revision = trialRevisions.get(problemId);
  const response = await requestJson<TutorFlowSaveResponse & { bank_revision?: number; bank_digest?: string }>(
    encodedProblemPath(problemId, "/tutor-flow/"),
    {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        tutor_flow: tutorFlow,
        format: options.format ?? false,
        build: options.build ?? true,
        ...revision,
      }),
    },
  );
  rememberTrialRevision(problemId, response);
  return response;
}

export function buildProblem(problemId: string): Promise<BuildProblemResponse> {
  return requestJson<BuildProblemResponse>(encodedProblemPath(problemId, "/build/"), {
    method: "POST",
  });
}

export async function checkoutProblemRevision(
  problemId: string,
  revision: number,
): Promise<ProblemDetailResponse> {
  const detail = await requestJson<ProblemDetailResponse>(
    encodedProblemPath(problemId, "/checkout-revision/"),
    {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ revision }),
    },
  );
  rememberTrialRevision(problemId, detail);
  return detail;
}

export async function saveAnswerReview(problemId: string, review: import("../konva_editor/answerReview").AnswerReviewSettings): Promise<{ ok: boolean; sync_results: AnswerReviewSyncResult[] }> {
  const revision = trialRevisions.get(problemId);
  const response = await requestJson<{ ok: boolean; sync_results: AnswerReviewSyncResult[]; bank_revision?: number; bank_digest?: string }>(
    encodedProblemPath(problemId, "/answer-review/"),
    {
      method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ review, propagate: true, ...revision }),
    },
  );
  rememberTrialRevision(problemId, response);
  return response;
}

export interface PlacementSyncResult {
  language: string;
  problem_id: string;
  status: "success" | "partial" | "skipped" | "error";
  applied: number;
  missing: string[];
  saved: boolean;
  error?: string;
}

export interface AnswerReviewSyncResult {
  language: string;
  problem_id: string;
  status: "success" | "skipped" | "error";
  saved: boolean;
  error?: string;
}

export function syncAnswerReviews(problemId: string, languages: string[]): Promise<{ results: AnswerReviewSyncResult[] }> {
  return requestJson(encodedProblemPath(problemId, "/answer-review-sync/"), {
    method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ languages }),
  });
}

export function syncTextPlacements(problemId: string, languages: string[], placements: { id: string; role: string }[]): Promise<{ results: PlacementSyncResult[] }> {
  return requestJson(encodedProblemPath(problemId, "/placement-sync/"), {
    method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ languages, placements }),
  });
}

export function tutorPreviewStatus(): Promise<TutorPreviewStatusResponse> {
  return requestJson<TutorPreviewStatusResponse>("/api/editor/tutor-preview/status/");
}

export function sendTutorPreviewMessage(options: {
  mode: TutorPreviewMode;
  message: string;
  history: TutorPreviewMessage[];
  payload: Record<string, unknown>;
}): Promise<TutorPreviewResponse> {
  return requestJson<TutorPreviewResponse>("/api/editor/tutor-preview/", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(options),
  });
}

export async function synthesizeTutorSpeech(options: { text: string; locale: string; payload?: Record<string, unknown> }): Promise<Blob> {
  const response = await fetch("/api/editor/tutor-preview/speech/", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "audio/mpeg, application/json", ...editorAuthHeaders(), ...csrfHeaders("POST") },
    body: JSON.stringify(options),
  });
  if (!response.ok) {
    const contentType = response.headers.get("content-type") ?? "";
    const body = contentType.includes("application/json") ? await response.json() : await response.text();
    throw new Error(`HTTP ${response.status}: ${typeof body === "string" ? body : JSON.stringify(body)}`);
  }
  return response.blob();
}

export function problemDetailToCanonicalProblem(detail: ProblemDetailResponse): ProblemJson {
  const layout = detail.layout;
  const renderer = detail.renderer;
  const canvas = renderer?.canvas ?? renderer?.view_box ?? layout?.canvas ?? { width: 640, height: 640 };
  const slotRegions = slotRegionMap(layout);
  const slotRoles = slotRoleMap(layout);

  let objects: ProblemObject[] = [];
  if (renderer?.elements?.length) {
    const { objects: fracObjects, consumedSlotIds: fracConsumed } = rendererElementsToFractionObjects(
      detail.problem_id,
      renderer.elements,
      slotRegions,
      slotRoles,
    );
    assertMergedObjectsTrackSources(fracObjects, fracConsumed);
    const remaining = renderer.elements.filter((el) => !fracConsumed.has(sourceId(el)));
    objects = [
      ...fracObjects,
      ...remaining.flatMap((element) =>
        rendererElementToProblemObject(
          detail.problem_id,
          element,
          slotRegions.get(sourceId(element)),
          slotRoles.get(sourceId(element)),
        ),
      ),
    ];
  } else if (layout?.slots?.length) {
    const { objects: fracObjects, consumedSlotIds: fracConsumed } = layoutSlotsToFractionObjects(
      detail.problem_id,
      layout.slots,
      slotRegions,
    );
    assertMergedObjectsTrackSources(fracObjects, fracConsumed);
    const remaining = layout.slots.filter((s) => !fracConsumed.has(s.id));
    objects = [
      ...fracObjects,
      ...remaining.flatMap((slot) => layoutSlotToProblemObject(detail.problem_id, slot, slotRegions.get(slot.id))),
    ];
  }

  // Other layout groups describe reading order or answer structure.
  const editorGroups = Object.fromEntries(
    (layout?.groups ?? [])
      .filter(group => group.id?.startsWith("editor.") && Array.isArray(group.member_ids))
      .map(group => [group.id, group.member_ids]),
  );
  return {
    id: detail.problem_id,
    title: layout?.title ?? detail.problem_id,
    canvas,
    objects,
    ...(Object.keys(editorGroups).length ? { editor_groups: editorGroups } : {}),
  };
}

function fractionBaseFromSlotId(slotId: string): string | null {
  const match = slotId.match(/^(.*)\.(num|den|bar|whole)(\..*)?$/);
  return match ? match[1] : null;
}

function rendererElementsToFractionObjects(
  problemId: string,
  elements: RendererElement[],
  slotRegions: Map<string, string>,
  slotRoles?: Map<string, { role: string; source?: "explicit" | "inferred" }>,
): { objects: ProblemObject[]; consumedSlotIds: Set<string> } {
  const groups = new Map<string, RendererElement[]>();
  for (const element of elements) {
    const slotId = sourceId(element);
    const base = fractionBaseFromSlotId(slotId);
    if (!base) continue;
    const group = groups.get(base) ?? [];
    group.push(element);
    groups.set(base, group);
  }

  const consumedSlotIds = new Set<string>();
  const objects: ProblemObject[] = [];
  for (const [base, group] of groups) {
    const numEl = group.find((el) => sourceId(el).includes(".num"));
    const denEl = group.find((el) => sourceId(el).includes(".den"));
    const barEl = group.find((el) => sourceId(el).includes(".bar"));
    const wholeEl = group.find((el) => sourceId(el).includes(".whole"));
    if (!numEl || !denEl || !barEl) continue;

    const wholeText = wholeEl ? stringValue(wholeEl.text, "") : "";
    const numText = stringValue(numEl.text, "");
    const denText = stringValue(denEl.text, "");
    const latex = `${wholeText}\\frac{${numText}}{${denText}}`;
    const fontSize = numberValue(numEl.attributes["font-size"], 28);
    const color = stringValue(numEl.attributes.fill, "#111827");
    const barX1 = numberValue(barEl.attributes.x1, 0);
    const barX2 = numberValue(barEl.attributes.x2, barX1 + 30);
    const barY = numberValue(barEl.attributes.y1, 0);
    const minBarX = Math.min(barX1, barX2);
    const maxBarX = Math.max(barX1, barX2);
    const smallFont = Math.max(16, fontSize * 0.78);
    const estimateWidth = (text: string, font: number) => {
      let w = 0;
      for (const ch of text) {
        w += (ch === "1" || ch === "l" || ch === "i" || ch === "." || ch === ",") ? font * 0.36 : font * 0.58;
      }
      return Math.max(font * 0.36, w);
    };
    const numWidth = estimateWidth(numText, smallFont);
    const denWidth = estimateWidth(denText, smallFont);
    const fractionWidth = Math.max(18, Math.max(numWidth, denWidth) + smallFont * 0.35);
    const wholeTextWidth = wholeText ? estimateWidth(wholeText, fontSize) : 0;
    const gap = wholeText ? Math.max(3, Math.round(fontSize * 0.15)) : 0;
    const wholeWidth = wholeText ? wholeTextWidth + gap : 0;
    const totalContentWidth = wholeWidth + fractionWidth;

    let leftX: number;
    if (wholeEl) {
      const wholeAttrX = numberValue(wholeEl.attributes.x, minBarX - wholeWidth);
      leftX = Math.min(minBarX - wholeWidth, wholeAttrX - wholeTextWidth / 2);
    } else {
      leftX = minBarX - 3;
    }
    const width = Math.max(totalContentWidth + 6, maxBarX - leftX + 4);
    const height = Math.max(50, Math.round(fontSize * 2.2));
    const y = Math.round(barY - height / 2);
    const x = Math.round(leftX);

    const roleMeta = slotRoles?.get(base) || slotRoles?.get(sourceId(numEl));
    objects.push({
      id: base,
      type: "math_text",
      x,
      y,
      props: {
        latex,
        text: latex,
        fontSize,
        width,
        height,
        color,
        textAlign: "center",
        lineHeight: 1.25,
        sourceKind: "text_box",
        sourceRegionId: slotRegions.get(base) || slotRegions.get(sourceId(numEl)),
        sourceSlotIds: group.map((el) => sourceId(el)),
        ...(roleMeta ? { semantic_role: roleMeta.role, ...(roleMeta.source ? { semantic_role_source: roleMeta.source } : {}) } : {}),
      },
    });

    for (const el of group) consumedSlotIds.add(sourceId(el));
  }
  return { objects, consumedSlotIds };
}

function layoutSlotsToFractionObjects(
  problemId: string,
  slots: LayoutSlot[],
  slotRegions: Map<string, string>,
): { objects: ProblemObject[]; consumedSlotIds: Set<string> } {
  const groups = new Map<string, LayoutSlot[]>();
  for (const slot of slots) {
    const base = fractionBaseFromSlotId(slot.id);
    if (!base) continue;
    const group = groups.get(base) ?? [];
    group.push(slot);
    groups.set(base, group);
  }

  const consumedSlotIds = new Set<string>();
  const objects: ProblemObject[] = [];
  for (const [base, group] of groups) {
    const numSlot = group.find((s) => s.id.includes(".num"));
    const denSlot = group.find((s) => s.id.includes(".den"));
    const barSlot = group.find((s) => s.id.includes(".bar"));
    const wholeSlot = group.find((s) => s.id.includes(".whole"));
    if (!numSlot || !denSlot || !barSlot) continue;

    const wholeText = wholeSlot ? stringValue(wholeSlot.content.text, "") : "";
    const numText = stringValue(numSlot.content.text, "");
    const denText = stringValue(denSlot.content.text, "");
    const latex = `${wholeText}\\frac{${numText}}{${denText}}`;
    const fontSize = numberValue(numSlot.content.font_size, 28);
    const color = stringValue(numSlot.content.fill, "#111827");
    const barX1 = numberValue(barSlot.content.x1, 0);
    const barX2 = numberValue(barSlot.content.x2, barX1 + 30);
    const barY = numberValue(barSlot.content.y1, 0);
    const minBarX = Math.min(barX1, barX2);
    const maxBarX = Math.max(barX1, barX2);
    const smallFont = Math.max(16, fontSize * 0.78);
    const estimateWidth = (text: string, font: number) => {
      let w = 0;
      for (const ch of text) {
        w += (ch === "1" || ch === "l" || ch === "i" || ch === "." || ch === ",") ? font * 0.36 : font * 0.58;
      }
      return Math.max(font * 0.36, w);
    };
    const numWidth = estimateWidth(numText, smallFont);
    const denWidth = estimateWidth(denText, smallFont);
    const fractionWidth = Math.max(18, Math.max(numWidth, denWidth) + smallFont * 0.35);
    const wholeTextWidth = wholeText ? estimateWidth(wholeText, fontSize) : 0;
    const gap = wholeText ? Math.max(3, Math.round(fontSize * 0.15)) : 0;
    const wholeWidth = wholeText ? wholeTextWidth + gap : 0;
    const totalContentWidth = wholeWidth + fractionWidth;

    let leftX: number;
    if (wholeSlot) {
      const wholeAttrX = numberValue(wholeSlot.content.x, minBarX - wholeWidth);
      leftX = Math.min(minBarX - wholeWidth, wholeAttrX - wholeTextWidth / 2);
    } else {
      leftX = minBarX - 3;
    }
    const width = Math.max(totalContentWidth + 6, maxBarX - leftX + 4);
    const height = Math.max(50, Math.round(fontSize * 2.2));
    const y = Math.round(barY - height / 2);
    const x = Math.round(leftX);

    objects.push({
      id: base,
      type: "math_text",
      x,
      y,
      props: {
        latex,
        text: latex,
        fontSize,
        width,
        height,
        color,
        textAlign: "center",
        lineHeight: 1.25,
        sourceKind: "text_box",
        sourceRegionId: slotRegions.get(base) || slotRegions.get(numSlot.id),
        sourceSlotIds: group.map((s) => s.id),
      },
    });

    for (const s of group) consumedSlotIds.add(s.id);
  }
  return { objects, consumedSlotIds };
}

function slotRegionMap(layout: LayoutDocument | null): Map<string, string> {
  const regions = layout?.regions ?? [];
  const map = new Map<string, string>();
  for (const region of regions) {
    if (!region?.id || !Array.isArray(region.slot_ids)) continue;
    for (const slotId of region.slot_ids) {
      if (typeof slotId === "string" && slotId) map.set(slotId, region.id);
    }
  }
  return map;
}

function rendererElementsToTableObjects(elements: RendererElement[]): { objects: ProblemObject[]; consumedSlotIds: Set<string> } {
  const groups = new Map<string, RendererElement[]>();
  for (const element of elements) {
    const slotId = sourceId(element);
    const base = tableBaseFromSlotId(slotId);
    if (!base) continue;
    const group = groups.get(base) ?? [];
    group.push(element);
    groups.set(base, group);
  }

  const consumedSlotIds = new Set<string>();
  const objects: ProblemObject[] = [];
  for (const [base, group] of groups) {
    const table = rendererTableGroupToProblemObject(base, group);
    if (!table) continue;
    objects.push(table);
    for (const element of group) consumedSlotIds.add(sourceId(element));
  }
  return { objects, consumedSlotIds };
}

function layoutSlotsToTableObjects(slots: LayoutSlot[]): { objects: ProblemObject[]; consumedSlotIds: Set<string> } {
  const groups = new Map<string, LayoutSlot[]>();
  for (const slot of slots) {
    const base = tableBaseFromSlotId(slot.id);
    if (!base) continue;
    const group = groups.get(base) ?? [];
    group.push(slot);
    groups.set(base, group);
  }

  const consumedSlotIds = new Set<string>();
  const objects: ProblemObject[] = [];
  for (const [base, group] of groups) {
    const table = layoutTableGroupToProblemObject(base, group);
    if (!table) continue;
    objects.push(table);
    for (const slot of group) consumedSlotIds.add(slot.id);
  }
  return { objects, consumedSlotIds };
}

function rendererTableGroupToProblemObject(base: string, elements: RendererElement[]): ProblemObject | null {
  const outer = elements.find((element) => sourceId(element) === `${base}.outer` && element.type === "rect");
  if (!outer) return null;
  const attrs = outer.attributes;
  const x = numberValue(attrs.x, 0);
  const y = numberValue(attrs.y, 0);
  const width = numberValue(attrs.width, 1);
  const height = numberValue(attrs.height, 1);
  const verticals = elements
    .filter((element) => /^v\d+$/.test(tableSuffix(sourceId(element), base)) && (element.type === "line" || element.type === "rect"))
    .map((element) =>
      element.type === "line"
        ? numberValue(element.attributes.x1, x)
        : numberValue(element.attributes.x, x) + numberValue(element.attributes.width, 0) / 2,
    )
    .sort((a, b) => a - b);
  const horizontals = elements
    .filter((element) => /^h\d+$/.test(tableSuffix(sourceId(element), base)) && (element.type === "line" || element.type === "rect"))
    .map((element) =>
      element.type === "line"
        ? numberValue(element.attributes.y1, y)
        : numberValue(element.attributes.y, y) + numberValue(element.attributes.height, 0) / 2,
    )
    .sort((a, b) => a - b);

  const columnEdges = [x, ...verticals, x + width];
  const rowEdges = [y, ...horizontals, y + height];
  const cellBgMap = new Map<string, string>();
  for (const element of elements) {
    if (element.type !== "rect") continue;
    const bgMatch = tableSuffix(sourceId(element), base).match(/^bg_r(\d+)c(\d+)$/);
    if (!bgMatch) continue;
    const bgFill = stringValue(element.attributes.fill, "");
    if (bgFill && bgFill !== "none" && bgFill !== "transparent") {
      cellBgMap.set(`${bgMatch[1]}:${bgMatch[2]}`, bgFill);
    }
  }
  const cells = elements.flatMap((element) => rendererElementToTableCell(base, element)).map((cell) => {
    const bgFill = cellBgMap.get(`${cell.row}:${cell.col}`);
    return bgFill ? { ...cell, fill: bgFill } : cell;
  });
  for (const [key, bgFill] of cellBgMap) {
    const [rowStr, colStr] = key.split(":");
    const row = Number(rowStr);
    const col = Number(colStr);
    if (!cells.some((c) => c.row === row && c.col === col)) {
      cells.push({ row, col, text: "", fontSize: 20, color: "#111827", align: "center", fill: bgFill });
    }
  }
  return {
    id: base,
    type: "table",
    x,
    y,
    props: {
      columnWidths: edgesToSpans(columnEdges),
      rowHeights: edgesToSpans(rowEdges),
      cells,
      fill: stringValue(attrs.fill, "#ffffff"),
      stroke: stringValue(attrs.stroke, "#111827"),
      strokeWidth: numberValue(attrs["stroke-width"], 1),
      sourceSlotIds: elements.map((element) => sourceId(element)),
      dividerKinds: Object.fromEntries(
        elements
          .filter((element) => /^[vh]\d+$/.test(tableSuffix(sourceId(element), base)))
          .map((element) => [sourceId(element), element.type === "rect" ? "rect" : "line"]),
      ),
    },
  };
}

function layoutTableGroupToProblemObject(base: string, slots: LayoutSlot[]): ProblemObject | null {
  const outer = slots.find((slot) => slot.id === `${base}.outer` && slot.kind === "rect");
  if (!outer) return null;
  const content = outer.content;
  const x = numberValue(content.x, 0);
  const y = numberValue(content.y, 0);
  const width = numberValue(content.width, 1);
  const height = numberValue(content.height, 1);
  const verticals = slots
    .filter((slot) => /^v\d+$/.test(tableSuffix(slot.id, base)) && (slot.kind === "line" || slot.kind === "rect"))
    .map((slot) =>
      slot.kind === "line"
        ? numberValue(slot.content.x1, x)
        : numberValue(slot.content.x, x) + numberValue(slot.content.width, 0) / 2,
    )
    .sort((a, b) => a - b);
  const horizontals = slots
    .filter((slot) => /^h\d+$/.test(tableSuffix(slot.id, base)) && (slot.kind === "line" || slot.kind === "rect"))
    .map((slot) =>
      slot.kind === "line"
        ? numberValue(slot.content.y1, y)
        : numberValue(slot.content.y, y) + numberValue(slot.content.height, 0) / 2,
    )
    .sort((a, b) => a - b);

  const columnEdges = [x, ...verticals, x + width];
  const rowEdges = [y, ...horizontals, y + height];
  const cellBgMap = new Map<string, string>();
  for (const slot of slots) {
    if (slot.kind !== "rect") continue;
    const bgMatch = tableSuffix(slot.id, base).match(/^bg_r(\d+)c(\d+)$/);
    if (!bgMatch) continue;
    const bgFill = stringValue(slot.content.fill, "");
    if (bgFill && bgFill !== "none" && bgFill !== "transparent") {
      cellBgMap.set(`${bgMatch[1]}:${bgMatch[2]}`, bgFill);
    }
  }
  const cells = slots.flatMap((slot) => layoutSlotToTableCell(base, slot)).map((cell) => {
    const bgFill = cellBgMap.get(`${cell.row}:${cell.col}`);
    return bgFill ? { ...cell, fill: bgFill } : cell;
  });
  for (const [key, bgFill] of cellBgMap) {
    const [rowStr, colStr] = key.split(":");
    const row = Number(rowStr);
    const col = Number(colStr);
    if (!cells.some((c) => c.row === row && c.col === col)) {
      cells.push({ row, col, text: "", fontSize: 20, color: "#111827", align: "center", fill: bgFill });
    }
  }
  return {
    id: base,
    type: "table",
    x,
    y,
    props: {
      columnWidths: edgesToSpans(columnEdges),
      rowHeights: edgesToSpans(rowEdges),
      cells,
      fill: stringValue(content.fill, "#ffffff"),
      stroke: stringValue(content.stroke, "#111827"),
      strokeWidth: numberValue(content.stroke_width, 1),
      sourceSlotIds: slots.map((slot) => slot.id),
      dividerKinds: Object.fromEntries(
        slots
          .filter((slot) => /^[vh]\d+$/.test(tableSuffix(slot.id, base)))
          .map((slot) => [slot.id, slot.kind === "rect" ? "rect" : "line"]),
      ),
    },
  };
}

function rendererElementToProblemObject(
  problemId: string,
  element: RendererElement,
  sourceRegionId?: string,
  fallbackRole?: { role: string; source: "explicit" | "inferred" },
): ProblemObject[] {
  const attrs = element.attributes;
  const parsedOpacity = optionalNumberValue(attrs.opacity);
  const opacityProps = parsedOpacity !== undefined && parsedOpacity >= 0 && parsedOpacity < 1 ? { opacity: parsedOpacity } : {};
  const regionProps = { ...(sourceRegionId ? { sourceRegionId } : {}), ...opacityProps };
  const elementAnswerProps = answerElementProps(element, fallbackRole);
  switch (element.type) {
    case "text": {
      const text = stringValue(element.text, "");
      if (!text) return [];
      const fontSize = numberValue(attrs["font-size"], 28);
      const width = textWidthEstimate(text, fontSize, optionalNumberValue(attrs.max_width));
      const height = Math.max(24, fontSize * 1.25);
      const anchor = stringValue(attrs["text-anchor"], "start");
      const x = numberValue(attrs.x, 0) - (anchor === "middle" ? width / 2 : anchor === "end" ? width : 0);
      const y = numberValue(attrs.y, 0) - fontSize;
      return [
        {
          id: sourceId(element),
          type: "math_text",
          x,
          y,
          props: {
            latex: text,
            text,
            fontSize,
            width,
            height,
            fontFamily: stringValue(attrs["font-family"], ""),
            color: stringValue(attrs.fill, "#111111"),
            textAlign: anchor === "middle" ? "center" : anchor === "end" ? "right" : "left",
            lineHeight: 1.2,
            sourceKind: "text",
            transform: stringValue(attrs.transform, ""),
            ...regionProps,
            ...elementAnswerProps,
          },
        },
      ];
    }
    case "text_box": {
      const text = stringValue(element.text, "");
      if (!text) return [];
      const fontSize = numberValue(attrs["font-size"], 28);
      const width = numberValue(attrs["data-box-width"], numberValue(attrs.width, numberValue(attrs.max_width, textWidthEstimate(text, fontSize))));
      const lineHeight = numberValue(attrs["data-line-height"], 1.25);
      const height = numberValue(attrs["data-box-height"], fittedTextBoxHeight(text, fontSize, width, lineHeight));
      const align = stringValue(attrs["data-text-align"], stringValue(attrs["text-anchor"], "left"));
      const rawValign = stringValue(attrs["data-vertical-align"], stringValue(attrs.valign, "top"));
      return [
        {
          id: sourceId(element),
          type: "math_text",
          x: numberValue(attrs["data-box-x"], numberValue(attrs.x, 0)),
          y: numberValue(attrs["data-box-y"], numberValue(attrs.y, 0)),
          props: {
            latex: text,
            text,
            fontSize,
            width,
            height,
            fontFamily: stringValue(attrs["font-family"], ""),
            color: stringValue(attrs.fill, "#111111"),
            textAlign: align === "middle" || align === "center" ? "center" : align === "end" || align === "right" ? "right" : "left",
            verticalAlign: rawValign === "bottom" ? "bottom" : rawValign === "middle" || rawValign === "center" ? "middle" : "top",
            lineHeight,
            sourceKind: "text_box",
            transform: stringValue(attrs.transform, ""),
            ...regionProps,
            ...elementAnswerProps,
          },
        },
      ];
    }
    case "rect":
      return [
        {
          id: sourceId(element),
          type: "basic_shape",
          x: numberValue(attrs.x, 0),
          y: numberValue(attrs.y, 0),
          props: {
            shape: "rectangle",
            width: numberValue(attrs.width, 120),
            height: numberValue(attrs.height, 80),
            fill: stringValue(attrs.fill, "transparent"),
            stroke: stringValue(attrs.stroke, "#111827"),
            strokeWidth: numberValue(attrs["stroke-width"], 1),
            strokeDasharray: stringValue(attrs["stroke-dasharray"], ""),
            transform: stringValue(attrs.transform, ""),
            ...regionProps,
            ...elementAnswerProps,
          },
        },
      ];
    case "line": {
      const x1 = numberValue(attrs.x1, 0);
      const y1 = numberValue(attrs.y1, 0);
      const x2 = numberValue(attrs.x2, x1);
      const y2 = numberValue(attrs.y2, y1);
      return [
        {
          id: sourceId(element),
          type: "basic_shape",
          x: x1,
          y: y1,
          props: {
            shape: "line",
            width: x2 - x1,
            height: y2 - y1,
            stroke: stringValue(attrs.stroke, "#111827"),
            strokeWidth: numberValue(attrs["stroke-width"], 1),
            strokeDasharray: stringValue(attrs["stroke-dasharray"], ""),
            transform: stringValue(attrs.transform, ""),
            ...regionProps,
            ...elementAnswerProps,
          },
        },
      ];
    }
    case "circle": {
      const r = numberValue(attrs.r, 40);
      const cx = numberValue(attrs.cx, r);
      const cy = numberValue(attrs.cy, r);
      return [
        {
          id: sourceId(element),
          type: "basic_shape",
          x: cx - r,
          y: cy - r,
          props: {
            shape: "ellipse",
            width: r * 2,
            height: r * 2,
            fill: stringValue(attrs.fill, "none"),
            stroke: stringValue(attrs.stroke, "#111827"),
            strokeWidth: numberValue(attrs["stroke-width"], 1),
            strokeDasharray: stringValue(attrs["stroke-dasharray"], ""),
            transform: stringValue(attrs.transform, ""),
            ...regionProps,
            ...elementAnswerProps,
          },
        },
      ];
    }
    case "polygon": {
      return polygonElementToPathObject(sourceId(element), attrs.points, {
        fill: stringValue(attrs.fill, "none"),
        stroke: stringValue(attrs.stroke, "#111827"),
        strokeWidth: numberValue(attrs["stroke-width"], 1),
        strokeDasharray: stringValue(attrs["stroke-dasharray"], ""),
        transform: stringValue(attrs.transform, ""),
        ...regionProps,
        ...elementAnswerProps,
      });
    }
    case "image": {
      const iconSpec = stringValue(attrs["data-icon-spec"], "");
      const avatarSpec = stringValue(attrs["data-avatar-spec"], "");
      const illusSpec = stringValue(attrs["data-illustration-spec"], "");
      const href = isIconUri(iconSpec)
        ? iconSpec
        : isPeepsUri(avatarSpec) || isAvatarUri(avatarSpec)
          ? avatarSpec
          : isIllustrationUri(illusSpec)
            ? illusSpec
            : stringValue(attrs.href, stringValue(attrs["xlink:href"], ""));
      return [
        {
          id: sourceId(element),
          type: "image",
          x: numberValue(attrs.x, 0),
          y: numberValue(attrs.y, 0),
        props: {
          src: resolveProblemAssetUrl(problemId, href),
          width: numberValue(attrs.width, 120),
          height: numberValue(attrs.height, 80),
          alt: sourceId(element),
          preserveAspectRatio: stringValue(attrs.preserveAspectRatio, stringValue(attrs.preserve_aspect_ratio, "xMidYMid meet")),
          transform: stringValue(attrs.transform, ""),
          ...regionProps,
          ...elementAnswerProps,
        },
      },
      ];
    }
    case "interactive_widget": {
      const widgetRaw = isRecord(element.widget)
        ? element.widget
        : isRecord(attrs.widget)
          ? attrs.widget
          : { kind: "protractor_2d", version: 1, mode: "sandbox" };
      return [
        {
          id: sourceId(element),
          type: "interactive_widget",
          x: numberValue(attrs.x, 0),
          y: numberValue(attrs.y, 0),
          props: {
            width: numberValue(attrs.width, 420),
            height: numberValue(attrs.height, 280),
            widget: widgetRaw as unknown as import("@modu/student-renderer").InteractiveWidgetSpec,
            transform: stringValue(attrs.transform, ""),
            ...regionProps,
            ...elementAnswerProps,
          },
        },
      ];
    }
    case "path": {
      const path = localizePathData(stringValue(attrs.d, ""));
      return [
        {
          id: sourceId(element),
          type: "path",
          x: path.x,
          y: path.y,
          props: {
            d: path.d,
            width: path.width,
            height: path.height,
            fill: stringValue(attrs.fill, "none"),
            stroke: stringValue(attrs.stroke, "#111827"),
            strokeWidth: numberValue(attrs["stroke-width"], 1),
            strokeDasharray: stringValue(attrs["stroke-dasharray"], ""),
            transform: stringValue(attrs.transform, ""),
            ...regionProps,
            ...elementAnswerProps,
          },
        },
      ];
    }
    default:
      return [];
  }
}

function layoutSlotToProblemObject(problemId: string, slot: LayoutSlot, sourceRegionId?: string): ProblemObject[] {
  const content = slot.content;
  const parsedOpacity = optionalNumberValue(content.opacity);
  const opacityProps = parsedOpacity !== undefined && parsedOpacity >= 0 && parsedOpacity < 1 ? { opacity: parsedOpacity } : {};
  const regionProps = { ...(sourceRegionId ? { sourceRegionId } : {}), ...opacityProps };
  switch (slot.kind) {
    case "text": {
      const text = stringValue(content.text, slot.id);
      const fontSize = numberValue(content.font_size, 28);
      const width = numberValue(content.max_width, textWidthEstimate(text, fontSize));
      const anchor = stringValue(content.anchor, "start");
      const x = numberValue(content.x, 0) - (anchor === "middle" ? width / 2 : anchor === "end" ? width : 0);
      const y = numberValue(content.y, 0) - fontSize;
      return [
        {
          id: slot.id,
          type: "math_text",
          x,
          y,
          props: {
            latex: text,
            text,
            fontSize,
            width,
            height: Math.max(24, fontSize * 1.2),
            fontFamily: stringValue(content.font_family, ""),
            color: stringValue(content.fill, "#111111"),
            textAlign: anchor === "middle" ? "center" : anchor === "end" ? "right" : "left",
            lineHeight: 1.2,
            sourceKind: "text",
            transform: stringValue(content.transform, ""),
            ...regionProps,
            ...answerContentProps(content),
          },
        },
      ];
    }
    case "text_box": {
      const text = stringValue(content.text, slot.id);
      const x = numberValue(content.x, 0);
      const y = numberValue(content.y, 0);
      const fontSize = numberValue(content.font_size, 28);
      const width = numberValue(content.width, 280);
      const lineHeight = numberValue(content.line_height, 1.25);
      return [
        {
          id: slot.id,
          type: "math_text",
          x,
          y,
          props: {
            latex: text,
            text,
            fontSize,
            width,
            height: numberValue(content.height, fittedTextBoxHeight(text, fontSize, width, lineHeight)),
            fontFamily: stringValue(content.font_family, ""),
            color: stringValue(content.fill, "#111111"),
            textAlign: content.align === "right" ? "right" : content.align === "center" ? "center" : "left",
            verticalAlign: content.valign === "bottom" ? "bottom" : content.valign === "middle" || content.valign === "center" ? "middle" : "top",
            lineHeight,
            sourceKind: "text_box",
            transform: stringValue(content.transform, ""),
            ...regionProps,
            ...answerContentProps(content),
          },
        },
      ];
    }
    case "rect":
      return [
        {
          id: slot.id,
          type: "basic_shape",
          x: numberValue(content.x, 0),
          y: numberValue(content.y, 0),
          props: {
            shape: "rectangle",
            width: numberValue(content.width, 120),
            height: numberValue(content.height, 80),
            fill: stringValue(content.fill, "none"),
            stroke: stringValue(content.stroke, "#111827"),
            strokeWidth: numberValue(content.stroke_width, 1),
            strokeDasharray: stringValue(content.stroke_dasharray, ""),
            transform: stringValue(content.transform, ""),
            ...regionProps,
            ...answerContentProps(content),
          },
        },
      ];
    case "line": {
      const x1 = numberValue(content.x1, 0);
      const y1 = numberValue(content.y1, 0);
      const x2 = numberValue(content.x2, x1);
      const y2 = numberValue(content.y2, y1);
      return [
        {
          id: slot.id,
          type: "basic_shape",
          x: x1,
          y: y1,
          props: {
            shape: "line",
            width: x2 - x1,
            height: y2 - y1,
            stroke: stringValue(content.stroke, "#111827"),
            strokeWidth: numberValue(content.stroke_width, 1),
            transform: stringValue(content.transform, ""),
            ...regionProps,
            ...answerContentProps(content),
          },
        },
      ];
    }
    case "circle": {
      const r = numberValue(content.r, 40);
      const cx = numberValue(content.cx, r);
      const cy = numberValue(content.cy, r);
      return [
        {
          id: slot.id,
          type: "basic_shape",
          x: cx - r,
          y: cy - r,
          props: {
            shape: "ellipse",
            width: r * 2,
            height: r * 2,
            fill: stringValue(content.fill, "none"),
            stroke: stringValue(content.stroke, "#111827"),
            strokeWidth: numberValue(content.stroke_width, 1),
            transform: stringValue(content.transform, ""),
            ...regionProps,
            ...answerContentProps(content),
          },
        },
      ];
    }
    case "polygon": {
      return polygonElementToPathObject(slot.id, content.points, {
        fill: stringValue(content.fill, "none"),
        stroke: stringValue(content.stroke, "#111827"),
        strokeWidth: numberValue(content.stroke_width, 1),
        strokeDasharray: stringValue(content.stroke_dasharray, ""),
        transform: stringValue(content.transform, ""),
        ...regionProps,
        ...answerContentProps(content),
      });
    }
    case "icon":
      return [
        {
          id: slot.id,
          type: "image",
          x: numberValue(content.x, 0),
          y: numberValue(content.y, 0),
          props: {
            src: encodeIconUri(normalizeMathIconConfig(content)),
            width: numberValue(content.width, 120),
            height: numberValue(content.height, 120),
            preserveAspectRatio: stringValue(content.preserve_aspect_ratio, "xMidYMid meet"),
            transform: stringValue(content.transform, ""),
            ...regionProps,
            ...answerContentProps(content),
          },
        },
      ];
    case "avatar":
      return [
        {
          id: slot.id,
          type: "image",
          x: numberValue(content.x, 0),
          y: numberValue(content.y, 0),
          props: {
            src: encodeAvatarUri(normalizeAvatarConfig(content)),
            width: numberValue(content.width, 140),
            height: numberValue(content.height, 160),
            preserveAspectRatio: stringValue(content.preserve_aspect_ratio, "xMidYMid meet"),
            transform: stringValue(content.transform, ""),
            ...regionProps,
            ...answerContentProps(content),
          },
        },
      ];
    case "image":
      return [
        {
          id: slot.id,
          type: "image",
          x: numberValue(content.x, 0),
          y: numberValue(content.y, 0),
          props: {
            src: resolveProblemAssetUrl(problemId, stringValue(content.href, "")),
            width: numberValue(content.width, 120),
            height: numberValue(content.height, 80),
            preserveAspectRatio: stringValue(content.preserve_aspect_ratio, "xMidYMid meet"),
            transform: stringValue(content.transform, ""),
            ...regionProps,
            ...answerContentProps(content),
          },
        },
      ];
    case "interactive_widget":
      return [
        {
          id: slot.id,
          type: "interactive_widget",
          x: numberValue(content.x, 0),
          y: numberValue(content.y, 0),
          props: {
            width: numberValue(content.width, 420),
            height: numberValue(content.height, 280),
            widget: (isRecord(content.widget)
              ? content.widget
              : { kind: "protractor_2d", version: 1, mode: "sandbox" }) as unknown as import("@modu/student-renderer").InteractiveWidgetSpec,
            transform: stringValue(content.transform, ""),
            ...regionProps,
            ...answerContentProps(content),
          },
        },
      ];
    case "path": {
      const path = localizePathData(stringValue(content.d, ""));
      return [
        {
          id: slot.id,
          type: "path",
          x: path.x,
          y: path.y,
          props: {
            d: path.d,
            width: path.width,
            height: path.height,
            fill: stringValue(content.fill, "none"),
            stroke: stringValue(content.stroke, "#111827"),
            strokeWidth: numberValue(content.stroke_width, 1),
            transform: stringValue(content.transform, ""),
            ...regionProps,
            ...answerContentProps(content),
          },
        },
      ];
    }
    default:
      return [];
  }
}

function rendererElementToTableCell(base: string, element: RendererElement) {
  if (element.type !== "text" && element.type !== "text_box") return [];
  const match = tableCellMatch(sourceId(element), base);
  if (!match) return [];
  const rawAlign = stringValue(element.attributes.align, "");
  const anchor = stringValue(element.attributes["text-anchor"], "middle");
  const align: "left" | "center" | "right" =
    rawAlign === "left" || rawAlign === "center" || rawAlign === "right"
      ? rawAlign
      : anchor === "start"
        ? "left"
        : anchor === "end"
          ? "right"
          : "center";
  return [
    {
      row: match.row,
      col: match.col,
      text: stringValue(element.text, ""),
      fontSize: numberValue(element.attributes["font-size"], 24),
      color: stringValue(element.attributes.fill, "#111827"),
      align,
    },
  ];
}

function layoutSlotToTableCell(base: string, slot: LayoutSlot) {
  if (slot.kind !== "text" && slot.kind !== "text_box") return [];
  const match = tableCellMatch(slot.id, base);
  if (!match) return [];
  const rawAlign = stringValue(slot.content.align, "");
  const anchor = stringValue(slot.content.anchor, "middle");
  const align: "left" | "center" | "right" =
    rawAlign === "left" || rawAlign === "center" || rawAlign === "right"
      ? rawAlign
      : anchor === "start"
        ? "left"
        : anchor === "end"
          ? "right"
          : "center";
  return [
    {
      row: match.row,
      col: match.col,
      text: stringValue(slot.content.text, ""),
      fontSize: numberValue(slot.content.font_size, 24),
      color: stringValue(slot.content.fill, "#111827"),
      align,
    },
  ];
}

function tableBaseFromSlotId(slotId: string): string | null {
  const match = slotId.match(/^(slot\.table(?:_\d+)?)(?:\.|$)/);
  return match?.[1] ?? null;
}

function tableSuffix(slotId: string, base: string): string {
  return slotId.startsWith(`${base}.`) ? slotId.slice(base.length + 1) : "";
}

function tableCellMatch(slotId: string, base: string): { row: number; col: number } | null {
  const match = tableSuffix(slotId, base).match(/^r(\d+)c(\d+)$/);
  if (!match) return null;
  return { row: Number(match[1]), col: Number(match[2]) };
}

function edgesToSpans(edges: number[]): number[] {
  return edges.slice(0, -1).map((edge, index) => Math.max(1, edges[index + 1] - edge));
}

function numberValue(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function optionalNumberValue(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function textWidthEstimate(text: string, fontSize: number, maxWidth?: number): number {
  if (typeof maxWidth === "number" && Number.isFinite(maxWidth) && maxWidth > 0) return maxWidth;
  const longestLineWidth = Math.max(...text.split(/\n/g).map((line) => estimateLineWidth(line, fontSize)), 0);
  return Math.max(fontSize, Math.ceil(longestLineWidth + fontSize * 0.28));
}

function estimateLineWidth(text: string, fontSize: number): number {
  let width = 0;
  for (const char of text) {
    if (char === " ") width += fontSize * 0.34;
    else if (/[\u1100-\u11ff\u3130-\u318f\uac00-\ud7af\u3400-\u9fff]/u.test(char)) width += fontSize;
    else if (/[\u00b1\u00d7\u00f7\u2000-\u23ff\u2460-\u24ff\u2500-\u27bf\u3000-\u33ff\u3260-\u327b\uff00-\uffef]/u.test(char)) width += fontSize;
    else if (/[A-Z0-9]/u.test(char)) width += fontSize * 0.62;
    else if (/[a-z]/u.test(char)) width += fontSize * 0.54;
    else width += fontSize * 0.5;
  }
  return width;
}

function fittedTextBoxHeight(text: string, fontSize: number, width: number, lineHeight: number): number {
  const usableWidth = Math.max(fontSize, width);
  const lineCount = text
    .split(/\n/g)
    .map((line) => Math.max(1, Math.ceil(textWidthEstimate(line, fontSize) / usableWidth)))
    .reduce((total, count) => total + count, 0);
  return Math.max(24, Math.ceil(lineCount * fontSize * lineHeight + 8));
}

function stringValue(value: unknown, fallback: string): string {
  return typeof value === "string" ? value : fallback;
}

function sourceId(element: RendererElement): string {
  return element.source_ref || element.id.replace(/\.(text|rect|line|circle|polygon|path|image)$/, "");
}

function polygonElementToPathObject(
  id: string,
  rawPoints: unknown,
  style: {
    fill: string;
    stroke: string;
    strokeWidth: number;
    strokeDasharray?: string;
    transform?: string;
    [key: string]: unknown;
  },
): ProblemObject[] {
  const points = parsePolygonPoints(rawPoints);
  if (points.length < 2) return [];
  const d = polygonPointsToPathData(points);
  const path = localizePathData(d);
  const { fill, stroke, strokeWidth, strokeDasharray, transform, ...extraProps } = style;
  return [
    {
      id,
      type: "path",
      x: path.x,
      y: path.y,
      props: {
        d: path.d,
        width: path.width,
        height: path.height,
        fill,
        stroke,
        strokeWidth,
        strokeDasharray,
        transform: transform ?? "",
        ...extraProps,
      },
    },
  ];
}

function parsePolygonPoints(rawPoints: unknown): Array<{ x: number; y: number }> {
  if (Array.isArray(rawPoints)) {
    return rawPoints
      .map((point) => {
        if (Array.isArray(point) && point.length >= 2) {
          const x = Number(point[0]);
          const y = Number(point[1]);
          return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
        }
        if (isRecord(point)) {
          const x = Number(point.x);
          const y = Number(point.y);
          return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
        }
        return null;
      })
      .filter((point): point is { x: number; y: number } => Boolean(point));
  }

  if (typeof rawPoints === "string") {
    const numbers = rawPoints.match(/[-+]?(?:\d*\.\d+|\d+)(?:e[-+]?\d+)?/gi)?.map(Number) ?? [];
    const points: Array<{ x: number; y: number }> = [];
    for (let i = 0; i + 1 < numbers.length; i += 2) {
      const x = numbers[i];
      const y = numbers[i + 1];
      if (Number.isFinite(x) && Number.isFinite(y)) points.push({ x, y });
    }
    return points;
  }

  return [];
}

function polygonPointsToPathData(points: Array<{ x: number; y: number }>): string {
  const [first, ...rest] = points;
  return [`M ${first.x} ${first.y}`, ...rest.map((point) => `L ${point.x} ${point.y}`), "Z"].join(" ");
}

function resolveProblemAssetUrl(problemId: string, href: string): string {
  if (!href) return "";
  if (/^(?:data:|https?:|blob:|avatar:|icon:|illus:)/i.test(href)) return href;
  if (href.includes("/") || href.includes("\\")) return href;
  return `/api/editor/assets/${encodeURIComponent(problemId)}/${encodeURIComponent(href)}`;
}
