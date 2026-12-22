import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { chromium } from "playwright";
import { createServer } from "vite";

const chrome = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
const server = await createServer({ plugins: [{
  name: "contract-test-entry",
  resolveId(id) { if (id === "/audit-entry.js") return id; },
  load(id) {
    if (id === "/audit-entry.js") return `
      import React from "react";
      import { createRoot } from "react-dom/client";
      import "/src/konva_editor/mcp-metrics.css";
      import { ContractAudit } from "/src/konva_editor/ContractAudit.tsx";
      createRoot(document.querySelector("main")).render(React.createElement(ContractAudit, {
        onOpenProblem: id => document.title = id
      }));
    `;
  }
}], server: { host: "127.0.0.1", port: 0 }, logLevel: "error" });
let browser;
try {
  await server.listen();
  browser = await chromium.launch(existsSync(chrome) ? { executablePath: chrome } : {});
  const page = await browser.newPage();
  page.setDefaultTimeout(15000);
  page.on("pageerror", err => console.error(err));
  const base = server.resolvedUrls.local[0];
  const body = await server.transformIndexHtml("/test-contracts",
    '<html><head></head><body><main></main><script type="module" src="/audit-entry.js"></script></body></html>');
  await page.route(base + "test-contracts", route => route.fulfill({ contentType: "text/html", body }));
  let attempts = 0;
  await page.route("**/api/editor/mcp-metrics/?view=contracts*", route => {
    if (!attempts++) return route.fulfill({ status: 503, json: { error: "offline" } });
    return route.fulfill({ json: {
      ok: true, quality: route.request().url().includes("quality=1"),
      counts: { FAIL: 1, NOT_CHECKED: 1 }, rules: { schema: 1, "answer.sync.v1": 1 },
      issues: [
        { path: "p1", editor_id: "p1.dsl.py", rule: "answer.sync.v1", status: "FAIL", message: "answer mismatch" },
        { path: "p2", editor_id: null, rule: "schema", status: "NOT_CHECKED", message: "missing" },
      ]
    } });
  });
  await page.goto(base + "test-contracts");
  const button = name => page.getByRole("button", { name });
  await button("저장된 문항 검사").click();
  await page.getByRole("alert").waitFor();
  await page.getByLabel("원본 비교와 품질 검사 포함").check();
  await button("다시 시도").click();
  await page.getByText(/마지막 검사.*원본 비교 포함/).waitFor();
  await page.getByRole("table").waitFor();
  assert.equal(await page.locator("tbody tr").count(), 2);
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), String(width));
  }
  await page.getByLabel("검사 상태").selectOption("FAIL");
  assert.equal(await page.locator("tbody tr").count(), 1);
  await page.getByLabel("계약 필터").selectOption("schema");
  await page.getByText("조건에 맞는 항목이 없습니다.").waitFor();
  await page.getByLabel("계약 필터").selectOption("");
  await button("p1").click();
  assert.equal(await page.title(), "p1.dsl.py");
  console.log("Contract audit interaction and responsive checks passed.");
} finally {
  await browser?.close();
  await server.close();
}
