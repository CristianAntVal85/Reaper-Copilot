from pathlib import Path

import numpy as np
import pytest
import soundfile as sf

SR = 44100


@pytest.fixture
def write_wav(tmp_path: Path):
    def _write(name: str, samples: np.ndarray, sr: int = SR) -> Path:
        path = tmp_path / name
        sf.write(path, samples, sr, subtype="PCM_16")
        return path

    return _write


def saw_note(midi: int, seconds: float, sr: int = SR, harmonics: int = 3) -> np.ndarray:
    freq = 440.0 * 2 ** ((midi - 69) / 12)
    t = np.arange(int(seconds * sr)) / sr
    wave = sum(np.sin(2 * np.pi * freq * k * t) / k for k in range(1, harmonics + 1))
    fade = np.minimum(1.0, np.minimum(t, seconds - t) / 0.01)
    return (wave * fade * 0.25).astype(np.float32)
