import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { chromium } from "playwright";

// Use the bundled sample and intercept API requests so no edits reach the problem bank.
const base = process.env.MODU_EDITOR_TEST_URL ?? "http://127.0.0.1:5174/static/editor_next/konva_assets/";
const chrome = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
const browser = await chromium.launch(existsSync(chrome) ? { executablePath: chrome } : {});
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(10000);
  await page.route(url => url.pathname.startsWith("/api/"), route => route.fulfill({ json: { problems: [] } }));
  await page.goto(base);
  const tools = page.locator(".editor-quick-tools");
  await tools.waitFor();
  const select = tools.getByTitle("선택 도구");
  const rectangle = tools.getByTitle("사각형 그리기");
  const checkActive = async button => {
    assert.equal(await button.getAttribute("aria-pressed"), "true");
    await page.waitForFunction(element => getComputedStyle(element).backgroundColor === "rgb(0, 0, 0)",
      await button.elementHandle());
    assert.equal(await button.locator("svg").evaluate(svg => getComputedStyle(svg).stroke), "rgb(255, 255, 255)");
  };
  await checkActive(select);
  await rectangle.click();
  await checkActive(rectangle);
  await select.click();
  await checkActive(select);
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    tools.getByTitle("이미지 추가").click(),
  ]);
  await chooser.setFiles([]);
  await tools.getByTitle("글자 추가").click();
  await page.locator(".konva-property-panel").waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  await tools.waitFor({ state: "hidden" });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
} finally {
  await browser.close();
}
