import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { chromium } from "playwright";

const base = process.env.MODU_EDITOR_TEST_URL ?? "http://127.0.0.1:5174/static/editor_next/konva_assets/";
const chrome = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
const browser = await chromium.launch(existsSync(chrome) ? { executablePath: chrome } : {});

try {
  const page = await browser.newPage({ viewport: { width: 1900, height: 900 } });
  page.setDefaultTimeout(10000);
  const fixture = "ko/example-review.dsl.py";
  const requests = [];
  const record = {
    id: 42, display_name: "테스트 검토자", verdict: "improve", version: "test-version",
    submitted_at: "2026-12-13T00:00:00Z", editor_notes: [], screenshots: [],
  };
  await page.route("https://fonts.googleapis.com/**", (route) => route.fulfill({ contentType: "text/css", body: "" }));
  await page.addInitScript(() => localStorage.setItem("modu_math_teacher_token_v1", "review-fixture"));
  await page.route((url) => url.pathname.startsWith("/api/"), async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/editor/problems/") return route.fulfill({ json: { problems: [{ problem_id: fixture, path: "ko", language: "ko" }] } });
    if (path === `/api/editor/problems/${fixture}/`) return route.fulfill({ json: { problem_id: fixture } });
    if (path.endsWith("/student-preview/")) return route.fulfill({ json: { id: 1, problem_id: fixture, language: "ko", prompt: "검토 테스트 문항" } });
    if (path === "/api/editor/reviews/summary/") return route.fulfill({ json: { admin: true, items: {} } });
    if (path === `/api/editor/reviews/problems/${fixture}/` && route.request().method() === "POST") {
      assert.equal(route.request().postDataJSON().verdict, "pass");
      return route.fulfill(await new Promise((resolve) => requests.push(resolve)));
    }
    if (path === `/api/editor/reviews/problems/${fixture}/screenshots/`) {
      const form = await new Response(route.request().postDataBuffer(), {
        headers: { "content-type": route.request().headers()["content-type"] },
      }).formData();
      assert.equal(form.get("review_id"), "42");
      assert.ok(Number(form.get("container_width")) > 0 && Number(form.get("container_width")) < 640);
      assert.ok(Number(form.get("viewport_width")) < 640, "Capture records the simulated phone, not the browser width");
      const image = form.get("image");
      assert.equal(image.type, "image/webp");
      const encoded = Buffer.from(await image.arrayBuffer()).toString("base64");
      const dimensions = await page.evaluate(async (src) => {
        const image = new Image();
        image.src = src;
        await image.decode();
        const canvas = document.createElement("canvas");
        canvas.width = image.width;
        canvas.height = image.height;
        const context = canvas.getContext("2d");
        context.drawImage(image, 0, 0);
        const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
        return { width: image.width, hasInk: pixels.some((value, index) => index % 4 === 0 && value < 100) };
      }, `data:image/webp;base64,${encoded}`);
      assert.ok(dimensions.width > 0 && dimensions.hasInk, "Captured preview contains visible problem text");
      record.screenshots.push({
        id: 99,
        layout_type: "mobile",
        container_width: Number(form.get("container_width")),
        image_url: "/api/editor/reviews/screenshots/99/",
      });
      return route.fulfill({ status: 201, json: { id: 99 } });
    }
    if (path === `/api/editor/reviews/problems/${fixture}/`) {
      return route.fulfill({ json: { ready: true, published: { version: "test-version" }, records: [record] } });
    }
    return route.fulfill({ json: {} });
  });
  await page.goto(base);
  await page.getByRole("button", { name: /example-review/ }).click();
  await page.getByRole("tab", { name: "검토 기록", exact: true }).click();
  const picker = page.locator(".review-verdict-picker");
  await picker.waitFor();
  await page.evaluate(() => document.fonts.ready);
  for (const [width, direction] of [[220, "column"], [280, "row"], [340, "row"]]) {
    const options = await picker.evaluate((element, width) => {
      element.style.width = `${width}px`;
      return [...element.querySelectorAll(".review-verdict-picker-opt")].map((option) => {
        const dot = option.querySelector(".review-verdict-picker-dot");
        const label = option.lastElementChild;
        const text = label.getBoundingClientRect();
        const box = option.getBoundingClientRect();
        return {
          direction: getComputedStyle(option).flexDirection,
          color: getComputedStyle(dot).boxShadow,
          fits: text.left >= box.left && text.right <= box.right,
          height: box.height,
        };
      });
    }, width);
    assert.ok(options.every((option) => option.direction === direction), `Options align at ${width}px`);
    assert.equal(new Set(options.map(({ color }) => color)).size, 3, "Verdicts have distinct colors");
    assert.ok(options.every(({ fits, height }) => fits && height >= 48), `No clipping at ${width}px`);
  }
  await picker.evaluate((element) => element.style.removeProperty("width"));
  await page.getByRole("button", { name: "앱처럼 풀어보기", exact: true }).click();
  const preview = page.locator(".react-student-preview");
  const verdict = preview.getByRole("radio", { name: "합격", exact: true });
  const save = preview.getByRole("button", { name: "저장하고 화면 반영", exact: true });
  const greenLamp = page.locator(".review-lamp.is-green.is-on");
  await verdict.check();
  const submit = () => Promise.all([
    page.waitForRequest((request) => request.method() === "POST" && request.url().includes("/api/editor/reviews/problems/")),
    save.click(),
  ]);
  await submit();
  assert.equal(await greenLamp.count(), 0, "Pending verdict does not light the signal");
  requests.shift()({ status: 409, json: { detail: "검토자 계정을 연결해 주세요." } });
  await preview.getByText("검토자 계정을 연결해 주세요.").waitFor();
  assert.equal(await greenLamp.count(), 0, "Rejected verdict does not light the signal");
  assert.equal(await verdict.isChecked(), true, "Rejected verdict remains available for retry");
  await submit();
  requests.shift()({ status: 201, json: { ok: true, summary: { pass: 1, fail: 0, improve: 0, pending: 0 } } });
  await greenLamp.first().waitFor();
  await preview.getByRole("tab", { name: "모바일", exact: true }).click();
  await preview.getByRole("button", { name: "스크린샷 첨부" }).click();
  await preview.getByRole("button", { name: "현재 미리보기 캡처 (0/3)", exact: true }).click();
  const attached = preview.getByText("검토 기록에 스크린샷을 첨부했습니다.");
  const captureError = preview.locator(".student-preview-capture [role=alert]");
  await attached.or(captureError).waitFor({ timeout: 30_000 }).catch(async (error) => {
    throw new Error(await preview.locator(".student-preview-capture").innerText(), { cause: error });
  });
  assert.equal(await captureError.count(), 0, (await captureError.allTextContents()).join(" "));
  await preview.getByRole("button", { name: "현재 미리보기 캡처 (1/3)", exact: true }).waitFor();
  console.log("PASS: Review signal changes only after a successful save and captured images attach to the selected review");
} finally {
  await browser.close();
}
