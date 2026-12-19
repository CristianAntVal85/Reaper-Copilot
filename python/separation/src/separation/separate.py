from pathlib import Path
import shutil

import numpy as np
import soundfile as sf

from separation.audio import load_segment
from separation.errors import SeparationError, separation_failed, stems_unavailable

MODEL_NAME = "htdemucs"
SAMPLE_RATE = 44100  # htdemucs native rate


def _load_model():
    try:
        from demucs.pretrained import get_model

        model = get_model(f"hf://{MODEL_NAME}")  # hf:// never falls back to the legacy network repo
    except Exception as error:  # missing weights (offline) or missing dependency
        raise stems_unavailable("model weights or dependencies are missing", f"{type(error).__name__}: {error}") from error
    model.eval()
    return model


def separate(path: Path, start_sec: float, end_sec: float, out: Path) -> dict:
    if out.exists():
        raise separation_failed("output folder already exists")
    samples, _ = load_segment(path, start_sec, end_sec, SAMPLE_RATE)  # validates input before the slow model load
    model = _load_model()
    import torch
    from demucs.apply import apply_model

    if samples.shape[1] == 1:
        samples = np.repeat(samples, 2, axis=1)
    elif samples.shape[1] > 2:
        samples = samples[:, :2]
    wav = torch.from_numpy(np.ascontiguousarray(samples.T))
    ref = wav.mean(0)
    scale = ref.std()
    if not float(scale) > 1e-8:
        scale = torch.tensor(1.0)
    normalized = (wav - ref.mean()) / scale
    try:
        with torch.no_grad():
            sources = apply_model(model, normalized[None], device="cpu", split=True, overlap=0.25, progress=False)[0]
    except Exception as error:
        raise separation_failed("separation failed", f"{type(error).__name__}: {error}") from error
    sources = sources * scale + ref.mean()
    try:
        out.mkdir(parents=True)
    except OSError as error:
        raise separation_failed("cannot create output folder", error.strerror) from error
    try:
        for name, source in zip(model.sources, sources):
            data = np.clip(source.numpy().T, -1.0, 1.0)
            sf.write(out / f"{name}.wav", data, model.samplerate, subtype="PCM_16")
    except Exception as error:
        shutil.rmtree(out, ignore_errors=True)
        if isinstance(error, SeparationError):
            raise
        raise separation_failed("cannot write stems", f"{type(error).__name__}: {error}") from error
    return {
        "schemaVersion": 1,
        "model": MODEL_NAME,
        "segment": {"startSec": round(start_sec, 3), "endSec": round(end_sec, 3)},
        "stems": list(model.sources),
        "sampleRate": int(model.samplerate),
    }
