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
  await page.route("**/api/editor/**", route => route.fulfill({ json: { problems: [] } }));
  await page.goto(base, { waitUntil: "domcontentloaded" });
  const bar = page.getByRole("navigation", { name: "모바일 편집 도구" });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const canvas = page.locator(".konva-canvas-viewport");
  const explorer = page.locator(".problem-list-panel");
  const inspector = page.locator(".konva-side-panel");
  await bar.waitFor();

  for (const [width, height] of [[320, 600], [390, 700], [760, 280], [768, 1024], [1024, 768], [1366, 1024]]) {
    await page.setViewportSize({ width, height });
    await page.waitForFunction(() => {
      const canvas = document.querySelector(".konva-canvas-viewport");
      const stage = canvas?.querySelector(".konvajs-content");
      return canvas && stage && Math.abs(stage.clientWidth - canvas.clientWidth) <= 2;
    });
    const box = await canvas.boundingBox();
    assert.ok(box.width >= width - 24, `Canvas uses the work area at ${width}×${height}`);
    assert.ok(box.height >= (height <= 300 ? 135 : 300), `Canvas has usable height at ${width}×${height}`);
    assert.ok((await bar.boundingBox()).height <= 60, "Compact controls stay on one row");
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    assert.equal(await explorer.isVisible(), false);
    assert.equal(await inspector.isVisible(), false);
    if (width === 390 || width === 760) await page.screenshot({ path: join(output, `canvas-${width}.png`) });
  }

  await page.setViewportSize({ width: 390, height: 700 });
  const stylePanel = page.locator(".editor-style-panel");
  assert.equal(await stylePanel.isVisible(), false);
  await button("스타일").tap();
  await stylePanel.waitFor();
  await button("스타일").tap();
  await stylePanel.waitFor({ state: "hidden" });
  await button("더보기").tap();
  await page.locator("#editor-workspace-actions").waitFor();
  await button("더보기").tap();
  await page.locator("#editor-workspace-actions").waitFor({ state: "hidden" });
  await bar.getByRole("button", { name: "문제 탐색" }).tap();
  await explorer.waitFor();
  await bar.getByRole("button", { name: "속성" }).tap();
  await inspector.waitFor();
  assert.equal(await explorer.isVisible(), false);
  for (const name of ["요소 설정", "정답", "힌트 편집", "JSON", "검토 기록"]) {
    await inspector.getByRole("tab", { name, exact: true }).tap();
  }
  await page.keyboard.press("Escape");
  await inspector.waitFor({ state: "hidden" });

  await button("도구").tap();
  await button("도형 추가").tap();
  assert.equal(await page.locator(".shape-palette-item").count(), 42);
  await button("수학 교구").tap();
  await button("모눈종이").waitFor();
  await button("정답 및 파일").tap();
  await button("JSON 새로고침").waitFor();
  await button("기본 요소").tap();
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
  assert.deepEqual(errors, []);
  console.log(`Compact editor passed: six viewports, drawers, full tool groups, touch drawing, and review. Screenshots: ${output}`);
} finally {
  await browser.close();
}
