# Power Trace Python kit

This kit plays the same games as the
[Challenge on the page](https://systemslibrarian.github.io/crypto-lab-power-trace/#challenge),
on your own computer. You need Python 3.10 or newer. There is nothing to install.

## Start here

Run only your own or trusted Python files. The native kit runs them with your local account’s
permissions, including access to files and the network available to that account.

1. Open `starters/unprotected.py` and read it. It records 100 traces and prints the first three.
2. Run it. It returns two zero bytes, so it wins only by luck: 1 game in 65,536.

   ```sh
   python3 run_game.py starters/unprotected.py
   ```

3. Change the program until it wins. Then make the number of traces smaller, and count how often it
   still wins:

   ```sh
   python3 run_game.py starters/unprotected.py --trials 50
   ```

4. Run the same program against the masked chip:

   ```sh
   python3 run_game.py starters/unprotected.py --exercise masked
   ```

On Windows, type `py` instead of `python3`.

## The game

A chip encrypts random plaintexts with a secret AES-128 key. Encryption starts in the same way for
each byte: the chip combines the plaintext byte with the key byte (XOR) and looks up the result in the
S-box, a public table of 256 numbers. The entry that it finds is the S-box output.

The power of the chip depends on the value that it stores. Each 1-bit of the value adds 4 to one power
sample. Random noise is added too. Its typical size (the standard deviation σ) is 12, so the noise is
three times as large as one 1-bit. Exhibit 2 on the page starts with the same measurement noise: its
slider shows σ = 3.0, counted in 1-bits. Each sample also has a fixed base level, and it is stored as a
whole number from 0 to 255.

| Exercise | What the chip stores |
| --- | --- |
| `unprotected` | the S-box output |
| `masked` | the S-box output XOR a mask. A mask is a random byte. Each S-box output gets a new one in every trace, and you never see it. |

Your program is a function `recover(oracle)`. It can use two methods:

| Method | What it returns | Limit in one game |
| --- | --- | --- |
| `oracle.info()` | a dictionary with `sbox` (the AES S-box, a list of 256 numbers) and `trace_budget` (the number 500) | 8 calls |
| `oracle.traces(count)` | `count` new traces, as a dictionary with two lists, `plaintexts` and `traces` | 500 traces, in one call or in several |

`plaintexts[i]` holds plaintext bytes 0 and 1 of trace `i`, as 2 bytes. `traces[i]` holds its four power
samples, as 4 bytes: whole numbers from 0 to 255.
Key byte 0 changes only one of the four samples, and key byte 1 changes another one. You are not told
which ones. Of the other two samples, one holds only noise, and one depends on a key byte that you do not need.

Return two bytes: key byte 0, then key byte 1. For example, `bytes([43, 126])`. You win a game when both
bytes are right. Every game has a new key, and every trace has a new plaintext and new noise. The
result of each game says how many traces your program used.

`run_game.py` prints what happened in each game, then your success rate with a 95% interval.
Add `--trials 20` to play more games.

Your program runs in a separate Python process. The runner keeps the game state and exposes the
oracle methods through the classroom interface. The file you select still runs with your local
account’s permissions, including its access to files and the network. Run only your own or
trusted Python files.

Your program may use 4 seconds for each game. An error, a broken rule or more time than that ends
the whole run. Stopped games are excluded from the win and loss counts.

You may use everything in Python's standard library. For example, `statistics.correlation(a, b)`
measures how closely two lists of numbers go up and down together.

## What is in the kit

- `starters/`: the program for you to finish.
- `solutions/`: one worked answer. Try it yourself first.
- `oracle.py`: the simulated chip, the S-box and the rules of the game.
- `run_game.py`: plays the games and counts the wins.
- `labkit/separate_process.py`: runs your program in its own process.
- `labkit/`: small helper functions. You do not need to read them.
- `tests/` and `fixtures/`: checks for the kit itself. Run them with
  `python3 -m unittest discover -s tests`.

The traces are simulated. The numbers of traces in this game say nothing about a real chip.
