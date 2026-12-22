"""Checks for the take-home kit. Run from this folder's parent: python3 -m unittest discover -s tests"""

import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from statistics import correlation

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.dont_write_bytecode = True

import oracle  # noqa: E402
import run_game  # noqa: E402

FIXTURE = json.loads((ROOT / "fixtures" / "key-bytes.json").read_text(encoding="utf-8"))
FIPS = FIXTURE["fips197_example"]
KEY = bytes.fromhex(FIPS["key_hex"])
SOLUTION = ROOT / "solutions" / "unprotected.py"
STARTER = ROOT / "starters" / "unprotected.py"


def fixed_game(exercise="unprotected"):
    return oracle.Game(exercise, key=KEY)


def program(source):
    """Load a program from its text and return its recover function."""
    with tempfile.TemporaryDirectory() as folder:
        path = Path(folder) / "program.py"
        path.write_text(source, encoding="utf-8")
        return run_game.load_program(path)()


def change(before, after):
    source = SOLUTION.read_text(encoding="utf-8")
    assert source.count(before) == 1, before
    return program(source.replace(before, after))


class FixtureTests(unittest.TestCase):
    def test_the_sbox_and_the_example_of_fips_197_are_reproduced(self):
        self.assertEqual(bytes(oracle.SBOX).hex(), FIXTURE["sbox_hex"])
        plaintext = bytes.fromhex(FIPS["plaintext_hex"])
        outputs = bytes(oracle.SBOX[p ^ k] for p, k in zip(plaintext, KEY))
        self.assertEqual(outputs.hex(), FIPS["first_sbox_outputs_hex"])
        self.assertEqual([oracle.ones(value) for value in outputs], FIPS["ones"])

    def test_the_stored_samples_are_reproduced(self):
        for level, expected in zip(oracle.BASE_LEVELS, FIXTURE["base_levels"]):
            self.assertAlmostEqual(level, expected, places=11)
        for row in FIXTURE["stored_samples"]:
            self.assertEqual(oracle.store(row["power"]), row["stored"], row)
        for row in FIXTURE["traces"]:
            samples = oracle.record_trace(bytes.fromhex(row["plaintext_hex"]), KEY, row["masks"], row["noise"])
            self.assertEqual(list(samples), row["samples"], row)

    def test_the_solution_finds_the_best_guesses_of_the_example_traces(self):
        module = program(SOLUTION.read_text(encoding="utf-8")).__globals__
        for exercise, example in FIXTURE["examples"].items():
            plaintexts = run_game.helpers.blocks(bytes.fromhex(example["plaintexts_hex"]), 2)
            traces = run_game.helpers.blocks(bytes.fromhex(example["traces_hex"]), 4)
            self.assertEqual((len(plaintexts), len(traces)), (400, 400))
            for best in example["best_guesses"]:
                guess, index = best["guess"], best["key_byte"]
                self.assertEqual(module["recover_byte"](index, plaintexts, traces, oracle.SBOX), guess)
                predicted = [oracle.ones(oracle.SBOX[p[index] ^ guess]) for p in plaintexts]
                power = [trace[best["sample"]] for trace in traces]
                self.assertAlmostEqual(correlation(predicted, power), best["correlation"], places=10)
            right = [best["guess"] == key for best, key in zip(example["best_guesses"], bytes.fromhex(FIXTURE["example_key_hex"]))]
            self.assertEqual(right, [exercise == "unprotected"] * 2)


class GameTests(unittest.TestCase):
    def test_each_key_byte_is_needed_on_its_own(self):
        for row in FIXTURE["answers"]:
            result = fixed_game().finish(bytes.fromhex(row["answer_hex"]))
            self.assertEqual(result.won, row["won"], row)
            self.assertEqual(result.title, "Both key bytes recovered" if row["won"] else "These are not the key bytes")
            if not row["won"]:
                for index, right in enumerate(row["right"]):
                    self.assertIn(f"Key byte {index} is {'right' if right else 'wrong'}", result.detail)

    def test_the_result_counts_the_traces_and_explains_the_masks(self):
        game = fixed_game()
        self.assertIn("used 0 traces.", fixed_game().finish(b"\0\0").detail)
        game.traces(1)
        self.assertTrue(game.finish(KEY[:2]).detail.endswith("0x2B and 0x7E. Your program used 1 trace."))
        game = fixed_game("masked")
        game.traces(20)
        game.traces(30)
        detail = game.finish(b"\0\x7e").detail
        self.assertIn("it was 0x2B, and you returned 0x00. Key byte 1 is right. Your program used 50 traces.", detail)
        self.assertTrue(detail.endswith("so the traces do not show the key."))
        self.assertTrue(fixed_game("masked").finish(KEY[:2]).detail.endswith("a lucky guess: 1 game in 65,536."))

    def test_public_values_and_fresh_games(self):
        for exercise in oracle.EXERCISES:
            first, second = oracle.create_game(exercise), oracle.create_game(exercise)
            self.assertNotEqual(first._key, second._key)
            self.assertEqual(first.info(), {"sbox": oracle.SBOX, "trace_budget": 500})
            one, two = first.traces(100), first.traces(100)
            for data in (one, two):
                self.assertEqual(set(data), {"plaintexts", "traces"})
                self.assertEqual([len(p) for p in data["plaintexts"]], [2] * 100)
                self.assertEqual([len(t) for t in data["traces"]], [4] * 100)
            self.assertNotEqual(one["plaintexts"], two["plaintexts"])
            self.assertGreater(len(set(one["traces"])), 90)

    def test_masks_change_in_every_trace_and_only_in_the_masked_game(self):
        # With masks, the S-box output says nothing about the power. Without them, the expected correlation is 0.426.
        for exercise, low, high in (("unprotected", 0.33, 0.52), ("masked", -0.11, 0.11)):
            found = oracle.record_traces(exercise, KEY, 3000)
            for index in (0, 1):
                predicted = [oracle.ones(oracle.SBOX[p[index] ^ KEY[index]]) for p in found["plaintexts"]]
                measured = [correlation(predicted, [trace[t] for trace in found["traces"]]) for t in range(4)]
                self.assertTrue(low < measured[1 + index] < high, (exercise, measured))
                self.assertLess(max(abs(r) for t, r in enumerate(measured) if t != 1 + index), 0.11)

    def test_wrong_types_and_too_many_calls_stop_the_game(self):
        for wrong in (None, "2b", 43, [43, 126], (43, 126), {"message": b"+", "tag": b"~"}):
            with self.assertRaisesRegex(TypeError, "as bytes"):
                fixed_game().finish(wrong)
        for size in (0, 1, 3, 16):
            with self.assertRaisesRegex(ValueError, f"returned {size}"):
                fixed_game().finish(bytes(size))
        for wrong in ((), (0,), (-5,), (1.5,), (True,), ("100",), (None,), ([100],), (50, 50), (b"\x32",)):
            with self.assertRaisesRegex(TypeError, "one whole number, 1 or more"):
                fixed_game().traces(*wrong)
        self.assertEqual(len(fixed_game().traces(100.0)["traces"]), 100)  # The page takes 100.0 as 100 too.
        for wrong in ((0,), (False,), ("",), (b"",), ({},), (None, None), ([[]],)):
            with self.assertRaisesRegex(TypeError, "nothing between"):
                fixed_game().info(*wrong)
        for nothing in ((None,), ([],), ((),)):  # The page takes these as no argument too.
            self.assertEqual(fixed_game().info(*nothing), fixed_game().info())

        game = fixed_game()
        for _ in range(8):
            game.info()
        with self.assertRaisesRegex(RuntimeError, "at most 8 calls"):
            game.info()
        game = fixed_game()
        game.traces(499)
        game.traces(1)
        with self.assertRaisesRegex(RuntimeError, "500 traces in total, and this call brings your total to 501"):
            game.traces(1)
        with self.assertRaisesRegex(RuntimeError, "Over budget"):
            fixed_game().traces(501)
        with self.assertRaises(ValueError):
            oracle.Game("shuffled")


class ProgramTests(unittest.TestCase):
    def test_the_solution_wins_and_each_of_its_ideas_is_needed(self):
        solution = program(SOLUTION.read_text(encoding="utf-8"))
        no_sbox = change("sbox[plaintext[index] ^ guess]", "plaintext[index] ^ guess")
        few_traces = change("TRACES = 400", "TRACES = 20")
        for _ in range(3):
            self.assertTrue(run_game.play(solution, "unprotected").won)
            self.assertFalse(run_game.play(no_sbox, "unprotected").won)
            self.assertFalse(run_game.play(solution, "masked").won)
        # By simulation, 20 traces win fewer than 1 game in 100, so 8 games hold more than 2 wins less than once in 10,000 runs.
        self.assertLessEqual(sum(run_game.play(few_traces, "unprotected").won for _ in range(8)), 2)

    def test_the_command_line_counts_wins_in_both_exercises(self):
        for path, options, line in (
            (SOLUTION, [], "unprotected: 2/2 wins"),
            (SOLUTION, ["--exercise", "masked"], "masked: 0/2 wins"),
            (STARTER, [], "unprotected: 0/2 wins"),
            (STARTER, ["--exercise", "masked"], "masked: 0/2 wins"),
        ):
            command = [sys.executable, "-B", str(ROOT / "run_game.py"), str(path), "--trials", "2", *options]
            done = subprocess.run(command, capture_output=True, text=True, check=True)
            self.assertIn(line, done.stdout)


if __name__ == "__main__":
    unittest.main()
