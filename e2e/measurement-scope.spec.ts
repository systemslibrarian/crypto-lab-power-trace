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
  await expect(imported).toContainText('A correlation score alone gives no estimate of the trace count needed on a particular device.');
  const { violations } = await new AxeBuilder({ page }).include('.headline .note').include('section:has(input[type=file]) .caveat').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(violations).toEqual([]);
});
