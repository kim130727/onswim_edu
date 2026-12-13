import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { chromium } from "playwright";

const base = process.env.MODU_EDITOR_TEST_URL ?? "http://127.0.0.1:5174/static/editor_next/konva_assets/";
const chrome = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
const browser = await chromium.launch(existsSync(chrome) ? { executablePath: chrome } : {});

try {
  const page = await browser.newPage({ viewport: { width: 1900, height: 900 } });
  page.setDefaultTimeout(10000);
  const fixture = "ko/example-review.dsl.py";
  const requests = [];
  await page.addInitScript(() => localStorage.setItem("modu_math_teacher_token_v1", "review-fixture"));
  await page.route((url) => url.pathname.startsWith("/api/"), async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/editor/problems/") return route.fulfill({ json: { problems: [{ problem_id: fixture, path: "ko", language: "ko" }] } });
    if (path === `/api/editor/problems/${fixture}/`) return route.fulfill({ json: { problem_id: fixture } });
    if (path.endsWith("/student-preview/")) return route.fulfill({ json: { id: 1, problem_id: fixture, language: "ko", prompt: "검토 테스트 문항" } });
    if (path === "/api/editor/reviews/summary/") return route.fulfill({ json: { admin: true, items: {} } });
    if (path === `/api/editor/reviews/problems/${fixture}/` && route.request().method() === "POST") {
      assert.equal(route.request().postDataJSON().verdict, "pass");
      return route.fulfill(await new Promise((resolve) => requests.push(resolve)));
    }
    if (path === `/api/editor/reviews/problems/${fixture}/`) return route.fulfill({ json: { ready: true, records: [] } });
    return route.fulfill({ json: {} });
  });
  await page.goto(base);
  await page.getByRole("button", { name: /example-review/ }).click();
  await page.getByRole("tab", { name: "검토 기록", exact: true }).click();
  const picker = page.locator(".review-verdict-picker");
  await picker.waitFor();
  await page.evaluate(() => document.fonts.ready);
  for (const [width, direction] of [[220, "column"], [280, "row"], [340, "row"]]) {
    const options = await picker.evaluate((element, width) => {
      element.style.width = `${width}px`;
      return [...element.querySelectorAll(".review-verdict-picker-opt")].map((option) => {
        const dot = option.querySelector(".review-verdict-picker-dot");
        const label = option.lastElementChild;
        const text = label.getBoundingClientRect();
        const box = option.getBoundingClientRect();
        return {
          direction: getComputedStyle(option).flexDirection,
          color: getComputedStyle(dot).boxShadow,
          fits: text.left >= box.left && text.right <= box.right,
          height: box.height,
        };
      });
    }, width);
    assert.ok(options.every((option) => option.direction === direction), `Options align at ${width}px`);
    assert.equal(new Set(options.map(({ color }) => color)).size, 3, "Verdicts have distinct colors");
    assert.ok(options.every(({ fits, height }) => fits && height >= 48), `No clipping at ${width}px`);
  }
  await picker.evaluate((element) => element.style.removeProperty("width"));
  await page.getByRole("button", { name: "앱처럼 풀어보기", exact: true }).click();
  const preview = page.locator(".react-student-preview");
  const verdict = preview.getByRole("radio", { name: "합격", exact: true });
  const save = preview.getByRole("button", { name: "저장하고 화면 반영", exact: true });
  const greenLamp = page.locator(".review-lamp.is-green.is-on");
  await verdict.check();
  const submit = () => Promise.all([
    page.waitForRequest((request) => request.method() === "POST" && request.url().includes("/api/editor/reviews/problems/")),
    save.click(),
  ]);
  await submit();
  assert.equal(await greenLamp.count(), 0, "Pending verdict does not light the signal");
  requests.shift()({ status: 409, json: { detail: "검토자 계정을 연결해 주세요." } });
  await preview.getByText("검토자 계정을 연결해 주세요.").waitFor();
  assert.equal(await greenLamp.count(), 0, "Rejected verdict does not light the signal");
  assert.equal(await verdict.isChecked(), true, "Rejected verdict remains available for retry");
  await submit();
  requests.shift()({ status: 201, json: { ok: true, summary: { pass: 1, fail: 0, improve: 0, pending: 0 } } });
  await greenLamp.first().waitFor();
  console.log("PASS: Review signal changes only after a successful save");
} finally {
  await browser.close();
}
