import assert from "node:assert/strict";
import { once } from "node:events";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join, delimiter } from "node:path";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

test("offline stdio compiles and reopens a temporary PNG draft without API credentials", async t => {
  const project = fileURLToPath(new URL("../../", import.meta.url));
  const temp = mkdtempSync(fileURLToPath(new URL("./.offline-test-", import.meta.url)));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  const scripts = join(temp, "scripts");
  const dist = join(temp, "packages/problem-bank-mcp/dist");
  const ko = join(temp, "examples/problems/ko/초등학교 1학년_1.연산/1학기_1단원_덧셈");
  for (const dir of [scripts, dist, ko]) mkdirSync(dir, { recursive: true });
  for (const name of ["build_source_index.py", "find_source.py", "offline_author.py"]) {
    copyFileSync(join(project, "scripts", name), join(scripts, name));
  }
  copyFileSync(join(project, "packages/problem-bank-mcp/dist/server.js"), join(dist, "server.js"));
  const python = join(project, ".venv", process.platform === "win32" ? "Scripts/python.exe" : "bin/python3");
  const problem_id = "초등_001";
  writeFileSync(join(ko, problem_id + ".png"), Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64"));
  const nextId = "초등_002";
  const mathId = "초등_003";
  const responses = {
    fraction: { result_num: "7", result_den: "3" },
    mixed_fraction: { result_whole: "2", result_num: "3", result_den: "4" },
    single_choice: "b",
    multiple_choice: ["c", "a"],
    multiple_inputs: { quotient: "3", remainder: "2" },
  };
  for (const kind of Object.keys(responses)) {
    copyFileSync(join(ko, problem_id + ".png"), join(ko, kind + ".png"));
  }
  copyFileSync(join(ko, problem_id + ".png"), join(temp, "examples/problems/ko", mathId + ".png"));
  copyFileSync(join(ko, problem_id + ".png"), join(ko, nextId + ".png"));
  execFileSync(python, [join(scripts, "build_source_index.py")]);
  const studioDb = join(temp, "studio.sqlite3");
  const client = new Client({ name: "offline-test", version: "1" });
  await client.connect(new StdioClientTransport({
    command: process.execPath, args: [join(dist, "server.js"), "--offline"],
    env: { PYTHONPATH: join(project, "src"), PATH: dirname(python) + delimiter + process.env.PATH,
      MODU_STUDIO_API: "invalid", MODU_STUDIO_DB: studioDb, MODU_PROBLEM_BANK_TOKEN_FILE: "missing" },
  }));
  t.after(() => client.close());
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map(tool => tool.name).sort(), ["audit_related_offline_problems", "author_offline_problem", "batch_author_problems", "find_source_by_id",
    "get_offline_mathmd", "get_offline_status", "get_problem_context", "improve_offline_problem",
    "record_offline_feedback", "review_offline_problem", "sync_mathmd", "validate_offline_problem"]);
  const call = async (name, args) => {
    const result = await client.callTool({ name, arguments: { problem_id, ...args } });
    assert.ok(!result.isError, result.content[0].text);
    return result.content;
  };
  const start = performance.now();
  const context = await call("get_problem_context");
  assert.equal(context[1].mimeType, "image/png");
  const guide = JSON.parse(context[0].text).authoring;
  assert.ok(guide.choice_example.spec.answer.choices.length >= 2);
  assert.match(guide.mathmd_example, /type: square/);
  for (const kind of ["rectangle", "triangle", "circle"]) {
    assert.ok(guide.mathmd_examples[kind].includes("type: " + kind));
  }
  const spec = { prompt: "2+3은 얼마인가요?", answer: { value: "5" } };
  const authored = await call("author_offline_problem", { spec, test_answer: "5" });
  const draft = JSON.parse(authored[0].text);
  assert.equal(authored[1]?.mimeType, "image/png", authored[0].text);
  assert.deepEqual(draft.image_roles, ["preview"]);
  assert.equal(draft.preview_png, undefined);
  assert.equal(draft.editor_id, `drafts/offline/${problem_id}`);
  assert.equal(draft.version, undefined);
  assert.ok(draft.created && draft.grading_checked);
  t.diagnostic(`context + author: ${Math.round(performance.now() - start)} ms`);
  const check = await call("validate_offline_problem", { test_answer: "5" });
  assert.equal(JSON.parse(check[0].text).editor_id, draft.editor_id);
  assert.equal(check[1].mimeType, "image/png");
  const review = JSON.parse((await call("review_offline_problem"))[0].text);
  assert.deepEqual(review.image_roles, ["source", "preview"]);
  const edit = { draft_revision: review.draft_revision, changes: { prompt: "2+3을 계산하세요." }, test_answer: "5" };
  const candidate = JSON.parse((await call("improve_offline_problem", edit))[0].text);
  assert.equal(candidate.applied, false);
  const updated = JSON.parse((await call("improve_offline_problem", { ...edit, apply: true, review_token: candidate.review_token }))[0].text);
  assert.ok(updated.applied && updated.grading_checked);
  const guidance = "계산할 식과 지시문을 대조한다.";
  await call("record_offline_feedback", { draft_revision: updated.draft_revision, category: "prompt",
    feedback: "개별 검토 내용", guidance });
  const batch = { batch_id: "test" };
  const first = await call("batch_author_problems", { ...batch, operation: "start", problem_ids: [problem_id, nextId] });
  assert.equal(first[1].mimeType, "image/png");
  assert.deepEqual(JSON.parse(first[0].text).authoring, guide);
  const last = await call("batch_author_problems", { ...batch, operation: "submit",
    ...guide.choice_example });
  const summary = JSON.parse(last[0].text);
  assert.equal(summary.counts.draft, 1, last[0].text);
  assert.equal(summary.id, nextId);
  assert.deepEqual(summary.review_guidance, [{ category: "prompt", guidance, examples: 1 }]);
  const audit = JSON.parse((await call("audit_related_offline_problems", { problem_id: nextId }))[0].text);
  assert.equal(audit.items[0].problem_id, problem_id);
  assert.equal(summary.last.problem_id, problem_id);
  assert.deepEqual(summary.image_roles, ["source", "preview"]);
  assert.equal(last[1].data, first[1].data);
  assert.equal(last[2].mimeType, "image/png");
  assert.notEqual(last[2].data, last[1].data);
  const end = await call("batch_author_problems", { ...batch, operation: "submit",
    problem_id: nextId, spec, test_answer: "5" });
  assert.deepEqual(JSON.parse(end[0].text).image_roles, ["preview"]);
  const report = await call("batch_author_problems", { ...batch, operation: "report" });
  assert.equal(report.length, 1);
  assert.equal(JSON.parse(report[0].text).items[0].preview_png, undefined);
  assert.equal(summary.last.url, draft.url);
  assert.deepEqual(JSON.parse((await call("get_problem_context"))[0].text).drafts, [problem_id]);
  await call("validate_offline_problem", { test_answer: guide.choice_example.test_answer });
  const document = readFileSync(join(project, "docs/core/온쉼에듀 수학 Markdown 및 양방향 MCP 설계 검토서.md"), "utf8");
  const mathmd = document.replaceAll("\r\n", "\n").split("````markdown\n")[1].split("````")[0]
    .replace("P000001", mathId).replace('"15"', "null");
  await call("get_problem_context", { problem_id: mathId });
  const saved = await call("author_offline_problem", { problem_id: mathId, mathmd, test_answer: "25" });
  assert.equal(JSON.parse(saved[0].text).mathmd_status.stale, false);
  const recovered = await call("get_offline_mathmd", { problem_id: mathId, reconstruct: true });
  assert.match(JSON.parse(recovered[0].text).mathmd, /correct: 25/);
  execFileSync(python, ["-c", `
import json, sys
from pathlib import Path
from modu_math_web.problem_bank.studio_revisions import StudioRevisionStore
folder, db, pid = sys.argv[1:]
layers = {k: json.loads(next(Path(folder).glob(f"problem.{k}*.json")).read_text("utf8"))
          for k in ("layout", "renderer", "semantic", "solvable")}
StudioRevisionStore(Path(db), initialize=True).seed_approved(
    f"ko/{pid}.dsl.py", layers, actor="test", reason="local fixture")
`, join(temp, "examples/problems/drafts/offline", mathId), studioDb, mathId],
    { env: { PYTHONPATH: join(project, "src"), STORAGE_BACKEND: "local", PATH: process.env.PATH,
      SystemRoot: process.env.SystemRoot } });
  const sync = { problem_id: mathId, test_answer: "25" };
  const preview = await call("sync_mathmd", sync);
  const { review_token, state } = JSON.parse(preview[0].text);
  assert.equal(state, "ready");
  assert.equal(preview[1]?.mimeType, "image/png");
  const applied = await call("sync_mathmd", { ...sync, apply: true, review_token });
  assert.equal(JSON.parse(applied[0].text).state, "synced");
  for (const [kind, test_answer] of Object.entries(responses)) {
    const mathmd = guide.mathmd_examples[kind].replace("EXAMPLE", kind);
    const result = await call("author_offline_problem", { problem_id: kind, mathmd, test_answer });
    assert.equal(JSON.parse(result[0].text).grading_checked, true);
    assert.equal(result[1].mimeType, "image/png");
    const exported = await call("get_offline_mathmd", { problem_id: kind, reconstruct: true });
    assert.equal(JSON.parse(exported[0].text).mathmd, mathmd);
  }
});

test("Studio MCP tools use the scoped teacher API and leave approval out of the tool list", async () => {
  const requests = [];
  const http = createServer(async (request, response) => {
    let body = "";
    for await (const chunk of request) body += chunk;
    requests.push({ method: request.method, url: request.url, auth: request.headers.authorization, body });
    response.writeHead(200, { "Content-Type": "application/json" });
    response.end('{"status":"ok"}');
  });
  http.listen(0, "127.0.0.1");
  await once(http, "listening");
  const origin = `http://127.0.0.1:${http.address().port}`;
  const client = new Client({ name: "studio-test", version: "1.0.0" });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [fileURLToPath(new URL("./dist/server.js", import.meta.url))],
    env: {
      MODU_PROBLEM_BANK_RPC: `${origin}/api/editor/problem-bank/rpc/`,
      MODU_PROBLEM_BANK_TOKEN: "legacy-token",
      MODU_STUDIO_API: `${origin}/api/editor/studio/`,
      MODU_STUDIO_TOKEN: "teacher-token",
    },
  });
  try {
    await client.connect(transport);
    const { tools } = await client.listTools();
    assert.ok(tools.some(tool => tool.name === "find_source_by_id"));
    const missing = await client.callTool({
      name: "find_source_by_id", arguments: { problem_id: "missing/test" },
    });
    assert.equal(missing.isError, true);
    assert.match(missing.content[0].text, /scripts\/build_source_index\.py/);
    assert.ok(tools.some(tool => tool.name === "studio_submit_revision"));
    assert.ok(tools.some(tool => tool.name === "studio_author_revision"));
    assert.ok(!tools.some(tool => tool.name.includes("approve") || tool.name.includes("deploy")));
    const editor_id = "ko/P3_1.dsl.py";
    assert.equal((await client.callTool({ name: "studio_read_draft", arguments: { editor_id } })).isError ?? false, false);
    const patches = [{ op: "update", target: "title", value: { x: 32 } }];
    await client.callTool({ name: "studio_stage_layout", arguments: { editor_id, patches, parent_revision: 1, expected_version: null } });
    await client.callTool({ name: "studio_submit_revision", arguments: { editor_id, revision: 2 } });
    const revision = await client.callTool({ name: "studio_get_revision", arguments: { editor_id, revision: 2 } });
    assert.equal(revision.isError ?? false, false);
    const authorRev = await client.callTool({
      name: "studio_author_revision",
      arguments: {
        source_id: 7,
        reason: "One-click preset author",
        spec: {
          title: "대분수 테스트",
          slots: [
            { id: "slot.mf1", kind: "mixed_fraction", whole: "2", num: "1", den: "7", x: 200, y: 200 },
          ],
        },
      },
    });
    assert.equal(authorRev.isError ?? false, false);
    const legacy = await client.callTool({
      name: "save_problem", arguments: { editor_id, receipt: "0".repeat(64), reason: "Test guard" },
    });
    assert.equal(legacy.isError, true);
    assert.deepEqual(requests.map(request => [request.method, request.url, request.auth]), [
      ["GET", "/api/editor/studio/problems/ko/P3_1.dsl.py/draft/", "Token teacher-token"],
      ["PATCH", "/api/editor/studio/problems/ko/P3_1.dsl.py/draft/", "Token teacher-token"],
      ["POST", "/api/editor/studio/problems/ko/P3_1.dsl.py/revisions/2/submit/", "Token teacher-token"],
      ["GET", "/api/editor/studio/problems/ko/P3_1.dsl.py/revisions/2/comparison/", "Token teacher-token"],
      ["POST", "/api/editor/studio/author-revision/", "Token teacher-token"],
    ]);
    assert.deepEqual(JSON.parse(requests[1].body).patches, patches);
    assert.equal(JSON.parse(requests[4].body).source_id, 7);
  } finally {
    await client.close();
    http.closeAllConnections();
    await new Promise(resolve => http.close(resolve));
  }
});
