import { requestJson } from "./editorApi";

export const verdictLabels = { fail: "불량", improve: "개선 필요", pass: "합격" } as const;

export interface ReviewSummary {
  fail: number;
  improve: number;
  pass: number;
  pending: number;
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
}

export interface ReviewAdminData {
  reviewers: { id: string; display_name: string; active: boolean; assigned: number; completed: number; pending: number }[];
  items: BuildItem[];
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

export function editReview(problemId: string, data: { review_id: number } & (
  { action: "note"; note: string } | { action: "retest"; version: string }
)) {
  return requestJson<{ ok: boolean }>(problemPath(problemId), {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data),
  });
}

export function loadReviewAdmin() {
  return requestJson<ReviewAdminData>("/api/editor/reviews/admin/");
}

export function saveReviewAdmin(data: { action: "invite"; email: string; name: string; password?: string }
  | { action: "assign"; reviewer_id: string; batch: string; build_id: string; items: number[] }) {
  return requestJson<{ ok?: boolean; created?: number | boolean; invited?: boolean }>("/api/editor/reviews/admin/", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data),
  });
}
