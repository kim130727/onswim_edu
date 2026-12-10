import { expect, test } from "@playwright/test";

test("expands a grade card and opens the unit dropped on the learning route", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto("/iframe.html?id=problem-library--library&viewMode=story");
  const grade = page.getByRole("button", { name: /^3학년/ });
  await expect(grade).toBeVisible();
  await expect(page.getByRole("button", { name: /^전체 학년/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /^4학년/ })).toBeVisible();
  await grade.click();
  const dialog = page.getByRole("dialog", { name: "3학년" });
  await expect(dialog).toBeVisible();
  expect(await dialog.evaluate((element) => element.getAnimations().some(
    (animation) => animation.effect?.getTiming().duration === 520
  ))).toBe(true);
  await expect(dialog.getByText("전체 분류", { exact: true })).toHaveCount(0);
  await expect.poll(() => dialog.evaluate((element) => getComputedStyle(element).transform)).toBe("none");
  const handle = await dialog.getByRole("button", { name: "단원 선택 표시" }).boundingBox();
  const unit = dialog.getByRole("button", { name: /02단원 · 평면도형/ });
  const target = await unit.boundingBox();
  expect(handle).not.toBeNull();
  expect(target).not.toBeNull();
  await page.mouse.move(handle!.x + handle!.width / 2, handle!.y + handle!.height / 2);
  await page.mouse.down();
  await page.mouse.move(target!.x + target!.width / 2, target!.y + target!.height / 2, { steps: 10 });
  await expect(unit).toHaveAttribute("data-drop-target", "true");
  await page.mouse.up();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("heading", { name: /02단원 · 평면도형/ })).toBeFocused();
  await page.getByRole("button", { name: "이 유형 풀기" }).click();
  await expect(page.locator(".modu-student-problem-view")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test("continues through problems of the selected type and returns to the same unit", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/iframe.html?id=problem-library--dark-library&viewMode=story");
  await page.getByRole("button", { name: /^3학년/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: /^3학년 1학기 · 01단원 · 덧셈과 뺄셈/ }).click();
  const flow = page.getByRole("region", { name: "유형별 학습" });
  await expect(flow.getByRole("button", { name: /^측정과 단위/ })).toBeVisible();
  const vertical = flow.getByRole("button", { name: /^세로셈/ });
  const total = Number(/([0-9]+)문제/.exec(await vertical.innerText())?.[1]);
  expect(total).toBeGreaterThan(1);
  await vertical.press("Enter");
  await expect(vertical).toHaveAttribute("aria-pressed", "true");
  await flow.getByRole("button", { name: "이 유형 풀기" }).press("Enter");
  await expect(page.getByRole("heading", { name: "세로셈", exact: true })).toBeVisible();
  for (let position = 1; position <= total; position += 1) {
    await expect(page.getByRole("heading", { name: "세로셈", exact: true })).toBeVisible();
    await expect(page.locator(".u201-current")).toContainText(`${position} / ${total}번 문제`);
    await expect(page.locator(".modu-student-problem-view")).toBeVisible();
    if (position < total) await page.getByRole("button", { name: "다음 문제" }).click();
  }
  await page.getByRole("button", { name: "다음 유형" }).click();
  await expect(page.getByRole("heading", { name: "계산", exact: true })).toBeVisible();
  await page.getByRole("button", { name: /유형별 학습으로/ }).click();
  await expect(page.getByRole("heading", { name: /01단원 · 덧셈과 뺄셈/ })).toBeVisible();
  await expect(flow).toBeVisible();
});

test("opens all grades by keyboard in dark mode and restores focus on Escape", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto("/iframe.html?id=problem-library--dark-library&viewMode=story");
  const all = page.getByRole("button", { name: /^전체 학년/ });
  await all.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "전체 학년" });
  await expect(dialog.getByRole("button", { name: /^3학년 1학기 · 01단원/ })).toBeVisible();
  await expect(dialog.getByRole("button", { name: /^4학년/ }).first()).toBeAttached();
  expect(await dialog.evaluate((element) => element.getAnimations().length)).toBe(0);
  await expect(dialog.getByRole("button", { name: "단원 경로 닫기" })).toBeFocused();
  const darkSurface = await dialog.evaluate((element) => getComputedStyle(element).backgroundColor);
  await dialog.evaluate((element) => element.closest("[data-theme]")?.setAttribute("data-theme", "light"));
  expect(await dialog.evaluate((element) => getComputedStyle(element).backgroundColor)).not.toBe(darkSurface);
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(dialog.locator("[data-unit-stop]").first()).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(dialog.locator("[data-unit-stop]").nth(1)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(all).toBeFocused();
});

test("drops a route marker with a touch gesture", async ({ browser, baseURL }) => {
  const page = await browser.newPage({ baseURL, viewport: { width: 375, height: 800 }, hasTouch: true, isMobile: true });
  try {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/iframe.html?id=problem-library--library&viewMode=story");
    await page.getByRole("button", { name: /^4학년/ }).tap();
    const dialog = page.getByRole("dialog", { name: "4학년" });
    const handle = dialog.getByRole("button", { name: "단원 선택 표시" });
    const unit = dialog.locator("[data-unit-stop]").nth(1);
    await expect(unit).toBeVisible();
    const label = await unit.locator("strong").innerText();
    const [start, finish] = await Promise.all([handle.boundingBox(), unit.boundingBox()]);
    expect(start).not.toBeNull();
    expect(finish).not.toBeNull();
    const touch = await page.context().newCDPSession(page);
    const x = start!.x + start!.width / 2;
    const y = start!.y + start!.height / 2;
    const endX = finish!.x + finish!.width / 2;
    const endY = finish!.y + finish!.height / 2;
    await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    for (let step = 1; step <= 8; step += 1) {
      await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{
        x: x + (endX - x) * step / 8,
        y: y + (endY - y) * step / 8,
      }] });
    }
    await expect(unit).toHaveAttribute("data-drop-target", "true");
    await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await expect(page.getByRole("heading", { name: label })).toBeVisible();
  } finally {
    await page.close();
  }
});
