import { expect, test } from "@playwright/test";

/**
 * Behavior gate: verify the shipped interface actually teaches the intended
 * result, not just that it is accessible. Every assertion here mirrors a claim
 * the unit tests prove in isolation — this checks the user-visible wiring.
 * Deterministic because trace generation is seeded (see src/leakage/rng.ts).
 */

test.describe("Correlation Power Analysis — the headline", () => {
  test("recovers key byte 0x2B under documented easy settings", async ({ page }) => {
    await page.goto(".");
    await page.locator("#cpa-seed").fill("1234");
    await page.locator("#cpa-noise").fill("30"); // sigma = 3.0
    await page.locator("#cpa-traces").fill("2500");
    await page.locator("#cpa-run").click();

    await expect(page.locator("#cpa-verdict")).toContainText("Key byte leaked");
    await expect(page.locator("#cpa-recovered")).toContainText("0x2B");
    // The cryptographic-result indicator stays factual even as the key leaks.
    await expect(page.locator("#cpa-cipher")).toContainText("AES-128 encryption: correct");
    // Functional output and the model assumption must not imply timing safety.
    await expect(page.locator("#cpa-cipher")).toContainText("not a constant-time implementation");
    await expect(page.locator("#cpa-verdict")).toContainText("simulated power traces");
    await expect(page.getByText("Constant-time execution is a model assumption.", { exact: false })).toBeVisible();
    await expect(page.getByRole("link", { name: "BearSSL: Constant-Time Crypto" })).toHaveAttribute("href", "https://www.bearssl.org/constanttime.html");
  });

  test("more traces separate the spike (verdict flips as N climbs)", async ({ page }) => {
    await page.goto(".");
    await page.locator("#cpa-seed").fill("1234");
    await page.locator("#cpa-noise").fill("100"); // sigma = 10, a hard regime
    await page.locator("#cpa-traces").fill("10");
    await page.locator("#cpa-run").click();
    await expect(page.locator("#cpa-verdict")).toContainText("Not yet recovered");

    await page.locator("#cpa-traces").fill("5000");
    await page.locator("#cpa-run").click();
    await expect(page.locator("#cpa-verdict")).toContainText("Key byte leaked");
  });

  test("a fresh seed still recovers the same byte (not a one-sample fluke)", async ({ page }) => {
    await page.goto(".");
    await page.locator("#cpa-noise").fill("30");
    await page.locator("#cpa-traces").fill("3000");
    await page.locator("#cpa-seed").fill("42");
    await page.locator("#cpa-run").click();
    await expect(page.locator("#cpa-recovered")).toContainText("0x2B");
  });
});

test.describe("Misalignment — two simulated trials", () => {
  test("the resynchronized fixture ranks the configured byte first", async ({ page }) => {
    await page.goto(".");
    await page.locator("#align-run").click();
    await expect(page.locator("#align-verdict")).toContainText("Jittered trial");

    await page.locator("#align-fix").click();
    await expect(page.locator("#align-verdict")).toContainText("Configured byte ranked first");
  });
});

test.describe("Countermeasures", () => {
  test("the masking trial is unresolved; the baseline ranks the configured byte first", async ({ page }) => {
    await page.goto(".");
    await page.locator("#cm-masking").check();
    await page.locator("#cm-run").click();
    await expect(page.locator("#cm-verdict")).toContainText("Configured byte did not rank first");
    await expect(page.locator("#cm-note")).toContainText("second-order", { ignoreCase: true });

    await page.locator("#cm-none").check();
    await page.locator("#cm-run").click();
    await expect(page.locator("#cm-verdict")).toContainText("Configured byte ranked first");
  });
});

test.describe("Simulated cache-line exhibit", () => {
  test("contrasts an indexed line with uniform access without claiming key recovery", async ({ page }) => {
    await page.goto(".");
    await page.locator("#cache-plaintext").fill("00");
    await page.locator("#cache-run").click();
    await expect(page.locator("#cache-indexed-result"))
      .toContainText("16 possible key bytes: 0x20–0x2F");
    await expect(page.locator("#cache-uniform-result"))
      .toContainText("all 256 possible key bytes");
    await expect(page.locator("#cache-status"))
      .toContainText("does not identify that byte uniquely");

    await page.locator("#cache-plaintext").fill("FF");
    await page.locator("#cache-run").click();
    await expect(page.locator("#cache-indexed-result"))
      .toContainText("line (13)");
    await expect(page.locator("#cache-uniform-result"))
      .toContainText("all 256 possible key bytes");
    await expect(page.locator("#cache-model"))
      .toContainText("not a browser timing measurement");
    await expect(page.locator("#cache-model a[href='https://eprint.iacr.org/2005/271']"))
      .toBeVisible();

    await page.locator("#cache-plaintext").fill("GG");
    await page.locator("#cache-run").click();
    await expect(page.locator("#cache-status"))
      .toContainText("Enter one hexadecimal byte");
  });
});

test.describe("Reproducibility", () => {
  test("a permalink restores the exact figure state", async ({ page }) => {
    await page.goto(".");
    await page.evaluate(() => {
      location.hash = "#traces=1230&noise=5&seed=7";
    });
    await page.reload();
    await expect(page.locator("#cpa-traces")).toHaveValue("1230");
    await expect(page.locator("#cpa-seed")).toHaveValue("7");
    await expect(page.locator("#cpa-noise")).toHaveValue("50"); // sigma 5 -> slider 50
    await expect(page.locator("#cpa-verdict")).not.toBeEmpty();
  });

  test("freeze captures a baseline for comparison", async ({ page }) => {
    await page.goto(".");
    await page.locator("#cpa-run").click();
    await page.locator("#cpa-freeze").click();
    await expect(page.locator("#cpa-repro-status")).toContainText("Froze");
  });

  test("example CSV round-trips through the real import pipeline and recovers 0x2B", async ({ page }) => {
    await page.goto(".");
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.locator("#import-example").click(),
    ]);
    const path = await download.path();
    await page.locator("#import-file").setInputFiles(path);
    await expect(page.locator("#import-status")).toContainText("imported traces");
    await expect(page.locator("#import-recovered")).toContainText("0x2B");
  });
});

test.describe("Chrome", () => {

  test("major panels fit a narrow mobile viewport without horizontal scroll", async ({ page }) => {
    await page.setViewportSize({ width: 380, height: 900 });
    await page.goto(".");
    await expect(page.locator("#app main")).toBeVisible();
    await expect(page.locator(".cl-hero-title")).toBeVisible();
    await expect(page.locator("#cpa-canvas")).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(2);
  });
});
