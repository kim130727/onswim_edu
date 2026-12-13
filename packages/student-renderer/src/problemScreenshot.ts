export type ReviewLayoutType = "desktop" | "tablet" | "mobile";

interface CaptureCanvasOptions {
  cacheBust: boolean;
  skipFonts?: boolean;
  pixelRatio: number;
  backgroundColor: string;
  filter: (node: Node) => boolean;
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

export const MAX_REVIEW_SCREENSHOTS = 3;
export const MAX_REVIEW_SCREENSHOT_BYTES = 1_572_864;
const MAX_CAPTURE_WIDTH = 1200;

export function classifyLayoutType(containerWidth: number): ReviewLayoutType {
  if (containerWidth >= 960) return "desktop";
  if (containerWidth >= 640) return "tablet";
  return "mobile";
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
  toCanvas: (node: HTMLElement, options: CaptureCanvasOptions) => Promise<HTMLCanvasElement>,
  viewport?: { width: number; height: number; backgroundColor: string },
): Promise<CapturedProblemScreenshot> {
  const rect = targetElement.getBoundingClientRect();
  const containerWidth = Math.max(1, Math.round(rect.width || targetElement.clientWidth || window.innerWidth));
  const viewportWidth = Math.max(1, Math.round(viewport?.width || window.innerWidth || containerWidth));
  const viewportHeight = Math.max(1, Math.round(viewport?.height || window.innerHeight || 1));
  const rawDpr = Number.isFinite(window.devicePixelRatio) && window.devicePixelRatio > 0 ? window.devicePixelRatio : 1;
  const capturePixelRatio = Math.min(2, Math.max(1, rawDpr));

  const computedBg = window.getComputedStyle(targetElement).backgroundColor;
  const backgroundColor =
    computedBg && computedBg !== "rgba(0, 0, 0, 0)" && computedBg !== "transparent"
      ? computedBg
      : viewport?.backgroundColor || "#ffffff";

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
