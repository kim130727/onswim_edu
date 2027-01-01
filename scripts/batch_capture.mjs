#!/usr/bin/env node
/**
 * Scalable Worker-Pool + Incremental Resume Batch Capture Engine.
 *
 * Uses apps/mobile's existing StudentPreviewRoute (`?studentPreview=1`) and
 * installed Playwright without adding any runtime overhead to the student app,
 * editor, or MCP server.
 *
 * Features:
 * - Parallel Playwright contexts (--workers N, default 4) inside 1 Chromium instance
 * - In-page problem switching via postMessage (no page reload per problem)
 * - SHA-256 incremental --resume (skips unchanged problems in <1ms)
 * - Per-problem fault isolation (single failure never aborts the batch)
 *
 * Usage:
 *   node scripts/batch_capture.mjs [--limit 100] [--workers 4] [--resume]
 *     [--viewports mobile,desktop] [--source tests/fixtures/problems/ko]
 *     [--out .tmp/review_artifacts/batch]
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const MOBILE_DIR = path.join(REPO_ROOT, "apps", "mobile");

const requireFromMobile = createRequire(path.join(MOBILE_DIR, "package.json"));
const { chromium } = requireFromMobile("@playwright/test");

const VIEWPORT_PRESETS = {
  mobile_sm: { name: "mobile_sm", width: 360, height: 780 },
  mobile: { name: "mobile", width: 390, height: 844 },
  mobile_lg: { name: "mobile_lg", width: 430, height: 932 },
  tablet: { name: "tablet", width: 768, height: 1024 },
  desktop: { name: "desktop", width: 1280, height: 800 },
};

function parseArgs(argv) {
  const sources = [];
  const args = {
    limit: 100,
    workers: 4,
    resume: false,
    outDir: path.join(REPO_ROOT, ".tmp", "review_artifacts", "batch"),
    port: 4178,
    viewports: [VIEWPORT_PRESETS.mobile, VIEWPORT_PRESETS.desktop],
    sources,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--limit" && argv[i + 1]) {
      args.limit = Math.max(1, Number(argv[++i]) || 100);
    } else if (a === "--workers" && argv[i + 1]) {
      args.workers = Math.max(1, Math.min(8, Number(argv[++i]) || 4));
    } else if (a === "--resume") {
      args.resume = true;
    } else if (a === "--out" && argv[i + 1]) {
      args.outDir = path.resolve(REPO_ROOT, argv[++i]);
    } else if (a === "--port" && argv[i + 1]) {
      args.port = Number(argv[++i]) || 4178;
    } else if (a === "--source" && argv[i + 1]) {
      sources.push(path.resolve(REPO_ROOT, argv[++i]));
    } else if (a === "--viewports" && argv[i + 1]) {
      const names = argv[++i].split(",").map((s) => s.trim()).filter(Boolean);
      const resolved = names.map((n) => VIEWPORT_PRESETS[n]).filter(Boolean);
      if (resolved.length > 0) args.viewports = resolved;
    }
  }

  if (args.sources.length === 0) {
    args.sources.push(
      path.join(REPO_ROOT, "tests", "fixtures", "problems", "ko"),
      path.join(REPO_ROOT, "examples", "problems", "drafts", "offline"),
    );
  }
  return args;
}

function walkRendererFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkRendererFiles(full, out);
    } else if (entry.isFile() && entry.name.endsWith(".renderer.json")) {
      out.push(full);
    }
  }
  return out;
}

function discoverProblems(sources, limit) {
  const seen = new Set();
  const discovered = [];

  for (const src of sources) {
    const files = walkRendererFiles(src).sort();
    for (const rendererPath of files) {
      const base = path.basename(rendererPath);
      const dir = path.dirname(rendererPath);
      const stem = base.replace(/\.renderer\.json$/, "");
      const problemId = stem === "problem" ? path.basename(dir) : stem;
      if (seen.has(problemId)) continue;
      seen.add(problemId);

      const semanticPath = path.join(dir, `${stem}.semantic.json`);
      discovered.push({ problemId, rendererPath, semanticPath });
      if (discovered.length >= limit) return discovered;
    }
  }
  return discovered;
}

function loadProblemInput(entry, index) {
  const rendererRaw = fs.readFileSync(entry.rendererPath, "utf8");
  const semanticRaw = fs.existsSync(entry.semanticPath)
    ? fs.readFileSync(entry.semanticPath, "utf8")
    : "";

  const inputSha256 = crypto
    .createHash("sha256")
    .update(rendererRaw)
    .update("\n---\n")
    .update(semanticRaw)
    .digest("hex")
    .slice(0, 16);

  const renderer = JSON.parse(rendererRaw);
  const semantic = semanticRaw ? JSON.parse(semanticRaw) : {};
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
      : [];

  return {
    problemId: entry.problemId,
    rendererPath: entry.rendererPath,
    semanticPath: entry.semanticPath,
    inputSha256,
    content: {
      id: index + 1,
      problem_id: entry.problemId,
      title: meta.title || entry.problemId,
      prompt: meta.presentation_prompt || meta.question || meta.title || entry.problemId,
      revision: inputSha256,
      language: meta.language || "ko",
      problem_type: semantic.problem_type || "short_answer",
      renderer_data: renderer,
      ...(fields.length > 0 ? { fields } : {}),
    },
  };
}

function isAlreadyCaptured(targetDir, expectedSha) {
  const metaPath = path.join(targetDir, "capture_meta.json");
  if (!fs.existsSync(metaPath)) return false;
  if (!fs.existsSync(path.join(targetDir, "snapshot.json"))) return false;
  if (!fs.existsSync(path.join(targetDir, "structured.svg"))) return false;
  if (!fs.existsSync(path.join(targetDir, "screenshot.png"))) return false;
  try {
    const meta = JSON.parse(fs.readFileSync(metaPath, "utf8"));
    return meta.input_sha256 === expectedSha;
  } catch {
    return false;
  }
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
  return spawn(process.execPath, [viteBin, "--host", "127.0.0.1", "--port", String(port), "--strictPort"], {
    cwd: MOBILE_DIR,
    env: {
      ...process.env,
      VITE_STATIC_MODE: "true",
      VITE_TEST_REVIEW_MODE: "false",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const entries = discoverProblems(args.sources, args.limit);
  if (entries.length === 0) {
    throw new Error("No renderer JSON files found in configured sources.");
  }

  fs.mkdirSync(args.outDir, { recursive: true });
  const previewUrl = `http://127.0.0.1:${args.port}/?studentPreview=1`;

  // Build work queue (problem x viewport) and filter skipped items upfront when --resume is set
  const pendingJobs = [];
  const records = [];
  let skippedCount = 0;

  entries.forEach((entry, idx) => {
    let loaded;
    try {
      loaded = loadProblemInput(entry, idx);
    } catch (err) {
      records.push({
        problem_id: entry.problemId,
        viewport: "all",
        status: "error",
        error: String(err?.message || err),
      });
      return;
    }

    for (const vp of args.viewports) {
      const targetDir = path.join(args.outDir, loaded.problemId, vp.name);
      if (args.resume && isAlreadyCaptured(targetDir, loaded.inputSha256)) {
        skippedCount += 1;
        records.push({
          problem_id: loaded.problemId,
          viewport: vp.name,
          status: "skipped",
          input_sha256: loaded.inputSha256,
        });
      } else {
        pendingJobs.push({ loaded, vp, targetDir });
      }
    }
  });

  const startedAt = Date.now();

  if (pendingJobs.length > 0) {
    const viteProc = startViteDevServer(args.port);
    let browser;
    try {
      await waitForServer(previewUrl);
      browser = await chromium.launch({ headless: true });

      // Group jobs by viewport so each worker keeps a single page per viewport without resizing
      for (const vp of args.viewports) {
        const vpJobs = pendingJobs.filter((j) => j.vp.name === vp.name);
        if (vpJobs.length === 0) continue;

        let cursor = 0;
        const workerCount = Math.min(args.workers, vpJobs.length);

        const runWorker = async () => {
          const context = await browser.newContext({
            viewport: { width: vp.width, height: vp.height },
            deviceScaleFactor: 1,
          });
          const page = await context.newPage();
          await page.goto(previewUrl, { waitUntil: "networkidle" });
          await page.waitForFunction(() => typeof window.__moduCaptureSnapshot === "function");

          while (true) {
            const jobIndex = cursor;
            cursor += 1;
            if (jobIndex >= vpJobs.length) break;

            const { loaded, targetDir } = vpJobs[jobIndex];
            const t0 = Date.now();
            try {
              await page.evaluate((payload) => {
                window.postMessage(
                  { type: "modu-math:student-content", content: payload },
                  window.location.origin,
                );
              }, loaded.content);

              await page.waitForSelector(".modu-student-problem-view", { timeout: 10000 });
              await page.evaluate(async () => {
                await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
              });

              const captured = await page.evaluate(
                async (meta) => {
                  if (typeof window.__moduCaptureSnapshot !== "function") return null;
                  return await window.__moduCaptureSnapshot(meta);
                },
                {
                  problem_key: loaded.problemId,
                  language: loaded.content.language,
                  version: loaded.inputSha256,
                },
              );

              if (!captured) throw new Error("capture returned null");

              fs.mkdirSync(targetDir, { recursive: true });
              const viewLocator = page.locator(".modu-student-problem-view").first();
              await viewLocator.screenshot({ path: path.join(targetDir, "screenshot.png") });
              fs.writeFileSync(path.join(targetDir, "structured.svg"), captured.structured_svg, "utf8");
              fs.writeFileSync(
                path.join(targetDir, "snapshot.json"),
                JSON.stringify(captured.snapshot, null, 2),
                "utf8",
              );
              fs.writeFileSync(
                path.join(targetDir, "capture_meta.json"),
                JSON.stringify(
                  {
                    problem_id: loaded.problemId,
                    viewport: vp.name,
                    renderer_path: loaded.rendererPath,
                    semantic_path: fs.existsSync(loaded.semanticPath) ? loaded.semanticPath : null,
                    input_sha256: loaded.inputSha256,
                    snapshot_hash: captured.snapshot_hash,
                    captured_at: captured.snapshot.captured_at,
                  },
                  null,
                  2,
                ),
                "utf8",
              );

              const m = captured.snapshot.metrics;
              records.push({
                problem_id: loaded.problemId,
                viewport: vp.name,
                status: "captured",
                elapsed_ms: Date.now() - t0,
                input_sha256: loaded.inputSha256,
                snapshot_hash: captured.snapshot_hash,
                node_count: m.node_count,
                figure_svg_count: m.figure_svg_count,
                overlap_count: m.overlap_count,
                clipped_count: m.clipped_count,
                overflow_count: m.overflow_count,
              });
            } catch (err) {
              records.push({
                problem_id: loaded.problemId,
                viewport: vp.name,
                status: "error",
                elapsed_ms: Date.now() - t0,
                error: String(err?.message || err),
              });
            }
          }

          await context.close();
        };

        await Promise.all(Array.from({ length: workerCount }, () => runWorker()));
      }
    } finally {
      if (browser) await browser.close();
      viteProc.kill();
    }
  }

  const totalWallMs = Date.now() - startedAt;
  const capturedRecords = records.filter((r) => r.status === "captured");
  const errorRecords = records.filter((r) => r.status === "error");
  const avgCaptureMs =
    capturedRecords.length > 0
      ? Math.round(
          (capturedRecords.reduce((acc, r) => acc + (r.elapsed_ms || 0), 0) / capturedRecords.length) * 10,
        ) / 10
      : 0;

  const summary = {
    problem_count: entries.length,
    workers: args.workers,
    resume: args.resume,
    captured_count: capturedRecords.length,
    skipped_count: skippedCount,
    error_count: errorRecords.length,
    total_wall_ms: totalWallMs,
    effective_ms_per_capture:
      capturedRecords.length > 0 ? Math.round((totalWallMs / capturedRecords.length) * 10) / 10 : 0,
    avg_worker_capture_ms: avgCaptureMs,
    overlap_captures: capturedRecords.filter((r) => r.overlap_count > 0).length,
    clipped_captures: capturedRecords.filter((r) => r.clipped_count > 0).length,
    overflow_captures: capturedRecords.filter((r) => r.overflow_count > 0).length,
    out_dir: args.outDir,
    records,
  };

  fs.writeFileSync(path.join(args.outDir, "summary.json"), JSON.stringify(summary, null, 2), "utf8");
  console.log(
    JSON.stringify(
      {
        problem_count: summary.problem_count,
        workers: summary.workers,
        captured_count: summary.captured_count,
        skipped_count: summary.skipped_count,
        error_count: summary.error_count,
        total_wall_ms: summary.total_wall_ms,
        effective_ms_per_capture: summary.effective_ms_per_capture,
        overlap_captures: summary.overlap_captures,
        clipped_captures: summary.clipped_captures,
        overflow_captures: summary.overflow_captures,
      },
      null,
      2,
    ),
  );

  if (errorRecords.length > 0) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
