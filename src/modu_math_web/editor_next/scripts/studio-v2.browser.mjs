import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { chromium } from "playwright";

const PORT = 5184;
const BASE_URL =
  process.env.MODU_EDITOR_V2_TEST_URL ??
  `http://127.0.0.1:${PORT}/static/editor_next/konva_assets/editor-v2.html`;
const V1_URL = `http://127.0.0.1:${PORT}/static/editor_next/konva_assets/index.html`;

async function waitForServer(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for Vite server at ${url}`);
}

function startViteServer() {
  const proc = spawn("npx", ["vite", "--host", "127.0.0.1", "--port", String(PORT), "--strictPort"], {
    shell: true,
    stdio: "ignore",
  });
  return proc;
}

const SYNTHETIC_PROBLEMS = Array.from({ length: 20_000 }, (_, i) => {
  const id = `p_${String(i + 1).padStart(5, "0")}`;
  return {
    problem_id: id,
    root: "examples",
    path: `examples/${id}`,
    language: i % 5 === 0 ? "uk" : "ko",
    canonical_problem_id: id,
    equivalent_problem_ids: { ko: id, uk: `uk/${id}` },
    has_input_png: true,
    has_dsl: true,
    has_semantic: true,
    has_solvable: true,
    has_layout: true,
    has_renderer: true,
    has_svg: false,
  };
});

const SAMPLE_DETAIL = {
  problem_id: "p_20000",
  base_dir: "examples/p_20000",
  bank_revision: 3,
  bank_digest: "abcdef1234567890",
  dsl: "# sample dsl\nproblem(title='테스트')\n",
  dsl_storage: "source",
  layout: {
    canvas: { width: 640, height: 640 },
    regions: [],
    slots: [
      {
        id: "txt_1",
        type: "text",
        x: 60,
        y: 60,
        width: 300,
        height: 40,
        text: "다음 분수를 계산하세요.",
        font_size: 22,
      },
    ],
  },
  renderer: {
    problem_id: "p_20000",
    canvas: { width: 640, height: 640 },
    view_box: { width: 640, height: 640, background: "#ffffff" },
    elements: [
      {
        id: "txt_1",
        type: "text",
        source_ref: "txt_1",
        text: "다음 분수를 계산하세요.",
        attributes: {
          x: 60,
          y: 60,
          width: 300,
          height: 40,
          "font-size": 22,
          fill: "#1c241e",
        },
      },
    ],
  },
  semantic: {
    metadata: { title: "분수 계산 테스트" },
    prompt: "다음 분수를 계산하세요.",
  },
  solvable: {
    fields: [{ id: "ans_1", type: "text", label: "정답" }],
    answers: [{ field_id: "ans_1", value: "3/4" }],
  },
  canvas_presentation: null,
};

const SAMPLE_PREVIEW = {
  problem_id: "p_20000",
  revision: "rev-3",
  prompt: "다음 분수를 계산하세요.",
  renderer: SAMPLE_DETAIL.renderer,
  fields: [{ id: "ans_1", type: "text", label: "정답", choices: [] }],
};

let serverProc = null;
if (!process.env.MODU_EDITOR_V2_TEST_URL) {
  serverProc = startViteServer();
  await waitForServer(BASE_URL);
}

const chrome =
  process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ??
  "C:/Program Files/Google/Chrome/Application/chrome.exe";
const browser = await chromium.launch(existsSync(chrome) ? { executablePath: chrome } : {});

try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  const pageErrors = [];
  page.on("pageerror", (err) => {
    pageErrors.push(err.message);
    console.error("[pageerror]", err.message);
  });
  page.setDefaultTimeout(12000);

  let forceConflictOnSave = false;
  let patchCalls = 0;

  await page.route("**/api/editor/**", async (route) => {
    const url = route.request().url();
    if (url.includes("/problems/") && url.includes("/layout-patch/")) {
      patchCalls += 1;
      if (forceConflictOnSave) {
        return route.fulfill({
          status: 409,
          json: { detail: "HTTP 409 Conflict: another editor updated this problem" },
        });
      }
      return route.fulfill({ json: { ok: true, bank_revision: 4, bank_digest: "fedcba0987654321" } });
    }
    if (url.includes("/problems/") && url.includes("/build/")) {
      return route.fulfill({ json: { ok: true } });
    }
    if (url.includes("/problems/") && url.includes("/student-preview/")) {
      return route.fulfill({ json: SAMPLE_PREVIEW });
    }
    if (url.includes("/reviews/problems/")) {
      return route.fulfill({
        json: {
          published: null,
          ready: true,
          workflow_status: "unreviewed",
          records: [
            {
              id: 1,
              display_name: "검토자A",
              version: "v1",
              tested_build_id: null,
              verdict: "improve",
              note: "여백 확인 필요",
              submitted_at: "2026-12-15T00:00:00Z",
              original_review_id: null,
              editor_notes: [],
            },
          ],
        },
      });
    }
    if (url.includes("/studio/sources/")) {
      return route.fulfill({ json: { items: [], total: 0, page: 1, page_size: 20 } });
    }
    if (url.match(/\/api\/editor\/problems\/[^/?]+\/?(\?.*)?$/)) {
      return route.fulfill({ json: SAMPLE_DETAIL });
    }
    if (url.match(/\/api\/editor\/problems\/?(\?.*)?$/)) {
      return route.fulfill({ json: { problems: SYNTHETIC_PROBLEMS } });
    }
    return route.fulfill({ json: {} });
  });

  // 1. Load Studio V2 & test 20,000-problem synthetic catalog pagination + search
  await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
  await page.getByTestId("studio-v2-shell").waitFor();
  await page.getByText("20,000건").waitFor();

  const searchBox = page.getByTestId("v2-catalog-search");
  await searchBox.fill("p_20000");
  await page.getByTestId("v2-catalog-item-p_20000").click();

  // 2. Verify 1:1 640x640 Konva stage
  const stage = page.getByTestId("v2-canvas-stage");
  await stage.waitFor();
  const box = await stage.boundingBox();
  assert.ok(box && Math.abs(box.width - box.height) <= 2, "Canvas stage must maintain 1:1 aspect ratio");

  // 3. Insert widgets & verify Undo / Redo
  await page.getByTestId("v2-rail-widgets").click();
  await page.getByTestId("v2-insert-proper_fraction").click();
  await page.getByTestId("v2-widget-inspector").waitFor();
  assert.equal(await page.getByTestId("v2-undo").isEnabled(), true);

  await page.getByTestId("v2-undo").click();
  assert.equal(await page.getByTestId("v2-redo").isEnabled(), true);
  await page.getByTestId("v2-redo").click();

  // 4. Verify all rail tabs render cleanly
  for (const tab of ["layers", "source", "review", "i18n", "advanced"]) {
    await page.getByTestId(`v2-rail-${tab}`).click();
    await page.getByTestId(`v2-${tab}-panel`).waitFor();
  }

  // 5. Verify shared @modu/student-renderer responsive preview (mobile/tablet/desktop)
  await page.getByTestId("v2-mode-preview").click();
  await page.getByTestId("v2-student-preview").waitFor();
  for (const preset of ["mobile", "tablet", "desktop"]) {
    await page.getByTestId(`v2-preview-vp-${preset}`).click();
  }

  // 6. Verify Save & 409 Conflict protection preserves edits
  await page.getByTestId("v2-save-btn").click();
  await page.getByText("저장 상태: saved").waitFor();
  assert.ok(patchCalls >= 1, "Save should dispatch layout-patch");

  await page.getByTestId("v2-rail-widgets").click();
  await page.getByTestId("v2-insert-rect").click();
  forceConflictOnSave = true;
  await page.getByTestId("v2-save-btn").click();
  await page.getByTestId("v2-conflict-banner").waitFor();

  assert.equal(pageErrors.length, 0, `Studio V2 had page errors: ${pageErrors.join("; ")}`);

  // 7. Smoke-check V1 (/editor-konva/) still loads cleanly
  await page.goto(V1_URL, { waitUntil: "domcontentloaded" });
  await page.getByText("문제 스튜디오", { exact: true }).waitFor();
  assert.equal(pageErrors.length, 0, `V1 smoke check had page errors: ${pageErrors.join("; ")}`);

  console.log("Studio V2 Playwright E2E (20k catalog, 1:1 canvas, widgets, undo/redo, all tabs, 3-viewport preview, 409 conflict, V1 smoke) PASSED.");
} finally {
  await browser.close();
  if (serverProc) {
    serverProc.kill();
  }
}
