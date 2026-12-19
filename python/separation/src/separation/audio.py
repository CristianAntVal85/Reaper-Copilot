from math import gcd
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy.signal import resample_poly

from separation.errors import file_not_found, out_of_range, unsupported_format

MIN_SEGMENT_SEC = 0.5
MAX_SEGMENT_SEC = 60.0
SEGMENT_TOLERANCE_SEC = 0.001


def load_segment(path: Path, start_sec: float, end_sec: float, target_sr: int | None = None) -> tuple[np.ndarray, int]:
    """Read [start_sec, end_sec) as float32 (frames, channels), resampled to target_sr when given."""
    if not path.exists():
        raise file_not_found("file does not exist")
    if not path.is_file():
        raise file_not_found("not a regular file")
    try:
        info = sf.info(path)
    except (sf.LibsndfileError, RuntimeError) as error:
        raise unsupported_format("cannot decode as audio", str(error)) from error
    duration = info.frames / info.samplerate
    length = end_sec - start_sec
    if (
        start_sec < 0
        or length < MIN_SEGMENT_SEC
        or length > MAX_SEGMENT_SEC
        or end_sec > duration + SEGMENT_TOLERANCE_SEC
    ):
        raise out_of_range(
            "segment is outside the audio or outside the allowed length",
            f"start={start_sec} end={end_sec} duration={duration:.3f}",
        )
    first = round(start_sec * info.samplerate)
    last = min(round(end_sec * info.samplerate), info.frames)
    try:
        samples, sr = sf.read(path, start=first, stop=last, dtype="float32", always_2d=True)
    except (sf.LibsndfileError, RuntimeError) as error:
        raise unsupported_format("cannot decode as audio", str(error)) from error
    sr = int(sr)
    if target_sr is not None and sr != target_sr:
        divisor = gcd(sr, target_sr)
        samples = resample_poly(samples, target_sr // divisor, sr // divisor, axis=0).astype(np.float32)
        sr = target_sr
    return samples, sr
