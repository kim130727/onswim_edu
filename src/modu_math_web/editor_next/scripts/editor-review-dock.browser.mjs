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
      if (url.endsWith("/admin/")) return route.fulfill({ json: { reviewers: [], items: [] } });
      return route.fulfill({ json: { published: { build_id: "fixture-build", version: "test-version" }, ready: true, records: [{
        id: 1, display_name: "검토자", verdict: "improve", version: "test-version", tested_build_id: "fixture-build",
        note: "도형과 입력란 사이의 간격을 조절해 주세요.", editor_notes: [], original_review_id: null, submitted_at: "2026-12-08T09:00:00Z",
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
  await page.setViewportSize({ width: 1200, height: 840 });
  const [narrow, label] = await Promise.all([dock.boundingBox(), reviewTab.locator("span").boundingBox()]);
  assert.ok(narrow.width < initialWidth, "Arrow keys narrow the inspector");
  assert.ok(label.x >= narrow.x && label.x + label.width <= narrow.x + narrow.width, "The tab text fits at narrow widths");

  await reviewTab.click();
  await page.getByText("문제 탐색에서 문항을 열어 주세요.").waitFor();
  await page.getByRole("button", { name: /fixture-review/ }).click();
  await page.getByRole("heading", { name: "검토 기록 로그인" }).waitFor();
  await page.getByLabel("아이디 또는 이메일", { exact: true }).fill("review-admin");
  await page.getByLabel("비밀번호", { exact: true }).fill("fixture-password");
  await button("로그인").click();
  await page.getByRole("button", { name: /검토 관리/ }).waitFor();
  await page.getByText("도형과 입력란 사이의 간격을 조절해 주세요.").waitFor();
  const radio = page.getByRole("radio", { name: "불량", exact: true });
  await radio.focus();
  await page.keyboard.press("Space");
  await page.keyboard.press("ArrowRight");
  assert.ok(await page.getByRole("radio", { name: "개선 필요", exact: true }).isChecked());
  const note = page.getByRole("textbox", { name: /검토 메모/ });
  assert.equal(await note.getAttribute("required"), "");
  await note.fill("검토 의견");
  assert.ok(await page.getByRole("button", { name: /저장하고 화면 반영|검토 저장/ }).first().isEnabled());
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const width of [375, 768, 1440]) {
    await page.setViewportSize({ width, height: 840 });
    if (width < 1100 && !await dock.isVisible()) await button("도구").click();
    for (const theme of ["light", "dark"]) {
      await page.locator(".konva-editor").evaluate((root, value) => { root.dataset.theme = value; }, theme);
      const { formBottom, textareaBottom, headingTop, recordTop, scrollWidth, clientWidth, duration, frameMatches } =
        await page.locator(".editor-review-panel").evaluate((panel) => {
          const frame = panel.querySelector(".review-verdict-picker-frame");
          const outline = frame.getBoundingClientRect();
          const selected = panel.querySelector("input:checked").closest("label").getBoundingClientRect();
          return {
            formBottom: panel.querySelector("form").getBoundingClientRect().bottom,
            textareaBottom: panel.querySelector("form textarea").getBoundingClientRect().bottom,
            headingTop: panel.querySelector(".editor-review-history h4").getBoundingClientRect().top,
            recordTop: panel.querySelector(".editor-review-record").getBoundingClientRect().top,
            scrollWidth: panel.scrollWidth,
            clientWidth: panel.clientWidth,
            duration: getComputedStyle(frame).transitionDuration,
            frameMatches: Math.abs(outline.left - selected.left) < 1 && Math.abs(outline.width - selected.width) < 1,
          };
        });
      assert.ok(clientWidth > 0 && scrollWidth <= clientWidth + 1,
        `Review panel fits at ${width}px in ${theme} mode (content ${scrollWidth}px, panel ${clientWidth}px)`);
      assert.ok(textareaBottom <= formBottom && formBottom < headingTop && headingTop < recordTop, "Form and history do not overlap");
      assert.equal(duration, "0s", "The selection frame respects reduced motion");
      assert.ok(frameMatches, "The selection frame surrounds the active card");
    }
  }
  const explorer = page.locator(".problem-list-panel");
  const explorerGrip = page.getByRole("separator", { name: "문제 탐색 패널 너비 조절" });
  const explorerToggle = button("문제 탐색");
  const workspace = page.getByRole("region", { name: "검토 관리" });
  for (const wasOpen of [true, false]) {
    if (!wasOpen) await explorerToggle.click();
    await button("검토 관리").click();
    await workspace.waitFor();
    assert.equal(await explorer.isVisible(), false);
    assert.equal(await explorerGrip.isVisible(), false);
    assert.equal(await explorerToggle.isVisible(), false);
    const body = await page.locator(".konva-editor-body").boundingBox();
    const admin = await workspace.boundingBox();
    assert.ok(Math.abs(admin.x - body.x) < 1 && Math.abs(admin.width - body.width) < 1,
      "Review management uses the full editor body");
    await button("편집으로 돌아가기").click();
    await explorerToggle.waitFor();
    assert.equal(await explorer.isVisible(), wasOpen);
    assert.equal(await explorerGrip.isVisible(), wasOpen);
  }
  validSession = false;
  await button("새로고침").click();
  await page.getByRole("heading", { name: "검토 기록 로그인" }).waitFor();
  console.log("PASS: review login, authorized history, expired session, tab text, drag and saved inspector width");
} finally {
  await browser.close();
}
