import { editorAuthHeaders } from "../auth/session";
import { EditorRequestError, requestJson } from "./editorApi";

export type StudioSourceStatus = "all" | "unwritten" | "unreviewed" | "needs_fix" | "done";

export interface StudioSourceItem {
  id: number;
  editor_id: string | null;
  title: string;
  subject: string;
  grade: string;
  semester: string;
  unit: string;
  language: string;
  image_key: string;
  thumbnail_key: string;
  image_hash: string;
  thumbnail_hash: string;
  image_url: string;
  thumbnail_url: string;
  compression_mode: "lossless" | "lossy" | string;
  image_width: number;
  image_height: number;
  image_size: number;
  thumbnail_size: number;
  source_reference: string;
  license_status: string;
  authoring_status: "unwritten" | "unreviewed" | "needs_fix" | "done";
  work_state: string;
  assigned_to: string | null;
  claimed_by: string | null;
  claim_expires_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface StudioSourceListResponse {
  items: StudioSourceItem[];
  total: number;
  page: number;
  page_size: number;
  has_next: boolean;
}

export interface StudioSourceStats {
  total: number;
  counts: {
    unwritten: number;
    unreviewed: number;
    needs_fix: number;
    done: number;
  };
  authored_count: number;
  authored_rate: number;
  done_rate: number;
}

export interface StudioSourceImportResponse {
  created: StudioSourceItem[];
  duplicates: Array<{ filename: string; existing_id: number }>;
  failed: Array<{ filename: string; error: string }>;
  summary: {
    created: number;
    duplicates: number;
    failed: number;
  };
}

export interface StudioSourceQuery {
  status?: StudioSourceStatus;
  subject?: string;
  grade?: string;
  semester?: string;
  unit?: string;
  language?: string;
  q?: string;
  page?: number;
  page_size?: number;
}

export function loadStudioSources(
  query: StudioSourceQuery,
  signal?: AbortSignal,
): Promise<StudioSourceListResponse> {
  const params = new URLSearchParams();
  if (query.status && query.status !== "all") params.set("status", query.status);
  if (query.subject) params.set("subject", query.subject);
  if (query.grade) params.set("grade", query.grade);
  if (query.semester) params.set("semester", query.semester);
  if (query.unit) params.set("unit", query.unit);
  if (query.language) params.set("language", query.language);
  if (query.q?.trim()) params.set("q", query.q.trim());
  if (query.page) params.set("page", String(query.page));
  if (query.page_size) params.set("page_size", String(query.page_size));
  const qs = params.toString();
  return requestJson<StudioSourceListResponse>(`/api/editor/studio/sources/${qs ? `?${qs}` : ""}`, { signal });
}

export function loadStudioSourceStats(
  params?: { language?: string; grade?: string },
  signal?: AbortSignal,
): Promise<StudioSourceStats> {
  const search = new URLSearchParams();
  if (params?.language) search.set("language", params.language);
  if (params?.grade) search.set("grade", params.grade);
  const qs = search.toString();
  return requestJson<StudioSourceStats>(`/api/editor/studio/sources/stats/${qs ? `?${qs}` : ""}`, { signal });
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

export async function importStudioSources(
  files: File[],
  metadata: {
    subject?: string;
    grade?: string;
    semester?: string;
    unit?: string;
    language?: string;
    policy?: "auto" | "lossless" | "lossy";
  },
): Promise<StudioSourceImportResponse> {
  const form = new FormData();
  for (const file of files) {
    form.append("files", file);
  }
  if (metadata.subject) form.set("subject", metadata.subject);
  if (metadata.grade) form.set("grade", metadata.grade);
  if (metadata.semester) form.set("semester", metadata.semester);
  if (metadata.unit) form.set("unit", metadata.unit);
  if (metadata.language) form.set("language", metadata.language);
  if (metadata.policy) form.set("policy", metadata.policy);

  const csrf = getCookie("csrftoken");
  const response = await fetch("/api/editor/studio/sources/import/", {
    method: "POST",
    credentials: "same-origin",
    headers: {
      Accept: "application/json",
      ...editorAuthHeaders(),
      ...(csrf ? { "X-CSRFToken": decodeURIComponent(csrf) } : {}),
    },
    body: form,
  });
  const text = await response.text();
  let body: unknown = text;
  if (text) {
    try {
      body = JSON.parse(text) as unknown;
    } catch {
      // Keep raw text for error display
    }
  }
  if (!response.ok) {
    const detail =
      body && typeof body === "object" && "detail" in body
        ? String((body as { detail: unknown }).detail)
        : typeof body === "string"
          ? body
          : "원본 이미지 등록에 실패했습니다.";
    throw new EditorRequestError(response.status, detail);
  }
  return body as StudioSourceImportResponse;
}

export function claimStudioSource(
  sourceId: number,
  workState: "claimed" | "in_progress" | "mcp_running" = "in_progress",
): Promise<StudioSourceItem> {
  return requestJson<StudioSourceItem>(`/api/editor/studio/sources/${sourceId}/claim/`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ work_state: workState }),
  });
}

export function releaseStudioSource(sourceId: number): Promise<StudioSourceItem> {
  return requestJson<StudioSourceItem>(`/api/editor/studio/sources/${sourceId}/release/`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({}),
  });
}

export function linkStudioSource(sourceId: number, editorId: string): Promise<StudioSourceItem> {
  return requestJson<StudioSourceItem>(`/api/editor/studio/sources/${sourceId}/link/`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ editor_id: editorId }),
  });
}

// LRU object-URL cache for immutable hash-addressed WebP blobs (max 250 entries).
const MAX_BLOB_URL_CACHE = 250;
const blobUrlCache = new Map<string, string>();
const inFlightBlobFetches = new Map<string, Promise<string>>();

export function getCachedSourceBlobUrl(url: string): string | null {
  const cached = blobUrlCache.get(url);
  if (!cached) return null;
  blobUrlCache.delete(url);
  blobUrlCache.set(url, cached);
  return cached;
}

export async function loadSourceBlobUrl(url: string, _signal?: AbortSignal): Promise<string> {
  if (!url) return "";
  const cached = getCachedSourceBlobUrl(url);
  if (cached) return cached;

  const pending = inFlightBlobFetches.get(url);
  if (pending) return pending;

  // Do not abort shared cached fetches on component unmount so tab switches hit LRU cache in 0ms.
  const task = fetch(url, {
    credentials: "same-origin",
    headers: editorAuthHeaders(),
  })
    .then(async (res) => {
      if (!res.ok) throw new EditorRequestError(res.status, `이미지 로드 실패 (HTTP ${res.status})`);
      const blob = await res.blob();
      const objectUrl = URL.createObjectURL(blob);
      blobUrlCache.delete(url);
      blobUrlCache.set(url, objectUrl);
      while (blobUrlCache.size > MAX_BLOB_URL_CACHE) {
        const oldestKey = blobUrlCache.keys().next().value;
        if (oldestKey === undefined) break;
        const oldestUrl = blobUrlCache.get(oldestKey);
        blobUrlCache.delete(oldestKey);
        if (oldestUrl) URL.revokeObjectURL(oldestUrl);
      }
      return objectUrl;
    })
    .finally(() => {
      inFlightBlobFetches.delete(url);
    });

  inFlightBlobFetches.set(url, task);
  return task;
}

export function prefetchSourceImage(thumbnailUrl?: string | null, imageUrl?: string | null): void {
  if (thumbnailUrl && !getCachedSourceBlobUrl(thumbnailUrl)) {
    void loadSourceBlobUrl(thumbnailUrl).catch(() => undefined);
  }
  if (imageUrl && !getCachedSourceBlobUrl(imageUrl)) {
    void loadSourceBlobUrl(imageUrl).catch(() => undefined);
  }
}
