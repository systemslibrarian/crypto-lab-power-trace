import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

async function mountFixture(page: import("@playwright/test").Page, sections: readonly string[], topScores = [0.9, 0.8], competingByte = 1) {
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
        scores[${competingByte}] = ${topScores[0]};
        scores[0x2b] = ${topScores[1]};
        const ranking = Array.from({length: 256}, (_, i) => i).sort((a, b) => scores[b] - scores[a]);
        return {scores, ranking, best: ranking[0]};
      }
      export function cpaSeparation() { return []; }
      export const cpaFromArrays = cpaAttack;
    `,
  }));
  await page.route("**/src/attack/align.ts", route => route.fulfill({
    contentType: "text/javascript",
    body: `
      export function alignTraces() { return { aligned: [] }; }
      export function withTraces() { return {}; }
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

for (const [label, scores] of [["flat", [0, 0]], ["tied", [0.9, 0.9]]] as const) {
  test(`an ${label === "flat" ? "all-zero" : "equal-leading"} score fixture yields no import candidate`, async ({ page }) => {
    await mountFixture(page, ["importSection"], [...scores]);
    await page.locator("#import-file").setInputFiles({
      name: "measurements.csv", mimeType: "text/csv", buffer: Buffer.from("1,7\n2,7\n3,7\n"),
    });
    await expect(page.locator("#import-status")).toContainText("Inconclusive");
    await expect(page.locator("#import-recovered")).toBeEmpty();
    await expect(page.locator("#import-canvas")).toHaveAttribute("aria-label", /Inconclusive/);
  });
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

test("a tied first-place score stays unresolved in the simulated display and JSON", async ({ page }) => {
  await mountFixture(page, ["cpaSection"], [0.6, 0.6], 0x80);
  await expect(page.locator("#cpa-verdict")).toContainText("Inconclusive");
  await expect(page.locator("#cpa-canvas")).toHaveAttribute("aria-label", /no unique leading score/i);
  await expect(page.locator("#cpa-recovered .byte-box")).toHaveText("—");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.locator("#cpa-json").click(),
  ]);
  let json = "";
  for await (const chunk of await download.createReadStream()) json += chunk.toString();
  expect(JSON.parse(json).result).toMatchObject({
    recovered: false, recovered_byte_hex: null, true_byte_rank: 1,
  });
  const scan = await new AxeBuilder({ page }).include("#cpa-verdict")
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(scan.violations).toEqual([]);
});

test("switching trace files retires the displayed result and any delayed read", async ({ page }) => {
  await page.addInitScript(() => {
    const readText = File.prototype.text;
    File.prototype.text = async function () {
      if (this.name === "delayed.csv") {
        document.documentElement.dataset.delayedRead = "started";
        await new Promise<void>((resolve) => {
          window.addEventListener("release-test-file", () => resolve(), { once: true });
        });
      }
      const content = await readText.call(this);
      if (this.name === "delayed.csv") {
        setTimeout(() => { document.documentElement.dataset.delayedRead = "finished"; });
      }
      return content;
    };
  });
  await mountFixture(page, ["importSection"]);
  const input = page.locator("#import-file");
  const summary = page.locator("#import-recovered");
  const chart = page.locator("#import-canvas");
  const upload = (name: string, content: string) => input.setInputFiles({
    name, mimeType: "text/csv", buffer: Buffer.from(content),
  });
  const valid = "plaintext_byte,s0,s1\n9,3,4\n10,5,6\n";
  await upload("example.csv", valid);
  await expect(summary).toContainText("Top candidate");

  await upload("delayed.csv", valid);
  await expect(page.locator("html")).toHaveAttribute("data-delayed-read", "started");
  await expect(summary).toBeEmpty();
  await expect(chart).toHaveAttribute("aria-label", "No result for the current trace file.");
  await upload("bad.csv", "0x1G,,2\n9,3,4\n10,5,6\n");
  await expect(page.locator("#import-status")).toContainText("Row 1: plaintext byte must be");
  await page.evaluate(() => window.dispatchEvent(new Event("release-test-file")));
  await expect(page.locator("html")).toHaveAttribute("data-delayed-read", "finished");
  await expect(page.locator("#import-status")).toContainText("Could not read that file");
  await expect(summary).toBeEmpty();
  await expect(chart).toHaveAttribute("aria-label", "No result for the current trace file.");
  const scan = await new AxeBuilder({ page }).include("main")
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(scan.violations).toEqual([]);
});

test("countermeasure verdict follows supplied evidence and clears on mode change", async ({ page }) => {
  await mountFixture(page, ["countermeasuresSection"]);
  await page.locator("#cm-hiding").check();
  await page.locator("#cm-run").click();
  const verdict = page.locator("#cm-verdict");
  await expect(verdict).toContainText("did not rank first (rank #2)");
  await expect(page.locator("#cm-note")).toContainText("one trace count and one seed");
  await page.locator("#cm-masking").check();
  await expect(verdict).toBeEmpty();
  await expect(page.locator("#cm-canvas")).toHaveAttribute("aria-label", "No result for the selected countermeasure.");
  await page.locator("#cm-run").click();
  await expect(page.locator("#cm-note")).toContainText("nonzero sample correlations");
  const scan = await new AxeBuilder({ page }).include("main")
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(scan.violations).toEqual([]);
});

for (const [scores, expected] of [
  [[0.9, 0.9], "Inconclusive: no unique leading score"],
  [[0.8, 0.9], "Configured byte ranked first in this trial"],
] as const) {
  test(`the countermeasure verdict reflects supplied scores ${scores.join(", ")}`, async ({ page }) => {
    await mountFixture(page, ["countermeasuresSection"], [...scores]);
    await page.locator("#cm-run").click();
    await expect(page.locator("#cm-verdict")).toContainText(expected);
    await expect(page.locator("#cm-canvas")).toHaveAttribute("aria-label", new RegExp(expected));
  });
}

test("misalignment verdict reports this trial and treats a tied score as inconclusive", async ({ page }) => {
  await mountFixture(page, ["misalignSection"], [0.3, 0.6]);
  await page.locator("#align-run").press("Enter");
  await expect(page.locator("#align-verdict")).toContainText("Configured byte ranked first");
  await expect(page.locator("#align-verdict")).toContainText("Traces can share a shift");
  await expect(page.locator("#align-canvas")).toHaveAttribute("aria-label", /Jittered trial: Configured byte ranked first/);
  const scan = await new AxeBuilder({ page }).include("main")
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(scan.violations).toEqual([]);
});

test("resynchronizing a tied fixture does not establish a successful result", async ({ page }) => {
  await mountFixture(page, ["misalignSection"], [0.6, 0.6]);
  await page.locator("#align-fix").press("Enter");
  await expect(page.locator("#align-verdict")).toContainText("Inconclusive — no unique leading score");
  await expect(page.locator("#align-canvas")).toHaveAttribute("aria-label", /Resynchronized trial: Inconclusive/);
  await expect(page.locator("#align-verdict")).toHaveClass(/neutral/);
});
