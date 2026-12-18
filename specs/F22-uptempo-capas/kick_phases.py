"""Median level per band and phase of a four-on-the-floor kick (F22, plan section 1, criterion 3).

Usage: python kick_phases.py <audio> <bpm> <first hit in seconds> <number of beats> [--all]

By default only clean hits count (sub phase loud and free of mids, loud attack), as in a full mix;
--all uses every beat, for a render of the kick alone.
"""

import sys

import librosa
import numpy as np
from scipy.signal import butter, sosfiltfilt

BANDS = {"sub": (35, 120), "bass": (120, 400), "mid": (400, 2500), "hi": (4000, 15000)}
PHASES = {"attack": (0.0, 0.1), "sub": (0.125, 0.235), "tail": (0.26, 0.365)}


def db(x):
    return 10 * np.log10(np.mean(x**2) + 1e-12)


def main():
    path, bpm, first, beats = sys.argv[1], float(sys.argv[2]), float(sys.argv[3]), int(sys.argv[4])
    every = "--all" in sys.argv[5:]
    y, sr = librosa.load(path, sr=44100)
    bands = {
        name: sosfiltfilt(butter(4, edges, "band", fs=sr, output="sos"), y) for name, edges in BANDS.items()
    }

    def level(band, t, start, end):
        return db(bands[band][int((t + start) * sr) : int((t + end) * sr)])

    hits = []
    for i in range(beats):
        t = first + i * 60 / bpm
        if (t + PHASES["tail"][1]) * sr > len(y):
            break
        clean = (
            level("sub", t, 0.12, 0.23) > -5
            and level("mid", t, 0.13, 0.22) < -18
            and level("mid", t, 0.01, 0.09) > -12
        )
        audible = level("sub", t, *PHASES["sub"]) > -60
        if clean or (every and audible):
            hits.append(t)
    if not hits:
        sys.exit("no hits found: check the first hit, or use --all")

    m = {p: {b: float(np.median([level(b, t, *w) for t in hits])) for b in BANDS} for p, w in PHASES.items()}
    print(f"hits: {len(hits)}")
    for phase, row in m.items():
        print(f"{phase:7}", "  ".join(f"{b} {v:6.1f}" for b, v in row.items()))
    for phase in PHASES:
        print(f"{phase} mid-sub: {m[phase]['mid'] - m[phase]['sub']:+.1f}")
    print(f"tail sub - sub-phase sub: {m['tail']['sub'] - m['sub']['sub']:+.1f}")


if __name__ == "__main__":
    main()
