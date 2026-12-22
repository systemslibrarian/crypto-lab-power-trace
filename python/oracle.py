"""The Power Trace game: record power traces of an AES chip and recover two key bytes from them.

A chip encrypts random plaintexts with a secret AES-128 key. Its power depends on the values that
it stores: every 1-bit of a stored value adds a little. You receive a few power samples of each
encryption, with noise. Find the first two key bytes, and try to do it with few traces.

In "unprotected" the chip stores each S-box output itself. In "masked" it first combines (XORs)
each S-box output with a new random byte. The power is simulated. No real chip is measured.

This file is a separate Python version of the game on the page. It uses only the Python standard
library.
"""

import math
import secrets
from collections import namedtuple

EXERCISES = ("unprotected", "masked")
ANSWER_BYTES = 2
TRACE_BUDGET = 500
INFO_LIMIT = 8
NOISE = 3.0  # sigma of the noise; one 1-bit adds 1
SAMPLES_PER_TRACE = 4
STEPS_PER_BIT = 4  # the recorder stores whole numbers from 0 to 255: 4 steps for one 1-bit
ZERO_LEVEL = 60  # and this number for power 0

Evaluation = namedtuple("Evaluation", "byte_0_right byte_1_right won")
Result = namedtuple("Result", "won title detail")

_random = secrets.SystemRandom()


def _build_sbox():
    """The AES S-box, built from its definition in FIPS 197."""
    # Powers of 3 run through every value from 1 to 255, so they give every inverse.
    powers, value = [], 1
    for _ in range(255):
        powers.append(value)
        value ^= (value << 1) ^ (0x11B if value & 0x80 else 0)
    log = {power: exponent for exponent, power in enumerate(powers)}
    sbox = []
    for x in range(256):
        inverse = powers[-log[x] % 255] if x else 0
        spread = inverse
        for turn in range(1, 5):
            spread ^= (inverse << turn | inverse >> (8 - turn)) & 0xFF
        sbox.append(spread ^ 0x63)
    return sbox


SBOX = _build_sbox()


def ones(value):
    """The Hamming weight: how many bits of the value are 1."""
    return bin(value).count("1")


def base_level(sample):
    """The power at one of the bench's 40 sample points before any data is added. It never changes."""

    def bump(centre, width, height):
        return height * math.exp(-((sample - centre) ** 2) / (2 * width * width))

    return bump(15.5, 5, 5) + bump(30, 1.2, 16)


# Sample 7 comes before the first S-box operation. Samples 8, 9 and 10 belong to key bytes 0, 1 and 2.
BASE_LEVELS = tuple(base_level(7 + point) for point in range(SAMPLES_PER_TRACE))


def store(power):
    """Turn one sample into the whole number that the recorder stores."""
    return min(255, max(0, math.floor(power * STEPS_PER_BIT + 0.5) + ZERO_LEVEL))


def record_trace(plaintext, key, masks, noise):
    """The four stored samples of one trace. Without protection, every mask is 0."""
    stored_values = [SBOX[plaintext[j] ^ key[j]] ^ masks[j] for j in range(SAMPLES_PER_TRACE - 1)]
    data = [0] + [ones(value) for value in stored_values]
    return bytes(store(level + extra + NOISE * z) for level, extra, z in zip(BASE_LEVELS, data, noise))


def record_traces(exercise, key, count):
    """Measure `count` new encryptions. The entries at one position of the lists belong together."""
    recorded = {"plaintexts": [], "traces": []}
    for _ in range(count):
        plaintext = secrets.token_bytes(SAMPLES_PER_TRACE - 1)
        masks = secrets.token_bytes(SAMPLES_PER_TRACE - 1) if exercise == "masked" else bytes(SAMPLES_PER_TRACE - 1)
        noise = [_random.gauss(0, 1) for _ in range(SAMPLES_PER_TRACE)]
        recorded["plaintexts"].append(plaintext[:ANSWER_BYTES])
        recorded["traces"].append(record_trace(plaintext, key, masks, noise))
    return recorded


def evaluate(answer, key):
    byte_0_right, byte_1_right = answer[0] == key[0], answer[1] == key[1]
    return Evaluation(byte_0_right, byte_1_right, byte_0_right and byte_1_right)


def explain(result, answer, key, exercise, traces_used):
    """Say what happened in plain words. The game is over, so the key bytes may be shown."""
    used = f"Your program used {traces_used} {'trace' if traces_used == 1 else 'traces'}."
    masked = exercise == "masked"
    if result.won:
        luck = " The masked traces do not show the key, so this was a lucky guess: 1 game in 65,536." if masked else ""
        return Result(True, "Both key bytes recovered", f"Key bytes 0 and 1 were 0x{key[0]:02X} and 0x{key[1]:02X}. {used}{luck}")
    parts = []
    for index, right in enumerate((result.byte_0_right, result.byte_1_right)):
        if right:
            parts.append(f"Key byte {index} is right.")
        else:
            parts.append(f"Key byte {index} is wrong: it was 0x{key[index]:02X}, and you returned 0x{answer[index]:02X}.")
    parts.append(used)
    if masked:
        parts.append("Every S-box output was masked, so the traces do not show the key.")
    return Result(False, "These are not the key bytes", " ".join(parts))


def _only(arguments):
    """One argument arrives as itself, any other number of arguments as a list. The page does the same."""
    return arguments[0] if len(arguments) == 1 else list(arguments)


def _read_count(arguments):
    count = _only(arguments)
    if isinstance(count, float) and count.is_integer():  # The page takes 100.0 as the whole number 100.
        count = int(count)
    if not isinstance(count, int) or isinstance(count, bool) or count < 1:
        raise TypeError("oracle.traces(count) needs one whole number, 1 or more, for example oracle.traces(100).")
    return count


class Game:
    """One fresh game. Your program receives this object as `oracle`."""

    def __init__(self, exercise, key=None):
        if exercise not in EXERCISES:
            raise ValueError(f"choose one of: {', '.join(EXERCISES)}")
        self._exercise = exercise
        self._key = key or secrets.token_bytes(16)
        self._info_calls = 0
        self._used = 0

    def info(self, *arguments):
        """The public facts: the AES S-box as a list of 256 numbers, and the number of traces you may record."""
        self._info_calls += 1
        if self._info_calls > INFO_LIMIT:
            raise RuntimeError(f"This game allows at most {INFO_LIMIT} calls to its public helper oracles.")
        if _only(arguments) not in (None, [], ()):
            raise TypeError("Call oracle.info() with nothing between the parentheses.")
        return {"sbox": list(SBOX), "trace_budget": TRACE_BUDGET}

    def traces(self, *arguments):
        """traces(count): record `count` new traces."""
        count = _read_count(arguments)
        self._used += count
        if self._used > TRACE_BUDGET:
            raise RuntimeError(
                f"Over budget: this game allows {TRACE_BUDGET} traces in total, and this call brings your total to {self._used}."
            )
        return record_traces(self._exercise, self._key, count)

    def finish(self, answer):
        if not isinstance(answer, bytes):
            raise TypeError("recover(oracle) must return the two key bytes as bytes, for example bytes([43, 126]).")
        if len(answer) != ANSWER_BYTES:
            raise ValueError(
                f"recover(oracle) must return exactly {ANSWER_BYTES} bytes, key byte 0 and then key byte 1, but it returned {len(answer)}."
            )
        return explain(evaluate(answer, self._key), answer, self._key, self._exercise, self._used)


def create_game(exercise):
    return Game(exercise)
