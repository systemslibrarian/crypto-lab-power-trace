import "../../styles/main.css";
import { el, hex, fmt } from "./dom";
import { bindChart, initCanvasTheming } from "./canvas";
import { drawGuessPlot, drawSeparation, drawNoiseCurve, drawSpaTrace } from "./charts";
import { cacheSection } from "./cache";
import { exhibitStrip, markCurrentExhibit, type StripItem } from "./strip";
import { isChallengeLink } from "../challenge-link";
import { hexToBytes } from "../aes/aes";
import { generateTraces, type TraceSet } from "../leakage/traces";
import { cpaAttack, cpaSeparation, cpaFromArrays, type CpaResult } from "../attack/cpa";
import { dpaAttack, minTracesToRecover } from "../attack/dpa";
import { alignTraces, withTraces } from "../attack/align";
import { spaExponentiate, readExponentFromOps } from "../spa/modexp";
import {
  parseHashState,
  encodeHashState,
  serializeGuessCsv,
  parseTracesCsv,
  exampleCsv,
  download,
  copyText,
  type CpaFigureState,
} from "./io";

/** The fixed demo target: byte 0 of this AES-128 key (0x2B). */
const DEMO_KEY = hexToBytes("2b7e151628aed2a6abf7158809cf4f3c");
const KEY_BYTE = DEMO_KEY[0];
const MAX_TRACES = 5000;

function geometric(min: number, max: number, count: number): number[] {
  const out: number[] = [];
  const lo = Math.log(min);
  const hi = Math.log(max);
  for (let i = 0; i < count; i++) {
    out.push(Math.round(Math.exp(lo + ((hi - lo) * i) / (count - 1))));
  }
  return Array.from(new Set(out.filter((n) => n >= 2)));
}

function statusRegion(id: string): HTMLParagraphElement {
  return el("p", { id, class: "status-region", role: "status", "aria-live": "polite" });
}

function hasUniqueLeadingScore(result: CpaResult): boolean {
  const best = result.scores[result.best];
  const next = result.scores[result.ranking[1]];
  return Number.isFinite(best) && best > 0 && best - next > 1e-12;
}

function setAria(canvas: HTMLCanvasElement, label: string): void {
  canvas.setAttribute("aria-label", label);
}

/* ===================================================================== */
/* Hero + intro                                                          */
/* ===================================================================== */

function hero(): HTMLElement {
  return el("header", { class: "cl-hero" }, [
    el("div", { class: "cl-hero-main" }, [
      el("h1", { class: "cl-hero-title" }, ["Power Trace"]),
      el("p", { class: "cl-hero-sub" }, ["SPA · DPA · CPA · masking countermeasures"]),
      el("p", { class: "cl-hero-desc" }, [
        "Correlate a Hamming-weight model against simulated traces from real AES-128 intermediate values, and watch one key-byte guess spike out of 256 as the trace count climbs.",
      ]),
    ]),
    el("aside", { class: "cl-hero-why", "aria-label": "Why it matters" }, [
      el("span", { class: "cl-hero-why-label" }, ["WHY IT MATTERS"]),
      el("p", { class: "cl-hero-why-text" }, [
        "Constant-time execution alone cannot prevent power or EM leakage. The simulated AES traces model data-dependent power without modeling timing. The separate modular exponentiation exhibit draws differences in the operation sequence.",
      ]),
    ]),
  ]);
}

function challengeCallout(): HTMLElement {
  return el("aside", { class: "challenge-callout", "aria-label": "Student challenge" }, [
    el("a", { href: "#challenge" }, ["🎯 Challenge — write your own attack in Python and measure it →"]),
  ]);
}

function intro(): HTMLElement {
  return el("section", { class: "panel" }, [
    el("span", { class: "step" }, ["Start here"]),
    el("h2", {}, ["What is a power side-channel?"]),
    el("p", { class: "lead" }, [
      "Switching transistors draws current. Depending on the circuit, power measurements can correlate with the number of bits set or changed. This lesson uses the number of set bits as a simple model of data-dependent leakage.",
    ]),
    el("p", { class: "note" }, [
      "A ",
      el("em", {}, ["timing"]),
      " attack measures how long the secret took. A ",
      el("em", {}, ["power"]),
      " attack measures data-dependent electrical activity. This lab models the second channel under an assumption of constant-time execution. The simulated leak depends on AES intermediate values, not on measured JavaScript timing.",
    ]),
    el("p", { class: "note caveat" }, [
      "The AES-128 and the Pearson correlation on this page are real. The power traces are ",
      el("strong", {}, ["simulated"]),
      " from the cipher's real intermediate values (leakage = Hamming weight of the real S-box output, plus noise). The correlation calculation also applies to measured data. This model’s trace counts apply only to the simulated leakage and noise.",
    ]),
  ]);
}

/* ===================================================================== */
/* SPA — the free win                                                    */
/* ===================================================================== */

export function spaSection(): HTMLElement {
  const BASE = 3n;
  const MOD = 3233n;
  const maxBits = 128;
  const maxInputLength = maxBits + 2;
  const awaitingRun = "No trace for the current exponent. Run the exhibit to render one.";
  const input = el("input", {
    type: "text",
    id: "spa-exp",
    value: "0b110101101",
    "aria-label": "Classroom exponent (decimal, 0x hex, or 0b binary)",
    "aria-describedby": "spa-limit",
    spellcheck: false,
  }) as HTMLInputElement;
  const runBtn = el("button", { id: "spa-run", type: "button" }, ["Draw the simulated trace"]);
  const canvas = el("canvas", { id: "spa-canvas", role: "img", "aria-label": "Simulated square-and-multiply trace (press the button to render)" }) as HTMLCanvasElement;
  const bitRow = el("div", { id: "spa-bits", class: "bit-read" });
  const status = statusRegion("spa-status");
  const table = el("div", { id: "spa-table" });
  const tableRegion = el("div", { class: "tablewrap", role: "region", tabindex: "0", "aria-label": "SPA operation sequence" });
  const tableDetails = el("details", { class: "data" }, [
    el("summary", {}, ["Operation sequence (table)"]),
    tableRegion,
  ]);
  const redraw = bindChart(canvas, 150);

  function clearResult(message: string): void {
    redraw(() => {});
    setAria(canvas, awaitingRun);
    bitRow.replaceChildren();
    table.replaceChildren();
    tableRegion.replaceChildren();
    status.textContent = message;
  }

  function run(): void {
    const entered = input.value.trim();
    if (entered.length > maxInputLength) {
      input.setAttribute("aria-invalid", "true");
      clearResult(`Use at most ${maxInputLength} characters, including any prefix. No trace was drawn.`);
      return;
    }
    if (!/^(?:\+?\d+|0x[\da-f]+|0b[01]+)$/i.test(entered)) {
      input.setAttribute("aria-invalid", "true");
      clearResult("Enter a non-negative integer (decimal, 0x…, or 0b…).");
      return;
    }
    const exp = BigInt(entered);
    if (exp >= (1n << BigInt(maxBits))) {
      input.setAttribute("aria-invalid", "true");
      clearResult(`Use an exponent of at most ${maxBits} bits. No trace was drawn.`);
      return;
    }
    input.removeAttribute("aria-invalid");
    const trace = spaExponentiate(BASE, exp, MOD);
    const recovered = readExponentFromOps(trace.ops);
    redraw((ctx, w, h, c) => drawSpaTrace(ctx, w, h, c, trace.ops));
    setAria(
      canvas,
      `Simulated square-and-multiply trace for a ${trace.bits.length}-bit exponent: ${trace.ops.length} operations drawn with fixed widths, narrow for squares and wide for multiplies.`,
    );

    bitRow.replaceChildren(
      ...trace.bits.map((b, i) =>
        el("div", { class: `bit-cell${b === 1 ? " one" : ""}` }, [
          el("span", { class: "bit" }, [String(b)]),
          el("span", { class: "pat" }, [b === 1 ? "S·M" : "S"]),
          el("span", { class: "pat" }, [`b${i}`]),
        ]),
      ),
    );

    const match = recovered.value === exp;
    status.textContent =
      "Readout from the recorded operation labels. A square followed by a multiply marks 1. A square alone marks 0. " +
      `${recovered.bits.join("")} = ${recovered.value} (decimal). ${match ? "Matches the entered exponent exactly" : "Mismatch"}. ` +
      "The drawing represents the same operation sequence with fixed widths.";

    tableRegion.replaceChildren(
      el("table", {}, [
        el("caption", {}, [`${BASE}^${exp} mod ${MOD} = ${trace.value}`]),
        el("thead", {}, [el("tr", {}, [th("Step"), th("Operation"), th("Bit index (left to right)")])]),
        el("tbody", {}, trace.ops.map((op, i) =>
          el("tr", {}, [
            el("th", { scope: "row" }, [String(i + 1)]),
            td(op.kind),
            td(String(op.bit)),
          ]),
        )),
      ]),
    );
    if (tableDetails.parentElement !== table) table.append(tableDetails);
  }

  input.addEventListener("input", () => {
    input.removeAttribute("aria-invalid");
    clearResult(awaitingRun);
  });
  runBtn.addEventListener("click", run);
  queueMicrotask(run);

  return el("section", { class: "panel" }, [
    el("span", { class: "step" }, ["Exhibit 1 — Simple Power Analysis"]),
    el("h2", {}, ["Read a classroom exponent from an operation log"]),
    el("p", { class: "note" }, [
      "This square-and-multiply example squares on every exponent bit and multiplies only when the bit is 1. The browser records the operation sequence and assigns fixed drawing widths to squares and multiplies. It measures neither time nor electrical activity. The exponent is a classroom input. An RSA private key in its basic form contains the modulus n and the private exponent d (",
      el("a", { href: "https://www.rfc-editor.org/rfc/rfc8017.html#section-3.2" }, ["RFC 8017 §3.2"]),
      "). For more on the arithmetic, see ",
      el("a", { href: "https://systemslibrarian.github.io/crypto-lab-rsa-educational/" }, ["crypto-lab-rsa-educational"]),
      ".",
    ]),
    el("div", { class: "controls" }, [
      el("div", { class: "control-row" }, [
        el("label", { for: "spa-exp" }, ["Classroom exponent"]),
        input,
      ]),
    ]),
    el("p", { class: "note", id: "spa-limit" }, [
      `Enter a non-negative exponent of at most ${maxBits} bits and ${maxInputLength} characters, including any prefix. Leading zeros do not add steps. Zero is drawn as one bit.`,
    ]),
    el("div", { class: "btn-row" }, [runBtn]),
    el("figure", {}, [
      el("figcaption", {}, [
        `Simulated operation trace for 3^exp mod ${MOD}. S = square, M = multiply. Bar widths do not measure elapsed time. The operation table lists every step.`,
      ]),
      canvas,
    ]),
    bitRow,
    status,
    table,
    el("p", { class: "note" }, [
      "This readout starts with operation labels supplied by the simulator. Inferring which operations a real device performed requires separate evidence that its measurements distinguish them. The power analysis exercises model how data values affect the signal. The cache exercise separately models memory addresses.",
    ]),
  ]);
}

/* ===================================================================== */
/* CPA — the headline                                                    */
/* ===================================================================== */

export function cpaSection(): HTMLElement {
  const minTraces = 10;
  const traceSlider = rangeInput("cpa-traces", minTraces, MAX_TRACES, 10, 400);
  const noiseSlider = rangeInput("cpa-noise", 5, 120, 5, 30); // /10 -> 0.5..12.0
  // No `aria-label`. The visible `<label for="cpa-seed">` reads "Trace seed
  // (reproducible figures)"; an `aria-label` overrides it, and this one was
  // worded separately as "Trace-generation seed (for reproducible figures)" —
  // so the accessible name did not contain the visible text, which fails SC
  // 2.5.3 (Label in Name) and means a speech-input user saying what they can see
  // does not reach the control. axe cannot catch this: its
  // `label-content-name-mismatch` rule only covers roles that take their name
  // from their own content, which a form field never does.
  const seedInput = el("input", {
    type: "text",
    id: "cpa-seed",
    value: "1234",
    inputmode: "numeric",
    spellcheck: false,
  }) as HTMLInputElement;
  const traceVal = el("span", { class: "val", id: "cpa-traces-val" });
  const noiseVal = el("span", { class: "val", id: "cpa-noise-val" });
  const runBtn = el("button", { id: "cpa-run", type: "button" }, ["Run the attack"]);

  const canvas = el("canvas", { id: "cpa-canvas", role: "img", "aria-label": "Peak correlation per key-byte guess" }) as HTMLCanvasElement;
  const sepCanvas = el("canvas", { id: "cpa-sep-canvas", role: "img", "aria-label": "Correct-byte vs best-wrong correlation as traces climb" }) as HTMLCanvasElement;
  const sepCaption = el("figcaption", {}, ["Correlation by sampled trace count: configured byte and strongest competing guess"]);
  const drawGuess = bindChart(canvas, 220);
  const drawSep = bindChart(sepCanvas, 180);

  const cipherInd = el("div", { class: "indicator factual", id: "cpa-cipher" });
  const verdictInd = el("div", { class: "indicator neutral", id: "cpa-verdict", role: "status", "aria-live": "polite" });
  const recovered = el("div", { class: "recovered", id: "cpa-recovered" });
  const table = el("div", { id: "cpa-table" });

  // Reproducibility: permalink + freeze-and-compare + export.
  const freezeBtn = el("button", { id: "cpa-freeze", type: "button", class: "secondary" }, ["Freeze current"]);
  const clearBtn = el("button", { id: "cpa-clear-frozen", type: "button", class: "secondary" }, ["Clear frozen"]);
  const linkBtn = el("button", { id: "cpa-link", type: "button", class: "secondary" }, ["Copy figure link"]);
  const jsonBtn = el("button", { id: "cpa-json", type: "button", class: "secondary" }, ["Download JSON"]);
  const csvBtn = el("button", { id: "cpa-csv", type: "button", class: "secondary" }, ["Download CSV"]);
  const repoStatus = statusRegion("cpa-repro-status");
  let frozen: Float64Array | undefined;
  let lastFigure: { settings: CpaFigureState; result: CpaResult } | null = null;
  let keepAddress = isChallengeLink();

  let cache: { noise: number; seed: number; ts: TraceSet } | null = null;
  function tracesFor(noise: number, seed: number): TraceSet {
    if (!cache || cache.noise !== noise || cache.seed !== seed) {
      cache = { noise, seed, ts: generateTraces({ numTraces: MAX_TRACES, key: DEMO_KEY, noise, seed }) };
    }
    return cache.ts;
  }

  function currentSeed(): number {
    const s = parseInt(seedInput.value, 10);
    return Number.isFinite(s) ? s : 1234;
  }

  function render(): void {
    const n = Number(traceSlider.value);
    const noise = Number(noiseSlider.value) / 10;
    traceVal.textContent = String(n);
    noiseVal.textContent = fmt(noise, 1);

    const seed = currentSeed();
    const ts = tracesFor(noise, seed);
    const res = cpaAttack(ts, n);
    const settings = { traces: n, noise, seed };
    lastFigure = { settings, result: res };
    const rank = res.ranking.indexOf(KEY_BYTE) + 1;
    const uniqueLeader = hasUniqueLeadingScore(res);
    const isRecovered = uniqueLeader && res.best === KEY_BYTE;

    // Keep the URL a live permalink to the current figure (no navigation).
    // A link to the Challenge keeps its address until the reader changes the figure.
    if (keepAddress) keepAddress = false;
    else history.replaceState(null, "", encodeHashState(settings));

    drawGuess((ctx, w, h, c) => drawGuessPlot(ctx, w, h, c, { scores: res.scores, trueByte: KEY_BYTE, recovered: isRecovered, frozen }));
    setAria(
      canvas,
      `Peak correlation for all 256 key-byte guesses at ${n} traces. The true byte ${hex(KEY_BYTE)} ` +
        (isRecovered ? `stands alone at correlation ${fmt(res.scores[KEY_BYTE], 2)} — recovered.` :
          !uniqueLeader ? "has no unique leading score to establish recovery." : `ranks #${rank}, not yet separated from the pack.`),
    );

    const sep = cpaSeparation(ts, geometric(minTraces, n, 8));
    drawSep((ctx, w, h, c) => drawSeparation(ctx, w, h, c, sep));
    const singleCheckpoint = sep.length === 1;
    sepCaption.textContent = singleCheckpoint
      ? `One checkpoint at ${n} traces. Increase the trace count to see a series.`
      : "Correlation by sampled trace count: configured byte and strongest competing guess";
    setAria(
      sepCanvas,
      singleCheckpoint
        ? `Single checkpoint at ${n} simulated traces: configured byte peak |r| ${fmt(sep[0].correctScore, 3)}, strongest competing peak |r| ${fmt(sep[0].topWrongScore, 3)}.`
        : `Correlation of the configured byte versus the strongest competing guess at sampled counts through ${n} traces.`,
    );

    // Indicator 1 — the cryptographic result (factual, never "green success").
    cipherInd.replaceChildren(
      el("span", { class: "ind-label" }, ["Cryptographic result"]),
      el("p", { class: "ind-value" }, ["AES-128 encryption: correct ✓"]),
      el("p", { class: "ind-sub" }, [
        "FIPS-197 known-answer tests pass: functional output is checked. This JavaScript AES is not a constant-time implementation; functional correctness does not establish timing safety.",
      ]),
    );

    // Indicator 2 — the security verdict (separate; ALARM tracks integrity, not the return value).
    verdictInd.className = "indicator " + (isRecovered ? "alarm" : "neutral");
    verdictInd.replaceChildren(
      el("span", { class: "ind-label" }, ["Security verdict"]),
      el("p", { class: "ind-value" }, [isRecovered ? "⚠ Key byte leaked" : uniqueLeader ? "Not yet recovered" : "Inconclusive"]),
      el("p", { class: "ind-sub" }, [
        isRecovered
          ? `Byte 0 of the configured AES-128 cipher key ranked first at ${n} simulated power traces. The cipher key supplies the initial AddRoundKey. AES uses the next expanded words in the first numbered round. This is a result from the configured leakage model.`
          : !uniqueLeader ? "There is no unique leading score. The sorted position alone does not establish recovery."
          : `The top guess is ${hex(res.best)} (peak absolute correlation ${fmt(res.scores[res.best], 2)}). The configured byte ranks #${rank} of 256 at ${n} traces.`,
      ]),
    );

    recovered.replaceChildren(
      el("span", { class: "muted" }, ["Recovered byte 0:"]),
      el("span", { class: `byte-box ${isRecovered ? "leaked" : "pending"}` }, [isRecovered ? hex(KEY_BYTE) : "—"]),
      el("span", { class: "stat-line muted" }, [
        `configured byte rank #${rank} of 256 · top guess peak |r| = ${fmt(res.scores[res.best], 3)} · ${n} traces`,
      ]),
    );

    table.replaceChildren(
      el("details", { class: "data" }, [
        el("summary", {}, ["Top 8 key-byte candidates (table)"]),
        el("div", { class: "tablewrap", role: "region", tabindex: "0", "aria-label": "CPA candidate ranking" }, [
          el("table", {}, [
            el("thead", {}, [el("tr", {}, [th("Rank"), th("Guess"), th("Peak |r|"), th("Is key?")])]),
            el(
              "tbody",
              {},
              res.ranking.slice(0, 8).map((g, i) =>
                el("tr", {}, [
                  el("th", { scope: "row" }, [String(i + 1)]),
                  td(hex(g)),
                  td(fmt(res.scores[g], 3)),
                  td(g === KEY_BYTE ? "yes" : "—"),
                ]),
              ),
            ),
          ]),
        ]),
      ]),
    );
  }

  let scheduled = false;
  function schedule(): void {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      render();
    });
  }
  traceSlider.addEventListener("input", () => {
    traceVal.textContent = traceSlider.value;
    schedule();
  });
  noiseSlider.addEventListener("input", () => {
    noiseVal.textContent = fmt(Number(noiseSlider.value) / 10, 1);
    schedule();
  });
  seedInput.addEventListener("change", render);
  runBtn.addEventListener("click", render);

  freezeBtn.addEventListener("click", () => {
    if (!lastFigure) return;
    const { settings, result } = lastFigure;
    frozen = result.scores.slice();
    repoStatus.textContent = `Froze the current curve at ${settings.traces} traces / σ=${fmt(settings.noise, 1)} (seed ${settings.seed}). Move the sliders to compare against it (faint gold overlay).`;
    render();
  });
  clearBtn.addEventListener("click", () => {
    frozen = undefined;
    repoStatus.textContent = "Cleared the frozen baseline.";
    render();
  });
  linkBtn.addEventListener("click", async () => {
    if (!lastFigure) return;
    const url = new URL(location.href);
    url.hash = encodeHashState(lastFigure.settings);
    const ok = await copyText(url.href);
    repoStatus.textContent = ok ? "Copied a permalink to the current simulated curve." : `Permalink: ${url.href}`;
  });
  jsonBtn.addEventListener("click", () => {
    if (!lastFigure) return;
    const { settings, result } = lastFigure;
    const isRecovered = hasUniqueLeadingScore(result) && result.best === KEY_BYTE;
    const payload = {
      lab: "crypto-lab-power-trace",
      attack: "CPA (Brier-Clavier-Olivier 2004)",
      settings,
      target: { key_byte_index: 0, true_byte_hex: hex(KEY_BYTE) },
      result: {
        recovered_byte_hex: isRecovered ? hex(KEY_BYTE) : null,
        recovered: isRecovered,
        true_byte_rank: result.ranking.indexOf(KEY_BYTE) + 1,
        peak_correlation: Number(result.scores[result.best].toFixed(6)),
      },
    };
    download("power-trace-cpa-result.json", JSON.stringify(payload, null, 2), "application/json");
    repoStatus.textContent = "Downloaded the result as JSON (settings + recovered byte + rank).";
  });
  csvBtn.addEventListener("click", () => {
    if (!lastFigure) return;
    download("power-trace-cpa-correlations.csv", serializeGuessCsv(lastFigure.result.scores), "text/csv");
    repoStatus.textContent = "Downloaded the per-guess correlations as CSV (256 rows).";
  });

  // Restore figure state from a shared permalink, if present.
  const restored = parseHashState(location.hash);
  if (restored.traces !== undefined) traceSlider.value = String(Math.max(minTraces, Math.min(MAX_TRACES, restored.traces)));
  if (restored.noise !== undefined) noiseSlider.value = String(Math.max(5, Math.min(120, Math.round(restored.noise * 10))));
  if (restored.seed !== undefined) seedInput.value = String(restored.seed);
  queueMicrotask(render);

  return el("section", { class: "panel headline" }, [
    el("span", { class: "step" }, ["Exhibit 2 — Correlation Power Analysis · the headline"]),
    el("h2", {}, ["Break it yourself: pull an AES key byte out of the noise"]),
    el("p", { class: "note" }, [
      "For each of the 256 possible values of key byte 0, predict the leakage ",
      el("code", {}, ["HW(SBox(p ⊕ k))"]),
      " for every trace and correlate that prediction against the simulated power. Competing predictions can also correlate with the signal. The ranking depends on the configured leakage model, the noise, and the sampled traces. ",
      el("strong", {}, ["Drag the sliders"]),
      " and watch the true byte separate.",
    ]),
    el("div", { class: "controls" }, [
      el("div", { class: "control-row" }, [
        el("label", { for: "cpa-traces" }, ["Traces used: ", traceVal]),
        traceSlider,
      ]),
      el("div", { class: "control-row" }, [
        el("label", { for: "cpa-noise" }, ["Measurement noise σ: ", noiseVal]),
        noiseSlider,
      ]),
      el("div", { class: "control-row" }, [
        el("label", { for: "cpa-seed" }, ["Trace seed (reproducible figures)"]),
        seedInput,
      ]),
    ]),
    el("p", { class: "note" }, [
      "The same seed, trace count and noise reproduce the figure. Changing the seed gives another simulated sample so you can see how the ranking varies under the same model.",
    ]),
    el("div", { class: "btn-row" }, [runBtn]),
    el("figure", {}, [
      el("figcaption", {}, ["Peak correlation for each of the 256 key-byte guesses"]),
      canvas,
    ]),
    el("div", { class: "indicators two" }, [cipherInd, verdictInd]),
    recovered,
    el("figure", {}, [
      sepCaption,
      sepCanvas,
    ]),
    table,
    el("p", { class: "subhead" }, ["Reproduce & compare"]),
    el("p", { class: "note" }, [
      "Freeze the current curve to leave a faint baseline, then move a slider and compare. Copy a permalink for the current simulated curve, or export its numbers. The frozen overlay is local to this page.",
    ]),
    el("div", { class: "btn-row" }, [freezeBtn, clearBtn, linkBtn, jsonBtn, csvBtn]),
    repoStatus,
    el("p", { class: "note caveat" }, [
      "This is verdict separation in one screen: the ",
      el("strong", {}, ["cryptographic result"]),
      " (AES ran correctly) and the ",
      el("strong", {}, ["security verdict"]),
      " (whether the configured key byte ranked first on its own in the simulation) answer different questions. A flagged key byte calls attention to leakage even when AES returns the correct bytes.",
    ]),
  ]);
}

/* ===================================================================== */
/* Noise economics — the √N / σ² cost                                    */
/* ===================================================================== */

export function noiseSection(): HTMLElement {
  const runBtn = el("button", { id: "noise-run", type: "button" }, ["Sweep the noise floor"]);
  const canvas = el("canvas", { id: "noise-canvas", role: "img", "aria-label": "No noise-sweep checkpoints yet. Run the sweep to show results.", "aria-describedby": "noise-legend" }) as HTMLCanvasElement;
  const status = statusRegion("noise-status");
  const table = el("div", { id: "noise-table" });
  const redraw = bindChart(canvas, 240);

  function run(): void {
    const noises = [1, 2, 3, 4, 6, 8, 10];
    const cps = geometric(20, MAX_TRACES, 12);
    const points = noises.map((noise) => {
      const ts = generateTraces({ numTraces: MAX_TRACES, key: DEMO_KEY, noise, seed: 777 });
      const traces = minTracesToRecover("cpa", ts, cps);
      return { noise, traces, cap: MAX_TRACES };
    });
    redraw((ctx, w, h, c) => drawNoiseCurve(ctx, w, h, c, points));
    setAria(
      canvas,
      "First sampled rank-one checkpoint by noise level in the configured simulation. Some settings may have no observed success.",
    );

    const shown = points.filter((p) => p.traces !== null);
    const first = shown[0];
    const last = shown[shown.length - 1];
    status.textContent = first && last
      ? `In this simulation, ${shown.length} of ${points.length} noise settings reached rank one at a sampled checkpoint. Among those settings, σ = ${first.noise} first did so at ${first.traces} traces and σ = ${last.noise} at ${last.traces}. The table reports each tested setting separately.`
      : `No tested setting reached rank one at a sampled checkpoint through ${MAX_TRACES} traces.`;

    table.replaceChildren(
      el("details", { class: "data" }, [
        el("summary", {}, ["Sampled checkpoints by noise level (table)"]),
        el("div", { class: "tablewrap", role: "region", tabindex: "0", "aria-label": "Noise cost table" }, [
          el("table", {}, [
            el("thead", {}, [el("tr", {}, [th("Noise σ"), th("First sampled rank-one checkpoint")])]),
            el(
              "tbody",
              {},
              points.map((p) =>
                el("tr", {}, [el("th", { scope: "row" }, [String(p.noise)]), td(p.traces === null ? `None observed through ${MAX_TRACES}` : String(p.traces))]),
              ),
            ),
          ]),
        ]),
      ]),
    );
  }

  runBtn.addEventListener("click", run);

  return el("section", { class: "panel" }, [
    el("span", { class: "step" }, ["Exhibit 3 — the economics of noise"]),
    el("h2", {}, ["How noise changes this simulation"]),
    el("p", { class: "note" }, [
      "Sampling fluctuations can shrink roughly as 1/√N under suitable assumptions. A competing prediction can still have nonzero population correlation. The sweep uses fixed synthetic settings and tests a finite list of trace counts. Rank one means first in the sorted list. A tied leading score does not establish recovery.",
    ]),
    el("div", { class: "btn-row" }, [runBtn]),
    el("figure", {}, [
      el("figcaption", {}, ["First sampled rank-one checkpoint by noise level"]),
      canvas,
      el("p", { id: "noise-legend", class: "note" }, [
        "Circle: first sampled rank-one result for that setting. Cross at the cap: no rank-one result observed at any sampled count.",
      ]),
    ]),
    status,
    table,
  ]);
}

/* ===================================================================== */
/* Misalignment — compare two simulated trials                            */
/* ===================================================================== */

export function misalignSection(): HTMLElement {
  const runBtn = el("button", { id: "align-run", type: "button" }, ["1. Show jittered traces"]);
  const fixBtn = el("button", { id: "align-fix", type: "button", class: "secondary" }, ["2. Show resynchronized traces"]);
  const canvas = el("canvas", { id: "align-canvas", role: "img", "aria-label": "CPA guess plot for jittered and resynchronized traces (press the buttons to run)" }) as HTMLCanvasElement;
  const verdict = el("div", { class: "indicator neutral", id: "align-verdict", role: "status", "aria-live": "polite" });
  const status = statusRegion("align-status");
  const redraw = bindChart(canvas, 220);

  const N = 1500;
  const JIT = 8;

  function attack(aligned: boolean): void {
    const jittered = generateTraces({ numTraces: N, key: DEMO_KEY, noise: 3, seed: 2024, jitter: JIT });
    let ts = jittered;
    if (aligned) {
      const { aligned: fixed } = alignTraces(jittered.traces, JIT + 2);
      ts = withTraces(jittered, fixed);
    }
    const res = cpaAttack(ts);
    const rank = res.ranking.indexOf(KEY_BYTE) + 1;
    const hasLeader = hasUniqueLeadingScore(res);
    const matches = hasLeader && res.best === KEY_BYTE;
    const trial = aligned ? "Resynchronized trial" : "Jittered trial";
    const outcome = !hasLeader
      ? "Inconclusive — no unique leading score"
      : matches
        ? "Configured byte ranked first"
        : `Configured byte did not rank first (rank #${rank})`;
    redraw((c2, w, h, c) => drawGuessPlot(c2, w, h, c, { scores: res.scores, trueByte: KEY_BYTE, recovered: matches }));
    setAria(canvas, `${trial}: ${outcome}.`);

    verdict.className = "indicator " + (matches ? "alarm" : !aligned && hasLeader ? "held" : "neutral");
    verdict.replaceChildren(
      el("span", { class: "ind-label" }, [trial]),
      el("p", { class: "ind-value" }, [outcome]),
      el("p", { class: "ind-sub" }, [
        aligned
          ? "This result describes the resynchronized classroom traces. It does not establish how alignment would affect measurements from another setup."
          : `Each simulated trace is shifted within ±${JIT} samples. Traces can share a shift, and this trial can still have a first-place result.`,
      ]),
    );
    status.textContent = aligned
      ? `Compared ${N} traces after resynchronization in this simulation.`
      : "Select “Show resynchronized traces” to compare the second trial.";
  }

  runBtn.addEventListener("click", () => attack(false));
  fixBtn.addEventListener("click", () => attack(true));

  return el("section", { class: "panel" }, [
    el("span", { class: "step" }, ["Exhibit 4 — trace misalignment"]),
    el("h2", {}, ["What changes when simulated traces are misaligned?"]),
    el("p", { class: "note" }, [
      "Random shifts can spread the same feature across sample columns. Multiple traces can land in the same column. Compare the two results for this dataset and seed.",
    ]),
    el("div", { class: "btn-row" }, [runBtn, fixBtn]),
    el("figure", {}, [el("figcaption", {}, ["CPA guess plot — jittered, then resynchronized"]), canvas]),
    verdict,
    status,
  ]);
}

/* ===================================================================== */
/* DPA vs CPA — the history                                              */
/* ===================================================================== */

export function dpaCpaSection(): HTMLElement {
  const runBtn = el("button", { id: "dpacpa-run", type: "button" }, ["Race DPA against CPA"]);
  const dpaCanvas = el("canvas", { id: "dpacpa-dpa", role: "img", "aria-label": "DPA difference-of-means peaks per guess (press the button to run)" }) as HTMLCanvasElement;
  const cpaCanvas = el("canvas", { id: "dpacpa-cpa", role: "img", "aria-label": "CPA correlation peaks per guess (press the button to run)" }) as HTMLCanvasElement;
  const status = statusRegion("dpacpa-status");
  const drawDpa = bindChart(dpaCanvas, 200);
  const drawCpa = bindChart(cpaCanvas, 200);

  function run(): void {
    const ts = generateTraces({ numTraces: 8000, key: DEMO_KEY, noise: 3, seed: 909 });
    const cps = [50, 100, 200, 400, 800, 1600, 3200, 6400, 8000];
    const cpaFirst = minTracesToRecover("cpa", ts, cps);
    const dpaFirst = minTracesToRecover("dpa", ts, cps, 0);
    const contrast = cpaFirst === null ? 8000 : Math.min(8000, Math.max(cpaFirst * 2, 200));

    const dpaRes = dpaAttack(ts, { bit: 0, numTraces: contrast });
    const cpaRes = cpaAttack(ts, contrast);
    const dpaOk = dpaRes.best === KEY_BYTE;
    const cpaOk = cpaRes.best === KEY_BYTE;

    drawDpa((c2, w, h, c) => drawGuessPlot(c2, w, h, c, { scores: dpaRes.scores, trueByte: KEY_BYTE, recovered: dpaOk }));
    drawCpa((c2, w, h, c) => drawGuessPlot(c2, w, h, c, { scores: cpaRes.scores, trueByte: KEY_BYTE, recovered: cpaOk }));
    setAria(dpaCanvas, `DPA difference-of-means peaks per guess at ${contrast} traces; true byte ${dpaOk ? "recovered" : "not yet separated"}.`);
    setAria(cpaCanvas, `CPA correlation peaks per guess at ${contrast} traces; true byte ${cpaOk ? "recovered" : "not yet separated"}.`);

    const describeCheckpoint = (first: number | null): string => first === null
      ? "no rank-one result observed through the 8,000-trace cap"
      : `first sampled rank-one result at ${first} traces`;
    status.textContent =
      `On these simulated measurements, DPA (Kocher–Jaffe–Jun, 1999) shows ${describeCheckpoint(dpaFirst)}. ` +
      `CPA (Brier–Clavier–Olivier, 2004) shows ${describeCheckpoint(cpaFirst)}. At the ${contrast}-trace snapshot, ` +
      `the configured byte ${cpaOk ? "ranks first" : "does not rank first"} for CPA and ${dpaOk ? "ranks first" : "does not rank first"} for DPA.`;
  }

  runBtn.addEventListener("click", run);

  return el("section", { class: "panel" }, [
    el("span", { class: "step" }, ["Exhibit 5 — DPA vs CPA"]),
    el("h2", {}, ["Two statistics on the same measurements"]),
    el("p", { class: "note" }, [
      "This comparison uses a single-bit difference of means and a Hamming-weight correlation on the same synthetic sample. The checkpoint counts describe this configured comparison.",
    ]),
    el("div", { class: "btn-row" }, [runBtn]),
    el("figure", {}, [el("figcaption", {}, ["DPA — difference of means (1999)"]), dpaCanvas]),
    el("figure", {}, [el("figcaption", {}, ["CPA — Pearson correlation (2004)"]), cpaCanvas]),
    status,
  ]);
}

/* ===================================================================== */
/* Countermeasures                                                       */
/* ===================================================================== */

export function countermeasuresSection(): HTMLElement {
  const modes = [
    ["none", "None (baseline)"],
    ["masking", "Boolean masking"],
    ["shuffling", "Shuffling"],
    ["hiding", "Hiding / noise"],
  ] as const;
  const radios = modes.map(([val, label], i) =>
    el("label", {}, [
      el("input", { type: "radio", name: "cm-mode", value: val, id: `cm-${val}`, ...(i === 0 ? { checked: true } : {}) }),
      label,
    ]),
  );
  const runBtn = el("button", { id: "cm-run", type: "button" }, ["Attack the defended chip"]);
  const canvas = el("canvas", { id: "cm-canvas", role: "img", "aria-label": "First-order CPA against the selected countermeasure (press the button to run)" }) as HTMLCanvasElement;
  const verdict = el("div", { class: "indicator neutral", id: "cm-verdict", role: "status", "aria-live": "polite" });
  const note = el("p", { class: "note caveat", id: "cm-note" });
  const redraw = bindChart(canvas, 220);

  function run(): void {
    const checked = document.querySelector<HTMLInputElement>('input[name="cm-mode"]:checked');
    const mode = (checked?.value ?? "none") as "none" | "masking" | "shuffling" | "hiding";
    const ts = generateTraces({
      numTraces: 4000,
      key: DEMO_KEY,
      noise: 3,
      seed: 555,
      countermeasure: mode === "hiding" ? "none" : mode === "shuffling" ? "shuffling" : mode === "masking" ? "masking" : "none",
      hiding: mode === "hiding" ? 5 : 0,
    });
    const res = cpaAttack(ts);
    const rank = res.ranking.indexOf(KEY_BYTE) + 1;
    const hasLeader = hasUniqueLeadingScore(res);
    const matches = hasLeader && res.best === KEY_BYTE;
    const outcome = !hasLeader
      ? "Inconclusive: no unique leading score in this trial"
      : matches
        ? "Configured byte ranked first in this trial"
        : `Configured byte did not rank first (rank #${rank})`;
    redraw((c2, w, h, c) => drawGuessPlot(c2, w, h, c, { scores: res.scores, trueByte: KEY_BYTE, recovered: matches }));
    setAria(canvas, `First-order CPA, ${mode}, 4000 simulated traces. ${outcome}.`);

    const conditions = {
      none: "This run used the baseline without a countermeasure.",
      masking: "This run used the idealized Boolean masking model.",
      shuffling: "This run spread the modeled operation across different time slots.",
      hiding: "This run increased the simulated measurement noise.",
    };
    verdict.className = "indicator " + (matches ? "alarm" : "neutral");
    verdict.replaceChildren(
      el("span", { class: "ind-label" }, ["Trial result"]),
      el("p", { class: "ind-value" }, [outcome]),
      el("p", { class: "ind-sub" }, [conditions[mode]]),
    );
    note.textContent = mode === "masking"
      ? "An independent, uniformly random mask makes the modeled weight of each ideal share independent of the sensitive value. A finite trial can still have nonzero sample correlations. Second-order attacks and hardware leakage require separate evaluation."
      : "This comparison uses one trace count and one seed. It does not measure how many additional traces would change the result or establish the security of a device.";
  }

  runBtn.addEventListener("click", run);
  for (const radio of radios) {
    radio.addEventListener("change", () => {
      verdict.className = "indicator neutral";
      verdict.replaceChildren();
      note.textContent = "";
      redraw((ctx, width, height) => ctx.clearRect(0, 0, width, height));
      setAria(canvas, "No result for the selected countermeasure.");
    });
  }

  return el("section", { class: "panel" }, [
    el("span", { class: "step" }, ["Exhibit 6 — countermeasures"]),
    el("h2", {}, ["Defended, defeated, or just more expensive?"]),
    el("p", { class: "note" }, [
      "Compare the baseline and three modeled countermeasures at the same trace count. The result reports what happened for the selected mode in this trial.",
    ]),
    el("fieldset", {}, [
      el("legend", {}, ["Countermeasure"]),
      el("div", { class: "radio-row" }, radios),
    ]),
    el("div", { class: "btn-row" }, [runBtn]),
    el("figure", {}, [el("figcaption", {}, ["First-order CPA against the selected defense (4000 traces)"]), canvas]),
    el("aside", { class: "note caveat", id: "shuffling-research-note", role: "note" }, [
      el("h3", {}, ["Shuffling can leak its own order — 28 October 2026"]),
      el("p", {}, ["Schupp et al., Unshuffling Fisher-Yates, ePrint 2026/2658 (received 27 October, approved 28 October 2026), is a preprint reporting a physical power side-channel attack. Leakage from Fisher-Yates permutation generation reveals the shuffled execution order; combining it with shuffled ML-DSA-44 NTT leakage recovers the secret polynomial s1, directly or with remaining coefficients enumerated. A single trace concerns an individual shuffle; the full polynomial-recovery experiment uses multiple measurements. Protect permutation generation as well as the shuffled operations. This is not a mathematical break of ML-DSA."]),
      el("p", {}, ["This exhibit uses simulated AES traces, not physical ML-DSA measurements. It does not model permutation-generation leakage or reproduce the hardware attack."]),
      el("a", { href: "https://eprint.iacr.org/2026/2658" }, ["Read the original research (preprint)"]),
    ]),
    verdict,
    note,
  ]);
}

/* ===================================================================== */
/* Bring your own traces — the bench bridge                              */
/* ===================================================================== */

export function importSection(): HTMLElement {
  // The visible label supplies the file input's accessible name.
  const fileInput = el("input", {
    type: "file",
    id: "import-file",
    accept: ".csv,text/csv",
  }) as HTMLInputElement;
  const exampleBtn = el("button", { id: "import-example", type: "button", class: "secondary" }, ["Download example CSV"]);
  const idleDescription = "No result for the current trace file.";
  const canvas = el("canvas", { id: "import-canvas", role: "img", "aria-label": idleDescription }) as HTMLCanvasElement;
  const recovered = el("div", { class: "recovered", id: "import-recovered" });
  const status = statusRegion("import-status");
  const redraw = bindChart(canvas, 220);
  let fileSelection = 0;

  async function handleFile(file: File, selection: number): Promise<void> {
    try {
      const source = await file.text();
      if (selection !== fileSelection) return;
      const { plaintextByte, traces, numSamples } = parseTracesCsv(source);
      const res = cpaFromArrays(plaintextByte, traces, numSamples);
      const leadingScore = res.scores[res.best];
      if (!hasUniqueLeadingScore(res)) {
        setAria(canvas, "Inconclusive: the imported traces did not identify a unique leading candidate.");
        status.textContent = `Checked ${traces.length} traces (${numSamples} samples each). Inconclusive: the correlation scores did not identify a unique leading candidate.`;
        return;
      }
      // We cannot verify the key for imported data, so the winner is the top
      // CANDIDATE (amber), never asserted as "recovered".
      redraw((ctx, w, h, c) => drawGuessPlot(ctx, w, h, c, { scores: res.scores, trueByte: res.best, recovered: false }));
      setAria(canvas, `CPA on ${traces.length} imported traces of ${numSamples} samples: top candidate byte ${hex(res.best)}.`);
      recovered.replaceChildren(
        el("span", { class: "muted" }, ["Top candidate byte:"]),
        el("span", { class: "byte-box pending" }, [hex(res.best)]),
        el("span", { class: "stat-line muted" }, [`peak |r| = ${fmt(leadingScore, 3)} · ${traces.length} traces · ${numSamples} samples`]),
      );
      status.textContent =
        `Ran the identical real Pearson-correlation CPA on ${traces.length} imported traces (${numSamples} samples each). ` +
        `Top candidate for the target key byte: ${hex(res.best)}. Only the traces changed — the attack code is the same one used above.`;
    } catch (e) {
      if (selection !== fileSelection) return;
      status.textContent = `Could not read that file: ${(e as Error).message} Expected: one trace per row — plaintext byte, then the power samples.`;
    }
  }

  fileInput.addEventListener("change", () => {
    const selection = ++fileSelection;
    const f = fileInput.files?.[0];
    redraw(() => {});
    setAria(canvas, idleDescription);
    recovered.replaceChildren();
    status.textContent = f ? "Reading the selected trace file…" : "Choose a trace CSV.";
    if (f) void handleFile(f, selection);
  });
  exampleBtn.addEventListener("click", () => {
    const ts = generateTraces({ numTraces: 400, key: DEMO_KEY, noise: 3, seed: 2025 });
    download("power-trace-example.csv", exampleCsv(ts.plaintextByte, ts.traces), "text/csv");
    status.textContent =
      "Downloaded a 400-trace example CSV with simulated readings.";
  });

  return el("section", { class: "panel" }, [
    el("span", { class: "step" }, ["Exhibit 7 — bring your own traces"]),
    el("h2", {}, ["Inspect correlation on imported traces"]),
    el("p", { class: "note" }, [
      "The example CSV contains simulated readings. The importer expects ",
      el("strong", {}, ["one trace per row — the plaintext byte first, then the power samples"]),
      ". If you include a header, start it with plaintext_byte and name every sample column.",
    ]),
    el("p", { class: "note" }, [
      "An accepted CSV establishes the file format only. Interpreting the correlation requires evidence that the measurements match the modeled operation and leakage assumptions. A leading candidate requires independent confirmation.",
    ]),
    el("div", { class: "controls" }, [
      el("div", { class: "control-row" }, [
        el("label", { for: "import-file" }, ["Trace CSV file"]),
        fileInput,
      ]),
    ]),
    el("div", { class: "btn-row" }, [exampleBtn]),
    el("figure", {}, [el("figcaption", {}, ["CPA on the imported traces — top candidate highlighted"]), canvas]),
    recovered,
    status,
    el("p", { class: "note caveat" }, [
      "The simulated trace counts apply to the selected classroom leakage and noise model. Real measurements may have different leakage, noise and sampling behavior. A correlation score alone gives no estimate of the trace count needed on a particular device.",
    ]),
  ]);
}

/* ===================================================================== */
/* Honest scoping + non-goals                                            */
/* ===================================================================== */

function scopingSection(): HTMLElement {
  const li = (label: string, href: string, tail: string) =>
    el("li", {}, [el("a", { href }, [label]), " — ", tail]);

  return el("section", { class: "panel" }, [
    el("span", { class: "step" }, ["Honesty — what this proves and what it doesn't"]),
    el("h2", {}, ["Real crypto, simulated leakage"]),
    el("div", { class: "proof two" }, [
      el("div", { class: "proof-col real" }, [
        el("h3", {}, ["What is real here"]),
        el("ul", {}, [
          el("li", {}, ["The AES-128 (hand-rolled, FIPS-197 KATs pass) and its S-box output — the leakage target."]),
          el("li", {}, ["The Pearson correlation, the DPA difference-of-means, and the cross-correlation resync."]),
          el("li", {}, ["The model uses the Hamming weight of an actual AES intermediate to generate a simulated power sample."]),
          el("li", {}, ["The cache comparison enumerates key-byte candidates under its stated ideal line-address model; it does not analyze measured timing."]),
        ]),
      ]),
      el("div", { class: "proof-col notreal" }, [
        el("h3", {}, ["What is simulated / NOT proven"]),
        el("ul", {}, [
          el("li", {}, ["The traces are generated from the cipher's real intermediates plus Gaussian noise — not captured from silicon."]),
          el("li", {}, ["Hardware leakage, noise and sampling conditions can differ. The trace counts shown here describe this simulation."]),
          el("li", {}, ["Constant-time execution is a model assumption. The JavaScript AES uses secret-dependent S-box lookups and a branch in MixColumns multiplication; no timing measurements or hardware leakage assessment are provided."]),
          el("li", {}, ["The cache exhibit assumes a hypothetical four-byte-entry T-table with 64-byte lines, unlike this JavaScript S-box. Its all-lines control is a teaching comparison, not a hardened AES implementation."]),
          el("li", {}, ["This does not prove any specific device is vulnerable — it shows why the class of attack works."]),
          el("li", {}, ["The masking panel reports a finite simulated first-order trial. It provides no guarantee for real hardware or higher-order analysis."]),
        ]),
      ]),
    ]),
    el("p", { class: "note" }, [
      "Correlation is the same statistic for simulated and measured samples. Whether Hamming weight is a useful model and how many traces are enough must be evaluated for the specific device and capture setup.",
    ]),
    el("p", { class: "note" }, [
      el("a", { href: "https://www.bearssl.org/constanttime.html" }, ["BearSSL: Constant-Time Crypto"]),
      " explains why secret-dependent memory accesses and conditional jumps matter. No practical timing exploit is asserted here.",
    ]),
    el("p", { class: "subhead" }, ["What this lab is not (and where to go instead)"]),
    el("ul", { class: "linklist" }, [
      li("crypto-lab-timing-sidechannel", "https://systemslibrarian.github.io/crypto-lab-timing-sidechannel/", "an early-exit comparison timing attack. The cache-line exhibit above models which line was accessed. It does not measure time."),
      li("crypto-lab-timing-oracle", "https://systemslibrarian.github.io/crypto-lab-timing-oracle/", "a remote timing oracle — again duration, not power."),
      li("crypto-lab-lattice-fault", "https://systemslibrarian.github.io/crypto-lab-lattice-fault/", "fault injection and PQC/NTT leakage — a different physical channel, not covered here."),
      li("crypto-lab-rsa-educational", "https://systemslibrarian.github.io/crypto-lab-rsa-educational/", "the RSA arithmetic behind the SPA exhibit."),
    ]),
    el("p", { class: "note" }, [
      "Also out of scope by design: second-order / higher-order DPA (named, not built), template attacks, real oscilloscope capture, and PQC power analysis.",
    ]),
  ]);
}

/* ===================================================================== */

export function initUi(): void {
  const app = document.getElementById("app");
  if (!app) return;
  initCanvasTheming();
  // Each exhibit gets the id its strip link jumps to. The cache exhibit keeps the id it already had,
  // and the Challenge panel (#challenge) follows <main> in index.html.
  const exhibits: [StripItem, HTMLElement][] = [
    [{ id: "exhibit-1", title: "Simple Power Analysis" }, spaSection()],
    [{ id: "exhibit-2", title: "Correlation Power Analysis" }, cpaSection()],
    [{ id: "exhibit-3", title: "The economics of noise" }, noiseSection()],
    [{ id: "exhibit-4", title: "Trace misalignment" }, misalignSection()],
    [{ id: "exhibit-5", title: "DPA vs CPA" }, dpaCpaSection()],
    // A soft hyphen: on a desktop the word is wider than its cell.
    [{ id: "exhibit-6", title: "Counter\u00ADmeasures" }, countermeasuresSection()],
    [{ id: "exhibit-7", title: "Bring your own traces" }, importSection()],
    [{ id: "cache-model", title: "Cache-line model" }, cacheSection(KEY_BYTE)],
    [{ id: "honesty", title: "Honesty panel" }, scopingSection()],
  ];
  for (const [item, section] of exhibits) section.id = item.id;
  const strip = exhibitStrip([...exhibits.map(([item]) => item), { id: "challenge", title: "Challenge" }]);
  // The hero lives INSIDE <main> so its <header> is page content, not a second
  // banner landmark — the shared top bar is the page's only banner.
  const main = el("main", {}, [
    hero(),
    challengeCallout(),
    strip,
    intro(),
    ...exhibits.map(([, section]) => section),
  ]);
  app.append(main);
  markCurrentExhibit(strip);
}

/* ---- small element helpers ------------------------------------------ */

function th(label: string): HTMLTableCellElement {
  return el("th", { scope: "col" }, [label]);
}
function td(label: string): HTMLTableCellElement {
  return el("td", {}, [label]);
}
function rangeInput(id: string, min: number, max: number, step: number, value: number): HTMLInputElement {
  return el("input", { type: "range", id, min, max, step, value }) as HTMLInputElement;
}
