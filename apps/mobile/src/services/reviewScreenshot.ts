import type { SupabaseClient } from "@supabase/supabase-js";
import { toCanvas } from "html-to-image";

export type ReviewLayoutType = "desktop" | "tablet" | "mobile";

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

export interface CapturedProblemScreenshot {
  blob: Blob;
  contentType: "image/webp" | "image/png";
  extension: "webp" | "png";
  layoutType: ReviewLayoutType;
  containerWidth: number;
  viewportWidth: number;
  viewportHeight: number;
  devicePixelRatio: number;
}

export const REVIEW_SCREENSHOT_BUCKET = "review-screenshots";
export const MAX_REVIEW_SCREENSHOTS = 3;
const MAX_CAPTURE_WIDTH = 1200;

export function classifyLayoutType(containerWidth: number): ReviewLayoutType {
  if (containerWidth >= 960) return "desktop";
  if (containerWidth >= 640) return "tablet";
  return "mobile";
}

export function layoutTypeLabel(layoutType: ReviewLayoutType): string {
  if (layoutType === "desktop") return "PC (유형 1)";
  if (layoutType === "tablet") return "태블릿 (유형 2)";
  return "모바일 (유형 3)";
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), type, quality);
  });
}

function resizeCanvasIfNeeded(source: HTMLCanvasElement, maxWidth: number): HTMLCanvasElement {
  if (source.width <= maxWidth || source.width <= 0 || source.height <= 0) {
    return source;
  }
  const scale = maxWidth / source.width;
  const target = document.createElement("canvas");
  target.width = Math.round(source.width * scale);
  target.height = Math.round(source.height * scale);
  const ctx = target.getContext("2d");
  if (!ctx) return source;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, 0, 0, target.width, target.height);
  return target;
}

function isExcludedNode(node: Node): boolean {
  if (!(node instanceof Element)) return false;
  if (node.classList.contains("modu-student-credits")) return true;
  if (node.getAttribute("data-screenshot-ignore") === "true") return true;
  return false;
}

export async function captureProblemViewScreenshot(
  targetElement: HTMLElement,
): Promise<CapturedProblemScreenshot> {
  const rect = targetElement.getBoundingClientRect();
  const containerWidth = Math.max(1, Math.round(rect.width || targetElement.clientWidth || window.innerWidth));
  const viewportWidth = Math.max(1, Math.round(window.innerWidth || containerWidth));
  const viewportHeight = Math.max(1, Math.round(window.innerHeight || 1));
  const rawDpr = Number.isFinite(window.devicePixelRatio) && window.devicePixelRatio > 0 ? window.devicePixelRatio : 1;
  const capturePixelRatio = Math.min(2, Math.max(1, rawDpr));

  const computedBg = window.getComputedStyle(targetElement).backgroundColor;
  const backgroundColor =
    computedBg && computedBg !== "rgba(0, 0, 0, 0)" && computedBg !== "transparent"
      ? computedBg
      : "#ffffff";

  let rawCanvas: HTMLCanvasElement;
  try {
    rawCanvas = await toCanvas(targetElement, {
      cacheBust: true,
      pixelRatio: capturePixelRatio,
      backgroundColor,
      filter: (node) => !isExcludedNode(node),
    });
  } catch {
    // Retry without embedding external font stylesheets (avoids cross-origin cssRules errors)
    rawCanvas = await toCanvas(targetElement, {
      cacheBust: true,
      skipFonts: true,
      pixelRatio: capturePixelRatio,
      backgroundColor,
      filter: (node) => !isExcludedNode(node),
    });
  }

  const finalCanvas = resizeCanvasIfNeeded(rawCanvas, MAX_CAPTURE_WIDTH);

  let blob = await canvasToBlob(finalCanvas, "image/webp", 0.82);
  let contentType: "image/webp" | "image/png" = "image/webp";
  let extension: "webp" | "png" = "webp";

  if (!blob || blob.type !== "image/webp") {
    blob = await canvasToBlob(finalCanvas, "image/png");
    contentType = "image/png";
    extension = "png";
  }

  if (!blob) {
    throw new Error("스크린샷 이미지를 생성하지 못했습니다.");
  }

  return {
    blob,
    contentType,
    extension,
    layoutType: classifyLayoutType(containerWidth),
    containerWidth,
    viewportWidth,
    viewportHeight,
    devicePixelRatio: Math.round(rawDpr * 100) / 100,
  };
}

function makeScreenshotFilename(extension: string): string {
  const id = typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  return `${id}.${extension}`;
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
  screenshotId: number,
): Promise<void> {
  const { data: storagePath, error } = await client.rpc("review_delete_screenshot", {
    screenshot_id: screenshotId,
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
