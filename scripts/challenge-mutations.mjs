/**
 * One deliberate mistake per entry, in the code that decides who wins the Challenge.
 * check-challenge-mutations.mjs applies them one at a time and requires the named test to fail.
 */
export const sourceFile = "src/challenge/key-bytes.ts";
export const testFile = "src/challenge/key-bytes.test.ts";

const contract = "pins the limits, the noise and the values that info() discloses";
const fixture = "records the traces that an independent script computed from the same seeds";
const stored = "stores every sample as a whole number from 0 to 255";
const fresh = "draws a new key for every game and a new seed for every trace";
const both = "needs both key bytes, each on its own";
const words = "explains every result in plain words";
const errors = "refuses a wrong answer type, a wrong count and too many traces or calls";
const record = "writes the finished game into the record";

const byte0 = "const byte0Right = answer[0] === key[0];";
const byte1 = "const byte1Right = answer[1] === key[1];";
const bothBytes = "return { byte0Right, byte1Right, won: byte0Right && byte1Right };";
const drawnKey = "export const drawKey = (): Uint8Array => randomBytes(16);";
const drawnSeeds = "globalThis.crypto.getRandomValues(new Uint32Array(length));";
const wholeCount = 'if (typeof argument !== "number" || !Number.isInteger(argument) || argument < 1) {';
const storedValue = "return Math.min(255, Math.max(0, Math.round(power * STEPS_PER_BIT) + ZERO_LEVEL));";
const info = "return { sbox: Array.from(SBOX), trace_budget: TRACE_BUDGET };";

export const mutations = [
  // The win condition: two key bytes, each needed.
  { name: "key byte 0 is always right", owner: both, before: byte0, after: "const byte0Right = true;" },
  { name: "key byte 1 is always right", owner: both, before: byte1, after: "const byte1Right = true;" },
  { name: "key byte 0 is never right", owner: both, before: byte0, after: "const byte0Right = false;" },
  { name: "key byte 1 is compared with key byte 0", owner: both, before: byte1, after: "const byte1Right = answer[1] === key[0];" },
  { name: "key byte 0 is compared with the second byte of the answer", owner: both, before: byte0,
    after: "const byte0Right = answer[1] === key[0];" },
  { name: "only the high half of key byte 0 is compared", owner: both, before: byte0,
    after: "const byte0Right = answer[0] >> 4 === key[0] >> 4;" },
  { name: "only the high half of key byte 1 is compared", owner: both, before: byte1,
    after: "const byte1Right = answer[1] >> 4 === key[1] >> 4;" },
  { name: "one right byte is enough", owner: both, before: bothBytes,
    after: "return { byte0Right, byte1Right, won: byte0Right || byte1Right };" },
  { name: "key byte 0 is dropped from the win", owner: both, before: bothBytes,
    after: "return { byte0Right, byte1Right, won: byte1Right };" },
  { name: "key byte 1 is dropped from the win", owner: both, before: bothBytes,
    after: "return { byte0Right, byte1Right, won: byte0Right };" },
  { name: "every finished game is won", owner: both, before: "won: result.won,", after: "won: true," },
  { name: "no game is won", owner: both, before: "won: result.won,", after: "won: false," },

  // Fresh random values.
  { name: "every game has the same key", owner: fresh, before: drawnKey,
    after: "export const drawKey = (): Uint8Array => new Uint8Array(16);" },
  { name: "only one byte of the key is random", owner: fresh, before: drawnKey,
    after: "export const drawKey = (): Uint8Array => Uint8Array.from({ length: 16 }, (_, i) => (i === 0 ? randomBytes(1)[0] : 0));" },
  { name: "all key bytes are equal", owner: fresh, before: drawnKey,
    after: "export const drawKey = (): Uint8Array => new Uint8Array(16).fill(randomBytes(1)[0]);" },
  { name: "a new game does not draw its key", owner: fresh, before: "const key = options.key ?? drawKey();",
    after: "const key = options.key ?? new Uint8Array(16);" },
  { name: "every trace has the same seed", owner: fresh, before: drawnSeeds, after: "new Uint32Array(length);" },
  { name: "a seed has only 8 random bits", owner: fresh, before: drawnSeeds,
    after: "Uint32Array.from(randomBytes(length));" },
  { name: "every call records the same traces", owner: fresh, before: "drawSeeds(readCount(argument))",
    after: "Uint32Array.from({ length: readCount(argument) }, (_, i) => i)" },
  { name: "all traces of a call share one seed", owner: fresh, before: "drawSeeds(readCount(argument))",
    after: "new Uint32Array(readCount(argument)).fill(drawSeeds(1)[0])" },

  // The bench.
  { name: "the unprotected chip is masked", owner: fixture, before: 'unprotected: "none",', after: 'unprotected: "masking",' },
  { name: "the masked chip has no masks", owner: fixture, before: 'masked: "masking",', after: 'masked: "none",' },
  { name: "the masked chip shuffles instead", owner: fixture, before: 'masked: "masking",', after: 'masked: "shuffling",' },
  { name: "the bench ignores the exercise", owner: fixture, before: "countermeasure: COUNTERMEASURES[exercise]", after: 'countermeasure: "none"' },
  { name: "the traces have no noise", owner: fixture, before: "noise: NOISE,", after: "noise: 0," },
  { name: "the seed of a trace is ignored", owner: fixture, before: "noise: NOISE, seed,", after: "noise: NOISE, seed: 1," },
  { name: "both plaintext bytes are byte 0", owner: fixture, before: "key, targetByte, noise", after: "key, targetByte: targetByte * 0, noise" },
  { name: "the trace belongs to the neighbouring samples", owner: fixture,
    before: "slice(FIRST_SAMPLE, FIRST_SAMPLE + SAMPLES_PER_TRACE)", after: "slice(FIRST_SAMPLE + 1, FIRST_SAMPLE + 1 + SAMPLES_PER_TRACE)" },
  { name: "the noise is half as large", owner: contract, before: "export const NOISE = 3;", after: "export const NOISE = 1.5;" },
  { name: "the window starts one sample later", owner: contract, before: "export const FIRST_SAMPLE = BASE_INDEX - 1;",
    after: "export const FIRST_SAMPLE = BASE_INDEX;" },
  { name: "a trace has only three samples", owner: contract, before: "export const SAMPLES_PER_TRACE = 4;", after: "export const SAMPLES_PER_TRACE = 3;" },

  // The recorder.
  { name: "a 1-bit is stored as 2 steps", owner: contract, before: "export const STEPS_PER_BIT = 4;", after: "export const STEPS_PER_BIT = 2;" },
  { name: "power 0 is stored as 50", owner: contract, before: "export const ZERO_LEVEL = 60;", after: "export const ZERO_LEVEL = 50;" },
  { name: "samples are rounded down", owner: stored, before: storedValue,
    after: "return Math.min(255, Math.max(0, Math.floor(power * STEPS_PER_BIT) + ZERO_LEVEL));" },
  { name: "small samples wrap around", owner: stored, before: storedValue,
    after: "return Math.min(255, Math.round(power * STEPS_PER_BIT) + ZERO_LEVEL);" },
  { name: "large samples wrap around", owner: stored, before: storedValue,
    after: "return Math.max(0, Math.round(power * STEPS_PER_BIT) + ZERO_LEVEL);" },

  // Limits and what info() discloses.
  { name: "the budget is 5,000 traces", owner: contract, before: "export const TRACE_BUDGET = 500;", after: "export const TRACE_BUDGET = 5_000;" },
  { name: "info() may be called 80 times", owner: contract, before: "export const INFO_LIMIT = 8;", after: "export const INFO_LIMIT = 80;" },
  { name: "the answer has three bytes", owner: contract, before: "export const ANSWER_BYTES = 2;", after: "export const ANSWER_BYTES = 3;" },
  { name: "info() discloses a key byte", owner: contract, before: info,
    after: "return { sbox: Array.from(SBOX), trace_budget: TRACE_BUDGET, key: key[0] };" },
  { name: "info() returns the wrong budget", owner: contract, before: info,
    after: "return { sbox: Array.from(SBOX), trace_budget: TRACE_BUDGET + 1 };" },
  { name: "info() returns the S-box backwards", owner: contract, before: info,
    after: "return { sbox: Array.from(SBOX).reverse(), trace_budget: TRACE_BUDGET };" },
  { name: "info() refuses None", owner: contract, before: "argument === null || argument === undefined || ", after: "argument === undefined || " },
  { name: "the game does not apply the info() limit", owner: errors, before: "publicLimit: INFO_LIMIT,", after: "publicLimit: INFO_LIMIT * 2," },
  { name: "the game's own budget is one trace short", owner: errors, before: "budget: TRACE_BUDGET,", after: "budget: TRACE_BUDGET - 1," },
  { name: "info() costs budget", owner: record, before: "counted: false,", after: "counted: true," },
  { name: "recording traces is free", owner: record, before: "counted: true,", after: "counted: false," },
  { name: "a call that goes over the budget is allowed", owner: errors, before: "if (used > TRACE_BUDGET) {", after: "if (used > TRACE_BUDGET * 2) {" },
  { name: "the last trace of the budget is refused", owner: errors, before: "if (used > TRACE_BUDGET) {", after: "if (used >= TRACE_BUDGET) {" },
  { name: "only one call is compared with the budget", owner: errors, before: "used += count;", after: "used = count;" },

  // Reading what the program sends.
  { name: "a count of 0 is accepted", owner: errors, before: wholeCount, after: 'if (typeof argument !== "number" || !Number.isInteger(argument) || argument < 0) {' },
  { name: "a negative count is accepted", owner: errors, before: wholeCount, after: 'if (typeof argument !== "number" || !Number.isInteger(argument) || argument === 0) {' },
  { name: "a fraction is accepted as a count", owner: errors, before: wholeCount, after: 'if (typeof argument !== "number" || argument < 1) {' },
  { name: "any type is accepted as a count", owner: errors, before: wholeCount, after: "if (!(Number(argument) >= 1)) {" },
  { name: "info() accepts an argument", owner: errors, before: "if (!empty) throw", after: "if (false) throw" },
  { name: "info() refuses an empty list", owner: contract, before: "(Array.isArray(argument) && argument.length === 0)", after: "false" },
  { name: "info() accepts any list", owner: errors, before: "(Array.isArray(argument) && argument.length === 0)", after: "Array.isArray(argument)" },
  { name: "an answer of any type is accepted", owner: errors, before: "if (!(raw instanceof Uint8Array)) {", after: "if (raw === undefined) {" },
  { name: "a short answer is accepted", owner: errors, before: "if (raw.length !== ANSWER_BYTES) {", after: "if (raw.length > ANSWER_BYTES) {" },
  { name: "a long answer is accepted", owner: errors, before: "if (raw.length !== ANSWER_BYTES) {", after: "if (raw.length < ANSWER_BYTES) {" },

  // What the student reads.
  { name: "the messages for the two key bytes are swapped", owner: words,
    before: "`${report(0, result.byte0Right)} ${report(1, result.byte1Right)} ${used}${masked}`",
    after: "`${report(0, result.byte1Right)} ${report(1, result.byte0Right)} ${used}${masked}`" },
  { name: "the result shows the returned byte as the key byte", owner: words, before: "it was ${hex(key[index])}, and you", after: "it was ${hex(answer[index])}, and you" },
  { name: "a win shows the wrong key byte", owner: words, before: "${hex(key[0])} and ${hex(key[1])}", after: "${hex(key[0])} and ${hex(key[0])}" },
  { name: "one trace is called 1 traces", owner: words, before: 'tracesUsed === 1 ? "trace" : "traces"', after: '"traces"' },
  { name: "the unprotected chip is called masked", owner: words, before: 'const masked = exercise === "masked" ?', after: 'const masked = exercise !== "masked" ?' },
  { name: "a win against the masked chip is not called luck", owner: words, before: 'const luck = exercise === "masked" ?', after: 'const luck = exercise !== "masked" ?' },
  { name: "the result does not say how many traces were used", owner: record,
    before: "...explainKeyBytes(result, answer, key, exercise, used),", after: "...explainKeyBytes(result, answer, key, exercise, 0)," },

  // The record in the exported file.
  { name: "the record holds the whole key", owner: record, before: "key_bytes: key.slice(0, ANSWER_BYTES),", after: "key_bytes: key," },
  { name: "the record holds the key as the answer", owner: record, before: "returned_bytes: answer,", after: "returned_bytes: key.slice(0, ANSWER_BYTES)," },
  { name: "the record swaps the two results", owner: record, before: "byte_0_right: result.byte0Right,", after: "byte_0_right: result.byte1Right," },
  { name: "the record calls key byte 1 right", owner: record, before: "byte_1_right: result.byte1Right,", after: "byte_1_right: true," },
  { name: "the record reports the budget as the used traces", owner: record, before: "traces_used: used,", after: "traces_used: TRACE_BUDGET," },
];
