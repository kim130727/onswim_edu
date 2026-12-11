import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { chromium } from "playwright";

const base = process.env.MODU_EDITOR_TEST_URL ?? "http://127.0.0.1:5174/static/editor_next/konva_assets/";
const chrome = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
const browser = await chromium.launch(existsSync(chrome) ? { executablePath: chrome } : {});

async function open({ width, admin }) {
  const page = await browser.newPage({ viewport: { width, height: 900 } });
  await page.route(url => url.pathname.startsWith("/api/"), route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/reviews/summary/")) return route.fulfill({ json: { admin, items: {} } });
    if (path.endsWith("/reviews/admin/")) return route.fulfill({ json: { reviewers: [], items: [] } });
    return route.fulfill({ json: { problems: [] } });
  });
  return page;
}

try {
  const desktop = await open({ width: 1440, admin: true });
  await desktop.goto(base);
  await desktop.getByText("문제 스튜디오", { exact: true }).waitFor();
  const workspaces = desktop.getByRole("navigation", { name: "온쉼에듀 Studio 작업공간" });
  assert.equal(await workspaces.count(), 0);
  await desktop.goto(new URL("?studio=1", base).href);
  const edit = workspaces.getByRole("button", { name: "편집", exact: true });
  const review = workspaces.getByRole("button", { name: "검토", exact: true });
  const admin = workspaces.getByRole("button", { name: "관리", exact: true });
  await admin.waitFor();
  assert.equal(await edit.getAttribute("aria-pressed"), "true");

  const textTool = desktop.getByRole("button", { name: "글자", exact: true });
  if (!await textTool.isVisible()) await desktop.getByRole("button", { name: "기본 요소", exact: true }).click();
  await textTool.click();
  const jsonTab = desktop.getByRole("tab", { name: "JSON", exact: true });
  await jsonTab.click();
  await desktop.getByRole("button", { name: "JSON 편집", exact: true }).click();
  const textarea = desktop.locator(".konva-json-panel textarea");
  const before = await textarea.inputValue();

  await review.click();
  assert.equal(await review.getAttribute("aria-pressed"), "true");
  await desktop.getByRole("tab", { name: "검토 기록" }).waitFor();
  await admin.click();
  await desktop.getByRole("heading", { name: "검토 관리", exact: true }).waitFor();
  await edit.click();
  await jsonTab.click();
  const editJson = desktop.getByRole("button", { name: "JSON 편집", exact: true });
  if (await editJson.isVisible()) await editJson.click();
  assert.equal(await textarea.inputValue(), before, "Workspace switching preserves the unsaved canvas");
  await desktop.close();

  const mobile = await open({ width: 390, admin: false });
  await mobile.goto(new URL("?studio=1", base).href);
  await mobile.getByRole("button", { name: "더보기", exact: true }).click();
  const mobileWorkspaces = mobile.getByRole("navigation", { name: "온쉼에듀 Studio 작업공간" });
  const mobileReview = mobileWorkspaces.getByRole("button", { name: "검토", exact: true });
  const bounds = await mobileReview.boundingBox();
  assert.ok(bounds.width >= 48 && bounds.height >= 48 && bounds.x + bounds.width <= 390);
  assert.equal(await mobileWorkspaces.getByRole("button", { name: "관리", exact: true }).count(), 0);
  await mobileReview.focus();
  await mobileReview.press("Enter");
  await mobile.getByRole("button", { name: "더보기", exact: true }).click();
  assert.equal(await mobileReview.getAttribute("aria-pressed"), "true");
  console.log("Studio workspaces preserve the editor at desktop and mobile widths.");
} finally {
  await browser.close();
}
