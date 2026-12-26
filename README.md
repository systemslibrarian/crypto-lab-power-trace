# Power Trace

**Recover an AES-128 key byte from simulated power traces.** A timing attack measures
how long the secret took; a power attack measures data-dependent electrical activity.
The teaching model assumes constant-time execution while allowing power to depend on
intermediate values: constant-time software can still leak through power or EM.
This assumption is about the model, not a guarantee about the JavaScript AES below.

> **Not production crypto — a teaching demo.** The AES-128 and the statistics are real; the
> power traces are **simulated** from the cipher's real intermediate values. See
> [What Can Go Wrong](#what-can-go-wrong) and the in-page honesty panel for exactly what is
> real, what is modelled, and what this does **not** prove.

## What It Is

An interactive walk through power side-channel analysis against a real, hand-rolled
**AES-128** (FIPS-197). The leakage target is the first-round `SubBytes` output,
`SBox(p ⊕ k)`; the leakage model is `power = HammingWeight(intermediate) + noise`. The browser runs
these calculations on simulated observations:

- **Real AES-128** — S-box derived from first principles (multiplicative inverse in GF(2⁸)
  + the AES affine transform), real key schedule and round function, validated by FIPS-197
  known-answer tests.
- **Real Pearson correlation**, **real DPA difference-of-means**, and **real
  cross-correlation resynchronization**.
- **Simulated traces** — generated from the cipher's real intermediates plus Gaussian
  noise, not captured from silicon.
- **Separate simulated cache-line exhibit** — this model places the 256-entry AES
  T-table at the start of a 64-byte cache line. Four-byte entries give 16 entries
  per line across 16 lines. A first-round lookup shows one of those lines in the
  simulated observer’s view.
- **A Python Challenge** — students write the correlation attack themselves, recover two bytes of
  a fresh key, and find out how few simulated traces are enough. A second exercise runs the same
  program against masked traces.

**Security model:** this is a bench, not a device. No secrets are protected here; the AES
key is a fixed teaching value and everything runs in the browser with no backend. The point
is to show *why the class of attack works*, not to break any specific hardware.

## Exhibits

1. **Simple Power Analysis** — read a classroom exponent from a simulated trace of
   square-and-multiply modular exponentiation. The readout uses the recorded operation
   labels. The plot shows operation order with assigned widths, and the table lists every step. It takes no timing
   or power measurements. The classroom control accepts up to 128 bits and 130 characters
   including a prefix so the readout and table stay bounded. Leading zeros do not add
   steps, and zero is drawn as one bit. The basic RSA private
   key contains both the modulus and the private exponent ([RFC 8017 §3.2](https://www.rfc-editor.org/rfc/rfc8017.html#section-3.2)).
2. **Correlation Power Analysis (the headline)** — for each of the 256 guesses of key
   byte 0, predict `HW(SBox(p ⊕ k))` and correlate against the simulated samples. Drag the
  trace-count and noise sliders or change the **seed** to compare simulated samples.
  The configured byte may or may not rank first. **AES implementation checks** describes
   the repository’s known-answer tests. These run separately from the simulator and
   check functional encryption. The **security verdict** reports whether the configured
   byte was the unique top-scoring candidate in this simulation. **Freeze** a curve to compare parameter settings, **copy a
   permalink** for the current simulated curve, or **export** its result as JSON / the 256
   correlations as CSV. The frozen overlay stays on the current page.
3. **The economics of noise** — compare sampled rank-one checkpoints across configured
   noise levels. A run may observe no rank-one result within its trace budget.
4. **Trace misalignment** — compare two runs on a fixed synthetic dataset before and
   after resynchronization. More than one trace can receive the same shift. The displayed
   ranking is evidence about this trial. It gives no estimate of a defense's cost or
   effectiveness on a real device.
5. **DPA vs CPA** — Kocher–Jaffe–Jun's 1999 difference-of-means beside Brier–Clavier
   –Olivier's 2004 correlation, on the same simulated measurements. The sampled checkpoint
   counts depend on this configuration.
6. **Countermeasures** — compare Boolean masking, shuffling, and added noise at
   a fixed trace count and seed. A result describes that simulation. In the idealized
   mask model a single share’s population distribution is independent of the sensitive
   value. Finite sample correlations and real hardware leakage require separate evaluation.
7. **Inspect correlation on imported traces** — the example CSV contains simulated
   readings. Use one plaintext byte followed by power samples per row. For an optional
   header, use `plaintext_byte` as the first column name and name every sample column.
   Parsing checks the file format. Interpreting the score requires evidence that the
   measurements match the modeled operation and leakage assumptions. A leading candidate
   requires independent confirmation. Choosing a new file clears the preceding chart and
   result. Parse errors identify the original file line, counting the header and blank lines.
8. **Cache-line model (different channel)** — enter a known plaintext byte. An idealized
   secret-dependent 4-byte-entry T-table lookup in a hypothetical 64-byte cache line
   reveals one line, narrowing a single key byte to **16**, not one, possibilities.
   Compare the same byte against an all-lines, secret-independent *model control*:
   all **256** key bytes remain possible. Neither model runs actual T-table AES,
   measures browser timing, nor demonstrates full-key recovery. A real constant-time
   implementation requires more than this illustrative control.
9. **Honesty panel** — what is real, what is simulated, and what this does not prove.
10. **Challenge** — write your own attack in Python and measure it. See the next section.

## Challenge: Recover Two Key Bytes from Power Traces

The [Challenge](https://systemslibrarian.github.io/crypto-lab-power-trace/#challenge) at the end of the
page lets students write and run Python in the page. It has two exercises, both at advanced level. The
second one runs the program from the first one again.

| Exercise | What the chip stores |
| --- | --- |
| Unprotected chip | every S-box output, as in Exhibit 2 at its starting noise (σ = 3.0) |
| Masked chip | every S-box output XOR a new random byte, as in Exhibit 6 |

**What the program receives.** `oracle.info()` returns the public S-box and the number of traces that a
game may record. `oracle.traces(count)` records new traces. For each trace it returns plaintext bytes 0
and 1 and four power samples, stored as whole numbers from 0 to 255. One of the four samples depends on
key byte 0 and another one on key byte 1. The program is not told which ones. A game may record 500
traces, in one call or in several.

**What it must return.** Key byte 0 and key byte 1, as two bytes.

**When a game is won.** Both key bytes must be right. Every game draws a new AES key, and every trace has
its own random plaintext and noise. The result says how many traces the program used, so students can
look for the smallest number that still works. An exception, a wrong return type, a wrong argument, too
many traces or a timeout stops the run as an error and is never counted as a win.

### What to expect

| Program | Unprotected chip | Masked chip |
| --- | --- | --- |
| Worked solution with 400 traces | wins (loses fewer than 1 game in 100,000) | wins 1 game in 65,536 |
| The same with 200, 125, 100 or 50 traces | wins 99%, 90%, 77% or 20% | wins 1 game in 65,536 |
| Without the S-box: it counts the 1-bits of plaintext XOR guess | wins about 1 game in 100,000 | wins 1 game in 65,536 |
| One bit of the S-box output (Exhibit 5) with 500 traces | wins about 15% | wins 1 game in 65,536 |
| The starter, or any guess | wins 1 game in 65,536 | wins 1 game in 65,536 |

Counted in 1-bits, the number of 1-bits in a random byte has a variance of 2, and the noise has a variance
of 3 × 3 = 9. So the signal-to-noise ratio is 2/9, and the right key byte has a correlation of
√(2 / (2 + 9)) = 0.43. With many
traces, a wrong key byte stays below 0.1. The first number in the table is a bound over all wrong guesses
that follows from these values. The percentages come from a separate simulation, with 3,000 games for each
of them. Without the S-box, that simulation found each key byte in about 3 of 1,000 tries, so both are right
in about 1 game in 100,000. A mask makes every stored value completely random, so in this model no program
can do better than a guess. The numbers describe this simulation, not a real chip.

The traces come from the lab's own bench in `src/leakage/`. The rules of the game are in
`src/challenge/key-bytes.ts`. Python runs in the browser with Pyodide, in its own worker. It is served
from this site and is loaded only when a program runs for the first time.

### The Python kit

The folder [`python/`](python/README.md) plays the same games on your own computer. It needs Python 3.10
or newer and no other packages. Run only your own or trusted Python files. The native kit runs
them with your local account’s permissions. The page offers it as a ZIP file. It contains the starter, the worked
solution, a separate Python version of the game, expected values made by an independent script, and its own
tests. With `--trials 200` it measures a success rate more exactly than the page.

## When to Use It

- **Do** use it to distinguish timing from other leakage and compare trace counts
  within the classroom model.
- **Do** use it to compare how the modeled countermeasures affect the simulated traces.
  A result in the model cannot establish that a real implementation has closed a leakage channel.
- **Do NOT** use it to conclude that any specific chip is (or isn't) vulnerable, to size a
  real attack, or as a source of trace-capture or DSP code — the traces here are modelled,
  not measured.

## Live Demo

**https://systemslibrarian.github.io/crypto-lab-power-trace/**

Use the trace-count and noise sliders to compare simulated correlation results. The
countermeasure and misalignment controls change the model or its samples. The cache panel
illustrates a separate address model. The exhibit takes no electrical measurements from a chip.

## What Can Go Wrong

The honest scope, stated plainly:

- **The traces are simulated.** They come from the cipher's real intermediates plus Gaussian
  noise — not from an oscilloscope. Real silicon leaks a noisier, more complex function; the
  exact noise characteristics do **not** transfer.
- **The JavaScript AES is not a constant-time implementation.** It uses secret-dependent
  S-box lookups in the round function and key schedule, and a secret-dependent branch
  in the GF multiplication used by MixColumns. Passing AES known-answer tests checks
  functional output, not timing behavior. No timing measurements or hardware leakage
  assessment are provided; no practical timing exploit is asserted. See
  [BearSSL’s constant-time explanation](https://www.bearssl.org/constanttime.html)
  for why secret-dependent memory accesses and conditional jumps matter.
- **The cache-line observation is idealized.** It models an old-style 32-bit-entry T-table
  with 64-byte lines and perfect observation of a single lookup, not the one-byte S-box's
  actual JavaScript memory layout. The all-lines access pattern is a conceptual control,
  not production code or a claim that this toy makes AES constant-time. The original
  [AES cache-attack research](https://eprint.iacr.org/2005/271) and
  [NIST's AES implementation-security review (2022)](https://www.nist.gov/news-events/news/2022/12/announcement-proposal-update-fips-197-advanced-encryption-standard)
  describe why such channels deserve attention in real implementations.
- **Model and measurements:** correlation can also be calculated on measured traces. Whether
  Hamming weight models a real device and how many traces are needed depend on that device
  and the capture setup. The displayed trace counts apply to this simulation.
- **The configured target** is byte 0 of the AES-128 cipher key. The cipher key supplies
  the initial AddRoundKey before the first SubBytes. The first numbered round uses the
  next expanded words. See [FIPS 197-upd1 §§5.1–5.2](https://doi.org/10.6028/NIST.FIPS.197-upd1).
- **The masking panel reports one simulated first-order trial.** It does **not** prove masking is secure:
  second-order attacks combine two sample points and can defeat it. That attack is named,
  not built.
- **Out of scope by design:** higher-order DPA, template attacks, hardware
  trace acquisition, and PQC power analysis.

## Real-World Usage

Power and EM side-channel analysis is a standard part of evaluating smart cards, TPMs,
HSMs, and IoT silicon (Common Criteria, EMVCo, FIPS 140-3 side-channel testing). The
open-source **ChipWhisperer** platform supports hardware trace capture and correlation
analysis. Power Trace uses a browser simulation with a specific leakage model, plus a
CSV reader for supplied samples. Measurements on real devices depend on the acquisition
setup, device, and leakage model. Masking, shuffling and hiding are examples of deployed
countermeasures whose effectiveness depends on the implementation.

## How to Run Locally

```bash
npm install
npm run dev        # http://localhost:5173/crypto-lab-power-trace/
npm test           # tests of the Python kit, then unit tests incl. FIPS-197 KATs
npm run build      # typecheck + production build
npm run test:a11y  # WCAG 2.1 AA gate (both themes) against the built preview
```

Local a11y preview runs on port **4288** (`npm run preview -- --port 4288 --strictPort`).

## Build & Verify

- **Unit tests** (Vitest), colocated as `src/**/*.test.ts`, including the cache-line model,
  all passing: 73 tests in 14 files. 13 of them check the game of the Challenge.
- **Tests of the Python kit** (`npm run test:python`): 17 tests. They play the kit's games and check them
  against the same expected values as the unit tests of the Challenge (`python/fixtures/key-bytes.json`).
- **Deliberate mistakes** (`npm run test:challenge-mutations`): 72 changes to the rules of the Challenge,
  one at a time. For each one, a named test must fail. The result is in `mutation-evidence-challenge.json`.
- **AES-128 known-answer tests:** two encryption examples from the [original FIPS 197,
  Appendix B and §C.1](https://nvlpubs.nist.gov/nistpubs/FIPS/NIST.FIPS.197.pdf),
  and a separate all-zero key and all-zero block check (`src/aes/aes.test.ts`).
  The suite also checks FIPS 197 S-box and key-expansion values. The simulation fixtures check the configured byte’s observed CPA rank, the sampled DPA and CPA checkpoints,
  the fixed jitter and resynchronization comparison, the masked trial’s first-order ranking, and the operation trace
  used in the SPA exercise.
- **Behavior E2E** (`e2e/behavior.spec.ts`): Playwright drives the shipped UI to verify the
  teaching outcomes — CPA recovers `0x2B`, the verdict flips as trace count climbs, the configured byte moves to rank one after resynchronization in the fixed fixture, the masked first-order trial is unresolved in the fixed sample, a permalink
  restores the exact figure, the example CSV round-trips through the real import pipeline and
  recovers `0x2B`, and the theme choice persists across reload.
- **Challenge E2E** (`e2e/challenge.spec.ts`): 17 tests run real Python in the page. The worked solution wins
  every game against the unprotected chip and none against the masked chip. The starter and an attack
  without the S-box win none. Other tests cover errors, share links, late loading and small screens.
- **Accessibility gate:** `@axe-core/playwright` scans the production build for zero WCAG
  2.1 A/AA violations in **both** themes, and blocks the GitHub Pages deploy on any failure.
- **CI on every PR** (`.github/workflows/ci.yml`) runs unit tests, the typechecked build, a
  **bundle-size budget** (`npm run size`), and the whole `e2e/` folder before merge;
  `deploy.yml` runs the same on `main` and only then publishes.

## Performance

CPA over all 256 guesses at 5,000 traces runs in well under a second in the browser; the
headline sliders recompute on `requestAnimationFrame`. Trace sets are generated once per
`(noise, seed)` pair and cached. The Challenge loads later, in files of its own, when a reader comes near it.
So the size limits of the first paint are the same as before, and the late files have limits of their own. Everything is deterministic: the same seed, trace count, and
noise reproduce the exact figure, so README/appendix claims regenerate from documented
settings.

## References & Further Reading

Full derivations, the leakage model, and the exact formulas are in
[`docs/TECHNICAL.md`](docs/TECHNICAL.md). Primary sources:

- **BearSSL** — [*Constant-Time Crypto*](https://www.bearssl.org/constanttime.html),
  especially the execution model: secret-dependent memory accesses and conditional jumps.
- **FIPS-197** — *Advanced Encryption Standard (AES)*, NIST, 2001 (rev. 2023).
- **Osvik, Shamir & Tromer** — [*Cache attacks and Countermeasures: the Case of AES*](https://eprint.iacr.org/2005/271),
  ePrint 2005/271. Original demonstration of cache-state leakage from table-based AES.
- **NIST** — [AES review announcement (19 December 2022)](https://www.nist.gov/news-events/news/2022/12/announcement-proposal-update-fips-197-advanced-encryption-standard),
  implementation-security section, on the relevance of cache-timing attacks.
- **Kocher, Jaffe & Jun** — *Differential Power Analysis*, CRYPTO 1999.
- **Brier, Clavier & Olivier** — *Correlation Power Analysis with a Leakage Model*, CHES 2004.
- **Mangard, Oswald & Popp** — *Power Analysis Attacks*, Springer 2007.
- **ChipWhisperer** (NewAE) — the open-source platform that runs this pipeline on real hardware.

Contributing guidelines and the module architecture are in
[`CONTRIBUTING.md`](CONTRIBUTING.md).

---

*Part of the [Crypto Lab](https://crypto-lab.systemslibrarian.dev/) suite.*

*"So whether you eat or drink or whatever you do, do it all for the glory of God." — 1 Corinthians 10:31*

## Shuffling research update — 28 October 2026

Schupp et al., [Unshuffling Fisher-Yates, ePrint 2026/2658](https://eprint.iacr.org/2026/2658) (received 27 October, approved 28 October 2026), is a preprint reporting a physical power side-channel attack. Leakage from Fisher-Yates permutation generation reveals the shuffled execution order; combining it with shuffled ML-DSA-44 NTT leakage recovers the secret polynomial s1, directly or with remaining coefficients enumerated. A single trace concerns an individual shuffle; the full polynomial-recovery experiment uses multiple measurements. Protect permutation generation as well as the shuffled operations. This is not a mathematical break of ML-DSA.

Exhibit 6 includes a visible source note. Its simulated AES traces do not model permutation-generation leakage or reproduce these physical ML-DSA measurements.

## Further reading

<!-- BEGIN GENERATED FURTHER READING -->

The research papers and specifications behind this lab: where each construction comes from, the attacks and analyses that test it, and the standards it follows. Each note says what that source adds to this lab.

- **AES specification.** National Institute of Standards and Technology (US). Advanced Encryption Standard (AES). FIPS 197, updated 2023. [doi:10.6028/NIST.FIPS.197-upd1](https://doi.org/10.6028/NIST.FIPS.197-upd1). The defining standard for the AES-128 computation.
- **Simple and differential power analysis.** Paul Kocher, Joshua Jaffe, Benjamin Jun, Pankaj Rohatgi. Introduction to differential power analysis. Journal of Cryptographic Engineering 1(1), 2011, pp. 5-27. [doi:10.1007/s13389-011-0006-y](https://doi.org/10.1007/s13389-011-0006-y). Shows how power measurements reveal both the operations a device performs and the data it processes, and how that leakage yields secret keys; the background for Exhibit 1, which reads an exponent from the operation sequence, and for the differential power analysis of Exhibit 5.
- **Correlation power analysis.** Eric Brier, Christophe Clavier, Francis Olivier. Correlation Power Analysis with a Leakage Model. Cryptographic Hardware and Embedded Systems — CHES 2004, 2004, pp. 16-29. [doi:10.1007/978-3-540-28632-5_2](https://doi.org/10.1007/978-3-540-28632-5_2). Correlates the power that a leakage model predicts for each key guess with the measured power; the attack of Exhibit 2 and of the Challenge, and the CPA side of Exhibit 5.
- **DPA against hardware countermeasures.** Christophe Clavier, Jean-Sébastien Coron, Nora Dabbous. Differential Power Analysis in the Presence of Hardware Countermeasures. Cryptographic Hardware and Embedded Systems — CHES 2000, 2000, pp. 252-263. [doi:10.1007/3-540-44499-8_20](https://doi.org/10.1007/3-540-44499-8_20). Examines differential power analysis against chips with hardware countermeasures, which, the authors note, do not make attacks infeasible but raise the work of capturing and processing traces; read it beside Exhibit 4, where misaligned traces are resynchronized before the attack.
- **Private-circuit countermeasure construction.** Yuval Ishai, Amit Sahai, David Wagner. Private Circuits: Securing Hardware against Probing Attacks. Advances in Cryptology — CRYPTO 2003, 2003, pp. 463-481. [doi:10.1007/978-3-540-45146-4_27](https://doi.org/10.1007/978-3-540-45146-4_27). The original ISW defensive circuit-protection construction for further study.
- **Second-order power analysis.** Thomas S. Messerges. Using Second-Order Power Analysis to Attack DPA Resistant Software. Cryptographic Hardware and Embedded Systems — CHES 2000, 2000, pp. 238-251. [doi:10.1007/3-540-44499-8_19](https://doi.org/10.1007/3-540-44499-8_19). Uses second-order power analysis to attack software built to resist DPA; a second-order attack combines two points of each trace, the attack that the masking panel of Exhibit 6 and the masked-chip exercise of the Challenge name but do not build.
- **Shuffling as a countermeasure.** Nicolas Veyrat-Charvillon, Marcel Medwed, Stéphanie Kerckhof, François-Xavier Standaert. Shuffling against Side-Channel Attacks: A Comprehensive Study with Cautionary Note. Advances in Cryptology — ASIACRYPT 2012, 2012, pp. 740-757. [doi:10.1007/978-3-642-34961-4_44](https://doi.org/10.1007/978-3-642-34961-4_44). A comprehensive study of shuffling against side-channel attacks, ending in a cautionary note; shuffling is one of the countermeasures that Exhibit 6 compares.
- **Cache attacks on AES.** Dag Arne Osvik, Adi Shamir, Eran Tromer. Cache Attacks and Countermeasures: The Case of AES. Topics in Cryptology — CT-RSA 2006, published 2005, pp. 1-20. [doi:10.1007/11605805_1](https://doi.org/10.1007/11605805_1). Studies cache attacks on AES and countermeasures against them; Exhibit 8 models this channel with one idealized cache line of an AES lookup table.

<!-- END GENERATED FURTHER READING -->

The page and this list share `src/reading.json`. Run `npm run reading:write` in the application directory after editing it; the build runs `npm run reading:check`. [The verification record](docs/doi-verification.json) records bibliographic metadata and editions. Existing cryptographic code and dated research claims are unchanged.

## Related demos

<!-- BEGIN GENERATED RELATED DEMOS -->

- [Masked Core](https://systemslibrarian.github.io/crypto-lab-masked-core/)
- [Educational RSA](https://systemslibrarian.github.io/crypto-lab-rsa-educational/)
- [Timing Side-Channel](https://systemslibrarian.github.io/crypto-lab-timing-sidechannel/)
- [Timing Oracle](https://systemslibrarian.github.io/crypto-lab-timing-oracle/)
- [Lattice Fault](https://systemslibrarian.github.io/crypto-lab-lattice-fault/)

<!-- END GENERATED RELATED DEMOS -->
