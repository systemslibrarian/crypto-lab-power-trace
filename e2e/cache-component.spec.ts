import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { build } from "vite";

test("the cache display retires stale observations as soon as the byte changes", async ({ page }) => {
  const built = await build({
    configFile: false,
    logLevel: "silent",
    build: {
      write: false,
      lib: {
        entry: decodeURIComponent(new URL("../src/ui/cache.ts", import.meta.url).pathname),
        name: "CacheLesson",
        formats: ["iife"],
      },
    },
  });
  const bundles = Array.isArray(built) ? built : [built];
  const entry = bundles.flatMap((bundle) => "output" in bundle ? bundle.output : [])
    .find((item) => item.type === "chunk" && item.isEntry);
  if (!entry || entry.type !== "chunk") throw new Error("Missing component script");

  await page.setContent('<html lang="en"><head><title>Cache lesson</title></head><body><main></main></body></html>');
  await page.addScriptTag({ content: entry.code });
  await page.addScriptTag({ content: 'document.querySelector("main").append(CacheLesson.cacheSection(0x2B));' });
  const control = page.getByLabel("Known plaintext byte (hex)");
  const old = page.locator("#cache-indexed-result");
  const other = page.locator("#cache-uniform-result");
  const status = page.locator("#cache-status");
  await expect(old).not.toBeEmpty();
  await expect(other).not.toBeEmpty();
  await expect(page.getByRole("img")).toHaveCount(2);

  await control.fill("GG");
  await expect(old).toBeEmpty();
  await expect(other).toBeEmpty();
  await expect(page.getByRole("img")).toHaveCount(0);
  await expect(status).toContainText("Input changed");
  await control.press("Tab");
  await expect(status).toContainText("Enter one hexadecimal byte");
  await expect(old).toBeEmpty();
  await expect(other).toBeEmpty();
  await expect(page.getByRole("img")).toHaveCount(0);
  await expect(control).toHaveAttribute("aria-invalid", "true");
  await control.fill("");
  await control.pressSequentially("100");
  await expect(control).toHaveValue("100");
  await control.press("Tab");
  await expect(status).toContainText("Enter one hexadecimal byte");
  await expect(old).toBeEmpty();

  await control.fill("FF");
  await control.press("Tab");
  const compare = page.getByRole("button", { name: "Compare line observations" });
  await expect(compare).toBeFocused();
  await expect(control).not.toHaveAttribute("aria-invalid", "true");
  await expect(old).toBeEmpty();
  await compare.press("Enter");
  await expect(old).toContainText("line (13)");
  await expect(other).toContainText("all 256 possible key bytes");
  const scan = await new AxeBuilder({ page }).include("#cache-model")
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(scan.violations).toEqual([]);
});
