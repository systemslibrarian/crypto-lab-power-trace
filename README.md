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
  The configured byte may or may not rank first. The **cryptographic result** reports the
   AES known-answer checks. The separate **security verdict** reports whether the configured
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
npm test           # unit tests incl. FIPS-197 KATs
npm run build      # typecheck + production build
npm run test:a11y  # WCAG 2.1 AA gate (both themes) against the built preview
```

Local a11y preview runs on port **4288** (`npm run preview -- --port 4288 --strictPort`).

## Related Demos

- [crypto-lab-rsa-educational](https://systemslibrarian.github.io/crypto-lab-rsa-educational/)
  — the RSA arithmetic behind the SPA exhibit.
- [crypto-lab-timing-sidechannel](https://systemslibrarian.github.io/crypto-lab-timing-sidechannel/)
  — an early-exit secret-comparison timing attack, distinct from the cache-line model here.
- [crypto-lab-timing-oracle](https://systemslibrarian.github.io/crypto-lab-timing-oracle/)
  — a remote timing oracle.
- [crypto-lab-lattice-fault](https://systemslibrarian.github.io/crypto-lab-lattice-fault/)
  — fault injection and PQC/NTT leakage, a different physical channel.

## Build & Verify

- **Unit tests** (Vitest), colocated as `src/**/*.test.ts`, including the cache-line model,
  all passing.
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
- **Accessibility gate:** `@axe-core/playwright` scans the production build for zero WCAG
  2.1 A/AA violations in **both** themes, and blocks the GitHub Pages deploy on any failure.
- **CI on every PR** (`.github/workflows/ci.yml`) runs unit tests, the typechecked build, a
  **bundle-size budget** (`npm run size`), and the a11y + behavior gate before merge;
  `deploy.yml` runs the same on `main` and only then publishes.

## Performance

CPA over all 256 guesses at 5,000 traces runs in well under a second in the browser; the
headline sliders recompute on `requestAnimationFrame`. Trace sets are generated once per
`(noise, seed)` pair and cached. Everything is deterministic: the same seed, trace count, and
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

- **AES specification.** National Institute of Standards and Technology (US). Advanced Encryption Standard (AES). FIPS 197, updated 2023. [doi:10.6028/NIST.FIPS.197-upd1](https://doi.org/10.6028/NIST.FIPS.197-upd1). The defining standard for the AES-128 computation.
- **Private-circuit countermeasure construction.** Yuval Ishai, Amit Sahai, David Wagner. Private Circuits: Securing Hardware against Probing Attacks. Advances in Cryptology — CRYPTO 2003, 2003, pp. 463-481. [doi:10.1007/978-3-540-45146-4_27](https://doi.org/10.1007/978-3-540-45146-4_27). The original ISW defensive circuit-protection construction for further study.

<!-- END GENERATED FURTHER READING -->

The page and this list share `src/reading.json`. Run `npm run reading:write` in the application directory after editing it; the build runs `npm run reading:check`. [The verification record](docs/doi-verification.json) records bibliographic metadata and editions. Existing cryptographic code and dated research claims are unchanged.
