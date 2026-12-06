/**
 * Simple Power Analysis on square-and-multiply modular exponentiation.
 *
 * This is the free win — the hook. A textbook left-to-right binary exponentiation
 * squares on every exponent bit and multiplies only when the bit is 1:
 *
 *   result = 1
 *   for each bit of e, most significant first:
 *     result = result^2 mod m         // a SQUARE — happens every bit
 *     if bit == 1: result = result·b mod m   // a MULTIPLY — only when bit is 1
 *
 * The classroom plot draws the recorded squares and multiplies with fixed widths.
 * The sequence represents the entered exponent. A basic RSA private key contains
 * a modulus and a private exponent (RFC 8017 §3.2).
 *
 * The modexp here is real (BigInt). The plot uses assigned widths, with no timing
 * or power measurements.
 */

export type OpKind = "square" | "multiply";

export interface Op {
  kind: OpKind;
  bit: number; // which exponent bit (index from MSB) this op belongs to
}

export interface SpaTrace {
  value: bigint; // base^exp mod modulus — the genuine result
  bits: number[]; // exponent bits, MSB first
  ops: Op[]; // the operation sequence a single power trace would reveal
}

/** Exponent bits, most-significant first (empty exponent 0 -> [0]). */
export function bitsOf(exp: bigint): number[] {
  if (exp <= 0n) return [0];
  const bits: number[] = [];
  let e = exp;
  while (e > 0n) {
    bits.push(Number(e & 1n));
    e >>= 1n;
  }
  bits.reverse();
  return bits;
}

/** Run real square-and-multiply and record the operation sequence it performs. */
export function spaExponentiate(base: bigint, exp: bigint, modulus: bigint): SpaTrace {
  const bits = bitsOf(exp);
  const ops: Op[] = [];
  let result = 1n % modulus;
  for (let i = 0; i < bits.length; i++) {
    result = (result * result) % modulus;
    ops.push({ kind: "square", bit: i });
    if (bits[i] === 1) {
      result = (result * base) % modulus;
      ops.push({ kind: "multiply", bit: i });
    }
  }
  return { value: result, bits, ops };
}

/**
 * The SPA attack itself: reconstruct the exponent from nothing but the SQUARE /
 * MULTIPLY pattern. A square opens a new bit (0); a following multiply flips it to
 * 1. If this equals the real exponent, the trace leaked the whole secret.
 */
export function readExponentFromOps(ops: Op[]): { bits: number[]; value: bigint } {
  const bits: number[] = [];
  for (const op of ops) {
    if (op.kind === "square") bits.push(0);
    else if (op.kind === "multiply" && bits.length > 0) bits[bits.length - 1] = 1;
  }
  let value = 0n;
  for (const b of bits) value = (value << 1n) | BigInt(b);
  return { bits, value };
}
