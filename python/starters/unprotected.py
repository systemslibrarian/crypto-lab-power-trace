# Recover key bytes 0 and 1 from power traces. Then try to do it with fewer traces.


def recover(oracle) -> bytes:
    info = oracle.info()
    sbox = info["sbox"]              # the public AES S-box: a list of 256 numbers

    data = oracle.traces(100)        # record 100 new traces; you may record 500 per game
    plaintexts = data["plaintexts"]  # plaintexts[i]: plaintext bytes 0 and 1 of trace i
    traces = data["traces"]          # traces[i]: the four power samples of trace i
    for i in range(3):
        print("trace", i, "plaintext bytes:", list(plaintexts[i]), "power samples:", list(traces[i]))

    # TODO: find the value of key byte 0 that explains the power samples best.
    # Then do the same for key byte 1. You can use the same traces again.
    return bytes([0, 0])             # key byte 0, then key byte 1
