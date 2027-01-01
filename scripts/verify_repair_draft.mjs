#!/usr/bin/env node
/**
 * Closed-loop draft repair verifier:
 * 1. Discovers `<artifact_dir>/<problem_id>/<viewport>/draft/renderer.json`
 * 2. Re-captures each draft in StudentPreviewRoute (`?studentPreview=1`)
 * 3. Runs `modu_math.pipeline.render_compare` against the original `snapshot.json`
 * 4. Keeps improved drafts (writes `draft/comparison.json`) and quarantines/removes
 *    regressed drafts while recording success/failure patterns to `.tmp/quality_dataset/`.
 *
 * Usage:
 *   node scripts/verify_repair_draft.mjs [--dir .tmp/review_artifacts/batch] [--dataset .tmp/quality_dataset]
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync, spawn } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const MOBILE_DIR = path.join(REPO_ROOT, "apps", "mobile");
const PYTHON_EXE = path.join(REPO_ROOT, ".venv", "Scripts", "python.exe");

const requireFromMobile = createRequire(path.join(MOBILE_DIR, "package.json"));
const { chromium } = requireFromMobile("@playwright/test");

const VIEWPORT_MAP = {
  mobile_sm: { width: 360, height: 780 },
  mobile: { width: 390, height: 844 },
  mobile_lg: { width: 430, height: 932 },
  tablet: { width: 768, height: 1024 },
  desktop: { width: 1280, height: 800 },
};

function parseArgs(argv) {
  const args = {
    dir: path.join(REPO_ROOT, ".tmp", "review_artifacts", "batch"),
    dataset: path.join(REPO_ROOT, ".tmp", "quality_dataset"),
    port: 4179,
  };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--dir" && argv[i + 1]) args.dir = path.resolve(REPO_ROOT, argv[++i]);
    else if (argv[i] === "--dataset" && argv[i + 1]) args.dataset = path.resolve(REPO_ROOT, argv[++i]);
    else if (argv[i] === "--port" && argv[i + 1]) args.port = Number(argv[++i]) || 4179;
  }
  return args;
}

function findDraftTargets(root) {
  const found = [];
  if (!fs.existsSync(root)) return found;
  for (const prob of fs.readdirSync(root, { withFileTypes: true })) {
    if (!prob.isDirectory()) continue;
    const probDir = path.join(root, prob.name);
    for (const vp of fs.readdirSync(probDir, { withFileTypes: true })) {
      if (!vp.isDirectory()) continue;
      const vpDir = path.join(probDir, vp.name);
      const draftRenderer = path.join(vpDir, "draft", "renderer.json");
      const beforeSnap = path.join(vpDir, "snapshot.json");
      if (fs.existsSync(draftRenderer) && fs.existsSync(beforeSnap)) {
        found.push({ problemId: prob.name, viewport: vp.name, vpDir, draftRenderer, beforeSnap });
      }
    }
  }
  return found;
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
  throw new Error(`Timed out waiting for Vite at ${url}`);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const targets = findDraftTargets(args.dir);
  if (targets.length === 0) {
    console.log(JSON.stringify({ total: 0, improved: 0, regressed: 0, unchanged: 0 }, null, 2));
    return;
  }

  const viteBin = path.join(MOBILE_DIR, "node_modules", "vite", "bin", "vite.js");
  const viteProc = spawn(process.execPath, [viteBin, "--host", "127.0.0.1", "--port", String(args.port), "--strictPort"], {
    cwd: MOBILE_DIR,
    env: { ...process.env, VITE_STATIC_MODE: "true", VITE_TEST_REVIEW_MODE: "false" },
    stdio: ["ignore", "pipe", "pipe"],
  });

  const previewUrl = `http://127.0.0.1:${args.port}/?studentPreview=1`;
  let browser;
  const summary = { total: targets.length, improved: 0, regressed: 0, unchanged: 0, results: [] };

  try {
    await waitForServer(previewUrl);
    browser = await chromium.launch({ headless: true });

    for (const t of targets) {
      const vpSize = VIEWPORT_MAP[t.viewport] || VIEWPORT_MAP.mobile;
      const context = await browser.newContext({ viewport: vpSize, deviceScaleFactor: 1 });
      const page = await context.newPage();
      await page.goto(previewUrl, { waitUntil: "networkidle" });
      await page.waitForFunction(() => typeof window.__moduCaptureSnapshot === "function");

      const metaPath = path.join(t.vpDir, "capture_meta.json");
      const meta = fs.existsSync(metaPath) ? JSON.parse(fs.readFileSync(metaPath, "utf8")) : {};
      const semantic = meta.semantic_path && fs.existsSync(meta.semantic_path)
        ? JSON.parse(fs.readFileSync(meta.semantic_path, "utf8"))
        : {};
      const smeta = semantic.metadata || {};
      const draftRenderer = JSON.parse(fs.readFileSync(t.draftRenderer, "utf8"));

      const content = {
        id: 1,
        problem_id: t.problemId,
        title: smeta.title || t.problemId,
        prompt: smeta.presentation_prompt || smeta.question || smeta.title || t.problemId,
        revision: "draft",
        language: smeta.language || "ko",
        problem_type: semantic.problem_type || "short_answer",
        renderer_data: draftRenderer,
      };

      await page.evaluate((payload) => {
        window.postMessage({ type: "modu-math:student-content", content: payload }, window.location.origin);
      }, content);
      await page.waitForSelector(".modu-student-problem-view", { timeout: 10000 });
      await page.evaluate(async () => {
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      });

      const captured = await page.evaluate(
        async (m) => (typeof window.__moduCaptureSnapshot === "function" ? await window.__moduCaptureSnapshot(m) : null),
        { problem_key: t.problemId, language: content.language, version: "draft" },
      );

      const draftDir = path.join(t.vpDir, "draft");
      const afterSnapPath = path.join(draftDir, "snapshot.json");
      fs.writeFileSync(afterSnapPath, JSON.stringify(captured.snapshot, null, 2), "utf8");
      fs.writeFileSync(path.join(draftDir, "structured.svg"), captured.structured_svg, "utf8");
      await page.locator(".modu-student-problem-view").first().screenshot({
        path: path.join(draftDir, "screenshot.png"),
      });
      await context.close();

      // Compare before vs after and record pattern in Python
      const pyCode = `
import json, sys
from pathlib import Path
sys.path.insert(0, str(Path(${JSON.stringify(REPO_ROOT)}) / "src"))
from modu_math.pipeline.render_compare import compare_render_snapshots, record_quality_pattern

before = json.loads(Path(${JSON.stringify(t.beforeSnap)}).read_text(encoding="utf-8"))
after = json.loads(Path(${JSON.stringify(afterSnapPath)}).read_text(encoding="utf-8"))
corr_path = Path(${JSON.stringify(path.join(t.vpDir, "correction.json"))})
corr = json.loads(corr_path.read_text(encoding="utf-8")) if corr_path.exists() else {}
ops = corr.get("operations") or []
expected = {str(o.get("target")) for o in ops if o.get("target")}
diff = compare_render_snapshots(before, after, expected_targets=expected or None)
result = "success" if (diff["improved"] and not diff["regressed"]) else "failure"
contract_id = (corr.get("failed_contracts") or ["render.unknown"])[0]
rec = record_quality_pattern(
    Path(${JSON.stringify(args.dataset)}),
    problem_id=${JSON.stringify(t.problemId)},
    viewport=${JSON.stringify(t.viewport)},
    contract_id=contract_id,
    repair_strategy=str(corr.get("strategy") or "rule"),
    operations=ops,
    comparison=diff,
    result=result,
)
print(json.dumps({"diff": diff, "pattern_id": rec["pattern_id"], "result": result}, ensure_ascii=False))
`;
      const rawOut = execFileSync(PYTHON_EXE, ["-X", "utf8", "-c", pyCode], { encoding: "utf8" });
      const evaluated = JSON.parse(rawOut);
      fs.writeFileSync(path.join(draftDir, "comparison.json"), JSON.stringify(evaluated, null, 2), "utf8");

      if (evaluated.diff.regressed) {
        summary.regressed += 1;
        // Quarantine regressed draft renderer so it cannot be accidentally promoted
        fs.renameSync(t.draftRenderer, path.join(draftDir, "renderer.rejected.json"));
      } else if (evaluated.diff.improved) {
        summary.improved += 1;
      } else {
        summary.unchanged += 1;
      }

      summary.results.push({
        problem_id: t.problemId,
        viewport: t.viewport,
        result: evaluated.result,
        improved: evaluated.diff.improved,
        regressed: evaluated.diff.regressed,
        pattern_id: evaluated.pattern_id,
      });
    }
  } finally {
    if (browser) await browser.close();
    viteProc.kill();
  }

  console.log(JSON.stringify(summary, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
