import { expect, test, type Page } from "@playwright/test";

const WIDTHS = [320, 390, 768, 1024, 1440];

test("vertical addition blanks match the printed digit size without touching adjacent cells", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/iframe.html?id=student-problem--vertical-addition-blanks&viewMode=story");
  const digit = page.locator('[data-canvas-text-box="slot.bot_digit_2.text"] > span');
  const input = page.getByTestId("renderer-input-slot-4");
  await expect(digit).toBeVisible();
  await input.fill("1");
  const sizes = await input.evaluate((element) => {
    const cell = element.parentElement!;
    const previous = document.querySelector('[data-testid="renderer-input-slot-3"]')!.parentElement!;
    const printed = document.querySelector('[data-canvas-text-box="slot.bot_digit_2.text"]')!;
    const printedBounds = printed.getBoundingClientRect();
    const scale = printedBounds.width / (printed as HTMLElement).offsetWidth;
    const printedFont = parseFloat(getComputedStyle(printed.firstElementChild!).fontSize) * scale;
    const entered = cell.querySelector(".u026-g")!;
    const bounds = cell.getBoundingClientRect();
    return {
      enteredFont: parseFloat(getComputedStyle(entered).fontSize),
      printedFont,
      originalSize: 26 * scale,
      width: bounds.width,
      height: bounds.height,
      precedingGap: bounds.left - previous.getBoundingClientRect().right,
      centerOffset: Math.abs(bounds.left + bounds.width / 2 - printedBounds.left - printedBounds.width / 2),
    };
  });
  expect(sizes.enteredFont).toBeCloseTo(sizes.printedFont, 1);
  expect(sizes.width).toBeGreaterThan(sizes.originalSize * 1.2);
  expect(sizes.height).toBeGreaterThan(sizes.originalSize * 1.2);
  expect(sizes.precedingGap).toBeGreaterThan(0);
  expect(sizes.centerOffset).toBeLessThan(1);
});

const STORIES: Array<{ id: string; label: string; promptFragment: string }> = [
  { id: "student-problem--addition", label: "addition", promptFragment: "알맞은 수" },
  { id: "student-problem--multiplication-choice", label: "multiplication choice", promptFragment: "실제로 나타내는 수" },
  { id: "student-problem--map-estimate-choice", label: "map estimate choice", promptFragment: "알맞은 장소" },
  { id: "student-problem--fraction-bars", label: "fraction bars", promptFragment: "어느 분수가" },
  { id: "student-problem--number-line", label: "number line", promptFragment: "수직선" },
  { id: "student-problem--geometry-canvas-select", label: "geometry canvas select", promptFragment: "직선" },
  { id: "student-problem--comparison-operator", label: "comparison operator", promptFragment: "크기를 비교" },
];

async function verifyProblemStory(page: Page, storyId: string, width: number, expectedPromptFragment: string) {
  await page.setViewportSize({ width, height: 844 });
  await page.goto(`/iframe.html?id=${storyId}&viewMode=story`);
  const problem = page.locator(".modu-student-problem-view");
  await expect(problem).toBeVisible();
  await expect(problem.locator(".modu-student-prompt")).toContainText(expectedPromptFragment);

  const diagrams = problem.locator(".modu-student-canvas-frame svg[viewBox]");
  const diagramCount = await diagrams.count();
  for (let i = 0; i < diagramCount; i += 1) {
    const diagram = diagrams.nth(i);
    if (await diagram.isVisible()) {
      const scale = await diagram.evaluate((svg: SVGSVGElement) => {
        const matrix = svg.getScreenCTM()!;
        return [Math.hypot(matrix.a, matrix.b), Math.hypot(matrix.c, matrix.d)];
      });
      expect(scale[0]).toBeCloseTo(scale[1], 3);
    }
  }

  const squareStage = problem.locator(".modu-student-canvas-square:not(.is-overflow-x)").first();
  if ((await squareStage.count()) > 0 && (await squareStage.isVisible())) {
    const sqRect = await squareStage.boundingBox();
    expect(sqRect).not.toBeNull();
    if (sqRect) {
      expect(Math.abs(sqRect.width - sqRect.height)).toBeLessThanOrEqual(2);
    }
  }

  const twoCards = problem.locator(".modu-student-layout.has-prompt.has-canvas.no-answer");
  if (await twoCards.count()) {
    const prompt = (await twoCards.locator(".modu-student-area-prompt").boundingBox())!;
    const canvas = (await twoCards.locator(".modu-student-area-canvas").boundingBox())!;
    if ((await problem.boundingBox())!.width >= 640) {
      expect(prompt.x + prompt.width).toBeLessThanOrEqual(canvas.x);
      expect(Math.abs(prompt.y - canvas.y)).toBeLessThanOrEqual(1);
      expect(canvas.width).toBeGreaterThan(prompt.width);
    } else {
      expect(prompt.y + prompt.height).toBeLessThanOrEqual(canvas.y);
    }
  }

  const layout = problem.locator(".modu-student-layout.has-prompt.has-canvas.has-answer");
  if ((await layout.count()) > 0) {
    const promptBox = await problem.locator(".modu-student-area-prompt").boundingBox();
    const canvasBox = await problem.locator(".modu-student-area-canvas").boundingBox();
    const answerBox = await problem.locator(".modu-student-area-answer").boundingBox();
    expect(promptBox).not.toBeNull();
    expect(canvasBox).not.toBeNull();
    expect(answerBox).not.toBeNull();
    if (promptBox && canvasBox && answerBox) {
      const containerWidth = (await problem.boundingBox())?.width ?? width;
      if (containerWidth >= 960) {
        // Type 1: prompt | canvas | answer
        expect(promptBox.x + promptBox.width).toBeLessThanOrEqual(canvasBox.x + 2);
        expect(canvasBox.x + canvasBox.width).toBeLessThanOrEqual(answerBox.x + 2);
      } else if (containerWidth >= 640) {
        // Type 2: prompt and answer share the left column.
        expect(promptBox.x + promptBox.width).toBeLessThanOrEqual(canvasBox.x);
        expect(promptBox.y + promptBox.height).toBeLessThanOrEqual(answerBox.y);
        expect(answerBox.x + answerBox.width).toBeLessThanOrEqual(canvasBox.x);
      } else {
        // Type 3: prompt -> canvas -> answer
        expect(promptBox.y + promptBox.height).toBeLessThanOrEqual(canvasBox.y + 2);
        expect(canvasBox.y + canvasBox.height).toBeLessThanOrEqual(answerBox.y + 2);
      }
    }
  }

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);

  const controls = await problem.locator("input:visible, button:visible").evaluateAll((nodes) =>
    nodes.map((node) => node.getBoundingClientRect().toJSON()));
  expect(controls.length).toBeGreaterThan(0);
  for (const [index, rect] of controls.entries()) {
    expect(rect.left).toBeGreaterThanOrEqual(-1);
    expect(rect.right).toBeLessThanOrEqual(width + 1);
    for (const other of controls.slice(index + 1)) {
      const overlapX = Math.min(rect.right, other.right) - Math.max(rect.left, other.left);
      const overlapY = Math.min(rect.bottom, other.bottom) - Math.max(rect.top, other.top);
      expect(Math.min(overlapX, overlapY)).toBeLessThanOrEqual(1);
    }
  }
}

for (const story of STORIES) {
  for (const width of WIDTHS) {
    test(`${story.label} workspace at ${width}px`, async ({ page }) => {
      await verifyProblemStory(page, story.id, width, story.promptFragment);
    });
  }
}

test("correct feedback renders YuseongMark at 390px", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/iframe.html?id=student-problem--correct&viewMode=story");
  const pill = page.locator(".modu-feedback-pill.correct");
  await expect(pill).toBeVisible();
  await expect(pill).toContainText("정답이에요!");
  await expect(pill.locator('svg[aria-hidden="true"]')).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
});

test("retry and saved feedback pills have distinct icons and messages at 390px", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/iframe.html?id=student-problem--retry-and-saved&viewMode=story");
  const incorrectPill = page.locator(".modu-feedback-pill.incorrect");
  const savedPill = page.locator(".modu-feedback-pill.saved");
  await expect(incorrectPill).toBeVisible();
  await expect(savedPill).toBeVisible();
  await expect(incorrectPill).toContainText("다시 생각해 보아요!");
  await expect(savedPill).toContainText("저장했어요!");
  const incorrectSvg = await incorrectPill.locator("svg").innerHTML();
  const savedSvg = await savedPill.locator("svg").innerHTML();
  expect(incorrectSvg).not.toBe(savedSvg);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
});

test("dark theme choice problem renders cleanly at 390px", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/iframe.html?id=student-problem--dark-theme-choice&viewMode=story");
  await expect(page.locator('[data-theme="dark"]')).toBeVisible();
  await verifyProblemStory(page, "student-problem--dark-theme-choice", 390, "실제로 나타내는 수");
});
