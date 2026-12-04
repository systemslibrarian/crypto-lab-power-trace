/**
 * Hamming weight counts bits set; Hamming distance counts bits changed. These
 * counts are simple proxies for data-dependent power in different circuits.
 * Their accuracy depends on the device and how its power is measured.
 */

/** Precomputed Hamming weight of every byte (popcount 0..8). */
export const HW: Uint8Array = (() => {
  const t = new Uint8Array(256);
  for (let b = 0; b < 256; b++) {
    let v = b;
    let c = 0;
    while (v) {
      c += v & 1;
      v >>= 1;
    }
    t[b] = c;
  }
  return t;
})();

/** Hamming weight: number of 1 bits (models a register loaded with a value). */
export function hammingWeight(byte: number): number {
  return HW[byte & 0xff];
}

/** Hamming distance: bits that flip from a to b (models a register transition). */
export function hammingDistance(a: number, b: number): number {
  return HW[(a ^ b) & 0xff];
}
