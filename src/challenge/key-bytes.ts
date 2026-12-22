/**
 * Challenge game: recover two AES key bytes from simulated power traces, with as few traces as possible.
 *
 * Every game draws a new key. The traces come from the lab's own bench (generateTraces), which
 * runs the first S-box step of AES-128 and adds the lab's leakage and noise. In the first exercise
 * the bench has no countermeasure. In the second it uses the lab's Boolean masking. The program
 * decides how many traces to record. It has to return key bytes 0 and 1, and every trace holds
 * the plaintext bytes for both.
 */
import {
  createBudgetedGame,
  type KitJudgement,
  type StudentGame,
  type WireValue,
} from "crypto-lab-hidden-bit/experiments";

import { SBOX } from "../aes/aes";
import { BASE_INDEX, generateTraces, type Countermeasure } from "../leakage/traces";
import { hex } from "../ui/dom";

export type KeyByteExercise = "unprotected" | "masked";

/** Which countermeasure of the bench each exercise uses. */
const COUNTERMEASURES: Readonly<Record<KeyByteExercise, Countermeasure>> = {
  unprotected: "none",
  masked: "masking",
};

/** The answer holds this many key bytes, from byte 0 on. */
export const ANSWER_BYTES = 2;
/** Traces that one game may record in total. */
export const TRACE_BUDGET = 500;
/** `oracle.info()` is free and always returns the same values. */
export const INFO_LIMIT = 8;
/** Sigma of the Gaussian noise: the value that the CPA exhibit starts with. One 1-bit adds 1. */
export const NOISE = 3;
/** Each trace holds these samples: one before the first S-box operation, then those of key bytes 0, 1 and 2. */
export const FIRST_SAMPLE = BASE_INDEX - 1;
export const SAMPLES_PER_TRACE = 4;
/** The recorder stores whole numbers from 0 to 255: this many steps for one 1-bit, and this number for power 0. */
export const STEPS_PER_BIT = 4;
export const ZERO_LEVEL = 60;

const randomBytes = (length: number): Uint8Array => globalThis.crypto.getRandomValues(new Uint8Array(length));

export const drawKey = (): Uint8Array => randomBytes(16);

/** One seed for every trace, from the browser's cryptographic generator. */
export const drawSeeds = (length: number): Uint32Array => globalThis.crypto.getRandomValues(new Uint32Array(length));

/** Turn one sample of the bench into the whole number that the recorder stores. */
export function recordSample(power: number): number {
  return Math.min(255, Math.max(0, Math.round(power * STEPS_PER_BIT) + ZERO_LEVEL));
}

/** Two lists of equal length: the entries at one position belong to one trace. */
export type RecordedTraces = {
  /** Plaintext bytes 0 and 1 of each trace. */
  readonly plaintexts: Uint8Array[];
  /** The stored samples of each trace. */
  readonly traces: Uint8Array[];
};

/**
 * Record one trace per seed with the lab's own bench.
 *
 * The bench reports the plaintext byte of one key byte at a time, so it runs once for each key
 * byte. The same seed gives the same trace again. Every trace has its own seed on purpose: the
 * bench has a small 32-bit generator, and one seed for a whole game would show a program
 * hundreds of its outputs in a row.
 */
export function recordTraces(exercise: KeyByteExercise, key: Uint8Array, seeds: Uint32Array): RecordedTraces {
  const recorded: RecordedTraces = { plaintexts: [], traces: [] };
  for (const seed of seeds) {
    const runs = Array.from({ length: ANSWER_BYTES }, (_, targetByte) =>
      generateTraces({ numTraces: 1, key, targetByte, noise: NOISE, seed, countermeasure: COUNTERMEASURES[exercise] }),
    );
    const samples = runs[0].traces[0].slice(FIRST_SAMPLE, FIRST_SAMPLE + SAMPLES_PER_TRACE);
    recorded.plaintexts.push(Uint8Array.from(runs, (run) => run.plaintextByte[0]));
    recorded.traces.push(Uint8Array.from(samples, recordSample));
  }
  return recorded;
}

export interface KeyByteEvaluation {
  readonly byte0Right: boolean;
  readonly byte1Right: boolean;
  readonly won: boolean;
}

export function evaluateKeyBytes(answer: Uint8Array, key: Uint8Array): KeyByteEvaluation {
  const byte0Right = answer[0] === key[0];
  const byte1Right = answer[1] === key[1];
  return { byte0Right, byte1Right, won: byte0Right && byte1Right };
}

/** Say what happened in plain words. The game is over, so the key bytes may be shown. */
export function explainKeyBytes(
  result: KeyByteEvaluation,
  answer: Uint8Array,
  key: Uint8Array,
  exercise: KeyByteExercise,
  tracesUsed: number,
): { readonly title: string; readonly detail: string } {
  const used = `Your program used ${tracesUsed} ${tracesUsed === 1 ? "trace" : "traces"}.`;
  if (result.won) {
    const luck = exercise === "masked" ? " The masked traces do not show the key, so this was a lucky guess: 1 game in 65,536." : "";
    return {
      title: "Both key bytes recovered",
      detail: `Key bytes 0 and 1 were ${hex(key[0])} and ${hex(key[1])}. ${used}${luck}`,
    };
  }
  const report = (index: number, right: boolean): string =>
    right
      ? `Key byte ${index} is right.`
      : `Key byte ${index} is wrong: it was ${hex(key[index])}, and you returned ${hex(answer[index])}.`;
  const masked = exercise === "masked" ? " Every S-box output was masked, so the traces do not show the key." : "";
  return {
    title: "These are not the key bytes",
    detail: `${report(0, result.byte0Right)} ${report(1, result.byte1Right)} ${used}${masked}`,
  };
}

function readCount(argument: unknown): number {
  if (typeof argument !== "number" || !Number.isInteger(argument) || argument < 1) {
    throw new Error("oracle.traces(count) needs one whole number, 1 or more, for example oracle.traces(100).");
  }
  return argument;
}

function readAnswer(raw: unknown): Uint8Array {
  if (!(raw instanceof Uint8Array)) {
    throw new Error("recover(oracle) must return the two key bytes as bytes, for example bytes([43, 126]).");
  }
  if (raw.length !== ANSWER_BYTES) {
    throw new Error(
      `recover(oracle) must return exactly ${ANSWER_BYTES} bytes, key byte 0 and then key byte 1, but it returned ${raw.length}.`,
    );
  }
  return raw;
}

export interface KeyBytesOptions {
  /** A fixed key for tests. Real games always draw a new one. */
  readonly key?: Uint8Array;
}

/** One fresh game for the browser Challenge. */
export function createKeyBytesChallenge(exercise: KeyByteExercise, options: KeyBytesOptions = {}): StudentGame<Uint8Array> {
  const key = options.key ?? drawKey();
  let used = 0;

  return createBudgetedGame<Uint8Array>({
    budget: TRACE_BUDGET,
    publicLimit: INFO_LIMIT,
    methods: {
      info: {
        counted: false,
        run(argument: unknown): WireValue {
          const empty = argument === null || argument === undefined || (Array.isArray(argument) && argument.length === 0);
          if (!empty) throw new Error("Call oracle.info() with nothing between the parentheses.");
          return { sbox: Array.from(SBOX), trace_budget: TRACE_BUDGET };
        },
      },
      traces: {
        counted: true,
        cost(argument: unknown): number {
          const count = readCount(argument);
          used += count;
          if (used > TRACE_BUDGET) {
            throw new Error(`Over budget: this game allows ${TRACE_BUDGET} traces in total, and this call brings your total to ${used}.`);
          }
          return count;
        },
        run: (argument: unknown): WireValue => recordTraces(exercise, key, drawSeeds(readCount(argument))),
      },
    },
    parseResult: readAnswer,
    judge(answer): KitJudgement {
      const result = evaluateKeyBytes(answer, key);
      return {
        won: result.won,
        ...explainKeyBytes(result, answer, key, exercise, used),
        record: {
          exercise,
          key_bytes: key.slice(0, ANSWER_BYTES),
          returned_bytes: answer,
          byte_0_right: result.byte0Right,
          byte_1_right: result.byte1Right,
          traces_used: used,
        },
      };
    },
  });
}
