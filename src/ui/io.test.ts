import { describe, it, expect } from "vitest";
import { parseHashState, encodeHashState, serializeGuessCsv, parseTracesCsv, exampleCsv } from "./io";

describe("permalink hash state", () => {
  it("round-trips", () => {
    const s = { traces: 2500, noise: 3, seed: 42 };
    expect(parseHashState(encodeHashState(s))).toEqual(s);
  });
  it("ignores junk and missing keys", () => {
    expect(parseHashState("#traces=100&noise=x")).toEqual({ traces: 100 });
    expect(parseHashState("")).toEqual({});
  });
});

describe("CSV export", () => {
  it("serializes per-guess correlations with a header", () => {
    const csv = serializeGuessCsv(new Float64Array([0.1, 0.5]));
    const lines = csv.trim().split("\n");
    expect(lines[0]).toBe("guess_hex,guess_dec,peak_abs_correlation");
    expect(lines[1]).toBe("0x00,0,0.100000");
    expect(lines[2]).toBe("0x01,1,0.500000");
  });
});

describe("CSV trace import", () => {
  it("parses a headered file", () => {
    const csv = "plaintext_byte,s0,s1\n10,1.5,2.5\n0x20,3,4\n255,5,6\n";
    const t = parseTracesCsv(csv);
    expect(t.numSamples).toBe(2);
    expect(Array.from(t.plaintextByte)).toEqual([10, 32, 255]);
    expect(Array.from(t.traces[1])).toEqual([3, 4]);
  });

  it("parses a headerless file", () => {
    const t = parseTracesCsv("1,0.1,0.2\n2,0.3,0.4\n");
    expect(t.traces.length).toBe(2);
    expect(t.numSamples).toBe(2);
  });

  it("rejects ragged rows, bad bytes, and too-few traces", () => {
    expect(() => parseTracesCsv("1,0.1,0.2\n2,0.3\n")).toThrow(/expected 2 samples/);
    expect(() => parseTracesCsv("300,0.1\n2,0.3\n")).toThrow(/0–255/);
    expect(() => parseTracesCsv("1,0.1\n")).toThrow(/at least 2 traces/);
    expect(() => parseTracesCsv("")).toThrow(/empty/);
  });

  // A silently repaired label or sample is a measurement the capture never
  // made. Every one of these used to be accepted: 3.7 as 3, 0x1G as 1,
  // 0x12xyz as 18, 1e2 as 100, an empty label as byte 0, and an empty or
  // blank sample as a measured 0.0.
  it("refuses a plaintext label that is not a complete byte token", () => {
    const H = "plaintext_byte,s0,s1\n9,3,4\n10,5,6\n";
    for (const bad of ["3.7", "0x1G", "0x12xyz", "1e2", "", " ", "-1", "0x", "+7", "0b11"]) {
      expect(() => parseTracesCsv(`${H}${bad},1,2\n`), `label "${bad}"`).toThrow(/plaintext byte must be/);
    }
  });

  it("refuses an empty or blank sample instead of recording a measured zero", () => {
    const H = "plaintext_byte,s0,s1\n9,3,4\n10,5,6\n";
    expect(() => parseTracesCsv(`${H}9,,2\n`)).toThrow(/missing measurement is not a measured zero/);
    expect(() => parseTracesCsv(`${H}9,   ,2\n`)).toThrow(/missing measurement is not a measured zero/);
  });

  it("names the offending file line and sample across a header and blank line", () => {
    const H = "plaintext_byte,s0,s1\r\n9,3,4\r\n\r\n10,5,6\r\n";
    expect(() => parseTracesCsv(`${H}3.7,1,2\n`)).toThrow(/Line 5:/);
    expect(() => parseTracesCsv(`${H}9,1,\n`)).toThrow(/Line 5, sample 2:/);
  });

  it("does not mistake a malformed first data row for a header", () => {
    for (const firstRow of ["0x1G,1,2", "0x1G,,2", "3.7,,2", ",,2"]) {
      expect(() => parseTracesCsv(`${firstRow}\n9,3,4\n10,5,6\n`))
        .toThrow(/Line 1: plaintext byte must be/);
    }
    const ok = parseTracesCsv("plaintext_byte,s0,s1\n9,3,4\n10,5,6\n");
    expect(ok.traces.length).toBe(2);
  });

  it("requires the explicit header to name every column used by the data", () => {
    expect(() => parseTracesCsv("plaintext_byte,,s1\n9,3,4\n10,5,6\n"))
      .toThrow(/Line 1: .*name each sample column/);
    expect(() => parseTracesCsv("plaintext_byte,s0\n9,3,4\n10,5,6\n"))
      .toThrow(/Line 2: expected 1 samples, got 2/);
  });

  it("still accepts fractional and signed sample readings", () => {
    // Samples are real-valued measurements; only the label is a byte.
    const t = parseTracesCsv("plaintext_byte,s0,s1\n9,1.5,-0.25\n0x0A,3e-2,4\n");
    expect(Array.from(t.plaintextByte)).toEqual([9, 10]);
    expect(Array.from(t.traces[0])).toEqual([1.5, -0.25]);
    expect(t.traces[1][0]).toBeCloseTo(0.03, 10);
  });

  it("re-imports its own exampleCsv losslessly (byte values)", () => {
    const pt = [17, 42, 200];
    const traces = [Float64Array.from([1, 2, 3]), Float64Array.from([4, 5, 6]), Float64Array.from([7, 8, 9])];
    const round = parseTracesCsv(exampleCsv(pt, traces));
    expect(Array.from(round.plaintextByte)).toEqual(pt);
    expect(round.numSamples).toBe(3);
  });
});
