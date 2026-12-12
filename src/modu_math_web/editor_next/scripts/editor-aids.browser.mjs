import assert from "node:assert/strict";
import { existsSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { chromium } from "playwright";

const base = process.env.MODU_EDITOR_TEST_URL ?? "http://localhost:5174/static/editor_next/konva_assets/";
const chrome = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
const browser = await chromium.launch(existsSync(chrome) ? { executablePath: chrome } : {});
const output = resolve("../../../.tmp/editor-workspace");
mkdirSync(output, { recursive: true });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 920 } });
  page.setDefaultTimeout(7000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route(url => url.pathname.startsWith("/api/"), route => route.fulfill({ json: { problems: [] } }));
  await page.goto(base, { waitUntil: "domcontentloaded" });
  const button = name => page.getByRole("button", { name, exact: true });
  const field = name => page.getByLabel(name, { exact: true });
  const tab = name => page.getByRole("tab", { name, exact: true });
  const dialog = page.getByRole("dialog");
  const cases = [
    ["소수 시각화", "소수 (0~1)", "0.37", "1.1"],
    ["자", "선분 길이 (cm)", "5.3", "11"],
    ["시계", "분 (0~59)", "45", "60"],
    ["막대그래프", "값 1", "7", "-1"],
  ];
  for (const [name, label, value, invalid] of cases) {
    await tab("추가").click();
    await field("도형 및 교구 검색").fill(name);
    await button(name).click();
    await dialog.waitFor();
    if (name === "소수 시각화") await dialog.getByRole("combobox").selectOption("2");
    if (name === "막대그래프") {
      await field("항목 1").fill("A&B");
      await field("막대 위에 값 표시").check();
    }
    await field(label).fill(invalid);
    assert.ok(await button("캔버스에 추가").isDisabled());
    await field(label).fill(value);
    await dialog.locator("img").evaluate(img => img.decode());
    for (const width of [320, 390, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 800 });
      assert.ok(await page.locator(".aid-workspace").evaluate(el => el.scrollWidth <= el.clientWidth + 1), name + width);
    }
    await dialog.screenshot({ path: resolve(output, name + ".png") });
    await button("캔버스에 추가").click();
    await button(name + " 수정").click();
    assert.equal(await field(label).inputValue(), value);
    await field(label).fill("1");
    await button("수정 적용").click();
    await button(name + " 수정").click();
    assert.equal(await field(label).inputValue(), "1");
    await field(label).fill(value);
    await button("수정 적용").click();
  }
  await tab("JSON").click();
  if (await button("JSON 편집").isVisible()) await button("JSON 편집").click();
  const shapes = JSON.parse(await page.locator(".konva-json-panel textarea").inputValue()).shapes;
  const images = shapes.filter(s => s.type === "image").map(s => Buffer.from(s.src.split(",")[1], "base64").toString());
  assert.equal(images.length, 4);

  assert.equal(images[0].match(/<rect /g).length, 100);
  assert.equal(images[0].match(/fill="#2C7A63"/g).length, 37);
  assert.match(images[1], /x2="274.4"/);
  assert.match(images[2], /rotate\(112.5 130 130\)/);
  assert.match(images[3], /A&amp;B/);
  assert.deepEqual(errors, []);
  console.log("PASS: four visual aids, validation, resizing, editing and serialization");
} finally {
  await browser.close();
}
