import { describe, expect, it, vi } from "vitest";
import {
  captureProblemRenderSnapshot,
  computeRenderSnapshotHash,
  RENDER_SNAPSHOT_SCHEMA_VERSION,
  renderSnapshotToDebugSvg,
  renderSnapshotToStructuredSvg,
} from "@modu/student-renderer";
import { captureAndSaveRenderSnapshot } from "../services/reviewRenderSnapshot";

function mockRect(el: Element, x: number, y: number, w: number, h: number) {
  vi.spyOn(el, "getBoundingClientRect").mockReturnValue({
    x,
    y,
    left: x,
    top: y,
    right: x + w,
    bottom: y + h,
    width: w,
    height: h,
    toJSON: () => ({}),
  } as DOMRect);
}

function buildFixtureDom() {
  const root = document.createElement("div");
  root.className = "modu-student-problem-view";
  mockRect(root, 20, 40, 400, 500);

  const prompt = document.createElement("div");
  prompt.className = "modu-student-area-prompt";
  prompt.textContent = "다음 삼각형의 넓이를 구하세요.";
  mockRect(prompt, 20, 40, 400, 60);
  root.appendChild(prompt);

  const canvas = document.createElement("div");
  canvas.className = "modu-student-area-canvas";
  mockRect(canvas, 20, 110, 400, 320);

  const boxA = document.createElement("div");
  boxA.setAttribute("data-canvas-text-box", "txt_label_a");
  boxA.setAttribute("data-source-ref", "slot.label.a");
  boxA.textContent = "밑변 6cm";
  mockRect(boxA, 40, 130, 120, 40);
  canvas.appendChild(boxA);

  // Deliberately overlaps boxA by 40x20 = 800px^2
  const boxB = document.createElement("div");
  boxB.setAttribute("data-canvas-text-box", "txt_label_b");
  boxB.textContent = "높이 4cm";
  mockRect(boxB, 120, 150, 120, 40);
  canvas.appendChild(boxB);

  // Small 16x16 icon SVG should be ignored
  const iconSvg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  iconSvg.setAttribute("viewBox", "0 0 16 16");
  mockRect(iconSvg, 30, 120, 16, 16);
  canvas.appendChild(iconSvg);

  // Figure SVG with a forbidden script and base64 image attribute
  const figSvg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  figSvg.setAttribute("id", "fig_triangle");
  figSvg.setAttribute("viewBox", "0 0 200 150");
  figSvg.innerHTML =
    '<script>alert(1)</script><polygon points="10,140 190,140 100,20" fill="none" stroke="#111"/><image href="data:image/png;base64,AAAA"/>';
  mockRect(figSvg, 40, 210, 200, 150);
  canvas.appendChild(figSvg);

  // Credits node should be excluded
  const credits = document.createElement("div");
  credits.className = "modu-student-credits";
  const hiddenBox = document.createElement("div");
  hiddenBox.setAttribute("data-canvas-text-box", "ignored_credit");
  mockRect(hiddenBox, 20, 450, 100, 20);
  credits.appendChild(hiddenBox);
  root.appendChild(credits);

  root.appendChild(canvas);
  return root;
}

describe("renderSnapshot", () => {
  it("extracts relative geometry, detects overlaps, sanitizes SVG, and excludes icons/credits", () => {
    const root = buildFixtureDom();
    const snapshot = captureProblemRenderSnapshot(root, {
      problemMeta: { problem_key: "prob-1", language: "ko", version: "v1" },
      viewport: { width: 412, height: 915, devicePixelRatio: 2 },
    });

    expect(snapshot.schema_version).toBe(RENDER_SNAPSHOT_SCHEMA_VERSION);
    expect(snapshot.viewport.layout_type).toBe("mobile");
    expect(snapshot.viewport.container_width).toBe(400);
    expect(snapshot.root_bounds).toEqual({ width: 400, height: 500 });

    const nodeIds = snapshot.nodes.map((n) => n.id);
    expect(nodeIds).toContain("txt_label_a");
    expect(nodeIds).toContain("txt_label_b");
    expect(nodeIds).toContain("fig_triangle");
    expect(nodeIds).not.toContain("ignored_credit");

    const boxA = snapshot.nodes.find((n) => n.id === "txt_label_a");
    expect(boxA?.bbox).toEqual({ x: 20, y: 90, w: 120, h: 40 });
    expect(boxA?.source_ref).toBe("slot.label.a");

    expect(snapshot.metrics.overlap_count).toBeGreaterThanOrEqual(1);
    expect(snapshot.metrics.overlap_pairs[0]).toEqual({
      a: "txt_label_a",
      b: "txt_label_b",
      area_px: 800,
    });

    expect(snapshot.figure_svgs).toHaveLength(1);
    expect(snapshot.figure_svgs[0].id).toBe("fig_triangle");
    expect(snapshot.figure_svgs[0].svg).not.toContain("<script");
    expect(snapshot.figure_svgs[0].svg).not.toContain("data:image/");
    expect(snapshot.figure_svgs[0].svg).toContain("__omitted_data_uri__");
  });

  it("restores a debug wireframe SVG highlighting overlapped nodes", () => {
    const root = buildFixtureDom();
    const snapshot = captureProblemRenderSnapshot(root);
    const svg = renderSnapshotToDebugSvg(snapshot);

    expect(svg.startsWith("<svg ")).toBe(true);
    expect(svg).toContain('data-figure-id="fig_triangle"');
    expect(svg).toContain("#dc2626");
    expect(svg).toContain("txt_label_a");
  });

  it("emits a grouped structured SVG with prompt/canvas/answer groups and source_ref", () => {
    const root = buildFixtureDom();
    const snapshot = captureProblemRenderSnapshot(root);
    const svg = renderSnapshotToStructuredSvg(snapshot);

    expect(svg.startsWith("<svg ")).toBe(true);
    expect(svg).toContain('<g id="prompt_area">');
    expect(svg).toContain('<g id="canvas_area">');
    expect(svg).toContain('<g id="answer_area">');
    expect(svg).toContain('data-source-ref="slot.label.a"');
    expect(svg).toContain('id="fig_triangle"');
    expect(svg).not.toContain("<script");
    expect(svg).not.toContain("<foreignObject");
  });

  it("clips figure_svg bbox to overflow:hidden crop wrappers to prevent false-positive clipping", () => {
    const root = document.createElement("div");
    root.className = "modu-student-problem-view";
    mockRect(root, 0, 0, 360, 500);

    const cropWrap = document.createElement("div");
    cropWrap.style.overflow = "hidden";
    mockRect(cropWrap, 10, 100, 340, 220);

    const svgEl = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svgEl.setAttribute("id", "fig_cropped");
    svgEl.setAttribute("viewBox", "0 0 800 400");
    svgEl.innerHTML = '<rect x="10" y="10" width="100" height="50" fill="none" stroke="#111"/>';
    // Uncropped viewBox extends outside root on left/right
    mockRect(svgEl, -50, 100, 460, 220);

    cropWrap.appendChild(svgEl);

    // Empty background <svg/> with no drawable primitives should be ignored
    const emptySvg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    emptySvg.setAttribute("id", "empty_canvas_svg");
    emptySvg.setAttribute("viewBox", "0 0 500 230");
    mockRect(emptySvg, 10, 100, 340, 220);
    cropWrap.appendChild(emptySvg);

    root.appendChild(cropWrap);

    const snapshot = captureProblemRenderSnapshot(root);
    const figNode = snapshot.nodes.find((n) => n.id === "fig_cropped");
    expect(figNode?.bbox).toEqual({ x: 10, y: 100, w: 340, h: 220 });
    expect(figNode?.clipped).toBe(false);
    expect(snapshot.nodes.find((n) => n.id === "empty_canvas_svg")).toBeUndefined();
    expect(snapshot.metrics.clipped_count).toBe(0);
  });

  it("detects broken <img> elements (REN-005)", () => {
    const root = document.createElement("div");
    root.className = "modu-student-problem-view";
    mockRect(root, 0, 0, 360, 500);

    const img = document.createElement("img");
    img.setAttribute("src", "/assets/missing_prism.png");
    Object.defineProperty(img, "complete", { value: true });
    Object.defineProperty(img, "naturalWidth", { value: 0 });
    root.appendChild(img);

    const snapshot = captureProblemRenderSnapshot(root);
    expect(snapshot.metrics.broken_image_count).toBe(1);
    expect(snapshot.metrics.broken_images).toEqual(["/assets/missing_prism.png"]);
  });

  it("computes deterministic hash ignoring captured_at", () => {
    const root = buildFixtureDom();
    const first = captureProblemRenderSnapshot(root);
    const second = { ...first, captured_at: "2030-01-01T00:00:00.000Z" };
    expect(computeRenderSnapshotHash(first)).toBe(computeRenderSnapshotHash(second));

    const moved = {
      ...first,
      nodes: first.nodes.map((n) =>
        n.id === "txt_label_a" ? { ...n, bbox: { ...n.bbox, y: n.bbox.y + 20 } } : n,
      ),
    };
    expect(computeRenderSnapshotHash(first)).not.toBe(computeRenderSnapshotHash(moved));
  });

  it("saves snapshot via RPC and fails softly when migration is unavailable", async () => {
    const root = buildFixtureDom();
    const rpc = vi.fn().mockResolvedValue({
      data: { id: 10, review_id: 7, stage: "before", layout_type: "mobile", container_width: 400, snapshot_hash: "abcd1234", created_at: "2026-12-17T00:00:00Z" },
      error: null,
    });
    const saved = await captureAndSaveRenderSnapshot(
      { rpc } as never,
      7,
      root,
      "before",
      { problem_key: "prob-1", language: "ko", version: "v1" },
    );

    expect(saved?.id).toBe(10);
    expect(rpc).toHaveBeenCalledWith(
      "review_save_render_snapshot",
      expect.objectContaining({
        assignment_id: 7,
        p_stage: "before",
        p_layout_type: "mobile",
        p_container_width: 400,
      }),
    );

    const failingRpc = vi.fn().mockResolvedValue({ data: null, error: { message: "function does not exist" } });
    const softResult = await captureAndSaveRenderSnapshot({ rpc: failingRpc } as never, 7, root, "after");
    expect(softResult).toBeNull();
  });
});
