import assert from 'node:assert/strict';
import { existsSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright';

// Runs against the local deployed applications. Only isolated preview grading
// receives a POST; neither student attempts nor authored content is changed.
const editor = process.env.MODU_PARITY_EDITOR_URL ?? 'http://localhost:8000';
const source = process.env.MODU_PARITY_PROBLEM ?? 'ko/TS_01.초등학교 3학년_01.객관식/2학기_01단원_곱셈/S3_elem_3_008540.dsl.py';
const longOptions = 'ko/TS_01.초등학교 3학년_01.객관식/1학기_01단원_덧셈과 뺄셈/P3_1_01_00040_15472.dsl.py';
const chrome = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const browser = await chromium.launch(existsSync(chrome) ? { executablePath: chrome } : {});

async function checkTextFits(locator, expectedText) {
  const { text, fits } = await locator.evaluate(async (box) => {
    await document.fonts.ready;
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const content = box.querySelector('span');
    const range = document.createRange();
    range.selectNodeContents(content);
    const letters = range.getBoundingClientRect();
    const lineBox = content.getBoundingClientRect();
    const bounds = box.getBoundingClientRect();
    const frame = box.closest('.modu-student-canvas-frame').getBoundingClientRect();
    return {
      text: content.textContent,
      fits: letters.left >= bounds.left - 1 && letters.right <= bounds.right + 1
        && lineBox.top >= bounds.top - 1 && lineBox.bottom <= bounds.bottom + 1
        && letters.left >= frame.left - 1 && letters.right <= frame.right + 1,
    };
  });
  assert.equal(text, expectedText);
  assert.ok(fits, `Text exceeds its canvas box: ${text}`);
}

async function waitForResponsiveKeypad(page, layoutSelector, subjectSelector) {
  await page.waitForFunction(({ layoutSelector, subjectSelector }) => {
    const layout = document.querySelector(layoutSelector);
    const subject = layout?.querySelector(subjectSelector)?.getBoundingClientRect();
    const keypad = layout?.querySelector('.modu-math-keypad')?.getBoundingClientRect();
    if (!subject || !keypad) return false;
    const { left, right, width, bottom } = layout.getBoundingClientRect();
    if (subject.left < left - 1 || keypad.right > right + 1) return false;
    const breakpoint = 36 * parseFloat(getComputedStyle(document.documentElement).fontSize);
    if (width < breakpoint) return keypad.top >= subject.bottom && keypad.bottom <= bottom + 1;
    return keypad.left >= subject.right && Math.abs(keypad.top - subject.top) <= 1;
  }, { layoutSelector, subjectSelector });
}

async function checkInlineFeedback(preview, expectedText) {
  const feedback = preview.getByTestId('preview-grading-feedback');
  await feedback.waitFor();
  assert.equal(await feedback.innerText(), expectedText);
  const result = await feedback.boundingBox();
  const submit = await preview.getByTestId('preview-submit-btn').boundingBox();
  assert.ok(result.x + result.width <= submit.x, 'Grading feedback is left of Submit');
  assert.ok(Math.abs(result.y + result.height / 2 - submit.y - submit.height / 2) <= 1, 'Grading feedback shares the button row');
}

async function checkChoiceText(problem) {
  await problem.locator('.modu-panel-choice').first().waitFor();
  const sizes = await problem.evaluate((root) => ({
    prompt: getComputedStyle(root.querySelector('.modu-student-prompt')).fontSize,
    choices: [...root.querySelectorAll('.modu-panel-choice')].map((button) => ({
      font: getComputedStyle(button).fontSize,
      height: button.getBoundingClientRect().height,
      fits: button.scrollWidth <= button.clientWidth + 1,
    })),
  }));
  for (const choice of sizes.choices) {
    assert.equal(choice.font, sizes.prompt);
    assert.ok(choice.height >= 44 && choice.fits, 'Choice text fits a touch-sized button');
  }
}

try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1200 } });
  page.setDefaultTimeout(30000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));

  // Verify /student/ serves the React student shell cleanly
  const studentRes = await fetch(`${editor}/student/`);
  assert.equal(studentRes.status, 200, '/student/ serves React student app');
  const studentHtml = await studentRes.text();
  assert.ok(studentHtml.includes('<base href="/static/editor_next/student_app/"'), '/student/ injects static base href');

  await page.goto(`${editor}/editor-konva/?problem=${encodeURIComponent(source)}`);
  await page.getByTitle(source, { exact: true }).waitFor();
  await page.getByRole('button', { name: '앱처럼 풀어보기', exact: true }).click();
  const preview = page.locator('.react-student-preview');
  await preview.waitFor();
  const choice = preview.getByRole('button', { name: '(3) 60 × 4', exact: true });
  await choice.waitFor();
  await checkChoiceText(preview);
  const output = resolve('../../../.tmp/student-parity');
  mkdirSync(output, { recursive: true });
  await page.screenshot({ path: resolve(output, 'multiplication-preview.png'), fullPage: true });
  await choice.click();
  await checkInlineFeedback(preview, '맞았어요!');

  for (const [file, option] of [
    ['S3_초등_3_008976.dsl.py', '[data-testid^="canvas-choice-"] >> nth=2'],
    ['S3_초등_3_008978.dsl.py', '[data-testid="panel-choice-0-0"]'],
  ]) {
    const selection = `ko/TS_01.초등학교 3학년_01.객관식/1학기_02단원_평면도형/${file}`;
    await page.goto(`${editor}/editor-konva/?problem=${encodeURIComponent(selection)}`);
    await page.getByTitle(selection, { exact: true }).waitFor();
    await page.getByRole('button', { name: '앱처럼 풀어보기', exact: true }).click();
    await preview.locator(option).click();
    await checkInlineFeedback(preview, '맞았어요!');
  }

  await page.goto(`${editor}/editor-konva/?problem=${encodeURIComponent(longOptions)}`);
  await page.getByTitle(longOptions, { exact: true }).waitFor();
  await page.getByRole('button', { name: '앱처럼 풀어보기', exact: true }).click();
  const options = preview.locator('[data-canvas-text-box="slot.options.text"]');
  const expectedOptions = '<보기>    325,   532,   334,   985,   415';
  async function checkAuthoredOptions() {
    // Some bank revisions split the options into two authored text boxes.
    await options.waitFor();
    const second = preview.locator('[data-canvas-text-box]').filter({ hasText: /^985,   415$/ });
    if (await second.count()) {
      await checkTextFits(options, '<보기>    325,   532,   334,');
      await checkTextFits(second, '985,   415');
    } else {
      await checkTextFits(options, expectedOptions);
    }
  }
  await checkAuthoredOptions();
  const canvas = '.react-student-preview .modu-student-canvas-root';
  const frame = '.modu-student-canvas-frame';
  const firstSlot = preview.getByTestId('renderer-input-slot-0');
  await firstSlot.click();
  await waitForResponsiveKeypad(page, canvas, frame);
  await checkAuthoredOptions();
  const tabletTab = preview.getByRole('tab', { name: '태블릿', exact: true });
  await tabletTab.click();
  await waitForResponsiveKeypad(page, canvas, frame);
  await tabletTab.press('ArrowRight');
  assert.equal(await preview.getByRole('tab', { name: '모바일', exact: true }).getAttribute('aria-selected'), 'true');
  await page.waitForFunction(() => {
    const surface = document.querySelector('.student-preview-surface.viewport-mobile');
    const scroll = surface?.querySelector('.student-preview-scroll');
    const keypad = surface?.querySelector('.modu-math-keypad')?.getBoundingClientRect();
    return scroll && surface.offsetWidth === 390 && surface.offsetHeight === 844
      && scroll.scrollWidth === scroll.clientWidth && keypad
      && Math.abs(keypad.bottom - scroll.getBoundingClientRect().bottom) <= 1;
  });
  await checkAuthoredOptions();
  await preview.locator('.modu-math-keypad').getByRole('button', { name: '3', exact: true }).click();
  assert.equal(await firstSlot.inputValue(), '3');
  assert.equal(await preview.locator('.modu-math-keypad').getAttribute('aria-label'), '답 1 · 수학 키패드');
  assert.equal(await preview.locator('.modu-keypad-entry').count(), 0);
  assert.equal(await preview.locator('[data-slot-id]').count(), 2);
  await preview.getByRole('button', { name: '가로', exact: true }).click();
  assert.equal(await preview.locator('.student-preview-surface').evaluate(surface => surface.offsetWidth), 844);
  assert.equal(await firstSlot.inputValue(), '3');
  await preview.getByRole('button', { name: '세로', exact: true }).click();

  await page.setViewportSize({ width: 1440, height: 520 });
  await firstSlot.fill('334');
  const secondSlot = preview.getByTestId('renderer-input-slot-1');
  await secondSlot.fill('415');
  await secondSlot.click();
  await preview.locator('.modu-math-keypad').waitFor();
  const submit = preview.getByTestId('preview-submit-btn');
  const reset = preview.getByRole('button', { name: '초기화', exact: true });
  const scroll = preview.locator('.student-preview-scroll');
  const settle = () => preview.evaluate(async node => {
    await Promise.allSettled(node.getAnimations({ subtree: true })
      .filter(a => a.effect?.getTiming().iterations !== Infinity).map(a => a.finished));
  });
  await settle();
  const submitTop = (await submit.boundingBox()).y;
  const resetTop = (await reset.boundingBox()).y;
  assert.ok(await scroll.evaluate((node) => {
    node.scrollTop = node.scrollHeight;
    return node.scrollTop > 0;
  }), 'The problem can scroll with the keypad open');
  await settle();
  assert.equal((await submit.boundingBox()).y, submitTop);
  assert.equal((await reset.boundingBox()).y, resetTop);
  const scrollBounds = await scroll.boundingBox();
  assert.ok(submitTop >= scrollBounds.y + scrollBounds.height);
  await preview.getByTestId('renderer-input-slot-1').press('Enter');
  await checkInlineFeedback(preview, '맞았어요!');
  await settle();
  assert.equal((await submit.boundingBox()).y, submitTop);
  await reset.click();
  await page.waitForFunction(() => {
    const preview = document.querySelector('.react-student-preview');
    return preview?.querySelector('[data-testid="renderer-input-slot-0"]')?.value === ''
      && preview.querySelector('[data-testid="renderer-input-slot-1"]')?.value === ''
      && !preview.querySelector('[data-testid="preview-grading-feedback"]');
  });
  await firstSlot.fill('334');
  await preview.getByTestId('renderer-input-slot-1').fill('334');
  await submit.click();
  await checkInlineFeedback(preview, '다시 생각해 볼까요?');
  await settle();
  assert.equal((await submit.boundingBox()).y, submitTop);

  await page.setViewportSize({ width: 280, height: 640 });
  await page.goto(`${editor}/student/?studentPreview=1`);
  await page.locator('.student-empty').waitFor();
  const lines = '첫째 줄 WWWW\n둘째 줄 1234567890\n마지막 줄';
  await page.evaluate((text) => {
    window.postMessage({ type: 'modu-math:student-content', content: {
      id: 'text-fit-regression',
      renderer_data: {
        view_box: { width: 240, height: 160 },
        elements: [
          { id: 'multiline', type: 'text_box', text, attributes: {
            x: 14, y: 20, width: 100, height: 45, 'font-size': 24,
            'data-text-align': 'right', 'data-vertical-align': 'bottom',
          } },
          { id: 'fits-at-authored-size', type: 'text_box', text: '123', attributes: {
            x: 140, y: 30, width: 65, height: 35, 'font-size': 18,
          } },
          { id: 'reference-frame', type: 'rect', attributes: {
            x: 0, y: 0, width: 240, height: 160, stroke: '#111', fill: 'none',
          } },
        ],
      },
    } }, window.location.origin);
  }, lines);
  await checkTextFits(page.locator('[data-canvas-text-box="multiline"]'), lines);
  const fittingText = page.locator('[data-canvas-text-box="fits-at-authored-size"]');
  await checkTextFits(fittingText, '123');
  assert.equal(await fittingText.locator('span').evaluate((span) => getComputedStyle(span).transform), 'none');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 280);

  await page.setViewportSize({ width: 1100, height: 800 });
  await page.evaluate(() => {
    window.postMessage({ type: 'modu-math:student-content', content: {
      id: 'keypad-placement-regression',
      input_schema: { fields: [{ type: 'fraction' }] },
    } }, window.location.origin);
  });
  await page.getByTestId('assignment-answer-0').click();
  const answer = '.student-preview-standalone .modu-keypad-layout';
  await waitForResponsiveKeypad(page, answer, '.modu-answer-panel');
  await page.setViewportSize({ width: 390, height: 750 });
  await page.waitForFunction(() => {
    const keypad = document.querySelector('.modu-math-keypad')?.getBoundingClientRect();
    return keypad && Math.abs(keypad.bottom - window.innerHeight) <= 1 && keypad.top > 0;
  });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);

  await page.setViewportSize({ width: 280, height: 640 });
  await page.evaluate(() => {
    window.postMessage({ type: 'modu-math:student-content', content: {
      id: 'choice-text-regression',
      prompt: '몫이 6인 나눗셈식을 찾아 선택하세요.',
      input_schema: { fields: [{ type: 'choice', choices: [
        { label: '42 ÷ 7 = 6', value: '1' },
        { label: '123456789÷123456789=12345678901234567890', value: '2' },
      ] }] },
    } }, window.location.origin);
  });
  await checkChoiceText(page.locator('.student-preview-standalone'));
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 280);
  assert.deepEqual(errors, []);
  console.log(`Student parity, choice typography and grading, and responsive canvas and keypad layouts passed. Screenshot: ${output}`);
} finally {
  await browser.close();
}
