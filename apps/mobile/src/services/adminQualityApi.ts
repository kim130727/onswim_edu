import { resolveApiBaseUrl } from "./config";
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
