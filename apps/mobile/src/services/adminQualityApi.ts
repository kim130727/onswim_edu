import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { resolveApiBaseUrl, resolveSupabaseStudentConfig } from "./config";
import { AUTH_TOKEN_KEY, getStorageItem } from "./storage";

export interface StudioReviewQueueItem {
  editor_id: string;
  revision: number;
  approved_revision?: number | null;
  author?: string;
  status?: string;
  reason?: string;
  created_at?: string;
  [key: string]: unknown;
}

export interface StudioDecisionRequest {
  editorId: string;
  revision: number;
  decision: "approve" | "reject";
  expectedApproved?: number;
  reason: string;
}

export interface StudioDecisionResponse {
  revision: number;
  status: "approved" | "rejected" | string;
}

function encodeEditorPath(editorId: string): string {
  return editorId
    .split("/")
    .map((seg) => encodeURIComponent(seg))
    .join("/");
}

async function buildAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    Accept: "application/json",
    "Content-Type": "application/json",
  };
  const token = await getStorageItem(AUTH_TOKEN_KEY);
  if (token) {
    headers.Authorization = `Token ${token}`;
  }
  return headers;
}

async function parseJsonOrThrow<T>(response: Response): Promise<T> {
  const contentType = (response.headers?.get?.("content-type") ?? "").toLowerCase();
  if (contentType.includes("text/html")) {
    throw new Error("Django Studio API가 연결되어 있지 않습니다. Supabase 검토 현황 또는 로컬 summary.json을 사용해 주세요.");
  }
  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }
  if (!response.ok) {
    const detail =
      payload && typeof payload === "object"
        ? String(
            (payload as Record<string, unknown>).detail ??
              (payload as Record<string, unknown>).error ??
              JSON.stringify(payload),
          )
        : response.statusText || `HTTP ${response.status}`;
    throw new Error(detail);
  }
  return payload as T;
}

/**
 * Fetches pending revisions from Django's Studio review queue.
 * Server-side permission & assignment filtering are enforced by `studio_review_queue`.
 */
export async function fetchStudioReviewQueue(options: {
  limit?: number;
  offset?: number;
  baseUrl?: string;
  fetchImpl?: typeof fetch;
} = {}): Promise<StudioReviewQueueItem[]> {
  const baseUrl = (options.baseUrl ?? resolveApiBaseUrl()).replace(/\/+$/, "");
  const params = new URLSearchParams({
    limit: String(options.limit ?? 50),
    offset: String(options.offset ?? 0),
  });
  const headers = await buildAuthHeaders();
  const fn = options.fetchImpl ?? fetch;
  const response = await fn(`${baseUrl}/api/editor/studio/review-queue/?${params.toString()}`, {
    method: "GET",
    headers,
    credentials: "include",
  });
  const data = await parseJsonOrThrow<{ items?: StudioReviewQueueItem[] }>(response);
  return Array.isArray(data.items) ? data.items : [];
}

/**
 * Submits an admin approval or rejection decision to Studio's optimistic-locked endpoint.
 * Server-side `_administrator`, self-approval policy, and `expected_approved` checks are enforced.
 */
export async function submitStudioDecision(
  req: StudioDecisionRequest,
  options: { baseUrl?: string; fetchImpl?: typeof fetch } = {},
): Promise<StudioDecisionResponse> {
  const reason = req.reason.trim();
  if (!reason) {
    throw new Error("승인 또는 반려 사유를 입력해 주세요.");
  }
  if (req.decision === "approve" && (!req.expectedApproved || req.expectedApproved < 1)) {
    throw new Error("기준 승인 리비전(expected_approved) 확인이 필요합니다.");
  }

  const baseUrl = (options.baseUrl ?? resolveApiBaseUrl()).replace(/\/+$/, "");
  const headers = await buildAuthHeaders();
  const fn = options.fetchImpl ?? fetch;
  const url = `${baseUrl}/api/editor/studio/problems/${encodeEditorPath(req.editorId)}/revisions/${req.revision}/decision/`;

  const body: Record<string, unknown> = {
    decision: req.decision,
    reason,
  };
  if (req.decision === "approve") {
    body.expected_approved = req.expectedApproved;
  }

  const response = await fn(url, {
    method: "POST",
    headers,
    credentials: "include",
    body: JSON.stringify(body),
  });
  return parseJsonOrThrow<StudioDecisionResponse>(response);
}

export interface StudioRenderDiffPair {
  problem_key: string;
  editor_id?: string | null;
  language?: string;
  before_layout_type?: string;
  after_layout_type?: string;
  before_metrics?: Record<string, unknown>;
  after_metrics?: Record<string, unknown>;
  issue_tags?: string[];
  [key: string]: unknown;
}

export async function fetchStudioRenderDiffPairs(options: {
  problemKey?: string;
  language?: "ko" | "uk" | "en";
  layoutType?: "desktop" | "tablet" | "mobile";
  limit?: number;
  offset?: number;
  baseUrl?: string;
  fetchImpl?: typeof fetch;
} = {}): Promise<{ available: boolean; items: StudioRenderDiffPair[] }> {
  const baseUrl = (options.baseUrl ?? resolveApiBaseUrl()).replace(/\/+$/, "");
  const params = new URLSearchParams({
    limit: String(options.limit ?? 30),
    offset: String(options.offset ?? 0),
  });
  if (options.problemKey) params.set("problem_key", options.problemKey);
  if (options.language) params.set("language", options.language);
  if (options.layoutType) params.set("layout_type", options.layoutType);

  const headers = await buildAuthHeaders();
  const fn = options.fetchImpl ?? fetch;
  const response = await fn(`${baseUrl}/api/editor/studio/render-diff-pairs/?${params.toString()}`, {
    method: "GET",
    headers,
    credentials: "include",
  });
  const data = await parseJsonOrThrow<{ available?: boolean; items?: StudioRenderDiffPair[]; pairs?: StudioRenderDiffPair[] }>(
    response,
  );
  const items = Array.isArray(data.items) ? data.items : Array.isArray(data.pairs) ? data.pairs : [];
  return { available: data.available !== false, items };
}

export interface SupabaseQualityRecord {
  problem_id: string;
  viewport: string;
  status: string;
  snapshot_hash?: string;
  overlap_count: number;
  clipped_count: number;
  overflow_count: number;
  failed_contracts?: string[];
  verified_revision?: string;
  current_revision?: string;
}

/**
 * Loads quality/review records directly from Supabase (no Django server required):
 * 1) `review_render_snapshots` (measured DOM geometry & metrics)
 * 2) fallback to `review_assignments` (verdict status)
 * 3) fallback to `published_problems` (published catalog overview)
 */
export async function fetchSupabaseQualityRecords(options: {
  client?: SupabaseClient;
  limit?: number;
} = {}): Promise<{ source: "snapshots" | "assignments" | "published"; records: SupabaseQualityRecord[] }> {
  const limit = options.limit ?? 100;
  let client = options.client;
  if (!client) {
    const cfg = resolveSupabaseStudentConfig();
    if (!cfg.url || !cfg.anonKey) {
      throw new Error("Supabase 연결 설정(VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY)이 필요합니다.");
    }
    client = createClient(cfg.url, cfg.anonKey, { auth: { persistSession: true, autoRefreshToken: true } });
  }

  // 1. Try measured render snapshots
  const snapRes = await client
    .from("review_render_snapshots")
    .select("problem_key, language, version, layout_type, snapshot_hash, metrics")
    .order("created_at", { ascending: false })
    .limit(limit);

  if (!snapRes.error && Array.isArray(snapRes.data) && snapRes.data.length > 0) {
    const records: SupabaseQualityRecord[] = snapRes.data.map((row: Record<string, unknown>) => {
      const m = (row.metrics && typeof row.metrics === "object" ? row.metrics : {}) as Record<string, unknown>;
      const overlap = Number(m.overlap_count ?? 0) || 0;
      const clipped = Number(m.clipped_count ?? 0) || 0;
      const overflow = Number(m.overflow_count ?? 0) || 0;
      const broken = Number(m.broken_image_count ?? 0) || 0;
      const failed: string[] = [];
      if (clipped > 0) failed.push("render.clipped.v1");
      if (overflow > 0) failed.push("render.overflow.v1");
      if (overlap > 0) failed.push("render.overlap.v1");
      if (broken > 0) failed.push("render.broken_image.v1");
      return {
        problem_id: String(row.problem_key ?? ""),
        viewport: String(row.layout_type ?? "mobile"),
        status: "captured",
        snapshot_hash: row.snapshot_hash ? String(row.snapshot_hash) : undefined,
        overlap_count: overlap,
        clipped_count: clipped,
        overflow_count: overflow,
        failed_contracts: failed,
        verified_revision: row.version ? String(row.version) : undefined,
        current_revision: row.version ? String(row.version) : undefined,
      };
    });
    return { source: "snapshots", records };
  }

  // 2. Fallback to review_assignments
  const assignRes = await client
    .from("review_assignments")
    .select("problem_key, language, version, verdict, draft_verdict")
    .order("id", { ascending: false })
    .limit(limit);

  if (!assignRes.error && Array.isArray(assignRes.data) && assignRes.data.length > 0) {
    const records: SupabaseQualityRecord[] = assignRes.data.map((row: Record<string, unknown>) => {
      const verdict = String(row.verdict ?? row.draft_verdict ?? "");
      const isFail = verdict === "fail" || verdict === "improve";
      return {
        problem_id: String(row.problem_key ?? ""),
        viewport: String(row.language ?? "ko"),
        status: "captured",
        overlap_count: 0,
        clipped_count: 0,
        overflow_count: 0,
        failed_contracts: isFail ? [`review.${verdict}`] : [],
        verified_revision: row.version ? String(row.version) : undefined,
        current_revision: row.version ? String(row.version) : undefined,
      };
    });
    return { source: "assignments", records };
  }

  // 3. Fallback to published_problems
  const pubRes = await client
    .from("published_problems")
    .select("problem_id, language, revision")
    .order("numeric_id", { ascending: false })
    .limit(limit);

  if (pubRes.error) {
    throw new Error(`Supabase 조회 실패: ${pubRes.error.message}`);
  }
  const records: SupabaseQualityRecord[] = (pubRes.data ?? []).map((row: Record<string, unknown>) => ({
    problem_id: String(row.problem_id ?? ""),
    viewport: String(row.language ?? "ko"),
    status: "captured",
    overlap_count: 0,
    clipped_count: 0,
    overflow_count: 0,
    failed_contracts: [],
    verified_revision: row.revision ? String(row.revision) : undefined,
    current_revision: row.revision ? String(row.revision) : undefined,
  }));
  return { source: "published", records };
}
