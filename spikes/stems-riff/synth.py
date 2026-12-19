"""Render basic-pitch notes of a stem as a plain saw synth, for listening."""
import sys
import numpy as np, soundfile as sf
from basic_pitch.inference import predict
from basic_pitch import ICASSP_2022_MODEL_PATH
stem, out = sys.argv[1], sys.argv[2]
_, _, notes = predict(stem, ICASSP_2022_MODEL_PATH)
sr = 44100; dur = max(n[1] for n in notes) + 0.5; y = np.zeros(int(dur * sr))
for start, end, pitch, amp, *_ in notes:
    f = 440 * 2 ** ((pitch - 69) / 12); n = int((end - start) * sr); t = np.arange(n) / sr
    tone = 2 * (t * f % 1) - 1; tone *= np.minimum(1, np.minimum(t / 0.005, (n / sr - t) / 0.02))
    i = int(start * sr); y[i:i + n] += 0.3 * amp * tone
sf.write(out, y / max(1e-9, np.abs(y).max()) * 0.5, sr)
