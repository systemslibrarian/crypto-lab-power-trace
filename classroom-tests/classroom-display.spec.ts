import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

async function mountFixture(page: import("@playwright/test").Page, sections: readonly string[]) {
  // Use the production display with a supplied trace. The test exercises UI
  // state and accessibility independently of the other exhibit computations.
  await page.route("**/src/main.ts", route => route.fulfill({
    contentType: "text/javascript",
    body: `import { ${sections.join(", ")} } from "./ui/ui.ts";
      document.querySelector("main").append(${sections.map(name => `${name}()`).join(", ")});`,
  }));
  await page.route("**/src/spa/modexp.ts", route => route.fulfill({
    contentType: "text/javascript",
    body: `
      export function spaExponentiate() { return { bits: [1], ops: [], value: 3n }; }
      export function readExponentFromOps() { return { bits: [1], value: 1n }; }
    `,
  }));
  await page.route("**/src/leakage/traces.ts", route => route.fulfill({
    contentType: "text/javascript",
    body: "export function generateTraces() { return {}; }",
  }));
  await page.route("**/src/attack/cpa.ts", route => route.fulfill({
    contentType: "text/javascript",
    body: `
      export function cpaAttack() {
        const scores = new Float64Array(256);
        scores[1] = 0.9;
        scores[0x2b] = 0.8;
        const ranking = [1, 0x2b, ...Array.from({length: 256}, (_, i) => i).filter(i => i !== 1 && i !== 0x2b)];
        return {scores, ranking, best: 1};
      }
      export function cpaSeparation() { return []; }
      export const cpaFromArrays = cpaAttack;
    `,
  }));
  await page.route("**/src/attack/dpa.ts", route => route.fulfill({
    contentType: "text/javascript",
    body: `
      export function dpaAttack() { return { scores: new Float64Array(256), best: 1 }; }
      export function minTracesToRecover() { return null; }
    `,
  }));
  await page.route("**/classroom-fixture.html", route => route.fulfill({
    contentType: "text/html",
    body: '<!doctype html><html lang="en"><title>Classroom display</title><main></main><script type="module" src="./src/main.ts"></script></html>',
  }));
  await page.goto("./classroom-fixture.html");
}

test("editing an exponent clears the complete prior display", async ({ page }) => {
  await mountFixture(page, ["spaSection"]);
  const exponent = page.locator("#spa-exp");
  await exponent.fill("1");
  await page.locator("#spa-run").click();
  await expect(page.locator("#spa-bits .bit")).toHaveCount(1);
  await expect(page.locator("#spa-table summary")).toBeVisible();
  await expect(page.locator("#spa-canvas")).toHaveAttribute("aria-label", /1-bit exponent/);

  await exponent.fill("");
  await expect(page.locator("#spa-bits")).toBeEmpty();
  await expect(page.locator("#spa-table")).toBeEmpty();
  await expect(page.locator("#spa-canvas")).toHaveAttribute("aria-label", /No trace for the current exponent/);
  await expect(page.locator("#spa-status")).toContainText("No trace for the current exponent");
  await page.locator("#spa-run").click();
  await expect(page.locator("#spa-status")).toContainText("Enter a non-negative integer");
  await expect(page.locator("#spa-table")).toBeEmpty();
  const scan = await new AxeBuilder({ page }).include("main")
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(scan.violations).toEqual([]);
});

test("a competing guess and capped comparisons stay unresolved", async ({ page }) => {
  await mountFixture(page, ["cpaSection", "noiseSection", "dpaCpaSection"]);
  await expect(page.locator("#cpa-verdict")).toContainText("The top guess is 0x01");
  await expect(page.locator("#cpa-verdict")).toContainText("The configured byte ranks #2");
  await expect(page.locator("#cpa-recovered .byte-box")).toHaveText("—");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.locator("#cpa-json").click(),
  ]);
  const stream = await download.createReadStream();
  let json = "";
  for await (const chunk of stream) json += chunk.toString();
  const { result } = JSON.parse(json);
  expect(result).toMatchObject({ recovered: false, recovered_byte_hex: null, true_byte_rank: 2 });
  await page.locator("#noise-run").click();
  await expect(page.locator("#noise-status")).toContainText("No tested setting reached rank one");
  await page.locator("#dpacpa-run").click();
  await expect(page.locator("#dpacpa-status")).toContainText("no rank-one result observed through the 8,000-trace cap");
});
