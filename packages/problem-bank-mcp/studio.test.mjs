import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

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
