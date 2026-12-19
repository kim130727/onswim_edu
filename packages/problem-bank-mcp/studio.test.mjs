import assert from "node:assert/strict";
import { once } from "node:events";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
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
  const ko = join(temp, "examples/problems/ko");
  for (const dir of [scripts, dist, ko]) mkdirSync(dir, { recursive: true });
  for (const name of ["build_source_index.py", "find_source.py", "offline_author.py"]) {
    copyFileSync(join(project, "scripts", name), join(scripts, name));
  }
  copyFileSync(join(project, "packages/problem-bank-mcp/dist/server.js"), join(dist, "server.js"));
  const python = join(project, ".venv", process.platform === "win32" ? "Scripts/python.exe" : "bin/python3");
  const problem_id = "초등_001";
  writeFileSync(join(ko, problem_id + ".png"), Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64"));
  execFileSync(python, [join(scripts, "build_source_index.py")]);
  const client = new Client({ name: "offline-test", version: "1" });
  await client.connect(new StdioClientTransport({
    command: process.execPath, args: [join(dist, "server.js"), "--offline"],
    env: { PYTHONPATH: join(project, "src"), PATH: dirname(python) + delimiter + process.env.PATH,
      MODU_STUDIO_API: "invalid", MODU_PROBLEM_BANK_TOKEN_FILE: "missing" },
  }));
  t.after(() => client.close());
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map(tool => tool.name).sort(), ["author_offline_problem", "batch_author_problems", "find_source_by_id",
    "get_offline_status", "get_problem_context", "validate_offline_problem"]);
  const call = async (name, args) => {
    const result = await client.callTool({ name, arguments: { problem_id, ...args } });
    assert.ok(!result.isError, result.content[0].text);
    return result.content;
  };
  const start = performance.now();
  assert.equal((await call("get_problem_context"))[1].mimeType, "image/png");
  const spec = { prompt: "2+3은 얼마인가요?", answer: { value: "5" } };
  const draft = JSON.parse((await call("author_offline_problem", { spec, test_answer: "5" }))[0].text);
  assert.ok(draft.created && draft.grading_checked);
  t.diagnostic(`context + author: ${Math.round(performance.now() - start)} ms`);
  const check = await call("validate_offline_problem", { version: draft.version, test_answer: "5" });
  assert.equal(JSON.parse(check[0].text).editor_id, draft.editor_id);
  const batch = { batch_id: "test" };
  const first = await call("batch_author_problems", { ...batch, operation: "start", problem_ids: [problem_id] });
  assert.equal(first[1].mimeType, "image/png");
  const last = await call("batch_author_problems", { ...batch, operation: "submit",
    spec: { prompt: "3+3", answer: { value: "6" } }, test_answer: "6" });
  const summary = JSON.parse(last[0].text);
  assert.equal(summary.counts.draft, 1);
  assert.equal(summary.last.url, draft.url);
  assert.deepEqual(JSON.parse((await call("get_problem_context"))[0].text).drafts, [draft.version]);
  await call("validate_offline_problem", { version: draft.version, test_answer: "6" });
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
