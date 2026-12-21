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
    { name: "소수 시각화", label: "소수 (0~1)", value: "0.37", editValue: "1", invalid: "1.1" },
    { name: "자", label: "선분 길이 (cm)", value: "5.3", editValue: "1", invalid: "11" },
    { name: "시계", label: "분 (0~59)", value: "45", editValue: "1", invalid: "60" },
    { name: "막대그래프", label: "값 1", value: "7", editValue: "1", invalid: "-1" },
    { name: "분수 시각화", label: "분자", value: "7", editValue: "2", invalid: "20" },
    { name: "수직선 시각화", label: "점 위치", value: "3.5", editValue: "2", invalid: "9" },
    { name: "띠그래프", label: "비율(%) 1", value: "40", editValue: "45", balanceLabel: "비율(%) 2", balanceValue: "25", restoreBalance: "30", invalid: "50" },
    { name: "원그래프", label: "비율(%) 1", value: "35", editValue: "40", balanceLabel: "비율(%) 2", balanceValue: "20", restoreBalance: "25", invalid: "50" },
  ];
  for (const c of cases) {
    const { name, label, value, editValue, invalid } = c;
    await tab("추가").click();
    await field("도형 및 교구 검색").fill(name);
    await button(name).click();
    await dialog.waitFor();
    if (name === "소수 시각화") await dialog.getByRole("combobox").selectOption("2");
    if (name === "막대그래프") {
      await field("항목 1").fill("A&B");
      await field("막대 위에 값 표시").check();
    }
    if (name === "분수 시각화") await field("분모 (2~12)").fill("4");
    await field(label).fill(invalid);
    assert.ok(await button("캔버스에 추가").isDisabled(), name + " invalid should disable submit");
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
    await field(label).fill(editValue);
    if (c.balanceLabel) await field(c.balanceLabel).fill(c.balanceValue);
    await button("수정 적용").click();
    await button(name + " 수정").click();
    assert.equal(await field(label).inputValue(), editValue);
    await field(label).fill(value);
    if (c.balanceLabel) await field(c.balanceLabel).fill(c.restoreBalance);
    await button("수정 적용").click();
  }
  await tab("JSON").click();
  if (await button("JSON 편집").isVisible()) await button("JSON 편집").click();
  const shapes = JSON.parse(await page.locator(".konva-json-panel textarea").inputValue()).shapes;
  const images = shapes.filter(s => s.type === "image").map(s => Buffer.from(s.src.split(",")[1], "base64").toString());
  assert.equal(images.length, 8);

  assert.equal(images[0].match(/<rect /g).length, 100);
  assert.equal(images[0].match(/fill="#2C7A63"/g).length, 37);
  assert.match(images[1], /x2="274.4"/);
  assert.match(images[2], /rotate\(112.5 130 130\)/);
  assert.match(images[3], /A&amp;B/);
  assert.match(images[4], />7<\/text>/);
  assert.match(images[5], />3\.5<\/text>/);
  assert.match(images[6], /40%/);
  assert.match(images[7], /35%/);
  assert.deepEqual(errors, []);
  console.log("PASS: eight visual aids, validation, resizing, editing and serialization");
} finally {
  await browser.close();
}
