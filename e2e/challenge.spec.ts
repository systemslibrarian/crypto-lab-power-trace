import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const program = (path: string): string =>
  readFileSync(new URL(`../python/${path}`, import.meta.url), 'utf8');

/* ---------- This lab ---------- */

const LAB = {
  kind: 'Recover',
  level: 'Advanced',
  kit: 'power-trace-python-kit.zip',
  reading: '#further-reading',
  readingItems: 2,
  define: 'def recover(oracle) -> bytes:',
  /** Programs that break a rule of the game, and words the error must contain. */
  misuse: [
    { body: 'return "2b7e"', says: /must return the two key bytes as bytes/ },
    { body: 'return bytes([43])', says: /exactly 2 bytes, key byte 0 and then key byte 1, but it returned 1/ },
    { body: 'oracle.traces("100")', says: /oracle\.traces\(count\) needs one whole number, 1 or more/ },
    { body: 'oracle.traces(0)', says: /oracle\.traces\(count\) needs one whole number, 1 or more/ },
    { body: '[oracle.traces(100) for _ in range(6)]', says: /allows 500 traces in total, and this call brings your total to 600/ },
    { body: '[oracle.info() for _ in range(9)]', says: /at most 8 calls/ },
  ],
};

/** A copy of the solution with one line changed. It must really be a change. */
function change(source: string, before: string, after: string): string {
  if (source.split(before).length !== 2) throw new Error(`the control cannot be made: the solution does not contain once: ${before}`);
  return source.replace(before, after);
}

const SOLUTION = program('solutions/unprotected.py');

/**
 * The solution uses 400 traces. By theory (a bound over all wrong guesses) it loses fewer than
 * 1 game in 100,000. The control predicts the 1-bits of plaintext XOR guess and leaves out the
 * S-box. Then the right key byte does not fit better than others: about 1 game in 100,000 is won.
 */
const EXERCISES = [
  {
    id: 'power-trace-unprotected',
    starter: program('starters/unprotected.py'),
    solution: SOLUTION,
    control: change(SOLUTION, 'sbox[plaintext[index] ^ guess]', 'plaintext[index] ^ guess'),
    controlSays: 'These are not the key bytes',
  },
];

test.describe('Python Challenge, this lab', () => {
  test.describe.configure({ timeout: 180_000 });

  /**
   * The second exercise is the masked chip. Its worked program is the solution of the first exercise,
   * unchanged, and it is meant to lose: it wins 1 game in 65,536. The shared loop below expects
   * every listed solution to win.
   */
  test('power-trace-masked: the first solution wins no game against the masked chip, and the panel says why', async ({ page }) => {
    await page.goto('./#challenge');
    await page.locator('#student-exercise').selectOption('power-trace-masked');
    await expect(page.locator('#student-code')).toHaveValue(FIRST.starter);
    expect(await wins(page, FIRST.starter)).toBe(0);
    await expect(page.locator('#student-trial')).toContainText('Your program used 100 traces.');
    expect(await wins(page, SOLUTION)).toBe(0);
    await expect(page.locator('#student-trial')).toContainText('These are not the key bytes');
    await expect(page.locator('#student-trial')).toContainText('Your program used 400 traces. Every S-box output was masked');
    await expect(page.locator('#student-success')).toHaveText(/^0/);

    await page.locator('#student-worked summary').click();
    await expect(page.locator('#student-worked-code')).toHaveText(SOLUTION);
    await expect(page.locator('#student-reference-values')).toContainText('1 game in 65,536');
  });

  test('the result says how many traces a program used, and 20 traces are too few', async ({ page }) => {
    await page.goto('./#challenge');
    expect(await wins(page, SOLUTION)).toBe(10);
    await expect(page.locator('#student-trial')).toContainText('Both key bytes recovered');
    await expect(page.locator('#student-trial')).toContainText('Your program used 400 traces.');
    // By simulation, 20 traces win fewer than 1 game in 100, so 10 games hold more than 3 wins about once in 1,000,000 runs.
    expect(await wins(page, change(SOLUTION, 'TRACES = 400', 'TRACES = 20'))).toBeLessThanOrEqual(3);
    await expect(page.locator('#student-trial')).toContainText('Your program used 20 traces.');
  });

  /** Distance in pixels from the bottom of the sticky site header to the top of the panel. */
  const belowHeader = (page: Page): Promise<number> => page.evaluate(() =>
    document.querySelector('#challenge')!.getBoundingClientRect().top
      - document.querySelector('.cl-topbar')!.getBoundingClientRect().bottom);

  test('the panel arrives late, and every Challenge link shows its title below the site header', async ({ page, context }) => {
    // As on a slow connection: the page must scroll after the panel has its height.
    await context.route('**/student-challenge-*.js', async (route) => {
      await new Promise((resolve) => { setTimeout(resolve, 700); });
      await route.continue();
    });
    const requested: string[] = [];
    page.on('request', (request) => { requested.push(request.url()); });
    await page.goto('.');
    await expect(page.locator('#cpa-verdict')).not.toBeEmpty();
    await page.waitForTimeout(500);
    expect(requested.filter((url) => url.includes('student-challenge-'))).toEqual([]);

    await page.locator('.challenge-callout a').click();
    await expect(page.locator('#student-code')).toBeVisible();
    await expect.poll(() => belowHeader(page)).toBeLessThan(40);
    expect(await belowHeader(page)).toBeGreaterThanOrEqual(0);
    await page.locator('#student-share').click();
    const shareLink = await page.locator('#student-share-link').inputValue();

    for (const url of ['./#challenge', shareLink]) {
      const other = await context.newPage();
      await other.goto(url);
      await expect(other.locator('#student-code')).toBeVisible();
      await expect.poll(() => belowHeader(other)).toBeLessThan(40);
      expect(await belowHeader(other)).toBeGreaterThanOrEqual(0);
      await other.close();
    }
  });

  test('the panel loads when a reader scrolls to it, and does not pull the page back later', async ({ page }) => {
    await page.goto('.');
    await expect(page.locator('#student-code')).toHaveCount(0);
    await page.locator('#further-reading').scrollIntoViewIfNeeded();
    await expect(page.locator('#student-code')).toBeAttached();
    await page.locator('#student-code').fill('# my own program');
    await page.locator('.challenge-callout a').click();
    await expect(page).toHaveURL(/#challenge$/);
    // Both waits run on the page's own clock, so the click has been handled before the reader moves on.
    await page.evaluate(() => new Promise((resolve) => { setTimeout(resolve, 300); }));
    await page.evaluate(() => new Promise((resolve) => { scrollTo(0, 0); setTimeout(resolve, 300); }));
    expect(await page.evaluate(() => scrollY)).toBe(0);
    // The sliders of Exhibit 2 write their figure into the address. The program stays.
    await page.locator('#cpa-traces').fill('300');
    await expect(page).toHaveURL(/#traces=300&/);
    await expect(page.locator('#student-code')).toHaveValue('# my own program');
  });

  test('a Challenge link keeps its address, and a figure link can still be copied', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.goto('.');
    await expect(page).toHaveURL(/#traces=400&noise=3&seed=1234$/);
    await page.goto('about:blank');
    await page.goto('./#challenge');
    await expect(page.locator('#student-code')).toBeVisible();
    await expect(page.locator('#cpa-verdict')).not.toBeEmpty();
    await expect(page).toHaveURL(/#challenge$/);
    await page.locator('#cpa-link').click();
    await expect(page.locator('#cpa-repro-status')).toContainText('Copied a permalink');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/#traces=400&noise=3&seed=1234$/);
  });

  test('when the panel itself cannot be loaded, the page says so', async ({ page }) => {
    await page.route('**/student-challenge-*.js', (route) => route.abort());
    await page.goto('.');
    await expect(page.locator('#challenge').getByRole('alert')).toHaveCount(0);
    await page.goto('./#challenge');
    await expect(page.locator('#challenge').getByRole('alert')).toHaveText(
      'The Challenge could not be loaded. Check your connection, then reload this page.',
    );
    await expect(page.locator('#challenge').getByRole('alert')).toBeInViewport();
  });
});

/* ---------- The same in every lab ---------- */

const FIRST = EXERCISES[0]!;
const RUNTIME = { timeout: 120_000 };

/** Start a run and wait for that run, not an earlier one, to finish. */
async function run(page: Page, source: string, trials = 10): Promise<string> {
  const state = page.locator('#student-state');
  const previous = await state.getAttribute('data-run-id');
  await page.locator('#student-code').fill(source);
  await page.locator('#student-trials').fill(String(trials));
  await page.locator('#student-run').click();
  await expect(state).not.toHaveAttribute('data-run-id', previous ?? '', RUNTIME);
  await expect(state).toHaveAttribute('data-state', /^(complete|error)$/, RUNTIME);
  return (await state.getAttribute('data-state'))!;
}

async function wins(page: Page, source: string, trials = 10): Promise<number> {
  const state = await run(page, source, trials);
  expect(state, await page.locator('#student-state').innerText()).toBe('complete');
  await expect(page.locator('#student-completed')).toHaveText(String(trials));
  return Number(await page.locator('#student-wins').textContent());
}

async function expectError(page: Page, source: string, says: string | RegExp): Promise<void> {
  expect(await run(page, source)).toBe('error');
  await expect(page.locator('#student-state')).toContainText(says);
  await expect(page.locator('#student-wins')).toHaveText('0');
}

test.describe('Python Challenge', () => {
  test.describe.configure({ timeout: 180_000 });

  test('the panel has the shared layout and loads no Python before the first run', async ({ page }) => {
    const runtimeRequests: string[] = [];
    page.on('request', (request) => {
      if (request.url().includes('/pyodide/')) runtimeRequests.push(request.url());
    });
    await page.goto('.');
    await expect(page.locator('.cl-hero + .challenge-callout a')).toHaveText(
      '🎯 Challenge — write your own attack in Python and measure it →',
    );
    await page.locator('.challenge-callout a').click();
    await expect(page).toHaveURL(/#challenge$/);
    await expect(page.locator('#challenge h2').first()).toHaveText('Challenge');
    await expect(page.locator('#challenge h2').first()).toBeInViewport();
    await expect(page.locator('.challenge-kind')).toHaveText(LAB.kind);
    await expect(page.locator('.challenge-level')).toHaveText(LAB.level);
    // The panel stands after every exhibit and before the page's footer and its reading list.
    expect(await page.evaluate((reading) => {
      const panel = document.querySelector('#challenge')!;
      const before = (selector: string) =>
        Boolean(panel.compareDocumentPosition(document.querySelector(selector)!) & Node.DOCUMENT_POSITION_FOLLOWING);
      return { count: document.querySelectorAll('#challenge').length, footer: before('footer'), reading: before(reading) };
    }, LAB.reading)).toEqual({ count: 1, footer: true, reading: true });
    // The reading list keeps every entry that it had. Later additions are welcome.
    expect(await page.locator(`${LAB.reading} li`).count()).toBeGreaterThanOrEqual(LAB.readingItems);
    await expect(page.locator('#challenge')).toHaveAttribute('data-runner-release', '2026.12.10.1');
    await expect(page.locator('#challenge')).toHaveAttribute('data-pyodide-version', '314.0.8');
    expect(
      await page.locator('[data-challenge-part]').evaluateAll((nodes) =>
        nodes.map((node) => (node as HTMLElement).dataset.challengePart),
      ),
    ).toEqual(['title', 'goal', 'intro', 'reference', 'editor', 'execution', 'results', 'solution', 'share', 'kit']);

    for (const exercise of EXERCISES) {
      if (EXERCISES.length > 1) await page.locator('#student-exercise').selectOption(exercise.id);
      await expect(page.locator('#student-code')).toHaveValue(exercise.starter);
      expect(exercise.starter).toContain(LAB.define);
    }
    const kit = page.locator('#student-python-kit a');
    await expect(kit).toHaveAttribute('href', LAB.kit);
    const file = await page.request.get(new URL(LAB.kit, page.url()).href);
    expect(file.status()).toBe(200);
    expect((await file.body()).subarray(0, 2).toString()).toBe('PK');
    expect(runtimeRequests).toEqual([]);
  });

  test('earlier Challenge links open the same panel', async ({ page }) => {
    for (const anchor of ['student-adversary', 'attack-challenge']) {
      await page.goto(`./#${anchor}`);
      await expect(page).toHaveURL(/#challenge$/);
      await expect(page.locator('#challenge h2').first()).toBeInViewport();
    }
    await page.evaluate(() => { location.hash = '#attack-challenge'; });
    await expect(page).toHaveURL(/#challenge$/);
  });

  for (const exercise of EXERCISES) {
    test(`${exercise.id}: the solution wins every game, the starter and the control win none`, async ({ page }) => {
      await page.goto('./#challenge');
      if (EXERCISES.length > 1) await page.locator('#student-exercise').selectOption(exercise.id);
      expect(await wins(page, exercise.starter)).toBe(0);
      expect(await wins(page, exercise.control)).toBe(0);
      await expect(page.locator('#student-trial')).toContainText(exercise.controlSays);
      expect(await wins(page, exercise.solution)).toBe(10);
      await expect(page.locator('#student-success')).toHaveText(/100/);

      // The solution on the page is the program that was just measured.
      await page.locator('#student-worked summary').click();
      await expect(page.locator('#student-worked-code')).toHaveText(exercise.solution);
      await page.locator('#student-load-worked').click();
      await expect(page.locator('#student-code')).toHaveValue(exercise.solution);
    });
  }

  test('a result stays until the program really changes, and every run is new', async ({ page }) => {
    await page.goto('./#challenge');
    const state = page.locator('#student-state');
    expect(await wins(page, FIRST.solution)).toBe(10);
    const first = (await state.getAttribute('data-run-id'))!;
    await page.locator('#student-code').dispatchEvent('input');
    await page.locator('#student-trials').dispatchEvent('input');
    await expect(state).toHaveAttribute('data-state', 'complete');
    await expect(state).toHaveAttribute('data-run-id', first);

    await page.locator('#student-code').fill(`${FIRST.solution}\n# a real change\n`);
    await expect(state).toHaveAttribute('data-state', 'retired');
    await expect(state).toContainText('Run again');

    await page.locator('#student-run').click();
    await expect(state).not.toHaveAttribute('data-run-id', first);
    const second = (await state.getAttribute('data-run-id'))!;
    await page.locator('#student-run').dispatchEvent('click');
    await expect(state).toHaveAttribute('data-state', 'complete', RUNTIME);
    await expect(state).toHaveAttribute('data-run-id', second);
  });

  test('breaking a rule of the game is an error, never a win, and the next run is clean', async ({ page }) => {
    await page.goto('./#challenge');
    for (const { body, says } of LAB.misuse) {
      await expectError(page, `${LAB.define}\n    ${body}\n`, says);
    }
    expect(await wins(page, FIRST.solution)).toBe(10);
  });

  test('exceptions, missing answers and endless loops are named, and the next run is clean', async ({ page }) => {
    await page.goto('./#challenge');
    await expectError(page, `${LAB.define}\n    raise RuntimeError("student marker")\n`, 'student marker');
    await expectError(page, `${LAB.define}\n    pass\n`, 'finished without returning anything');
    await expectError(page, `${LAB.define}\n    while True:\n        pass\n`, 'exceeded its 4000 ms time limit');
    expect(await wins(page, FIRST.solution)).toBe(10);
  });

  test('when Python cannot load, the page says so and still offers the kit', async ({ page }) => {
    await page.route('**/pyodide/**', (route) => route.abort());
    await page.goto('./#challenge');
    await expectError(page, FIRST.solution, 'Python could not be loaded');
    await expect(page.locator('#student-python-kit a')).toBeVisible();
  });

  test('shared links carry the program without running it, and bad links are refused', async ({ page, context }) => {
    await page.goto('./#challenge');
    await page.locator('#student-code').fill(FIRST.control);
    await page.locator('#student-share').click();
    const link = await page.locator('#student-share-link').evaluate((node) =>
      (node as HTMLInputElement).value || (node as HTMLAnchorElement).href || node.textContent || '',
    );
    expect(link).toContain('#share=');

    await page.locator('#student-code').fill(`# ${'x'.repeat(9000)}\n${FIRST.control}`);
    await page.locator('#student-share').click();
    await expect(page.locator('#student-share-status')).toContainText('too long to share as a link');
    await expect(page.locator('#student-share-link')).toBeHidden();

    for (const [url, opened] of [[link, true], [`${page.url().split('#')[0]}#share=not-really-base64!!`, false]] as const) {
      const other = await context.newPage();
      const requested: string[] = [];
      other.on('request', (request) => requested.push(request.url()));
      await other.goto(url);
      if (opened) await expect(other.locator('#student-code')).toHaveValue(FIRST.control);
      else await expect(other.locator('#student-share-status')).toContainText('damaged');
      await expect(other.locator('#student-completed')).toHaveText('0');
      expect(requested.some((request) => request.includes('/pyodide/'))).toBe(false);
      await other.close();
    }
  });

  for (const [name, width] of [['desktop', 1280], ['phone', 380], ['small phone', 320]] as const) {
    test(`the finished panel passes axe and fits a ${name} screen`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('./#challenge');
      expect(await wins(page, FIRST.solution)).toBe(10);
      await page.locator('#student-worked summary').click();
      const results = await new AxeBuilder({ page }).include('#challenge').include(LAB.reading).analyze();
      expect(results.violations).toEqual([]);
      const tooWide = await page.locator(`#challenge, ${LAB.reading}`).evaluateAll((nodes) =>
        nodes.filter((node) => node.scrollWidth > node.clientWidth + 1).map((node) => node.id),
      );
      expect(tooWide).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    });
  }
});

test("a reader who lands below the Challenge still gets its panel", async ({ page }) => {
  // On a phone the reading list alone is taller than the screen, so the end of the page is well past the
  // Challenge. An observer reports only changes, so one that watched the Challenge alone stayed silent here.
  await page.setViewportSize({ width: 390, height: 600 });
  await page.goto(".");
  await expect(page.locator(".scripture-footer")).toBeAttached();
  await page.waitForLoadState("networkidle");
  await expect(page.locator("#student-code")).toHaveCount(0);
  const below = await page.evaluate(() => {
    document.querySelector(".scripture-footer")!.scrollIntoView({ block: "end", behavior: "instant" });
    return -document.querySelector("#challenge")!.getBoundingClientRect().bottom;
  });
  expect(below, "the jump lands farther below the Challenge than its loading margin").toBeGreaterThan(600);
  await expect(page.locator("#student-code")).toHaveCount(1, { timeout: 60_000 });
});
