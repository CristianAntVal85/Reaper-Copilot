"""Spike F24-T1: separate a reference segment with Demucs and transcribe the 'other' stem with basic-pitch."""
import sys, time, json
from pathlib import Path
import numpy as np, soundfile as sf, librosa, torch

src, start, end, out = sys.argv[1], float(sys.argv[2]), float(sys.argv[3]), Path(sys.argv[4])
out.mkdir(parents=True, exist_ok=True)
t0 = time.time()
from demucs.pretrained import get_model
from demucs.apply import apply_model
model = get_model("htdemucs"); model.eval()
t_load = time.time() - t0
y, sr = librosa.load(src, sr=model.samplerate, mono=False, offset=start, duration=end - start)
if y.ndim == 1: y = np.stack([y, y])
wav = torch.tensor(y, dtype=torch.float32)
ref = wav.mean(0); wav_n = (wav - ref.mean()) / ref.std()
t1 = time.time()
with torch.no_grad():
    sources = apply_model(model, wav_n[None], device="cpu", split=True, overlap=0.25, progress=False)[0]
sources = sources * ref.std() + ref.mean()
t_sep = time.time() - t1
for name, s in zip(model.sources, sources):
    sf.write(out / f"{name}.wav", s.numpy().T, model.samplerate, subtype="PCM_16")
t2 = time.time()
from basic_pitch.inference import predict
from basic_pitch import ICASSP_2022_MODEL_PATH
_, _, notes = predict(str(out / "other.wav"), ICASSP_2022_MODEL_PATH)
t_tr = time.time() - t2
notes = sorted(notes, key=lambda n: n[0])
print(json.dumps({"loadSec": round(t_load, 1), "separateSec": round(t_sep, 1), "transcribeSec": round(t_tr, 1),
                  "segmentSec": round(end - start, 1), "sources": model.sources, "notes": len(notes),
                  "first": [(round(a, 3), round(b, 3), int(p)) for a, b, p, *_ in notes[:24]],
                  "pitchHist": dict(sorted({int(p): sum(1 for n in notes if int(n[2]) == int(p)) for *_, p, _a, _b in [(None, None, n[2], 0, 0) for n in notes]}.items()))}))
