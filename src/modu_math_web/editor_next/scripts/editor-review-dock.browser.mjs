import assert from "node:assert/strict";
import { chromium } from "playwright";
import { existsSync } from "node:fs";

const base = process.env.MODU_EDITOR_TEST_URL ?? "http://127.0.0.1:5174/static/editor_next/konva_assets/";
const chrome = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
const browser = await chromium.launch(existsSync(chrome) ? { executablePath: chrome } : {});
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(10000);
  const button = (name) => page.getByRole("button", { name, exact: true });
  const dock = page.locator(".konva-side-panel");
  const separator = page.getByRole("separator", { name: "오른쪽 패널 너비 조절" });
  const reviewTab = page.getByRole("tab", { name: "검토 기록", exact: true });
  const fixture = "fixture-review.dsl.py";
  let validSession = true;

  await page.route("**/api/editor/**", (route) => {
    const url = route.request().url();
    if (url.endsWith("/problems/")) return route.fulfill({ json: { problems: [{ problem_id: fixture, path: fixture, language: "ko" }] } });
    if (url.endsWith(`/api/editor/problems/${fixture}/`)) return route.fulfill({ json: { problem_id: fixture, layout: null, renderer: null, semantic: null, solvable: null } });
    if (url.includes("/reviews/")) {
      if (!validSession || route.request().headers().authorization !== "Token review-fixture") {
        return route.fulfill({ status: 401, json: { detail: "Authentication required" } });
      }
      if (url.endsWith("/summary/")) return route.fulfill({ json: { admin: true, items: {} } });
      return route.fulfill({ json: { published: null, ready: false, records: [{
        id: 1, display_name: "검토자", verdict: "improve", version: "test-version", tested_build_id: "fixture-build",
        note: "도형과 입력란 사이의 간격을 조절해 주세요.", editor_notes: [], original_review_id: null, submitted_at: null,
      }] } });
    }
    return route.fulfill({ json: {} });
  });
  await page.route("**/api/v1/auth/login/", (route) => route.fulfill({ json: { token: "review-fixture", user: { role: "admin" } } }));
  await page.route("**/api/v1/auth/editor-session/", (route) => route.fulfill({ json: { ok: true } }));
  await page.goto(base, { waitUntil: "domcontentloaded" });
  await separator.waitFor();

  const initialWidth = (await dock.boundingBox()).width;
  const grip = await separator.boundingBox();
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(grip.x - 110, grip.y + grip.height / 2, { steps: 6 });
  await page.mouse.up();
  const wider = (await dock.boundingBox()).width;
  assert.ok(wider > initialWidth + 90, "Dragging left widens the inspector");
  await page.reload({ waitUntil: "domcontentloaded" });
  await separator.waitFor();
  assert.equal((await dock.boundingBox()).width, wider, "Width survives navigation");
  await separator.dblclick();
  assert.equal((await dock.boundingBox()).width, initialWidth, "Double-click restores the default width");
  await separator.focus();
  for (let step = 0; step < 9; step++) await page.keyboard.press("ArrowRight");
  await page.setViewportSize({ width: 768, height: 840 });
  const [narrow, label] = await Promise.all([dock.boundingBox(), reviewTab.locator("span").boundingBox()]);
  assert.ok(narrow.width < initialWidth, "Arrow keys narrow the inspector");
  assert.ok(label.x >= narrow.x && label.x + label.width <= narrow.x + narrow.width, "The tab text fits at narrow widths");

  await reviewTab.click();
  await page.getByRole("heading", { name: "검토 기록 로그인" }).waitFor();
  await page.getByLabel("아이디", { exact: true }).fill("review-admin");
  await page.getByLabel("비밀번호", { exact: true }).fill("fixture-password");
  await button("로그인").click();
  await button("검토 관리").waitFor();
  await page.getByText("문제 탐색에서 문항을 열어 주세요.").waitFor();
  await page.getByRole("button", { name: /fixture-review/ }).click();
  await page.getByText("도형과 입력란 사이의 간격을 조절해 주세요.").waitFor();
  validSession = false;
  await button("새로고침").click();
  await page.getByRole("heading", { name: "검토 기록 로그인" }).waitFor();
  console.log("PASS: review login, authorized history, expired session, tab text, drag and saved inspector width");
} finally {
  await browser.close();
}
