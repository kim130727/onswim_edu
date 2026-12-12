import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { chromium } from "playwright";

const url = process.env.MODU_EDITOR_TEST_URL ?? "http://localhost:5174/static/editor_next/konva_assets/";
const chrome = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
const browser = await chromium.launch(existsSync(chrome) ? { executablePath: chrome } : {});
try {
  const page = await browser.newPage({ viewport: { width: 1540, height: 1040 } });
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.setDefaultTimeout(5000);
  await page.route(url => url.pathname.startsWith("/api/"), route => route.fulfill({ json: { problems: [] } }));
  const button = name => page.getByRole("button", { name, exact: true });
  const tab = name => page.getByRole("tab", { name, exact: true });
  const stage = page.locator(".konva-canvas-surface");
  const center = async () => {
    const box = await stage.boundingBox();
    return [box.x + box.width / 2, box.y + box.height / 2];
  };
  const open = async name => {
    await page.goto(url, { waitUntil: "domcontentloaded" });
    await page.getByLabel("내용에 맞춰 보기").uncheck();
    await button("1:1").click();
    await page.getByRole("searchbox", { name: "도형 및 교구 검색" }).fill(name);
    await button(name).click();
  };
  const drag = async (x, y, endX, endY) => {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(endX, endY, { steps: 12 });
    await page.mouse.up();
  };
  const last = async () => {
    await tab("JSON").click();
    if (await button("JSON 편집").isVisible()) await button("JSON 편집").click();
    return JSON.parse(await page.locator(".konva-json-panel textarea").inputValue()).shapes.at(-1);
  };
  for (const [name, sx, sy, ex, ey, label, value, initial] of [
    ["시계", 0, 73, -73, 0, "분 (0~59)", "45", "30"],
    ["자", 48, -35, 124.8, -35, "선분 길이 (cm)", "7.6", "6"],
    ["소수 시각화", 68, 0, -34, 0, "소수 (0~1)", "0.4", "0.7"],
    ["막대그래프", 26, -90, 26, 10, "값 2", "3", "6"],
  ]) {
    await open(name);
    await button("캔버스에 추가").click();
    await button(name + " 수정").waitFor();
    const [x, y] = await center();
    await drag(x + sx, y + sy, x + ex, y + ey);
    await button(name + " 수정").click();
    assert.equal(await page.getByLabel(label, { exact: true }).inputValue(), value, name);
    await button("취소").click();
    await page.getByTitle(/되돌리기 \(Ctrl/).click();
    const shape = await last();
    const svg = Buffer.from(shape.src.split(",")[1], "base64").toString();
    const spec = JSON.parse(decodeURIComponent(svg.match(/data-onswim-aid="([^"]+)"/)[1]));
    assert.equal(String(spec.minute ?? spec.segment ?? spec.value ?? spec.entries[1].value), initial);
    console.log("Drag and undo", name);
  }
  await open("원");
  const [x, y] = await center();
  await page.keyboard.down("Alt");
  await page.mouse.click(x, y);
  await page.mouse.move(x + 80, y);
  await page.mouse.click(x + 80, y);
  await page.keyboard.up("Alt");
  await drag(x + 80, y, x + 120, y);
  const circle = await last();
  assert.equal(circle.type, "circle");
  assert.ok(Math.abs(circle.radius - 120) <= 1, JSON.stringify(circle));
  await page.getByTitle(/되돌리기 \(Ctrl/).click();
  assert.ok(Math.abs((await last()).radius - 80) <= 1);
  for (const tool of ["선분", "삼각형"]) {
    await open(tool);
    const [mx, my] = await center();
    await page.keyboard.down("Alt");
    await drag(mx - 80, my - 60, mx + 80, my + 60);
    await page.getByText("선택한 요소 1개", { exact: true }).waitFor();
    const [cx, cy] = await center();
    assert.ok(Math.abs(cx - mx) < 2 && Math.abs(cy - my) < 2, "The stage stays in place after selection");
    if (tool === "선분") await drag(cx + 80, cy + 60, cx + 120, cy);
    else await drag(cx, cy - 60, cx - 42, cy - 40);
    await page.keyboard.up("Alt");
    const changed = await last();
    if (tool === "선분") assert.equal(changed.end?.x ?? changed.points[2], 200);
    else assert.match(changed.d, /M\s*38[ ,]+0/);
    await page.getByTitle(/되돌리기 \(Ctrl/).click();
    const original = await last();
    if (tool === "선분") assert.equal(original.end?.x ?? original.points[2], 160);
    else assert.match(original.d, /M\s*80[ ,]+0/);
    console.log("Drag and undo", tool);
  }
  await open("삼각형");
  const [tx, ty] = await center();
  await page.keyboard.down("Alt");
  for (const [dx, dy] of [[-100, 40], [100, 40], [35, -50]]) await page.mouse.click(tx + dx, ty + dy);
  await page.keyboard.up("Alt");
  assert.equal((await last()).d, "M 0 90 L 200 90 L 135 0 Z");
  await open("점");
  const [px, py] = await center();
  await page.mouse.click(px, py);
  assert.equal((await last()).radius, 5);
  assert.deepEqual(errors, []);
  console.log("Two-point construction, radius and undo passed");
} finally { await browser.close(); }
