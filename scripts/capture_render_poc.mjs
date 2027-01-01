#!/usr/bin/env node
/**
 * Fast PoC batch capture harness using apps/mobile's existing StudentPreviewRoute
 * (`?studentPreview=1`) and installed Playwright.
 *
 * Key speed optimization:
 * - Opens a single browser page per viewport and switches problems in-page via
 *   `window.postMessage({ type: "modu-math:student-content", content })`,
 *   eliminating per-problem page reloads and network roundtrips.
 * - Zero overhead on production student app, editor, or MCP server.
 *
 * Usage:
 *   node scripts/capture_render_poc.mjs [--limit 10] [--out .tmp/review_artifacts/poc]
 */
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const MOBILE_DIR = path.join(REPO_ROOT, "apps", "mobile");
const FIXTURES_DIR = path.join(REPO_ROOT, "tests", "fixtures", "problems", "ko");

const requireFromMobile = createRequire(path.join(MOBILE_DIR, "package.json"));
const { chromium } = requireFromMobile("@playwright/test");

function parseArgs(argv) {
  const args = {
    limit: 10,
    outDir: path.join(REPO_ROOT, ".tmp", "review_artifacts", "poc"),
    port: 4177,
    viewports: [
      { name: "mobile", width: 390, height: 844 },
      { name: "desktop", width: 1280, height: 800 },
    ],
  };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--limit" && argv[i + 1]) {
      args.limit = Math.max(1, Number(argv[++i]) || 10);
    } else if (a === "--out" && argv[i + 1]) {
      args.outDir = path.resolve(REPO_ROOT, argv[++i]);
    } else if (a === "--port" && argv[i + 1]) {
      args.port = Number(argv[++i]) || 4177;
    }
  }
  return args;
}

function loadFixtureProblems(limit) {
  const files = fs
    .readdirSync(FIXTURES_DIR)
    .filter((f) => f.endsWith(".renderer.json"))
    .sort()
    .slice(0, limit);

  return files.map((rendererFile, index) => {
    const problemId = rendererFile.replace(/\.renderer\.json$/, "");
    const renderer = JSON.parse(fs.readFileSync(path.join(FIXTURES_DIR, rendererFile), "utf8"));
    const semanticPath = path.join(FIXTURES_DIR, `${problemId}.semantic.json`);
    const semantic = fs.existsSync(semanticPath)
      ? JSON.parse(fs.readFileSync(semanticPath, "utf8"))
      : {};
    const meta = semantic.metadata || {};
    const answer = semantic.answer || {};
    const choices = Array.isArray(answer.choices)
      ? answer.choices.map((c, idx) => ({
          choice_id: c.id || `choice.${idx + 1}`,
          label: c.text || c.label || String(idx + 1),
          value: c.text || c.label || String(idx + 1),
        }))
      : [];

    const fields =
      choices.length > 0
        ? [{ id: "answer", type: "choice", maxLength: null, choices }]
        : Array.isArray(answer.blanks) && answer.blanks.length > 0
          ? answer.blanks.map((b, idx) => ({
              id: b.slot_id || `blank_${idx + 1}`,
              type: "text",
              unit: b.unit || answer.unit || undefined,
              maxLength: null,
              choices: [],
            }))
          : [{ id: "answer", type: "text", unit: answer.unit || undefined, maxLength: null, choices: [] }];

    return {
      problemId,
      content: {
        id: index + 1,
        problem_id: problemId,
        title: meta.title || problemId,
        prompt: meta.presentation_prompt || meta.question || meta.title || problemId,
        revision: "fixture",
        language: meta.language || "ko",
        problem_type: semantic.problem_type || "short_answer",
        renderer_data: renderer,
        ...(choices.length > 0 ? { fields } : {}),
      },
    };
  });
}

async function waitForServer(url, timeoutMs = 30000) {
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

function startViteDevServer(port) {
  const viteBin = path.join(MOBILE_DIR, "node_modules", "vite", "bin", "vite.js");
  const child = spawn(process.execPath, [viteBin, "--host", "127.0.0.1", "--port", String(port), "--strictPort"], {
    cwd: MOBILE_DIR,
    env: {
      ...process.env,
      VITE_STATIC_MODE: "true",
      VITE_TEST_REVIEW_MODE: "false",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  return child;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const problems = loadFixtureProblems(args.limit);
  if (problems.length === 0) {
    throw new Error(`No fixture renderer JSON files found in ${FIXTURES_DIR}`);
  }

  fs.mkdirSync(args.outDir, { recursive: true });
  const baseUrl = `http://127.0.0.1:${args.port}`;
  const previewUrl = `${baseUrl}/?studentPreview=1`;

  const viteProc = startViteDevServer(args.port);
  let browser;
  const startedAt = Date.now();
  const records = [];

  try {
    await waitForServer(previewUrl);
    browser = await chromium.launch({ headless: true });

    for (const vp of args.viewports) {
      const context = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
        deviceScaleFactor: 1,
      });
      const page = await context.newPage();
      await page.goto(previewUrl, { waitUntil: "networkidle" });
      await page.waitForFunction(() => typeof window.__moduCaptureSnapshot === "function");

      for (const { problemId, content } of problems) {
        const t0 = Date.now();
        await page.evaluate((payload) => {
          window.postMessage({ type: "modu-math:student-content", content: payload }, window.location.origin);
        }, content);

        await page.waitForSelector(".modu-student-problem-view", { timeout: 10000 });
        await page.evaluate(async () => {
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        });

        const captured = await page.evaluate(
          async (meta) => {
            if (typeof window.__moduCaptureSnapshot !== "function") return null;
            return await window.__moduCaptureSnapshot(meta);
          },
          { problem_key: problemId, language: content.language, version: "fixture" },
        );

        if (!captured) {
          throw new Error(`Capture returned null for ${problemId} (${vp.name})`);
        }

        const targetDir = path.join(args.outDir, problemId, vp.name);
        fs.mkdirSync(targetDir, { recursive: true });

        const viewLocator = page.locator(".modu-student-problem-view").first();
        await viewLocator.screenshot({ path: path.join(targetDir, "screenshot.png") });
        fs.writeFileSync(path.join(targetDir, "structured.svg"), captured.structured_svg, "utf8");
        fs.writeFileSync(
          path.join(targetDir, "snapshot.json"),
          JSON.stringify(captured.snapshot, null, 2),
          "utf8",
        );

        const elapsedMs = Date.now() - t0;
        const m = captured.snapshot.metrics;
        records.push({
          problem_id: problemId,
          viewport: vp.name,
          elapsed_ms: elapsedMs,
          snapshot_hash: captured.snapshot_hash,
          node_count: m.node_count,
          figure_svg_count: m.figure_svg_count,
          overlap_count: m.overlap_count,
          clipped_count: m.clipped_count,
          overflow_count: m.overflow_count,
        });
      }

      await context.close();
    }
  } finally {
    if (browser) await browser.close();
    viteProc.kill();
  }

  const totalMs = Date.now() - startedAt;
  const captureOnlyMs = records.reduce((acc, r) => acc + r.elapsed_ms, 0);
  const summary = {
    problem_count: problems.length,
    capture_count: records.length,
    total_wall_ms: totalMs,
    capture_total_ms: captureOnlyMs,
    avg_capture_ms: Math.round((captureOnlyMs / Math.max(1, records.length)) * 10) / 10,
    out_dir: args.outDir,
    records,
  };
  fs.writeFileSync(path.join(args.outDir, "summary.json"), JSON.stringify(summary, null, 2), "utf8");

  console.log(
    JSON.stringify(
      {
        problem_count: summary.problem_count,
        capture_count: summary.capture_count,
        total_wall_ms: summary.total_wall_ms,
        avg_capture_ms: summary.avg_capture_ms,
        overlap_captures: records.filter((r) => r.overlap_count > 0).length,
        clipped_captures: records.filter((r) => r.clipped_count > 0).length,
        overflow_captures: records.filter((r) => r.overflow_count > 0).length,
      },
      null,
      2,
    ),
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
