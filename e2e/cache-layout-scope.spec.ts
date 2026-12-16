import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("the cache layout names the table alignment assumed by the model", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    // This check covers the lesson copy without starting exhibit computations.
    window.queueMicrotask = () => {};
  });
  await page.goto(".");
  const lesson = page.getByRole("region", { name: "What a table lookup can reveal through a cache line" });
  await expect(lesson.getByText(/places a 256-entry AES T-table at the start of a 64-byte cache line/)).toBeVisible();
  await expect(lesson.getByText(/each line holds 16 entries and the table spans 16 lines/)).toBeVisible();
  const scan = await new AxeBuilder({ page }).include("#cache-model")
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(scan.violations).toEqual([]);
});
