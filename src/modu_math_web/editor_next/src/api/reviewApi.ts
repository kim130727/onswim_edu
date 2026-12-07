import { requestJson } from "./editorApi";

export const verdictLabels = { fail: "불량", improve: "개선 필요", pass: "합격" } as const;

export type ReviewWorkflowStatus = "open" | "fixed_pending_deploy" | "approved";

export interface ReviewSummary {
  fail: number;
  improve: number;
  pass: number;
  pending: number;
  workflow_status?: ReviewWorkflowStatus;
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
  editor_notes: { id: number; editor_name: string; note: string; created_at: string }[];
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

export function loadReviewSummary() {
  return requestJson<{ items: Record<string, ReviewSummary>; admin: boolean }>("/api/editor/reviews/summary/");
}

export function loadReviewHistory(problemId: string) {
  return requestJson<ReviewHistory>(problemPath(problemId));
}

export function editReview(problemId: string, data:
  | ({ review_id: number } & ({ action: "note"; note: string } | { action: "retest"; version: string }))
  | { action: "verdict"; verdict: keyof typeof verdictLabels; note: string }
  | { action: "mark_fixed" | "approve" | "reopen"; note?: string }
) {
  return requestJson<{ ok: boolean; workflow_status?: ReviewWorkflowStatus }>(problemPath(problemId), {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data),
  });
}

export function loadReviewAdmin() {
  return requestJson<ReviewAdminData>("/api/editor/reviews/admin/");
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
