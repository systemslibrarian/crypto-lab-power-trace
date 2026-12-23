import "crypto-lab-hidden-bit/experiments/style.css";
import { mountStudentWorkspace, type StudentExercise, type StudentWorkspace } from "crypto-lab-hidden-bit/experiments";

import solution from "../python/solutions/unprotected.py?raw";
import starter from "../python/starters/unprotected.py?raw";
import { isChallengeLink } from "./challenge-link";
import { addNativeKitNotice } from "./native-kit-notice";
import {
  createKeyBytesChallenge,
  INFO_LIMIT,
  NOISE,
  SAMPLES_PER_TRACE,
  STEPS_PER_BIT,
  TRACE_BUDGET,
} from "./challenge/key-bytes";

/** The shared panel can also run JavaScript. This lab offers Python only, so this is never shown. */
const UNUSED_JAVASCRIPT = "async function attack() { return new Uint8Array(2); }";

const SUCCESS =
  "Success is the share of fresh games you won. You win a game only when both key bytes are right. A program that guesses wins 1 game in 65,536. The result is about this lab’s simulated power traces. It says nothing about a real chip.";

const ANSWER =
  "Return two bytes: key byte 0, then key byte 1. For example, bytes([43, 126]) says that key byte 0 is 43 and key byte 1 is 126.";

const API = `def recover(oracle) -> bytes. oracle.info() returns a dictionary with "sbox", the AES S-box as a list of 256 numbers, and "trace_budget", the number ${TRACE_BUDGET}. oracle.traces(count) records new traces. It returns a dictionary with two lists: plaintexts[i] holds plaintext bytes 0 and 1 of trace i, as 2 bytes. traces[i] holds its ${SAMPLES_PER_TRACE} power samples, as ${SAMPLES_PER_TRACE} bytes: whole numbers from 0 to 255. You may use Python’s standard library. For example, statistics.correlation(a, b) measures how closely two lists of numbers go up and down together.`;

const CHIP =
  "The chip encrypts a new random plaintext in every trace with AES-128. For each key byte it first computes the S-box output: SBOX[plaintext byte XOR key byte]. The S-box is a public table of 256 numbers.";

const BUDGET = `${TRACE_BUDGET} traces per game, in one call or in several. oracle.info() is free, and you may call it up to ${INFO_LIMIT} times. You get one answer per game.`;

const NOTES = [
  `A trace has ${SAMPLES_PER_TRACE} power samples. Each 1-bit of a stored value adds ${STEPS_PER_BIT} to one sample. Random noise is added to every sample. Its typical size (the standard deviation σ) is ${NOISE * STEPS_PER_BIT}, so it is ${NOISE} times as large as one 1-bit. Exhibit 2 starts with the same measurement noise: its slider shows σ = 3.0, counted in 1-bits.`,
  "Key byte 0 changes only one of the four samples, and key byte 1 changes another one. You are not told which ones. Of the other two samples, one holds only noise, and one depends on a key byte that you do not need.",
];

export const unprotected: StudentExercise<Uint8Array> = {
  id: "power-trace-unprotected",
  label: "Recover two key bytes from an unprotected chip",
  description: "The chip stores every S-box output as it is, so its power depends on the key.",
  inputHint: ANSWER,
  apiHint: API,
  metric: { kind: "recovery", explanation: SUCCESS },
  card: {
    construction: `${CHIP} The chip then stores this output without any protection.`,
    game: "Every game has a new secret key. Record traces, and return the first two bytes of the key. The result says how many traces you used.",
    budget: BUDGET,
    predict: "Before you run anything, write down how few traces are enough to win 9 of 10 games. The first slider in Exhibit 2 gives you a first idea.",
    notes: NOTES,
    links: [
      {
        href: "https://doi.org/10.1007/978-3-540-28632-5_2",
        label: "Correlation Power Analysis with a Leakage Model (2004): the attack of Exhibit 2",
      },
      { href: "https://doi.org/10.6028/NIST.FIPS.197-upd1", label: "FIPS 197: the AES standard, with the S-box" },
    ],
  },
  starter: UNUSED_JAVASCRIPT,
  python: { starter, apiHint: API },
  worked: {
    source: UNUSED_JAVASCRIPT,
    pythonSource: solution,
    title: "Predict the power for every possible key byte",
    prediction: "Close to 100% success with 400 traces. By theory, fewer than 1 game in 100,000 is lost.",
    explanation:
      "The program tries all 256 values of a key byte. For each value it computes the S-box output of every trace and counts the 1-bits. This is a prediction of the power. With the right value, the prediction goes up and down with one of the four samples. Count everything in 1-bits. The variance (the square of the standard deviation) of the number of 1-bits is 2, and the variance of the noise is 3 × 3 = 9. So the correlation of the right value is about √(2 / (2 + 9)) = 0.43. With a wrong value and many traces, it stays below 0.1. With few traces, a wrong value can fit best by chance. A separate simulation played 3,000 games for each number of traces. This program won about 20% of them with 50 traces, 77% with 100, 90% with 125 and more than 99% with 200. In the second exercise, a random mask changes every stored value. Then even the right prediction has nothing to do with the power.",
  },
  createGame: () => createKeyBytesChallenge("unprotected"),
};

export const masked: StudentExercise<Uint8Array> = {
  id: "power-trace-masked",
  label: "Run the same program against a masked chip",
  description: "The chip hides every S-box output behind a mask, which is a random byte. Each S-box output gets a new mask in every trace.",
  inputHint: ANSWER,
  apiHint: API,
  metric: { kind: "recovery", explanation: SUCCESS },
  card: {
    construction: `${CHIP} The chip then stores this output XOR a mask. This is the Boolean masking of Exhibit 6.`,
    game: "Every game has a new secret key. You never see a mask. Record traces, and return the first two bytes of the key.",
    budget: BUDGET,
    predict: "Before you run anything, decide how often your program from the first exercise will win here, and whether more traces could help.",
    notes: NOTES,
    links: [
      {
        href: "https://doi.org/10.1007/978-3-540-45146-4_27",
        label: "Private Circuits (2003): protection with random masks",
      },
    ],
  },
  starter: UNUSED_JAVASCRIPT,
  python: { starter, apiHint: API },
  worked: {
    source: UNUSED_JAVASCRIPT,
    pythonSource: solution,
    title: "The same program, against the masked chip",
    prediction: "No more wins than with a guess: 1 game in 65,536.",
    explanation:
      "This is the program from the first exercise, unchanged. The chip stores the S-box output XOR a random mask. Such a value is completely random, whatever the key is, so no prediction fits. The program still returns the value that fits best by chance, and its best correlation is only about 0.16 with 400 traces. In this game, more traces do not help. But this lab’s model leaves one thing out: a real chip has to handle the mask too, and that also changes its power. An attack that combines the two power values can find the key again. The Challenge of the lab “Masked Core” is about that attack.",
  },
  createGame: () => createKeyBytesChallenge("masked"),
};

export function mountPowerTraceChallenge(panel: HTMLElement): StudentWorkspace {
  panel.classList.add("student-workspace");
  return mountStudentWorkspace(panel, {
    exercises: [unprotected, masked],
    kind: "Recover",
    level: "Advanced",
    heading: "Challenge",
    kicker: "STUDENT-WRITTEN PYTHON",
    goal: "Recover two bytes of a secret AES key from power traces, and find out how few traces are enough.",
    intro:
      "Exhibit 2 finds one key byte for you. Now you write such an attack yourself in Python, and you decide how many simulated power traces it uses. Your program returns the first two key bytes. In the second exercise, random masks hide the values that the chip stores.",
    rules:
      "Every game draws a new key. Every trace has a new random plaintext and new noise. You win a game when both key bytes are right. One right byte is not enough. An exception, a wrong return type, a wrong argument, too many traces or a timeout stops the run as an error. It is never counted as a win.",
    runtimeHint:
      "Every game starts your program again from the beginning, with a new key. Your Python runs inside this page, in a separate worker, and only with the Python standard library. A program that needs more than 4 seconds for one game is stopped, and the next run starts clean.",
    traceHint:
      "This shows how your program recorded its traces, the first and last of them, and which key bytes were right. The key bytes appear only here, after your program has returned its answer.",
    languages: ["python"],
    classroom: {
      title: "A classroom experiment",
      steps: [
        "Write down how few traces you think are enough to win 9 of 10 games.",
        "Run the starter without changing it. It prints three traces. Explain why three traces cannot show you the key.",
        "Write the attack with 400 traces. Then use fewer and fewer traces, and play 20 games with each number. What is the smallest number that still wins at least 18 of 20 games?",
        "Print the best correlation for each key byte and the sample where you found it. Then let your program use only that sample, and compare both programs at 100 traces. Use the Python kit with --trials 200 for this step.",
        "Run your first program against the masked chip, with 400 traces. Compare the best correlation with the first exercise. Explain why the program still returns two bytes, and why they are wrong.",
      ],
      handIn: "Hand in your program, the smallest number of traces with its measured success, and your answers to the last two steps.",
    },
    defaultTrials: 10,
    maxTrials: 20,
    pythonKit: { href: "power-trace-python-kit.zip", label: "Download the Python kit" },
    exportFilename: "power-trace-challenge.json",
    onMount: addNativeKitNotice,
  });
}

let workspace: StudentWorkspace | undefined;

/** Mount the panel once. For a Challenge link, also scroll to it, now that it has its height. */
export function openChallenge(section: HTMLElement): void {
  workspace ??= mountPowerTraceChallenge(section);
  if (!isChallengeLink()) return;
  if (!location.hash.startsWith("#share=")) history.replaceState(null, "", "#challenge");
  section.scrollIntoView();
}
