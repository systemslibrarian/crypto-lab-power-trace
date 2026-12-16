import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Download, type Page } from "@playwright/test";

async function readJson(download: Download) {
  let content = "";
  for await (const chunk of await download.createReadStream()) content += chunk.toString();
  return JSON.parse(content);
}

async function downloadResult(page: Page, queueNext?: () => void) {
  const download = page.waitForEvent("download");
  if (queueNext) {
    await page.evaluate(queueNext);
  } else {
    await page.locator("#cpa-json").click();
  }
  return readJson(await download);
}

test("export, permalink, and frozen baseline identify the computed settings", async ({ page }) => {
  await page.addInitScript(() => {
    window.queueMicrotask = () => {};
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: async (value: string) => { document.documentElement.dataset.copiedUrl = value; } },
    });
  });
  await page.goto("./#traces=10&noise=3&seed=1234");
  await page.locator("#cpa-run").click();
  const before = await downloadResult(page);
  expect(before.settings).toEqual({ traces: 10, noise: 3, seed: 1234 });

  const duringEdit = await downloadResult(page, () => {
    // This is the same input/click ordering that can occur before the next paint.
    const traces = document.querySelector<HTMLInputElement>("#cpa-traces")!;
    traces.value = "20";
    traces.dispatchEvent(new Event("input", { bubbles: true }));
    document.querySelector<HTMLInputElement>("#cpa-seed")!.value = "1235";
    document.querySelector<HTMLButtonElement>("#cpa-json")!.click();
    document.querySelector<HTMLButtonElement>("#cpa-link")!.click();
  });
  expect(duringEdit).toEqual(before);
  await expect(page.locator("html")).toHaveAttribute("data-copied-url", /#traces=10&noise=3&seed=1234$/);
  await page.evaluate(() => {
    const traces = document.querySelector<HTMLInputElement>("#cpa-traces")!;
    traces.value = "10";
    document.querySelector<HTMLInputElement>("#cpa-seed")!.value = "1234";
    document.querySelector<HTMLButtonElement>("#cpa-run")!.click();
    traces.value = "20";
    traces.dispatchEvent(new Event("input", { bubbles: true }));
    document.querySelector<HTMLInputElement>("#cpa-seed")!.value = "1235";
    document.querySelector<HTMLButtonElement>("#cpa-freeze")!.click();
  });
  await expect(page.locator("#cpa-repro-status")).toContainText(/Froze the current curve at 10 traces \/ σ=3\.0 \(seed 1234\)/);
  const after = await downloadResult(page);
  expect(after.settings).toEqual({ traces: 20, noise: 3, seed: 1235 });
  await expect(page.locator("#cpa-canvas")).toHaveAccessibleName(/at 20 traces/);
  const { violations } = await new AxeBuilder({ page }).include(".headline")
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(violations).toEqual([]);
});
