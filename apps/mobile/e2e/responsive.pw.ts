import { expect, test } from "@playwright/test";

for (const width of [320, 390, 768, 1024, 1440]) {
  test(`addition workspace at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/iframe.html?id=student-problem--addition&viewMode=story");
    const problem = page.locator(".modu-student-problem-view");
    await expect(problem).toBeVisible();
    await expect(problem.locator(".modu-student-prompt")).toContainText("알맞은 수");
    const diagram = problem.locator(".modu-student-canvas-frame svg[viewBox]").first();
    await expect(diagram).toBeVisible();
    const scale = await diagram.evaluate((svg: SVGSVGElement) => {
      const matrix = svg.getScreenCTM()!;
      return [Math.hypot(matrix.a, matrix.b), Math.hypot(matrix.c, matrix.d)];
    });
    expect(scale[0]).toBeCloseTo(scale[1], 3);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(overflow).toBeLessThanOrEqual(1);
    const controls = await problem.locator("input:visible, button:visible").evaluateAll(nodes =>
      nodes.map(node => node.getBoundingClientRect().toJSON()));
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
  });
}
