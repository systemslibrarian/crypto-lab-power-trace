import { readFileSync } from "node:fs";
import type { StudentGame } from "crypto-lab-hidden-bit/experiments";
import { describe, expect, it } from "vitest";

import { bytesToHex, encryptBlock, hexToBytes, SBOX } from "../aes/aes";
import { cpaFromArrays } from "../attack/cpa";
import { pearson } from "../attack/stats";
import { HW } from "../leakage/model";
import { generateTraces } from "../leakage/traces";
import {
  ANSWER_BYTES,
  createKeyBytesChallenge,
  drawKey,
  drawSeeds,
  evaluateKeyBytes,
  explainKeyBytes,
  FIRST_SAMPLE,
  INFO_LIMIT,
  NOISE,
  recordSample,
  recordTraces,
  SAMPLES_PER_TRACE,
  STEPS_PER_BIT,
  TRACE_BUDGET,
  ZERO_LEVEL,
  type KeyByteExercise,
  type RecordedTraces,
} from "./key-bytes";

interface Fixture {
  readonly sbox_hex: string;
  readonly fips197_example: {
    readonly key_hex: string;
    readonly plaintext_hex: string;
    readonly first_sbox_outputs_hex: string;
    readonly ones: readonly number[];
  };
  readonly base_levels: readonly number[];
  readonly stored_samples: readonly { readonly power: number; readonly stored: number }[];
  readonly traces: readonly {
    readonly exercise: KeyByteExercise;
    readonly seed: number;
    readonly plaintext_hex: string;
    readonly samples: readonly number[];
  }[];
  readonly example_key_hex: string;
  readonly examples: Readonly<
    Record<
      KeyByteExercise,
      {
        readonly plaintexts_hex: string;
        readonly traces_hex: string;
        readonly best_guesses: readonly { readonly guess: number; readonly sample: number; readonly correlation: number }[];
      }
    >
  >;
  readonly answers: readonly { readonly answer_hex: string; readonly won: boolean; readonly right: readonly boolean[] }[];
}

const FIXTURE = JSON.parse(readFileSync(new URL("../../python/fixtures/key-bytes.json", import.meta.url), "utf8")) as Fixture;
const KEY = hexToBytes(FIXTURE.fips197_example.key_hex);
const EXERCISES: readonly KeyByteExercise[] = ["unprotected", "masked"];

const fixedGame = (exercise: KeyByteExercise = "unprotected"): StudentGame<Uint8Array> => createKeyBytesChallenge(exercise, { key: KEY });

/** The lab's own correlation attack on the recorded samples. */
const attack = ({ plaintexts, traces }: RecordedTraces, index: number) =>
  cpaFromArrays(
    Uint8Array.from(plaintexts, (bytes) => bytes[index]),
    traces.map((trace) => Float64Array.from(trace)),
    SAMPLES_PER_TRACE,
  );

async function play(game: StudentGame<Uint8Array>, count: number) {
  const recorded = (await game.oracles.traces(count)) as unknown as RecordedTraces;
  return game.finish(game.parseResult(Uint8Array.from([0, 1], (index) => attack(recorded, index).best)));
}

/** Correlation of the right prediction for one key byte with each of the four samples. */
const signal = ({ plaintexts, traces }: RecordedTraces, index: number): number[] => {
  const predicted = plaintexts.map((bytes) => HW[SBOX[bytes[index] ^ KEY[index]]]);
  return Array.from({ length: SAMPLES_PER_TRACE }, (_, t) => pearson(predicted, traces.map((trace) => trace[t])));
};

/** The bits that take both values, 0 and 1, somewhere in the list. */
const changingBits = (values: Iterable<number>): number => {
  let everOne = 0;
  let everZero = 0;
  for (const value of values) {
    everOne |= value;
    everZero |= ~value;
  }
  return (everOne & everZero) >>> 0;
};

describe("the key bytes game", () => {
  it("pins the limits, the noise and the values that info() discloses", async () => {
    expect([ANSWER_BYTES, TRACE_BUDGET, INFO_LIMIT]).toEqual([2, 500, 8]);
    expect([NOISE, STEPS_PER_BIT, ZERO_LEVEL, FIRST_SAMPLE, SAMPLES_PER_TRACE]).toEqual([3, 4, 60, 7, 4]);
    // The page's runner allows 1,024 requests per game. A program that asks for one trace at a time must stay below that.
    expect(TRACE_BUDGET + INFO_LIMIT).toBeLessThan(1_024);
    for (const exercise of EXERCISES) {
      const game = fixedGame(exercise);
      expect(Object.keys(game.oracles)).toEqual(["info", "traces"]);
      for (const nothing of [[], null, undefined]) {
        expect(await game.oracles.info(nothing)).toEqual({ sbox: Array.from(hexToBytes(FIXTURE.sbox_hex)), trace_budget: 500 });
      }
    }
  });

  it("agrees with the example of FIPS 197 for the first S-box step", () => {
    const example = FIXTURE.fips197_example;
    const outputs = hexToBytes(example.plaintext_hex).map((byte, i) => SBOX[byte ^ KEY[i]]);
    expect(bytesToHex(outputs)).toBe(example.first_sbox_outputs_hex);
    expect(Array.from(outputs, (value) => HW[value])).toEqual(example.ones);
    expect(bytesToHex(encryptBlock(hexToBytes(example.plaintext_hex), KEY))).toBe("3925841d02dc09fbdc118597196a0b32");
  });

  it("records the traces that an independent script computed from the same seeds", () => {
    // Without noise and without the 1-bits of the S-box outputs, only the base level of each sample is left.
    FIXTURE.base_levels.forEach((level, t) => {
      const targetByte = Math.max(0, t - 1);
      const { traces, plaintextByte } = generateTraces({ numTraces: 1, key: KEY, targetByte, noise: 0 });
      const data = t === 0 ? 0 : HW[SBOX[plaintextByte[0] ^ KEY[targetByte]]];
      expect(traces[0][FIRST_SAMPLE + t] - data).toBeCloseTo(level, 10);
    });
    expect(FIXTURE.traces).toHaveLength(10);
    for (const row of FIXTURE.traces) {
      expect(recordTraces(row.exercise, KEY, Uint32Array.of(row.seed)), `${row.exercise} ${row.seed}`).toEqual({
        plaintexts: [hexToBytes(row.plaintext_hex).slice(0, 2)],
        traces: [Uint8Array.from(row.samples)],
      });
    }
  });

  it("stores every sample as a whole number from 0 to 255", () => {
    for (const { power, stored } of FIXTURE.stored_samples) expect(recordSample(power), String(power)).toBe(stored);
  });

  it("reads both plaintext bytes from one and the same trace", () => {
    for (const countermeasure of ["none", "masking"] as const) {
      const [first, second] = [0, 1].map((targetByte) => generateTraces({ numTraces: 1, key: KEY, targetByte, noise: NOISE, seed: 99, countermeasure }));
      expect(second.traces).toEqual(first.traces);
    }
  });

  it("gives the expected guesses for the example traces, with the lab's own attack", () => {
    const seeds = Uint32Array.from({ length: 400 }, (_, i) => i + 1);
    const key = hexToBytes(FIXTURE.example_key_hex);
    for (const exercise of EXERCISES) {
      const example = FIXTURE.examples[exercise];
      const recorded = recordTraces(exercise, key, seeds);
      expect(bytesToHex(Uint8Array.from(recorded.plaintexts.flatMap((bytes) => [...bytes])))).toBe(example.plaintexts_hex);
      expect(bytesToHex(Uint8Array.from(recorded.traces.flatMap((bytes) => [...bytes])))).toBe(example.traces_hex);
      example.best_guesses.forEach((best, index) => {
        const curve = attack(recorded, index).curves[best.guess];
        expect(curve[best.sample]).toBeCloseTo(best.correlation, 9);
        // The kit's program looks for the largest correlation, without the sign.
        expect(Math.max(...attack(recorded, index).curves.flatMap((values) => [...values]))).toBeCloseTo(best.correlation, 9);
        expect(best.guess === key[index]).toBe(exercise === "unprotected");
      });
    }
  });

  it("is won with 500 traces in a fresh game, and lost when the outputs are masked", async () => {
    // By theory, 500 traces lose fewer than 1 game in 1,000,000. Masked traces win 1 game in 65,536.
    for (let game = 0; game < 3; game += 1) {
      expect((await play(createKeyBytesChallenge("unprotected"), 500)).won).toBe(true);
      expect((await play(createKeyBytesChallenge("masked"), 500)).won).toBe(false);
    }
  });

  it("draws a new key for every game and a new seed for every trace", async () => {
    // A fair bit has the same value in all 48 draws with probability 2^-47, so every bit has to change here.
    const keys = Array.from({ length: 48 }, drawKey);
    expect(keys.every((key) => key.length === 16)).toBe(true);
    for (let index = 0; index < 16; index += 1) expect(changingBits(keys.map((key) => key[index])), `key byte ${index}`).toBe(0xff);
    expect(changingBits(keys.map((key) => key[0] ^ key[1]))).toBe(0xff);

    const seeds = drawSeeds(100);
    expect(new Set(seeds).size).toBeGreaterThan(95);
    expect(changingBits(seeds)).toBe(0xffff_ffff);

    const details = await Promise.all(
      Array.from({ length: 8 }, async () => (await createKeyBytesChallenge("unprotected").finish(new Uint8Array(2))).detail),
    );
    expect(new Set(details).size).toBeGreaterThan(5);

    const game = fixedGame();
    const first = (await game.oracles.traces(100)) as unknown as RecordedTraces;
    const second = (await game.oracles.traces(100)) as unknown as RecordedTraces;
    expect(second.plaintexts).not.toEqual(first.plaintexts);
    expect(new Set(first.traces.map(String)).size).toBeGreaterThan(90);
  });

  it("shows each key byte at one sample only, and at none when the outputs are masked", () => {
    // Expected for the right prediction: sqrt(2 / 11) = 0.426. With no signal, 3,000 traces give 0 with a spread of 0.018.
    for (const exercise of EXERCISES) {
      const recorded = recordTraces(exercise, KEY, drawSeeds(3_000));
      for (const index of [0, 1]) {
        signal(recorded, index).forEach((correlation, t) => {
          if (exercise === "unprotected" && t === index + 1) {
            expect(correlation).toBeGreaterThan(0.33);
            expect(correlation).toBeLessThan(0.52);
          } else {
            expect(Math.abs(correlation), `${exercise} byte ${index} sample ${t}`).toBeLessThan(0.11);
          }
        });
      }
    }
  });

  it("needs both key bytes, each on its own", async () => {
    for (const { answer_hex, won, right } of FIXTURE.answers) {
      const answer = hexToBytes(answer_hex);
      expect(evaluateKeyBytes(answer, KEY), answer_hex).toEqual({ byte0Right: right[0], byte1Right: right[1], won });
      for (const exercise of EXERCISES) {
        const game = fixedGame(exercise);
        expect((await game.finish(game.parseResult(answer))).won, answer_hex).toBe(won);
      }
    }
  });

  it("explains every result in plain words", () => {
    const say = (answer: string, exercise: KeyByteExercise, traces: number) => {
      const bytes = hexToBytes(answer);
      return explainKeyBytes(evaluateKeyBytes(bytes, KEY), bytes, KEY, exercise, traces);
    };
    expect(say("2b7e", "unprotected", 400)).toEqual({
      title: "Both key bytes recovered",
      detail: "Key bytes 0 and 1 were 0x2B and 0x7E. Your program used 400 traces.",
    });
    expect(say("2b7e", "masked", 1)).toEqual({
      title: "Both key bytes recovered",
      detail:
        "Key bytes 0 and 1 were 0x2B and 0x7E. Your program used 1 trace. The masked traces do not show the key, so this was a lucky guess: 1 game in 65,536.",
    });
    expect(say("2b00", "unprotected", 60)).toEqual({
      title: "These are not the key bytes",
      detail: "Key byte 0 is right. Key byte 1 is wrong: it was 0x7E, and you returned 0x00. Your program used 60 traces.",
    });
    expect(say("0a7e", "masked", 500)).toEqual({
      title: "These are not the key bytes",
      detail:
        "Key byte 0 is wrong: it was 0x2B, and you returned 0x0A. Key byte 1 is right. Your program used 500 traces. Every S-box output was masked, so the traces do not show the key.",
    });
  });

  it("refuses a wrong answer type, a wrong count and too many traces or calls", async () => {
    for (const wrong of [43, "2b7e", [43, 126], null, { key: 43 }, true]) {
      expect(() => fixedGame().parseResult(wrong)).toThrow(/must return the two key bytes as bytes/);
    }
    for (const length of [0, 1, 3, 16]) {
      expect(() => fixedGame().parseResult(new Uint8Array(length))).toThrow(
        `must return exactly 2 bytes, key byte 0 and then key byte 1, but it returned ${length}.`,
      );
    }
    for (const wrong of [[], 0, -5, 1.5, null, true, "100", [100], [50, 50], { count: 100 }, Uint8Array.of(50)]) {
      await expect(fixedGame().oracles.traces(wrong)).rejects.toThrow("needs one whole number, 1 or more");
    }

    const spent = fixedGame();
    await spent.oracles.traces(499);
    await spent.oracles.traces(1);
    await expect(spent.oracles.traces(1)).rejects.toThrow("Over budget: this game allows 500 traces in total, and this call brings your total to 501.");
    await expect(spent.finish(Uint8Array.of(0x2b, 0x7e))).rejects.toThrow("This game has ended");
    await expect(fixedGame().oracles.traces(501)).rejects.toThrow("your total to 501");

    for (const wrong of ["please", 0, ["please"], {}]) {
      await expect(fixedGame().oracles.info(wrong)).rejects.toThrow("nothing between the parentheses");
    }
    const curious = fixedGame();
    for (let call = 0; call < INFO_LIMIT; call += 1) await curious.oracles.info([]);
    await expect(curious.oracles.info([])).rejects.toThrow("at most 8 calls");
  });

  it("writes the finished game into the record", async () => {
    for (const exercise of EXERCISES) {
      const game = fixedGame(exercise);
      await game.oracles.info([]);
      await game.oracles.traces(100);
      await game.oracles.traces(20);
      const outcome = await game.finish(Uint8Array.of(0x2b, 0));
      expect(outcome.record).toEqual({
        exercise,
        key_bytes: Uint8Array.of(0x2b, 0x7e),
        returned_bytes: Uint8Array.of(0x2b, 0),
        byte_0_right: true,
        byte_1_right: false,
        traces_used: 120,
      });
      expect(outcome.title).toBe("These are not the key bytes");
      expect(outcome.detail).toContain("Your program used 120 traces.");
      expect(outcome.queries.map((query) => query.method)).toEqual(["info (public)", "traces", "traces"]);
    }
  });
});
