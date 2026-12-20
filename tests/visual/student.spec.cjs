const { createRequire } = require("node:module");
const path = require("node:path");
const mobile = createRequire(path.resolve(__dirname, "../../apps/mobile/package.json"));
const { test, expect } = mobile("@playwright/test");

for (const [story, width, prompt] of [
  ["multiplication-choice", 390, "실제로 나타내는 수"],
  ["fraction-bars", 768, "어느 분수가"],
  ["geometry-canvas-select", 390, "직선"],
]) {
  test(`${story} at ${width}px`, async ({ page, baseURL }) => {
    await page.route("**/*", route =>
      new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort()
    );
    await page.setViewportSize({ width, height: 844 });
    await page.goto(`/iframe.html?id=student-problem--${story}&viewMode=story`);
    await expect(page.locator(".modu-student-prompt")).toContainText(prompt);
    await page.evaluate(() => document.fonts.ready);
    await expect(page).toHaveScreenshot(`${story}-${width}.png`, {
      animations: "disabled",
      fullPage: true,
      maxDiffPixels: 0,
    });
  });
}
