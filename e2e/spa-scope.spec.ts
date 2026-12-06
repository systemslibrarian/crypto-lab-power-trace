import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { build } from "vite";

test("the modular exponent lesson labels the drawing and the RSA private key", async ({ page }) => {
  const built = await build({
    configFile: false,
    logLevel: "silent",
    build: {
      write: false,
      lib: {
        entry: decodeURIComponent(new URL("../src/ui/ui.ts", import.meta.url).pathname),
        name: "PowerLesson",
        formats: ["iife"],
      },
    },
  });
  const bundles = Array.isArray(built) ? built : [built];
  const entry = bundles.flatMap((bundle) => "output" in bundle ? bundle.output : [])
    .find((item) => item.type === "chunk" && item.isEntry);
  if (entry?.type !== "chunk") throw new Error("Missing component script");

  await page.setContent('<html lang="en"><head><title>Modular exponent lesson</title></head><body><main></main></body></html>');
  await page.addScriptTag({ content: entry.code });
  await page.addScriptTag({ content: `
    const schedule = window.queueMicrotask;
    try {
      window.queueMicrotask = () => {};
      document.querySelector('main').append(PowerLesson.spaSection());
    } finally {
      window.queueMicrotask = schedule;
    }
  ` });

  const lesson = page.locator("main");
  await expect(lesson).toContainText("assigns fixed drawing widths");
  await expect(lesson).toContainText("It measures neither time nor electrical activity");
  await expect(lesson).toContainText("the modulus n and the private exponent d");
  await expect(lesson.getByRole("link", { name: "RFC 8017 §3.2" }))
    .toHaveAttribute("href", "https://www.rfc-editor.org/rfc/rfc8017.html#section-3.2");
  await expect(lesson.getByRole("img", { name: /Simulated square-and-multiply trace/ })).toBeVisible();

  for (const invalid of ["-", "0o17", "0x", "0b12"]) {
    await lesson.getByLabel("Secret exponent").fill(invalid);
    await lesson.getByRole("button", { name: "Draw the simulated trace" }).press("Enter");
    await expect(lesson.getByRole("status")).toHaveText("Enter a non-negative integer (decimal, 0x…, or 0b…).");
    await expect(lesson.locator("#spa-table")).toBeEmpty();
  }
  const { violations } = await new AxeBuilder({ page }).include("main")
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(violations).toEqual([]);
});
