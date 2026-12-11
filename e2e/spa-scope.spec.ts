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
  await expect(lesson).toContainText("This readout starts with operation labels supplied by the simulator.");
  await expect(lesson).toContainText("requires separate evidence that its measurements distinguish them");
  await expect(lesson).toContainText("the modulus n and the private exponent d");
  await expect(lesson.getByRole("link", { name: "RFC 8017 §3.2" }))
    .toHaveAttribute("href", "https://www.rfc-editor.org/rfc/rfc8017.html#section-3.2");
  await expect(lesson.getByRole("img", { name: /Simulated square-and-multiply trace/ })).toBeVisible();

  for (const invalid of ["-", "0o17", "0x", "0b12"]) {
    await lesson.getByLabel("Classroom exponent").fill(invalid);
    await lesson.getByRole("button", { name: "Draw the simulated trace" }).press("Enter");
    await expect(lesson.getByRole("status")).toHaveText("Enter a non-negative integer (decimal, 0x…, or 0b…).");
    await expect(lesson.locator("#spa-table")).toBeEmpty();
  }
  const { violations } = await new AxeBuilder({ page }).include("main")
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(violations).toEqual([]);
});

test("the known-exponent drawing identifies where the bit readout comes from", async ({ page }) => {
  await page.addInitScript(() => {
    // The page also queues separate analysis exhibits. Start only this control.
    window.queueMicrotask = () => {};
  });
  await page.goto(".");
  const lesson = page.locator("section").filter({ has: page.locator("#spa-exp") });
  const exponent = lesson.getByLabel("Classroom exponent");
  await exponent.fill("5");
  await expect(lesson.locator("#spa-table")).toBeEmpty();
  await lesson.getByRole("button", { name: "Draw the simulated trace" }).click();
  await expect(lesson.getByRole("status")).toContainText("Readout from the recorded operation labels");
  await expect(lesson.getByRole("status")).toContainText("101 = 5 (decimal)");
  await lesson.getByText("Operation sequence (table)", { exact: true }).click();
  await expect(lesson.getByRole("caption")).toHaveText("3^5 mod 3233 = 243");
  const table = lesson.locator("#spa-table");
  const ordinaryRows = await table.locator("tbody tr").count();
  await exponent.fill("0b000101");
  await expect(table).toBeEmpty();
  await lesson.getByRole("button", { name: "Draw the simulated trace" }).click();
  await expect(table.locator("details")).toHaveAttribute("open", "");
  await expect(lesson.getByRole("caption")).toHaveText("3^5 mod 3233 = 243");
  await expect(table.locator("tbody tr")).toHaveCount(ordinaryRows);
  await expect(exponent).toHaveAccessibleDescription(/Leading zeros do not add steps/);
  await expect(lesson).toContainText("The cache exercise separately models memory addresses.");
  await expect(lesson.getByRole("columnheader", { name: "Bit index (left to right)" })).toBeVisible();
  await expect(lesson.getByRole("columnheader", { name: "Reads as" })).toHaveCount(0);
  await exponent.fill("0");
  await expect(lesson.locator("#spa-table")).toBeEmpty();
  await lesson.getByRole("button", { name: "Draw the simulated trace" }).click();
  await expect(lesson.getByRole("caption")).toHaveText("3^0 mod 3233 = 1");
  await expect(exponent).toHaveAccessibleDescription(/at most 128 bits/);
  await exponent.fill("0xFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF");
  await lesson.getByRole("button", { name: "Draw the simulated trace" }).click();
  await expect(table.locator("details")).toHaveAttribute("open", "");
  await expect(lesson.getByRole("caption")).toHaveText("3^340282366920938463463374607431768211455 mod 3233 = 2927");

  for (const [input, reason] of [
    ["0x100000000000000000000000000000000", "at most 128 bits"],
    ["0b1" + "0".repeat(128), "at most 130 characters"],
  ]) {
    await exponent.fill(input);
    await expect(lesson.locator("#spa-table")).toBeEmpty();
    await lesson.getByRole("button", { name: "Draw the simulated trace" }).click();
    await expect(exponent).toHaveValue(input);
    await expect(exponent).toHaveAttribute("aria-invalid", "true");
    await expect(lesson.getByRole("status")).toContainText(reason);
    await expect(lesson.locator("#spa-table")).toBeEmpty();
  }
  await exponent.fill("0b101");
  await lesson.getByRole("button", { name: "Draw the simulated trace" }).click();
  await expect(exponent).not.toHaveAttribute("aria-invalid", "true");
  await expect(lesson.getByRole("status")).toContainText("101 = 5 (decimal)");
  await expect(table.locator("details")).toHaveAttribute("open", "");
  await lesson.getByText("Operation sequence (table)", { exact: true }).press("Enter");
  await expect(table.locator("details")).not.toHaveAttribute("open");
  await exponent.fill("7");
  await lesson.getByRole("button", { name: "Draw the simulated trace" }).press("Enter");
  await expect(table.locator("details")).not.toHaveAttribute("open");
});

test("the operation chart labels order and keeps narrow bars readable", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 840 });
  await page.addInitScript(() => {
    window.queueMicrotask = () => {};
    const labels: string[] = [];
    Object.defineProperty(window, "spaChartLabels", { value: labels });
    const original = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y, maxWidth) {
      if (this.canvas.id === "spa-canvas") labels.push(text);
      if (maxWidth === undefined) original.call(this, text, x, y);
      else original.call(this, text, x, y, maxWidth);
    };
  });
  await page.goto(".");
  const lesson = page.locator("section").filter({ has: page.locator("#spa-exp") });
  const input = lesson.getByLabel("Classroom exponent");
  const draw = lesson.getByRole("button", { name: "Draw the simulated trace" });
  const labels = () => page.evaluate(() => (
    window as Window & { spaChartLabels?: string[] }
  ).spaChartLabels?.splice(0) ?? []);

  await input.fill("5");
  await draw.click();
  expect(await labels()).toEqual(["S", "M", "S", "S", "M", "Recorded operation order →"]);

  await input.fill("0xFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF");
  await draw.click();
  expect(await labels()).toEqual(["Recorded operation order →"]);
  await expect(lesson.locator("figcaption")).toContainText("S = square, M = multiply");
  await expect(lesson.locator("figcaption")).toContainText("widths do not measure elapsed time");
  await lesson.getByText("Operation sequence (table)", { exact: true }).click();
  await expect(lesson.locator("#spa-table tbody tr")).toHaveCount(256);
});
