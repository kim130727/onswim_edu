import { requestJson } from "./editorApi";
import type { ReviewWorkflowStatus } from "@modu/student-renderer";

export const verdictLabels = { fail: "불량", improve: "개선 필요", pass: "합격" } as const;

export type { ReviewWorkflowStatus } from "@modu/student-renderer";

export interface ReviewSummary {
  fail: number;
  improve: number;
  pass: number;
  pending: number;
  workflow_status?: ReviewWorkflowStatus;
}

export interface ReviewScreenshot {
  id: number;
  review_id: number;
  storage_path: string;
  content_type: string;
  layout_type: "desktop" | "tablet" | "mobile";
  container_width: number;
  viewport_width: number;
  viewport_height: number;
  device_pixel_ratio: number;
  caption: string;
  created_at: string;
  image_url: string;
}

interface ReviewRecord {
  id: number;
  display_name: string;
  version: string;
  tested_build_id: string | null;
  verdict: keyof typeof verdictLabels | null;
  note: string | null;
  submitted_at: string | null;
  original_review_id: number | null;
  human_score?: number | null;
  issue_tags?: string[];
  rubric_scores?: Record<string, number> | null;
  viewport_width?: number | null;
  editor_notes: { id: number; editor_name: string; note: string; created_at: string }[];
  screenshots?: ReviewScreenshot[];
}

export interface ReviewAiExportResult {
  export_dir: string;
  brief_path: string;
  files: string[];
  warnings: string[];
  prompt: string;
}

interface BuildItem {
  build_id: string;
  static_id: number;
  problem_key?: string;
  title: string;
  language: string;
  version: string;
  grade: string | null;
  category: string | null;
}

export interface ReviewHistory {
  published: BuildItem | null;
  ready: boolean;
  read_only?: boolean;
  records: ReviewRecord[];
  workflow_status?: ReviewWorkflowStatus;
  workflow_updated_by?: string;
  workflow_updated_at?: string | null;
  workflow_note?: string;
}

export interface ReviewActivityRow {
  id: number;
  reviewer_name: string;
  batch: string;
  problem_key: string;
  language: string;
  title: string;
  verdict: keyof typeof verdictLabels;
  note: string | null;
  tested_build_id: string | null;
  opened_at: string | null;
  submitted_at: string;
  original_review_id: number | null;
}

export interface ReviewAdminData {
  reviewers: {
    id: string;
    display_name: string;
    active: boolean;
    avatar_data?: string | null;
    can_review_all?: boolean;
    assigned: number;
    completed: number;
    pending: number;
    fail_count?: number;
    improve_count?: number;
    pass_count?: number;
    today_completed?: number;
    avg_seconds?: number | null;
  }[];
  items: BuildItem[];
  fixed_pending_count?: number;
  approved_count?: number;
  activity?: ReviewActivityRow[];
}

function problemPath(problemId: string) {
  return `/api/editor/reviews/problems/${problemId.split("/").map(encodeURIComponent).join("/")}/`;
}

export function loadReviewSummary(useProblemBank: boolean) {
  const catalog = useProblemBank ? "?catalog=problem-bank" : "";
  return requestJson<{ items: Record<string, ReviewSummary>; admin: boolean }>(`/api/editor/reviews/summary/${catalog}`);
}

const REVIEW_HISTORY_CACHE_TTL_MS = 60_000;
const REVIEW_HISTORY_CACHE_LIMIT = 100;
const reviewHistoryCache = new Map<string, { data: ReviewHistory; expiresAt: number }>();

export function getCachedReviewHistory(problemId: string): ReviewHistory | undefined {
  const entry = reviewHistoryCache.get(problemId);
  if (!entry) return undefined;
  if (entry.expiresAt <= Date.now()) {
    reviewHistoryCache.delete(problemId);
    return undefined;
  }
  return entry.data;
}

export function invalidateReviewHistoryCache(problemId?: string): void {
  if (problemId) reviewHistoryCache.delete(problemId);
  else reviewHistoryCache.clear();
}

export async function loadReviewHistory(
  problemId: string,
  options?: { signal?: AbortSignal; force?: boolean },
): Promise<ReviewHistory> {
  if (!options?.force) {
    const cached = getCachedReviewHistory(problemId);
    if (cached) return cached;
  }
  const data = await requestJson<ReviewHistory>(problemPath(problemId), {
    signal: options?.signal,
  });
  if (reviewHistoryCache.size >= REVIEW_HISTORY_CACHE_LIMIT) {
    const oldestKey = reviewHistoryCache.keys().next().value;
    if (oldestKey !== undefined) reviewHistoryCache.delete(oldestKey);
  }
  reviewHistoryCache.set(problemId, { data, expiresAt: Date.now() + REVIEW_HISTORY_CACHE_TTL_MS });
  return data;
}

export function exportReviewForAi(problemId: string, reviewId?: number) {
  const path = `/api/editor/reviews/problems/${problemId.split("/").map(encodeURIComponent).join("/")}/ai-export/`;
  return requestJson<ReviewAiExportResult>(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(reviewId !== undefined ? { review_id: reviewId } : {}),
  });
}

export async function attachReviewScreenshot(problemId: string, data: FormData) {
  await requestJson<{ id: number }>(`${problemPath(problemId)}screenshots/`, {
    method: "POST",
    body: data,
  });
  invalidateReviewHistoryCache(problemId);
}

export type ReviewWorkflowAction = "mark_fixed" | "approve" | "reopen" | "reopen_unreviewed" | "reopen_improve";

export async function editReview(problemId: string, data:
  | ({ review_id: number } & ({ action: "note"; note: string } | { action: "edit_note"; note: string } | { action: "retest"; version: string }))
  | { action: "verdict"; verdict: keyof typeof verdictLabels; note: string }
  | { action: ReviewWorkflowAction; note?: string }
) {
  const result = await requestJson<{
    ok: boolean;
    workflow_status?: ReviewWorkflowStatus;
    deleted_screenshots?: number;
    summary?: ReviewSummary;
  }>(problemPath(problemId), {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data),
  });
  invalidateReviewHistoryCache(problemId);
  return result;
}

export function loadReviewAdmin() {
  return requestJson<ReviewAdminData>("/api/editor/reviews/admin/");
}

export type ReviewVerdict = keyof typeof verdictLabels;
export type ReviewCounts = Record<ReviewVerdict, number>;

export interface ReviewerReport {
  current_year: number;
  years: number[];
  days: { day: string; verdict: ReviewVerdict; count: number; retests: number }[];
  categories: Record<string, ReviewCounts>;
  problem_types: Record<string, ReviewCounts>;
}

export interface ReviewerEntry extends Omit<ReviewActivityRow, "reviewer_name" | "opened_at"> {
  category: string | null;
  grade: string | null;
  problem_type: string | null;
  original_verdict: ReviewVerdict | null;
  editor_notes: { id: number; editor_name: string; note: string; created_at: string; previous: boolean }[];
}

function reviewerPath(reviewerId: string) {
  return `/api/editor/reviews/admin/reviewers/${encodeURIComponent(reviewerId)}/`;
}

export function loadReviewerReport(reviewerId: string, year: number, signal: AbortSignal) {
  return requestJson<ReviewerReport>(`${reviewerPath(reviewerId)}?year=${year}`, { signal });
}

export function loadReviewerEntries(reviewerId: string, query: URLSearchParams, signal: AbortSignal) {
  return requestJson<{ entries: ReviewerEntry[]; has_more: boolean }>(
    `${reviewerPath(reviewerId)}?${query}`, { signal },
  );
}

export function saveReviewerAvatar(reviewerId: string, avatarData: string | null) {
  return requestJson<{ avatar_data: string | null }>(reviewerPath(reviewerId), {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ avatar_data: avatarData }),
  });
}

export function saveReviewAdmin(data:
  | { action: "invite"; email: string; name: string; password?: string; can_review_all?: boolean }
  | { action: "assign"; reviewer_id: string; batch: string; build_id: string; items: number[] }
  | { action: "set_all_access"; reviewer_id: string; can_review_all: boolean }
  | { action: "bulk_retest" }
) {
  return requestJson<{ ok?: boolean; created?: number | boolean; skipped?: number; invited?: boolean; can_review_all?: boolean; detail?: string }>("/api/editor/reviews/admin/", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data),
  });
}
