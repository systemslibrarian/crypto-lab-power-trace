import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test('measurement guidance scopes simulated rankings and trace counts', async ({ page }) => {
  // This copy check leaves scheduled calculations idle.
  await page.addInitScript(() => { window.queueMicrotask = () => {}; });
  await page.goto('.');
  const comparison = page.locator('main > section').filter({
    hasText: 'Peak correlation for each of the 256 key-byte guesses',
  });
  const imported = page.locator('main > section').filter({
    hasText: 'The simulated trace counts apply to the selected classroom leakage and noise model.',
  });
  await expect(comparison).toContainText('Changing the seed gives another simulated sample');
  await expect(comparison).toContainText('whether the configured key byte ranked first on its own in the simulation');
  await expect(imported).toContainText('A correlation score alone gives no estimate of the trace count needed on a particular device.');
  await expect(imported.getByRole('heading', { name: 'Inspect correlation on imported traces' })).toBeVisible();
  await expect(imported.getByLabel('Trace CSV file')).toBeVisible();
  await expect(imported).toContainText('An accepted CSV establishes the file format only.');
  await expect(imported).toContainText('A leading candidate requires independent confirmation.');

  const honesty = page.locator('main > section').filter({ has: page.getByRole('heading', { name: 'Real crypto, simulated leakage' }) });
  await expect(honesty).toContainText('The trace counts shown here describe this simulation.');
  const timingLink = honesty.getByRole('link', { name: 'crypto-lab-timing-sidechannel' });
  await expect(timingLink.locator('..')).toContainText('The cache-line exhibit above models which line was accessed. It does not measure time.');
  await expect(honesty).toContainText('must be evaluated for the specific device and capture setup.');
  const sweep = page.locator('#noise-canvas');
  await expect(sweep).toHaveAccessibleName(/No noise-sweep checkpoints yet/);
  await expect(sweep).toHaveAccessibleDescription(/Circle: first sampled rank-one result.*Cross at the cap: no rank-one result observed/);
  await expect(sweep.locator('..').locator('..')).toContainText('A tied leading score does not establish recovery.');
  await expect(page.locator('#noise-status')).toBeEmpty();
  const { violations } = await new AxeBuilder({ page }).include('.headline .note').include('section:has(input[type=file]) .caveat').include('figure:has(#noise-canvas)').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(violations).toEqual([]);
});

test('the CSV error points to the original file line', async ({ page }) => {
  await page.addInitScript(() => { window.queueMicrotask = () => {}; });
  await page.goto('.');
  const section = page.locator('section:has(input[type=file])');
  await section.locator('input[type=file]').evaluate((element: HTMLInputElement) => {
    const input = new DataTransfer();
    input.items.add(new File(['plaintext_byte,s0,s1\r\n9,3,4\r\n\r\n0x1G,5,6\r\n'],
      'classroom.csv', { type: 'text/csv' }));
    element.files = input.files;
    element.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await expect(section.locator('#import-status')).toContainText('Line 4: plaintext byte');
});

test('the misalignment lesson scopes its fixed synthetic comparison', async ({ page }) => {
  await page.addInitScript(() => { window.queueMicrotask = () => {}; });
  await page.goto('.');
  const section = page.locator('section').filter({
    has: page.getByRole('heading', { name: 'What changes when simulated traces are misaligned?' }),
  });
  await expect(section).toContainText('Multiple traces can land in the same column.');
  await expect(section).toContainText('Compare the two results for this dataset and seed.');
  await expect(section.locator('#align-verdict')).toBeEmpty();
  await expect(section.getByRole('button', { name: '2. Show resynchronized traces' })).toBeVisible();
});

test('the comparison chart stays within the selected classroom trace count', async ({ page }) => {
  await page.addInitScript(() => {
    window.queueMicrotask = () => {};
    const original = CanvasRenderingContext2D.prototype.fillText;
    const labels: string[] = [];
    Object.defineProperty(window, 'comparisonLabels', { value: labels });
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y, maxWidth) {
      if (this.canvas.id === 'cpa-sep-canvas' && /^\d+$/.test(text)) labels.push(text);
      if (maxWidth === undefined) original.call(this, text, x, y);
      else original.call(this, text, x, y, maxWidth);
    };
  });
  await page.goto('.#traces=10');
  await page.locator('#cpa-run').click();
  const plot = page.locator('#cpa-sep-canvas');
  const labels = () => page.evaluate(() => (window as unknown as Window & { comparisonLabels: string[] }).comparisonLabels);
  expect(await labels()).toEqual(['10']);
  await expect(plot).toHaveAccessibleName(/Single checkpoint at 10 simulated traces/);
  await expect(plot.locator('..')).toContainText('One checkpoint at 10 traces');

  await page.evaluate(() => { (window as unknown as Window & { comparisonLabels: string[] }).comparisonLabels.length = 0; });
  await page.locator('#cpa-traces').press('ArrowRight');
  await expect(plot).toHaveAccessibleName(/sampled counts through 20 traces/);
  const nextLabels = (await labels()).map(Number);
  expect(nextLabels.length).toBeGreaterThan(1);
  expect(Math.max(...nextLabels)).toBe(20);
  const { violations } = await new AxeBuilder({ page }).include('figure:has(#cpa-sep-canvas)')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(violations).toEqual([]);
});
