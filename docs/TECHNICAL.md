# Technical Appendix

The bridge from the on-page intuition to the formal machinery and its primary
sources. Everything below is implemented as stated; file references point at the
exact code.

## 1. The leakage model

A CMOS gate dissipates dynamic power roughly in proportion to the number of bits
that switch. Two standard first-order models capture this (`src/leakage/model.ts`):

- **Hamming weight** — `HW(v)` is the number of 1-bits in `v`. In a model that
  counts bit transitions, this is the count for a register changing from zero to `v`.
- **Hamming distance** — `HD(a, b) = HW(a ⊕ b)`. This counts changed bits from
  `a` to `b`. A fixed nonzero prior state can differ from the zero-state
  calculation. For example, changing binary `10` to `11` flips one bit, while
  `11` has Hamming weight two.

This lab targets the AES-128 first-round S-box output `v = SBox(p ⊕ k)` under the
Hamming-weight model. The simulated power at the leaking sample is

```
power_i = template[t] + LEAK_AMP · HW(SBox(p_i ⊕ k*)) + N(0, σ²)
```

where `template[t]` is a data-independent operation envelope (constant across
traces, so it contributes nothing to the per-sample correlation — it exists only
to give trace alignment a feature to lock onto) and `N(0, σ²)` is Gaussian
measurement noise (`src/leakage/traces.ts`).

> **Simplification vs. practice.** Real silicon leaks a noisier, device-specific
> mixture of HW/HD plus glitches and coupling; profiled/template attacks estimate
> that leakage function from data. Here the model is assumed, not profiled. What
> transfers is the *shape* of the dependence and the statistics built on it.

## 2. AES-128 and the attack point

The cipher is real AES-128 (FIPS-197). The S-box is derived from first
principles rather than hardcoded (`src/aes/aes.ts`): for each byte `b`,

```
SBox(b) = Affine( b^(-1) in GF(2^8) )
```

with the inverse taken modulo the AES polynomial `x^8 + x^4 + x^3 + x + 1`
(`0x11B`), `0` mapping to `0`, and the AES affine transform

```
Affine(x) = x ⊕ (x <<< 1) ⊕ (x <<< 2) ⊕ (x <<< 3) ⊕ (x <<< 4) ⊕ 0x63
```

(`<<<` = rotate-left over 8 bits). Correctness is pinned by FIPS-197 known-answer
tests (`src/aes/aes.test.ts`).

The power model assumes constant-time execution to isolate data-dependent power
leakage. The JavaScript AES is not a constant-time implementation: `subBytes` and
`keyExpansion` index the S-box with secret-dependent values, and `gmul` branches
on the high bit of state bytes during MixColumns. Functional known-answer tests
do not establish timing safety. This lab provides no timing measurements or
hardware leakage assessment and asserts no practical timing exploit. See
[BearSSL, Constant-Time Crypto](https://www.bearssl.org/constanttime.html) for
secret-dependent memory accesses and conditional jumps.

CPA attacks the first-round SubBytes output `SBox(p ⊕ k)`, one key byte at a time.
Recovering all 16 bytes recovers round-key 0, which **in AES-128 is the cipher
key** — so this is encryption-key recovery, not a MAC/authentication key.

## 3. Correlation Power Analysis (CPA)

Brier, Clavier & Olivier (2004). For each key-byte guess `k ∈ {0,…,255}` and each
sample point `t`, compute the Pearson correlation between the predicted leakage
`H_i(k) = HW(SBox(p_i ⊕ k))` and the measured power `T_i(t)` over `N` traces:

```
                Σ_i (H_i(k) − H̄(k)) (T_i(t) − T̄(t))
ρ(k, t) = ───────────────────────────────────────────────────
          sqrt( Σ_i (H_i(k) − H̄(k))²  ·  Σ_i (T_i(t) − T̄(t))² )
```

(`src/attack/stats.ts` for `ρ`; `src/attack/cpa.ts` for the sweep, which uses the
algebraically identical single-pass form with running sums so it can be evaluated
at any trace count). A leading candidate maximizes `max_t |ρ(k, t)|`. Several
candidates can share that maximum. The correct
guess predicts the modeled intermediate. Other predictions can have nonzero
population correlation with that intermediate, and a finite trial can rank a
competing guess first. A leading score alone does not verify recovery.

## 4. Differential Power Analysis (DPA)

Kocher, Jaffe & Jun (1999) — the original, difference-of-means form. Choose a
single predicted bit `b` of the intermediate as the selection function
`D_i(k) = bit_b( SBox(p_i ⊕ k) )`, partition the traces, and subtract the mean
traces (`src/attack/dpa.ts`):

```
Δ(k, t) = mean{ T_i(t) : D_i(k) = 1 } − mean{ T_i(t) : D_i(k) = 0 }
```

Competing partitions may also show a difference of means. In this exhibit the
two statistics are compared on the same synthetic measurements. The result
depends on the partition, leakage model, noise, and sampled checkpoints.

## 5. Trace-count economics

Under suitable sampling assumptions, fluctuations in a correlation estimate
shrink on the order of `1/√N`. The estimate is centered on the corresponding
population correlation, which can be nonzero for a competing prediction.
For additive noise independent of the signal, the model attenuates correlation
according to

```
ρ ≈ ρ_0 / sqrt(1 + σ² / var_signal)
```

where the signal variance and ideal correlation describe the configured model.
Exhibit 3 marks the first sampled rank-one checkpoint with a circle and
marks no observed rank-one result through the cap with a cross. The sweep
alone establishes neither a precise minimum nor a
general trace-count law. See [Brier, Clavier and Olivier, §§2–4](https://doi.org/10.1007/978-3-540-28632-5_2).

## 6. Trace alignment (resync)

Exhibit 4 assigns each synthetic trace one of 17 shifts, from −8 through +8
samples. Multiple traces can share a shift. The two displayed rankings describe
the fixed synthetic dataset before and after resynchronization. A single paired
trial cannot measure the cost or security of misalignment as a hardware defense.

## 7. Countermeasures (and their honest scope)

- **Boolean masking (first-order).** Each intermediate is split as `s ⊕ m` with a
  fresh independent uniform mask `m` per trace. Under that idealized model each share
  is independently distributed from the sensitive value.
  A finite run can still show nonzero sample correlations and cannot establish hardware security.
  Second-order attacks combine two sample points (the one handling `m` and the one
  handling `s ⊕ m`) and defeat it. That higher-order attack is named, not built.
- **Shuffling.** This simulator moves only the selected operation to one of
  four modeled time slots by default. The other operations stay in place, so
  contributions can overlap. A slot's correlation depends on both covariance
  and the variance of the combined samples. The fixed-size trial shows the
  outcome for its configured model and gives no general trace-count multiplier.
- **Hiding / noise injection.** The simulator increases the configured
  additive noise scale. The relationship in §5 describes attenuation under
  independent noise. The fixed-size trial does not measure a trace budget.

## References

1. **FIPS-197**, *Advanced Encryption Standard (AES)*, NIST, 2001 (updated 2023).
   The AES-128 specification and the known-answer vectors used in the tests.
2. **P. Kocher, J. Jaffe, B. Jun**, *Differential Power Analysis*, CRYPTO 1999,
   LNCS 1666, pp. 388–397. The original DPA.
3. **É. Brier, C. Clavier, F. Olivier**, *Correlation Power Analysis with a
   Leakage Model*, CHES 2004, LNCS 3156, pp. 16–29. CPA and the HW leakage model.
4. **S. Mangard, E. Oswald, T. Popp**, *Power Analysis Attacks: Revealing the
   Secrets of Smart Cards*, Springer, 2007. Standard reference for leakage models,
   alignment, masking, and higher-order attacks.
5. **NewAE Technology**, *ChipWhisperer* — the open-source capture/analysis
   platform that runs this exact CPA pipeline on real hardware.

## What is pedagogically simplified vs. standard practice

| Aspect | This lab | Real bench |
| --- | --- | --- |
| Traces | Simulated from real intermediates + Gaussian noise | Captured on an oscilloscope/ChipWhisperer |
| Leakage function | Assumed Hamming weight | Profiled or assumed; often HD, with glitches |
| Samples per trace | 40 (one op ≈ one sample) | thousands–millions; needs point-of-interest selection |
| Alignment feature | One clean template bump + trigger | Real operation envelope, often much noisier |
| Higher-order attacks | Named, not implemented | Implemented (2nd-order, template, ML) |
