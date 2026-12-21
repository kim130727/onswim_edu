import { requestJson, studioEditSession, type ProblemDetailResponse, type TutorRendererStep } from "./editorApi";
import type { AnswerReviewSettings } from "../konva_editor/answerReview";
import type { StudentProblemContent } from "@modu/student-renderer";

export type StudioArtifacts = Pick<ProblemDetailResponse, "semantic" | "solvable" | "layout" | "renderer"> & {
  assets?: Record<string, { sha256: string; bytes: number; content_type: string; visibility: "editor" | "student" }>;
};
export type StudioChanges = {
  patches: unknown[];
  answer_review?: AnswerReviewSettings;
  tutor_flow?: TutorRendererStep[];
};
export type StudioDraft = { version: string; parent_revision: number; artifacts: StudioArtifacts };
export type StudioDraftState = {
  approved_revision: number;
  approved: StudioArtifacts;
  draft: StudioDraft | null;
  score?: StudioDraftScoreResponse;
};
export type StudioRevisionStatus = "committed" | "submitted" | "approved" | "rejected";
export type StudioScoreDeduction = { code: string; points: number; message: string; slot_id?: string };
export type StudioAutoScore = {
  auto_score: number;
  passed: boolean;
  deductions: StudioScoreDeduction[];
  metrics?: Record<string, unknown>;
};
export type StudioRevisionScore = {
  revision_id: number;
  auto_score: number;
  auto_breakdown?: StudioAutoScore;
  deductions?: StudioScoreDeduction[];
  human_score: number | null;
  human_rubric: Record<string, number> | null;
  issue_tags: string[];
  actor_type: "human" | "mcp";
};
export type StudioDraftScoreResponse = {
  editor_id: string;
  approved_revision: number;
  approved_score: StudioAutoScore;
  draft_version: string | null;
  draft_score: StudioAutoScore | null;
  score_delta: number;
};
export type StudioRevision = {
  revision: number;
  status: StudioRevisionStatus;
  reason: string;
  rejection_reason?: string;
  approved_base?: number;
  can_rebase?: boolean;
  auto_score?: number | null;
  human_score?: number | null;
  issue_tags?: string[];
  actor_type?: "human" | "mcp";
};
export type StudioSubmission = { editor_id: string; revision: number; reason: string };
export type StudioComparison = {
  status: StudioRevisionStatus;
  approved_base: number | null;
  current_approved: number;
  can_decide: boolean;
  approved: StudioArtifacts;
  candidate: StudioArtifacts;
  approved_score?: StudioRevisionScore;
  candidate_score?: StudioRevisionScore;
  score_delta?: { auto: number; human: number | null };
};
export type StudioRole = "editor" | "reviewer";
export type StudioGrant = { id: number; user_id: number; user__username: string; role: StudioRole };
export type StudioScope = { subject: string; grade: number; language: string; unit: string };
export type StudioScopeGrant = StudioGrant & StudioScope & {
  group_id: number | null; group__name: string | null; group__active: boolean | null;
};
export type StudioProblemGroup = { id: number; name: string; active: boolean };
export type StudioProblemGroupMember = { id: number; source_path: string | null; title: string };
export type StudioCatalogItem = {
  editor_id: string; title: string; subject: string; language: string; grade: number | null; status: string; unit_label: string;
};
export type StudioUnit = { unit: string; label: string };
export type StudioStats = {
  storage_unavailable?: boolean;
  objects?: {
    CONTENT: number; PUBLISHED: number; total: number; limit: number; warning: boolean;
    images: number; revisions: number; last: string; failures: string[]; sync: number;
    audit?: { ts: number; CONTENT_missing: number; PUBLISHED_missing: number; CONTENT_corrupt?: number;
      PUBLISHED_corrupt?: number; CONTENT_unreferenced_candidates: number; PUBLISHED_unreferenced_candidates: number };
    published: number; pending: number; download: number;
  };
  problems: number; revisions: number; drafts: number; submitted: number; approvals: number; rejected: number;
  deltas: number; revision_bytes: number; draft_bytes: number; approved_bytes: number;
  total_bytes?: number; db_warning_threshold_mb?: number; storage_warning?: boolean;
};
export type StudioSettings = {
  max_revisions_per_problem: number;
  snapshot_interval: number;
  rejected_retention_days: number;
  autosave_interval_seconds: number;
  edit_lease_seconds: number;
  allow_self_approval: boolean;
  db_warning_threshold_mb: number;
  updated_by: string | null;
  updated_at: string;
};
export type StudioSettingsPatch = Partial<Omit<StudioSettings, "updated_by" | "updated_at">>;
export type StudioEditorActivity = {
  author: string;
  username: string;
  assigned_problems: number;
  assigned_scopes: number;
  drafts: number;
  commits: number;
  submitted: number;
  approved: number;
  rejected: number;
};
export type StudioAuditEntry = {
  id: number;
  actor: string | null;
  action: string;
  editor_id: string;
  revision: number | null;
  detail: Record<string, unknown>;
  created_at: string;
};
export type StudioCapabilities = {
  can_review: boolean;
  can_decide: boolean;
  assets_enabled: boolean;
  autosave_interval_seconds?: number;
  edit_lease_seconds?: number;
  allow_self_approval?: boolean;
};
export type StudioReleaseRecord = {
  build_id: string; manifest_version: string; restores_build_id: string; problem_count: number; review_problem_count: number;
  prepared_at: string; web_prepared_at: string | null; student_applied_at: string | null; review_registered_at: string | null;
  student_web_verified_at: string | null; student_web_url: string;
};
export type StudioTranslation = {
  source_editor_id: string; source_language: string; translation_language: string;
  current_source_revision: number | null; current_translation_revision: number | null;
  reviewed_source_revision: number | null; reviewed_translation_revision: number | null;
  needs_review: boolean; can_review?: boolean;
};
export type StudioLease = { username: string; expires_at: string; mine: boolean };

export function loadStudioCapabilities(signal?: AbortSignal) {
  return requestJson<StudioCapabilities>("/api/editor/studio/capabilities/", { signal });
}

export function searchStudioCatalog(filters: URLSearchParams) {
  return requestJson<{ items: StudioCatalogItem[]; next_offset: number | null }>(
    `/api/editor/studio/catalog/?${filters}`,
  );
}

export function loadStudioUnits(subject: string, grade: number, language: string, signal: AbortSignal) {
  const params = new URLSearchParams({ subject, grade: String(grade) });
  if (language) params.set("language", language);
  return requestJson<{ items: StudioUnit[] }>(`/api/editor/studio/unit-options/?${params}`, { signal });
}

export function loadStudioStats(signal?: AbortSignal) {
  return requestJson<StudioStats>("/api/editor/studio/admin/stats/", { signal });
}

export function loadStudioSettings(signal?: AbortSignal) {
  return requestJson<StudioSettings>("/api/editor/studio/admin/settings/", { signal });
}

export function saveStudioSettings(patch: StudioSettingsPatch) {
  return write<StudioSettings>("/api/editor/studio/admin/settings/", patch, "PATCH");
}

export function loadStudioEditors(signal?: AbortSignal) {
  return requestJson<{ total_editors: number; items: StudioEditorActivity[] }>("/api/editor/studio/admin/editors/", { signal });
}

export function loadStudioAuditLogs(offset = 0, action = "", signal?: AbortSignal) {
  const params = new URLSearchParams({ offset: String(offset), limit: "20" });
  if (action) params.set("action", action);
  return requestJson<{ items: StudioAuditEntry[]; next_offset: number | null }>(
    `/api/editor/studio/admin/audit-logs/?${params}`,
    { signal },
  );
}

export function loadStudioReleaseHistory(offset = 0) {
  return requestJson<{ items: StudioReleaseRecord[]; next_offset: number | null }>(`/api/editor/studio/admin/releases/?offset=${offset}`);
}

function prefix(editorId: string) {
  return `/api/editor/studio/problems/${editorId.split("/").map(encodeURIComponent).join("/")}/`;
}

function write<T>(url: string, body: object, method = "POST") {
  return requestJson<T>(url, {
    method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
}

export type LocaleDraft = {
  version: number;
  unit: { grade: number | null; semester: number | null; number: number | null; topic: string; label: string };
  strings: Record<string, { source: string; translation: string }>;
};

export function loadLocaleDraft(editorId: string) {
  return requestJson<LocaleDraft>(`${prefix(editorId)}locale/`);
}

export function saveLocaleDraft(editorId: string, version: number, translations: Record<string, string>) {
  return write<LocaleDraft>(`${prefix(editorId)}locale/`, { version, translations }, "PATCH");
}

const STUDIO_CACHE_TTL_MS = 60_000;
const STUDIO_CACHE_MAX = 64;
const draftCache = new Map<string, { data: StudioDraftState; at: number }>();
const historyCache = new Map<string, { data: StudioRevision[]; at: number }>();

function pruneCache<T>(map: Map<string, { data: T; at: number }>) {
  if (map.size <= STUDIO_CACHE_MAX) return;
  const oldestKey = map.keys().next().value;
  if (oldestKey !== undefined) map.delete(oldestKey);
}

export function getCachedStudioDraft(editorId: string): StudioDraftState | null {
  const entry = draftCache.get(editorId);
  if (!entry || Date.now() - entry.at > STUDIO_CACHE_TTL_MS) return null;
  return entry.data;
}

export function setCachedStudioDraft(editorId: string, data: StudioDraftState): void {
  draftCache.delete(editorId);
  draftCache.set(editorId, { data, at: Date.now() });
  pruneCache(draftCache);
}

export function getCachedStudioHistory(editorId: string): StudioRevision[] | null {
  const entry = historyCache.get(editorId);
  if (!entry || Date.now() - entry.at > STUDIO_CACHE_TTL_MS) return null;
  return entry.data;
}

export function setCachedStudioHistory(editorId: string, items: StudioRevision[]): void {
  historyCache.delete(editorId);
  historyCache.set(editorId, { data: items, at: Date.now() });
  pruneCache(historyCache);
}

export function invalidateStudioCache(editorId?: string): void {
  if (editorId) {
    draftCache.delete(editorId);
    historyCache.delete(editorId);
  } else {
    draftCache.clear();
    historyCache.clear();
  }
}

export async function loadStudioDraft(
  editorId: string,
  signal?: AbortSignal,
  options?: { summary?: boolean },
) {
  const suffix = options?.summary ? "draft/?summary=1" : "draft/";
  const data = await requestJson<StudioDraftState>(`${prefix(editorId)}${suffix}`, { signal });
  setCachedStudioDraft(editorId, data);
  return data;
}

export function loadStudioDraftScore(editorId: string, signal?: AbortSignal) {
  return requestJson<StudioDraftScoreResponse>(`${prefix(editorId)}draft-score/`, { signal });
}

export function recordStudioRevisionScore(
  editorId: string,
  revision: number,
  payload: { human_score?: number | null; human_rubric?: Record<string, number> | null; issue_tags?: string[]; review_ref_id?: number | null },
) {
  return write<StudioRevisionScore>(`${prefix(editorId)}revisions/${revision}/score/`, payload);
}

export function saveStudioDraft(editorId: string, state: StudioDraftState, changes: StudioChanges) {
  return write<StudioDraft>(`${prefix(editorId)}draft/`, {
    ...changes,
    parent_revision: state.draft?.parent_revision ?? state.approved_revision,
    expected_version: state.draft?.version ?? null,
  }, "PATCH");
}

export function attachStudioAsset(editorId: string, version: string, form: FormData) {
  form.set("expected_version", version);
  return requestJson<StudioDraft>(`${prefix(editorId)}draft-assets/`, { method: "POST", body: form });
}

export async function loadStudioHistory(editorId: string, signal?: AbortSignal) {
  const res = await requestJson<{ items: StudioRevision[] }>(`${prefix(editorId)}revisions/`, { signal });
  setCachedStudioHistory(editorId, res.items ?? []);
  return res;
}

export function commitStudioDraft(editorId: string, version: string, reason: string) {
  return write<{ revision: number }>(`${prefix(editorId)}revisions/`, { expected_version: version, reason });
}

export function submitStudioRevision(editorId: string, revision: number) {
  return write<{ revision: number; status: "submitted" }>(`${prefix(editorId)}revisions/${revision}/submit/`, {});
}

export function rebaseStudioRevision(editorId: string, revision: number, approvedRevision: number) {
  return write<StudioDraft>(`${prefix(editorId)}revisions/${revision}/rebase/`, { expected_approved: approvedRevision });
}

export function loadStudioQueue(signal?: AbortSignal) {
  return requestJson<{ items: StudioSubmission[] }>("/api/editor/studio/review-queue/", { signal });
}

export function compareStudioRevision(editorId: string, revision: number) {
  return requestJson<StudioComparison>(`${prefix(editorId)}revisions/${revision}/comparison/`);
}

export function loadStudioPreviews(editorId: string, revision: number, approved: number) {
  return requestJson<{ approved: StudentProblemContent; candidate: StudentProblemContent }>(
    `${prefix(editorId)}revisions/${revision}/preview/?approved=${approved}`,
  );
}

export function decideStudioRevision(
  editorId: string, revision: number, decision: "approve" | "reject", reason: string, approved: number,
) {
  return write<{ status: "approved" | "rejected" }>(`${prefix(editorId)}revisions/${revision}/decision/`, {
    decision, reason, expected_approved: approved,
  });
}

export function searchStudioUsers(term: string) {
  return requestJson<{ items: { id: number; username: string }[] }>(
    `/api/editor/studio/assignment-users/?q=${encodeURIComponent(term)}`,
  );
}

export function loadStudioAssignments(editorId: string) {
  return requestJson<{ items: StudioGrant[] }>(`${prefix(editorId)}assignments/`);
}

export function grantStudioAssignment(editorId: string, userId: number, role: StudioRole) {
  return write<{ id: number }>(`${prefix(editorId)}assignments/`, { user_id: userId, role });
}

export function revokeStudioAssignment(editorId: string, assignmentId: number) {
  return requestJson<void>(`${prefix(editorId)}assignments/${assignmentId}/`, { method: "DELETE" });
}

const scopeAssignments = "/api/editor/studio/admin/scope-assignments/";

export function loadStudioScopeAssignments(offset: number) {
  return requestJson<{ items: StudioScopeGrant[]; next_offset: number | null }>(`${scopeAssignments}?offset=${offset}`);
}

export function grantStudioScopeAssignment(userId: number, role: StudioRole, scope: StudioScope, groupId: number | null) {
  return write<StudioScopeGrant>(scopeAssignments, { user_id: userId, role, ...scope, group_id: groupId });
}

export function revokeStudioScopeAssignment(assignmentId: number) {
  return requestJson<void>(`${scopeAssignments}${assignmentId}/`, { method: "DELETE" });
}

const problemGroups = "/api/editor/studio/admin/problem-groups/";

export function loadStudioProblemGroups(active: boolean, offset = 0) {
  return requestJson<{ items: StudioProblemGroup[]; next_offset: number | null }>(
    `${problemGroups}?active=${active}&offset=${offset}`,
  );
}

export function createStudioProblemGroup(name: string) {
  return write<StudioProblemGroup>(problemGroups, { name });
}

export function setStudioProblemGroupActive(id: number, active: boolean) {
  return write<StudioProblemGroup>(`${problemGroups}${id}/`, { active }, "PATCH");
}

export function loadStudioProblemGroupMembers(id: number, offset = 0) {
  return requestJson<{ items: StudioProblemGroupMember[]; next_offset: number | null }>(
    `${problemGroups}${id}/members/?offset=${offset}`,
  );
}

export function addStudioProblemGroupMember(id: number, editorId: string) {
  return write<void>(`${problemGroups}${id}/members/`, { editor_id: editorId });
}

export function removeStudioProblemGroupMember(id: number, memberId: number) {
  return requestJson<void>(`${problemGroups}${id}/members/${memberId}/`, { method: "DELETE" });
}

export function loadStudioTranslation(editorId: string, signal?: AbortSignal) {
  return requestJson<StudioTranslation | null>(`${prefix(editorId)}translation/`, { signal });
}

export function linkStudioTranslation(editorId: string, sourceEditorId: string) {
  return write<StudioTranslation>(`${prefix(editorId)}translation/`, { source_editor_id: sourceEditorId }, "PUT");
}

export function reviewStudioTranslation(editorId: string, sourceRevision: number, translationRevision: number) {
  return write<StudioTranslation>(`${prefix(editorId)}translation/`, {
    source_revision: sourceRevision, translation_revision: translationRevision,
  });
}

export function loadStudioLease(editorId: string, signal?: AbortSignal) {
  return requestJson<{ lease: StudioLease | null }>(`${prefix(editorId)}edit-lease/`, { signal });
}

export function acquireStudioLease(editorId: string) {
  return write<{ lease: StudioLease | null }>(`${prefix(editorId)}edit-lease/`, { session: studioEditSession() }, "PUT");
}

export function releaseStudioLease(editorId: string, force = false) {
  return write<void>(`${prefix(editorId)}edit-lease/`, { session: studioEditSession(), force }, "DELETE");
}
