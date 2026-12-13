import type { SupabaseClient } from "@supabase/supabase-js";
import { toCanvas } from "html-to-image";

import {
  captureProblemViewScreenshot as captureStudentScreenshot,
  MAX_REVIEW_SCREENSHOT_BYTES,
  MAX_REVIEW_SCREENSHOTS,
  type CapturedProblemScreenshot,
  type ReviewLayoutType,
} from "@modu/student-renderer";

export { classifyLayoutType, MAX_REVIEW_SCREENSHOTS } from "@modu/student-renderer";
export type { ReviewLayoutType } from "@modu/student-renderer";

export interface ReviewScreenshotRecord {
  id: number;
  review_id: number;
  storage_path: string;
  content_type: string;
  layout_type: ReviewLayoutType;
  container_width: number;
  viewport_width: number;
  viewport_height: number;
  device_pixel_ratio: number;
  caption: string;
  created_at: string;
  previewUrl?: string;
}

export const REVIEW_SCREENSHOT_BUCKET = "review-screenshots";

export function layoutTypeLabel(layoutType: ReviewLayoutType): string {
  if (layoutType === "desktop") return "PC (유형 1)";
  if (layoutType === "tablet") return "태블릿 (유형 2)";
  return "모바일 (유형 3)";
}

export function captureProblemViewScreenshot(targetElement: HTMLElement) {
  return captureStudentScreenshot(targetElement, toCanvas);
}

function makeScreenshotFilename(extension: string): string {
  const id = typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  return `${id}.${extension}`;
}

function isR2Screenshot(path: string) {
  return path.split("/").at(-1)?.startsWith("r2-") === true;
}

async function requestScreenshot(client: SupabaseClient, path: string, options?: RequestInit) {
  const { data } = await client.auth.getSession();
  if (!data.session?.access_token) throw new Error("검토앱에 다시 로그인해 주세요.");
  const response = await fetch(`/api/review-screenshots/${path}`, {
    ...options,
    headers: { ...options?.headers, Authorization: `Bearer ${data.session.access_token}` },
    redirect: "error",
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    if (body?.message === "review_screenshot_limit") {
      throw new Error(`스크린샷은 문항당 최대 ${MAX_REVIEW_SCREENSHOTS}장까지 첨부할 수 있습니다.`);
    }
    if (body?.message === "review_already_approved") {
      throw new Error("최종 확정된 문항의 스크린샷은 변경할 수 없습니다.");
    }
    throw new Error("스크린샷 요청을 처리하지 못했습니다. 다시 시도해 주세요.");
  }
  return response;
}

export async function listAssignmentScreenshots(
  client: SupabaseClient,
  assignmentId: number,
): Promise<ReviewScreenshotRecord[]> {
  let rows: ReviewScreenshotRecord[] = [];
  try {
    const query = client
      .from("review_screenshots")
      .select("id, review_id, storage_path, content_type, layout_type, container_width, viewport_width, viewport_height, device_pixel_ratio, caption, created_at");
    if (typeof query?.eq !== "function") return [];
    const { data, error } = await query
      .eq("review_id", assignmentId)
      .order("id", { ascending: true });
    if (error || !Array.isArray(data)) return [];
    rows = data as ReviewScreenshotRecord[];
  } catch {
    return [];
  }

  const withUrls = await Promise.all(
    rows.map(async (row) => {
      try {
        if (isR2Screenshot(row.storage_path)) {
          const response = await requestScreenshot(client, `images/${row.id}`);
          return { ...row, previewUrl: URL.createObjectURL(await response.blob()) };
        }
        const signed = await client.storage
          .from(REVIEW_SCREENSHOT_BUCKET)
          .createSignedUrl(row.storage_path, 3600);
        return {
          ...row,
          previewUrl: signed.data?.signedUrl ?? undefined,
        };
      } catch {
        return row;
      }
    }),
  );
  return withUrls;
}

export async function uploadReviewScreenshot(
  client: SupabaseClient,
  userId: string,
  assignmentId: number,
  captured: CapturedProblemScreenshot,
): Promise<ReviewScreenshotRecord> {
  if (captured.blob.size > MAX_REVIEW_SCREENSHOT_BYTES) {
    throw new Error("스크린샷이 1.5MiB를 초과했습니다.");
  }
  if (import.meta.env.VITE_REVIEW_PROTECTED_DETAILS === "true") {
    const params = new URLSearchParams({
      container_width: String(captured.containerWidth),
      viewport_width: String(captured.viewportWidth),
      viewport_height: String(captured.viewportHeight),
      device_pixel_ratio: String(Math.min(6, Math.max(0.5, captured.devicePixelRatio))),
    });
    const response = await requestScreenshot(client, `assignments/${assignmentId}?${params}`, {
      method: "POST",
      headers: { "Content-Type": captured.contentType },
      body: captured.blob,
    });
    const record = await response.json() as ReviewScreenshotRecord;
    return { ...record, previewUrl: URL.createObjectURL(captured.blob) };
  }
  const storagePath = `${userId}/${assignmentId}/${makeScreenshotFilename(captured.extension)}`;

  const upload = await client.storage
    .from(REVIEW_SCREENSHOT_BUCKET)
    .upload(storagePath, captured.blob, {
      contentType: captured.contentType,
      upsert: false,
    });

  if (upload.error) {
    throw new Error(upload.error.message || "스크린샷 업로드에 실패했습니다.");
  }

  const { data, error } = await client.rpc("review_add_screenshot", {
    assignment_id: assignmentId,
    p_storage_path: storagePath,
    p_content_type: captured.contentType,
    p_layout_type: captured.layoutType,
    p_container_width: captured.containerWidth,
    p_viewport_width: captured.viewportWidth,
    p_viewport_height: captured.viewportHeight,
    p_dpr: captured.devicePixelRatio,
    p_caption: "",
  });

  if (error || !data) {
    // Clean up orphaned object if metadata RPC fails
    await client.storage.from(REVIEW_SCREENSHOT_BUCKET).remove([storagePath]).catch(() => undefined);
    if (error?.message === "review_screenshot_limit") {
      throw new Error(`스크린샷은 문항당 최대 ${MAX_REVIEW_SCREENSHOTS}장까지 첨부할 수 있습니다.`);
    }
    if (error?.message === "review_already_approved") {
      throw new Error("최종 확정된 문항에는 스크린샷을 추가할 수 없습니다.");
    }
    if (error?.message === "review_already_submitted") {
      throw new Error("이미 제출된 문항의 수정 권한이 DB에 아직 반영되지 않았습니다. Supabase에서 202612080002_review_edit_submitted.sql을 실행해 주세요.");
    }
    throw new Error(error?.message || "스크린샷 기록 저장에 실패했습니다.");
  }

  const record = data as ReviewScreenshotRecord;
  const previewUrl = URL.createObjectURL(captured.blob);
  return { ...record, previewUrl };
}

export async function deleteReviewScreenshot(
  client: SupabaseClient,
  record: ReviewScreenshotRecord,
): Promise<void> {
  if (isR2Screenshot(record.storage_path)) {
    await requestScreenshot(client, `images/${record.id}`, { method: "DELETE" });
    return;
  }
  const { data: storagePath, error } = await client.rpc("review_delete_screenshot", {
    screenshot_id: record.id,
  });
  if (error) {
    if (error.message === "review_already_approved") {
      throw new Error("최종 확정된 문항의 스크린샷은 삭제할 수 없습니다.");
    }
    if (error.message === "review_already_submitted") {
      throw new Error("이미 제출된 문항의 수정 권한이 DB에 아직 반영되지 않았습니다. Supabase에서 202612080002_review_edit_submitted.sql을 실행해 주세요.");
    }
    throw new Error(error.message || "스크린샷을 삭제하지 못했습니다.");
  }
  if (typeof storagePath === "string" && storagePath) {
    await client.storage.from(REVIEW_SCREENSHOT_BUCKET).remove([storagePath]).catch(() => undefined);
  }
}
