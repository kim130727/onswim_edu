import assert from "node:assert/strict";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright";

const base = process.env.MODU_EDITOR_TEST_URL ?? "http://127.0.0.1:5174/static/editor_next/konva_assets/";
const chrome = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
const browser = await chromium.launch(existsSync(chrome) ? { executablePath: chrome } : {});
const output = mkdtempSync(join(tmpdir(), "onswim-editor-compact-"));

try {
  const page = await browser.newPage({ viewport: { width: 390, height: 700 }, hasTouch: true, isMobile: true });
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on("pageerror", error => {
    errors.push(error.message);
    console.error(error);
  });
  const problems = Array.from({ length: 24 }, (_, i) => ({
    problem_id: `ko/수학/도형/편집_문항_${String(i + 1).padStart(2, "0")}.dsl.py`,
    root: "problems",
    path: "problems/ko/수학/도형",
    language: "ko",
    equivalent_problem_ids: {},
  }));
  await page.route("**/api/editor/**", route => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/editor/problems/") return route.fulfill({ json: { problems } });
    if (path === "/api/editor/reviews/summary/") return route.fulfill({ json: {
      items: {
        ...Object.fromEntries(problems.slice(0, -1).map(({ problem_id }) => [
          problem_id, { fail: 0, improve: 0, pass: 0, pending: 0 },
        ])),
        [problems[0].problem_id]: { fail: 0, improve: 1, pass: 0, pending: 0 },
        [problems[1].problem_id]: { fail: 0, improve: 0, pass: 1, pending: 0 },
        [problems[2].problem_id]: { fail: 1, improve: 1, pass: 1, pending: 0 },
      },
      admin: false,
    } });
    if (path.startsWith("/api/editor/reviews/problems/")) return route.fulfill({
      json: { published: null, ready: false, records: [] },
    });
    if (path.startsWith("/api/editor/problems/")) return route.fulfill({ json: {
      problem_id: decodeURIComponent(path.slice("/api/editor/problems/".length, -1)),
      layout: null,
      renderer: null,
    } });
    return route.fulfill({ json: {} });
  });
  await page.goto(base, { waitUntil: "domcontentloaded" });
  const bar = page.getByRole("navigation", { name: "모바일 편집 도구" });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const canvas = page.locator(".konva-canvas-viewport");
  const explorer = page.locator(".problem-list-panel");
  const inspector = page.locator(".konva-side-panel");
  const header = page.locator(".editor-workspace-header");
  await bar.waitFor();

  for (const [width, height] of [[320, 600], [390, 700], [760, 280], [844, 390], [768, 1024], [1024, 768], [1366, 1024]]) {
    await page.setViewportSize({ width, height });
    await page.waitForFunction(() => {
      const canvas = document.querySelector(".konva-canvas-viewport");
      const stage = canvas?.querySelector(".konvajs-content");
      return canvas && stage && Math.abs(stage.clientWidth - canvas.clientWidth) <= 2;
    });
    const box = await canvas.boundingBox();
    if (width >= 768 && height > 500) {
      assert.equal(await bar.isVisible(), false);
      const left = await explorer.boundingBox();
      const right = await inspector.boundingBox();
      assert.ok(left && right && left.x + left.width <= box.x && box.x + box.width <= right.x);
      assert.ok(box.width >= 310 && box.height > 300);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.screenshot({ path: join(output, `tablet-${width}.png`) });
      for (const row of [".editor-header-context", ".editor-header-commands"]) {
        const bounds = await header.locator(`${row} :is(button, summary):visible`).evaluateAll(controls =>
          controls.map(control => ({ y: Math.round(control.getBoundingClientRect().y), height: control.offsetHeight })),
        );
        assert.ok(bounds.length > 1 && bounds.every(control => control.height === 48), `Consistent button height at ${width}px`);
        assert.equal(new Set(bounds.map(control => control.y)).size, 1, `${row} stays aligned at ${width}px`);
      }
      assert.ok((await page.locator(".editor-insert-row").boundingBox()).height <= 62,
        `Editing tools stay on one row at ${width}px`);
      continue;
    }
    assert.ok(box.width >= width - 24, `Canvas uses the work area at ${width}×${height}`);
    assert.ok(box.height >= (height <= 500 ? height - 155 : 300), `Canvas has usable height at ${width}×${height}`);
    assert.ok((await bar.boundingBox()).height <= 60, "Compact controls stay on one row");
    const buttons = await bar.getByRole("button").evaluateAll(controls => controls.map(control => ({
      width: control.offsetWidth, height: control.offsetHeight, right: control.getBoundingClientRect().right,
    })));
    assert.ok(buttons.every(control => control.height === 48 && control.width >= 48 && control.right <= width));
    assert.ok(Math.max(...buttons.map(control => control.width)) - Math.min(...buttons.map(control => control.width)) <= 1);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    assert.equal(await explorer.isVisible(), false);
    assert.equal(await inspector.isVisible(), false);
    if (width === 390 || width === 760) await page.screenshot({ path: join(output, `canvas-${width}.png`) });
  }

  await page.setViewportSize({ width: 768, height: 1024 });
  await button("문제 탐색").tap();
  await explorer.waitFor({ state: "hidden" });
  await button("캔버스 집중").tap();
  await inspector.waitFor({ state: "hidden" });
  assert.ok((await canvas.boundingBox()).width > 730);
  await button("패널 복원").tap();
  await inspector.waitFor();
  assert.equal(await explorer.isVisible(), false);
  await button("문제 탐색").tap();
  await explorer.waitFor();

  const device = await page.context().newCDPSession(page);
  const zoom = page.locator(".canvas-zoom-controls span");
  const rect = await canvas.boundingBox();
  const cx = rect.x + rect.width / 2;
  const cy = rect.y + rect.height / 2;
  const fingers = (span, dy = 0) => [1, -1].map((sign, id) => ({ x: cx + sign * span, y: cy + dy, id }));
  const gesture = (type, touchPoints) => device.send("Input.dispatchTouchEvent", { type, touchPoints });
  await page.waitForFunction(() => {
    const view = document.querySelector(".konva-canvas-viewport");
    return Math.abs(view.querySelector(".konvajs-content").clientWidth - view.clientWidth) < 2;
  });
  const pageTop = () => canvas.locator("canvas").first().evaluate(el => {
    const column = el.getContext("2d").getImageData(el.width / 2, 0, 1, el.height).data;
    return Math.floor(column.findIndex((value, index) => index % 4 === 3 && value > 100) / 4)
      * el.clientHeight / el.height;
  });
  const before = parseInt(await zoom.innerText());
  const top = await pageTop();
  await gesture("touchStart", fingers(45));
  await gesture("touchMove", fingers(45, 40));
  await gesture("touchEnd", []);
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.ok(Math.abs(await pageTop() - top - 40) < 3, "Moving two fingers pans the page without resizing");
  assert.equal(parseInt(await zoom.innerText()), before);
  await gesture("touchStart", fingers(45));
  await gesture("touchMove", fingers(70));
  await gesture("touchMove", fingers(90, 25));
  await gesture("touchEnd", []);
  await page.waitForFunction(base => parseInt(document.querySelector(".canvas-zoom-controls span").innerText) > base * 1.8, before);
  assert.equal(await page.locator(".editor-save-indicator.unsaved").count(), 0);
  await button("맞춤").tap();
  await page.waitForFunction(base => parseInt(document.querySelector(".canvas-zoom-controls span").innerText) === base, before);

  await page.setViewportSize({ width: 390, height: 700 });
  const stylePanel = page.locator(".editor-style-panel");
  assert.equal(await stylePanel.isVisible(), false);
  await button("도구").tap();
  await inspector.getByRole("tab", { name: "속성" }).tap();
  await stylePanel.waitFor();
  await button("도구").tap();
  await stylePanel.waitFor({ state: "hidden" });
  await button("더보기").tap();
  await page.locator("#editor-workspace-actions").waitFor();
  await button("더보기").tap();
  await page.locator("#editor-workspace-actions").waitFor({ state: "hidden" });
  await bar.getByRole("button", { name: "문제 탐색" }).tap();
  await explorer.waitFor();
  await bar.getByRole("button", { name: "도구" }).tap();
  await inspector.waitFor();
  assert.equal(await explorer.isVisible(), false);
  for (const name of ["속성", "정답", "힌트 편집", "JSON", "검토 기록"]) {
    await inspector.getByRole("tab", { name, exact: true }).tap();
  }
  await page.keyboard.press("Escape");
  await inspector.waitFor({ state: "hidden" });

  await button("도구").tap();
  await inspector.getByRole("tab", { name: "추가" }).tap();
  await button("도형 더보기").tap();
  assert.equal(await page.locator(".insert-grid [data-preset]").count(), 42);
  await button("기타 도형 접기").tap();
  await button("도형과 작도").tap();
  await button("모눈종이").waitFor();
  await button("편집").tap();
  await button("JSON 새로고침").waitFor();
  await button("도구").tap();
  await button("사각형").tap();
  await page.locator(".editor-insert-row").waitFor({ state: "hidden" });
  await canvas.waitFor();

  const surface = await canvas.boundingBox();
  const touch = await page.context().newCDPSession(page);
  const point = (dx, dy) => [{ x: Math.round(surface.x + dx), y: Math.round(surface.y + dy) }];
  await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: point(70, 100) });
  await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: point(125, 155) });
  await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: point(180, 210) });
  await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });

  await page.locator(".editor-save-indicator.unsaved").waitFor({ state: "attached" });
  await button("더보기").click();
  await page.locator("#editor-workspace-actions").waitFor();
  const settings = header.locator(".editor-header-settings");
  await settings.locator("summary").click();
  await header.getByTestId("editor-theme-toggle").click();
  assert.equal(await page.locator(".konva-editor").getAttribute("data-theme"), "dark");
  await settings.locator("summary").click();
  await header.getByTestId("editor-theme-toggle").click();
  assert.equal(await page.locator(".konva-editor").getAttribute("data-theme"), "light");
  await button("정답 검수").click();
  await page.locator(".presentation-review").waitFor();
  await page.locator(".presentation-review > .answer-review-panel").waitFor();
  await button("검수").click();
  assert.equal(await button("검수").getAttribute("aria-expanded"), "false");
  if (await page.locator(".presentation-canvas-hidden").count() === 0) {
    await page.locator(".presentation-review > .answer-review-panel").waitFor({ state: "hidden" });
    await canvas.waitFor();
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await bar.waitFor({ state: "hidden" });
  await button("문제 편집").click();
  await explorer.waitFor();
  await inspector.waitFor();
  await canvas.waitFor();

  for (const [width, height] of [[320, 600], [390, 700], [760, 280]]) {
    await page.setViewportSize({ width, height });
    await bar.getByRole("button", { name: "문제 탐색" }).click();
    await explorer.locator(".review-filter-chips").waitFor();
    const sections = await explorer.locator(":scope > :is(.panel-title, .problem-language-block, .problem-search-wrap, .review-filter-chips, .problem-scroll)").evaluateAll(
      elements => elements.map(element => {
        const { top, bottom, width } = element.getBoundingClientRect();
        return { top, bottom, width };
      }),
    );
    assert.equal(sections.length, 5);
    assert.ok(sections.every(section => section.width >= Math.min(width, 420) - 12));
    assert.ok(sections.every((section, i) => i === 0 || section.top >= sections[i - 1].bottom - 1));
    const file = explorer.getByText("편집_문항_23", { exact: true });
    await file.scrollIntoViewIfNeeded();
    assert.ok(await file.evaluate(element => {
      const box = element.getBoundingClientRect();
      return box.y >= 0 && box.bottom <= innerHeight;
    }), "The last file can be reached by scrolling");
    await bar.getByRole("button", { name: "문제 탐색" }).click();
  }

  await page.setViewportSize({ width: 390, height: 700 });
  await bar.getByRole("button", { name: "문제 탐색" }).click();
  await explorer.locator(".problem-scroll").evaluate(list => { list.scrollTop = 0; });
  await page.screenshot({ path: join(output, "explorer-390.png") });
  await explorer.getByRole("button", { name: "개선 1", exact: true }).click();
  assert.equal(await explorer.locator(".problem-file-row").count(), 1);
  await explorer.getByRole("button", { name: "불량 1", exact: true }).click();
  await explorer.getByText("편집_문항_03", { exact: true }).waitFor();
  await explorer.getByRole("button", { name: "미진행 20", exact: true }).click();
  assert.equal(await explorer.locator(".problem-file-row").count(), 20);
  await explorer.getByRole("button", { name: "전체 23", exact: true }).click();
  assert.equal(await explorer.locator(".problem-file-row").count(), 23);
  await explorer.getByRole("button", { name: "미배포 1", exact: true }).click();
  await explorer.getByRole("searchbox").fill("편집_문항_24");
  assert.equal(await explorer.locator(".problem-file-row").count(), 1);
  await explorer.getByText("편집_문항_24", { exact: true }).click();
  await explorer.waitFor({ state: "hidden" });
  await page.locator(".editor-document-name strong").getAttribute("title").then(title => {
    assert.equal(title, problems[23].problem_id);
  });
  assert.deepEqual(errors, []);
  const desktop = await browser.newPage({ viewport: { width: 1920, height: 900 } });
  await desktop.route("**/api/editor/**", route => route.fulfill({ json: { problems: [], items: {} } }));
  await desktop.goto(base, { waitUntil: "domcontentloaded" });
  const toolbar = desktop.locator(".editor-toolbox");
  await toolbar.waitFor();
  for (const width of [1920, 1440, 1024]) {
    await desktop.setViewportSize({ width, height: 900 });
    const controls = await toolbar.locator(".editor-workspace-header button:visible, .editor-insert-row button.icon-button:visible")
      .evaluateAll(buttons => buttons.map(button => ({
        height: button.offsetHeight,
        radius: parseFloat(getComputedStyle(button).borderRadius),
      })));
    assert.ok(controls.length > 5);
    assert.ok(controls.every(({ height, radius }) => height >= 30 && height <= 36 && radius >= 10),
      `Desktop button geometry at ${width}px: ${JSON.stringify(controls)}`);
    assert.ok(await desktop.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await toolbar.screenshot({ path: join(output, `toolbar-${width}.png`) });
  }
  console.log(`Compact editor passed: ten viewports, desktop toolbar, drawers, touch drawing, and review. Screenshots: ${output}`);
} finally {
  await browser.close();
}
