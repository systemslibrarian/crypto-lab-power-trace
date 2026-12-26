import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test("the AES evidence card separates repository tests from the simulator", async ({ page }) => {
  await page.route("**/*", (route) =>
    route.request().resourceType() === "script" ? route.abort() : route.continue(),
  );
  await page.goto(".");
  await page.evaluate(() => {
    const template = document.querySelector<HTMLTemplateElement>("#aes-verification-evidence")!;
    document.getElementById("app")!.replaceChildren(template.content.cloneNode(true));
  });

  const card = page.locator("#cpa-cipher");
  await expect(card).toBeVisible();
  await expect(card).toContainText("Known-answer tests in the test suite");
  await expect(card).toContainText("The AES tests run separately");
  await expect(card).toContainText("provides no timing-safety assurance");
  expect((await new AxeBuilder({ page }).include("#cpa-cipher")
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze()).violations).toEqual([]);
});
