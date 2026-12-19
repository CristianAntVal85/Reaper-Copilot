import contextlib
import os
import tempfile
from pathlib import Path

import numpy as np
import soundfile as sf

from separation.audio import load_segment
from separation.errors import separation_failed, stems_unavailable

MAX_NOTES = 1024
WORK_SR = 22050


def transcribe(path: Path, start_sec: float, end_sec: float) -> dict:
    samples, sr = load_segment(path, start_sec, end_sec, WORK_SR)
    mono = samples.mean(axis=1)
    try:
        # basic-pitch logs missing-runtime warnings at import and prints progress: keep stdout for the JSON
        with open(os.devnull, "w") as quiet, contextlib.redirect_stderr(quiet), contextlib.redirect_stdout(quiet):
            from basic_pitch import ICASSP_2022_MODEL_PATH
            from basic_pitch.inference import predict
    except Exception as error:
        raise stems_unavailable("model or dependencies are missing", f"{type(error).__name__}: {error}") from error
    handle, name = tempfile.mkstemp(suffix=".wav", prefix="separation-")
    os.close(handle)
    tmp = Path(name)
    try:
        sf.write(tmp, mono, sr, subtype="PCM_16")
        with open(os.devnull, "w") as quiet, contextlib.redirect_stderr(quiet), contextlib.redirect_stdout(quiet):
            _, _, events = predict(str(tmp), ICASSP_2022_MODEL_PATH)
    except Exception as error:
        raise separation_failed("transcription failed", f"{type(error).__name__}: {error}") from error
    finally:
        tmp.unlink(missing_ok=True)
    notes = [
        {
            "startSec": round(float(start), 3),
            "endSec": round(float(end), 3),
            "pitch": int(pitch),
            "amplitude": round(float(min(max(amplitude, 0.0), 1.0)), 3),
        }
        for start, end, pitch, amplitude, *_ in events
    ]
    if len(notes) > MAX_NOTES:
        notes = sorted(notes, key=lambda n: n["amplitude"], reverse=True)[:MAX_NOTES]
    notes.sort(key=lambda n: (n["startSec"], n["pitch"]))
    return {
        "schemaVersion": 1,
        "segment": {"startSec": round(start_sec, 3), "endSec": round(end_sec, 3)},
        "notes": notes,
    }
