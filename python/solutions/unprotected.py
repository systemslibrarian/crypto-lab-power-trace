from statistics import correlation

TRACES = 400  # You may record 500. Try fewer, and count how often you still win.
# Keep at least 20. With fewer traces, all predictions of one guess can be equal,
# and then statistics.correlation stops the game with an error.


def ones(value):
    """The number of 1-bits in a value. Each of them adds a little to the power."""
    return bin(value).count("1")


def recover_byte(index, plaintexts, traces, sbox):
    # Four lists: the first sample of every trace, the second sample of every trace, and so on.
    # Only one of the four depends on this key byte, and we do not know which one.
    samples = [[trace[t] for trace in traces] for t in range(4)]

    def score(guess):
        # If the guess is right, the chip stored sbox[plaintext ^ guess] in every trace.
        # So we can predict which traces needed more power and which needed less.
        predicted = [ones(sbox[plaintext[index] ^ guess]) for plaintext in plaintexts]
        # A correlation near 0 means that the prediction has nothing to do with the power.
        return max(correlation(predicted, power) for power in samples)

    # The prediction of the right guess fits best.
    return max(range(256), key=score)


def recover(oracle) -> bytes:
    sbox = oracle.info()["sbox"]
    data = oracle.traces(TRACES)
    # Every trace holds both plaintext bytes, so the same traces give both key bytes.
    return bytes([recover_byte(index, data["plaintexts"], data["traces"], sbox) for index in (0, 1)])
