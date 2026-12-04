/**
 * Reproducibility plumbing: URL permalinks, JSON/CSV export, and CSV trace import.
 * The parse/serialize functions are pure (DOM-free) so they are unit-tested in
 * io.test.ts; only the download/clipboard helpers touch the document.
 */

export interface CpaFigureState {
  traces: number;
  noise: number; // sigma
  seed: number;
}

/** Read figure state from a `#traces=..&noise=..&seed=..` URL hash. */
export function parseHashState(hash: string): Partial<CpaFigureState> {
  const out: Partial<CpaFigureState> = {};
  const q = new URLSearchParams(hash.replace(/^#/, ""));
  const num = (k: string) => (q.has(k) && Number.isFinite(Number(q.get(k))) ? Number(q.get(k)) : undefined);
  const t = num("traces");
  const n = num("noise");
  const s = num("seed");
  if (t !== undefined) out.traces = t;
  if (n !== undefined) out.noise = n;
  if (s !== undefined) out.seed = s;
  return out;
}

/** Serialize figure state into a hash fragment (with leading `#`). */
export function encodeHashState(s: CpaFigureState): string {
  return `#traces=${s.traces}&noise=${s.noise}&seed=${s.seed}`;
}

/** Per-guess correlation table as CSV text. */
export function serializeGuessCsv(scores: ArrayLike<number>): string {
  const rows = ["guess_hex,guess_dec,peak_abs_correlation"];
  for (let g = 0; g < scores.length; g++) {
    rows.push(`0x${g.toString(16).toUpperCase().padStart(2, "0")},${g},${scores[g].toFixed(6)}`);
  }
  return rows.join("\n") + "\n";
}

export interface ImportedTraces {
  plaintextByte: Uint8Array;
  traces: Float64Array[];
  numSamples: number;
}

/**
 * A plaintext-byte label is a *complete* integer token: decimal digits, or a
 * 0x-prefixed hex literal. Anything else is refused rather than silently
 * repaired, because every repair invents a measurement the file never made:
 * `3.7` truncated to 3, `0x1G` cut short to 1, `0x12xyz` to 18, `1e2` to 100,
 * and an empty cell defaulted to byte 0.
 */
function parseByteToken(cell: string): number | null {
  const dec = /^[0-9]+$/.test(cell);
  const hex = /^0[xX][0-9a-fA-F]+$/.test(cell);
  if (!dec && !hex) return null;
  const n = dec ? Number(cell) : parseInt(cell, 16);
  return Number.isSafeInteger(n) ? n : null;
}

/**
 * Parse a trace CSV. Format: one trace per row, first column the plaintext byte
 * (decimal or 0x-hex), remaining columns the power samples. An optional header
 * starts with plaintext_byte and names every sample column. Throws with a
 * clear message naming the original file line on malformed input.
 *
 * Samples are real-valued, so `1.5` and `0.1` are ordinary readings. A sample
 * cell that is empty or blank is *not* one: `Number("")` is 0, so accepting it
 * would record a missing measurement as a measured zero. Those are different
 * claims about the capture and the file has to say which it means.
 */
export function parseTracesCsv(text: string): ImportedTraces {
  const lines = text
    .split(/\r?\n/)
    .map((line, i) => ({ text: line.trim(), number: i + 1 }))
    .filter((line) => line.text.length > 0);
  if (lines.length === 0) throw new Error("The file is empty.");

  // Require the format's explicit header marker so malformed data can never
  // disappear just because the first label and a sample both fail validation.
  const firstCells = lines[0].text.split(",").map((c) => c.trim());
  const hasHeader = firstCells[0].toLowerCase() === "plaintext_byte";
  const sampleNames = hasHeader ? firstCells.slice(1) : [];
  if (hasHeader && (sampleNames.length === 0 || sampleNames.some((name) => !name))) {
    throw new Error(`Line ${lines[0].number}: the plaintext_byte header must name each sample column.`);
  }
  const dataLines = hasHeader ? lines.slice(1) : lines;
  if (dataLines.length === 0) throw new Error("No data rows found (only a header).");

  const plaintext: number[] = [];
  const traces: Float64Array[] = [];
  let numSamples = hasHeader ? sampleNames.length : -1;

  dataLines.forEach(({ text, number }) => {
    const cells = text.split(",").map((c) => c.trim());
    if (cells.length < 2) throw new Error(`Line ${number}: need a plaintext byte plus at least one sample.`);
    const pt = parseByteToken(cells[0]);
    if (pt === null)
      throw new Error(
        `Line ${number}: plaintext byte must be a whole number (e.g. 10) or a hex byte (e.g. 0x0A); got "${cells[0]}".`,
      );
    if (pt > 255) throw new Error(`Line ${number}: plaintext byte must be 0–255.`);
    const samples = cells.slice(1).map((c, j) => {
      if (c === "")
        throw new Error(
          `Line ${number}, sample ${j + 1}: the field is empty. A missing measurement is not a measured zero — supply the value or drop the row.`,
        );
      const v = Number(c);
      if (!Number.isFinite(v)) throw new Error(`Line ${number}, sample ${j + 1}: a sample is not a number ("${c}").`);
      return v;
    });
    if (numSamples === -1) numSamples = samples.length;
    else if (samples.length !== numSamples) throw new Error(`Line ${number}: expected ${numSamples} samples, got ${samples.length}.`);
    plaintext.push(pt); // already validated to 0–255; no masking, which would hide a bad label
    traces.push(Float64Array.from(samples));
  });

  if (traces.length < 2) throw new Error("Need at least 2 traces to correlate.");
  return { plaintextByte: Uint8Array.from(plaintext), traces, numSamples };
}

/** Build a small example CSV (from the lab's own simulated generator settings). */
export function exampleCsv(plaintextByte: ArrayLike<number>, traces: ArrayLike<number>[]): string {
  const ns = traces[0].length;
  const header = ["plaintext_byte", ...Array.from({ length: ns }, (_, i) => `s${i}`)].join(",");
  const rows = [header];
  for (let i = 0; i < traces.length; i++) {
    const t = traces[i];
    const cells = [String(plaintextByte[i])];
    for (let j = 0; j < ns; j++) cells.push((t[j] as number).toFixed(4));
    rows.push(cells.join(","));
  }
  return rows.join("\n") + "\n";
}

/* ---- DOM side effects (not imported by unit tests) ------------------- */

export function download(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

/** Copy text to the clipboard; resolves false if the browser blocks it. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
