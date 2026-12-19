import librosa
import numpy as np
from scipy.ndimage import maximum_filter1d

from analysis.audio import LoadedAudio

FRAME = 2048
HOP = 512
ENV_FRAME = 256
HOLD_SEC = 0.012  # beating partials ripple the envelope for less than this (rise test)
DECAY_HOLD_SEC = 0.005  # same for the ripple of a low carrier (decay test)
ENV_HOP = 64
MAX_HIT_SEC = 0.5
SILENCE_RMS = 1e-5  # about -100 dBFS
TIMBRE_FLOOR_DB = 60.0
HIT_FLOOR_DB = 20.0
DECAY_DB = 12.0
MIN_RISE_DB = 6.0  # a real hit rises at least this much above the quietest point just before it
LOOKBACK_SEC = 0.05
ATTACK_START_FRACTION = 0.3
PEAK_FRACTION = 0.9  # first frame this close to the peak: robust to the ripple of low carriers
MIN_FALL_DB = 6.0  # a hit also falls after its peak; a fade-in keeps rising
HIT_FRAME = 2048  # the hit test reads a slower envelope: a pad's beating voices ripple it by less than MIN_RISE_DB
HIT_LOOKBACK_SEC = 0.1


def _mono(audio: LoadedAudio) -> np.ndarray:
    return audio.samples.mean(axis=1).astype(np.float32)


def timbre_features(audio: LoadedAudio) -> dict:
    y = _mono(audio)
    silent = {"centroidHz": 0.0, "rolloffHz": 0.0, "flatness": 0.0}
    if y.size < FRAME or float(np.max(np.abs(y))) < SILENCE_RMS:
        return silent
    sr = audio.sample_rate
    rms = librosa.feature.rms(y=y, frame_length=FRAME, hop_length=HOP)[0]
    centroid = librosa.feature.spectral_centroid(y=y, sr=sr, n_fft=FRAME, hop_length=HOP)[0]
    rolloff = librosa.feature.spectral_rolloff(y=y, sr=sr, n_fft=FRAME, hop_length=HOP, roll_percent=0.85)[0]
    flatness = librosa.feature.spectral_flatness(y=y, n_fft=FRAME, hop_length=HOP)[0]
    loudest = float(np.max(rms))
    if loudest < SILENCE_RMS:
        return silent
    weights = np.where(rms >= loudest * 10 ** (-TIMBRE_FLOOR_DB / 20), rms, 0.0)
    total = float(np.sum(weights))

    def mean(values: np.ndarray) -> float:
        return float(np.sum(values * weights) / total)

    return {
        "centroidHz": round(mean(centroid), 1),
        "rolloffHz": round(mean(rolloff), 1),
        "flatness": round(min(1.0, max(0.0, mean(flatness))), 3),
    }


def envelope_features(audio: LoadedAudio) -> dict:
    none = {"hits": 0, "attackMs": 0.0, "decayMs": 0.0}
    y = _mono(audio)
    if y.size < ENV_FRAME or float(np.max(np.abs(y))) < SILENCE_RMS:
        return none
    sr = audio.sample_rate
    env = librosa.feature.rms(y=y, frame_length=ENV_FRAME, hop_length=ENV_HOP)[0]
    hit_env = librosa.feature.rms(y=y, frame_length=HIT_FRAME, hop_length=ENV_HOP)[0]
    hold = max(1, int(HOLD_SEC * sr / ENV_HOP))
    held = maximum_filter1d(env, size=hold, mode="nearest")
    decay_hold = max(1, int(DECAY_HOLD_SEC * sr / ENV_HOP))
    decay_env = maximum_filter1d(env, size=decay_hold, mode="nearest")
    onsets = librosa.onset.onset_detect(y=y, sr=sr, hop_length=ENV_HOP, backtrack=True, units="frames")
    onsets = np.asarray(onsets, dtype=int)
    if onsets.size == 0:
        return none
    frame_ms = 1000.0 * ENV_HOP / sr
    max_frames = int(MAX_HIT_SEC * sr / ENV_HOP)
    hits = []  # (peak, attack_ms, decay_ms)
    lookback = int(LOOKBACK_SEC * sr / ENV_HOP)
    hit_lookback = int(HIT_LOOKBACK_SEC * sr / ENV_HOP)
    for index, onset in enumerate(onsets):
        limit = min(len(env), onset + max_frames)
        if index + 1 < len(onsets):
            limit = min(limit, int(onsets[index + 1]))
        if limit - onset < 2:
            continue
        window = env[onset:limit]
        peak = float(np.max(window))
        peak_at = onset + int(np.nonzero(window >= PEAK_FRACTION * peak)[0][0])
        slow = hit_env[onset:limit]
        slow_peak = float(np.max(slow))
        slow_peak_at = onset + int(np.argmax(slow))
        slow_floor = float(np.min(hit_env[max(0, onset - hit_lookback) : slow_peak_at + 1]))
        if peak <= 0 or slow_peak < slow_floor * 10 ** (MIN_RISE_DB / 20):
            continue  # no real rise: a sustained sound, not a hit
        if float(np.min(hit_env[slow_peak_at:limit])) > slow_peak * 10 ** (-MIN_FALL_DB / 20):
            continue
        floor = float(np.min(held[max(0, onset - lookback) : peak_at + 1]))
        # The RMS window is centred, so the backtracked onset can sit inside the rise:
        # the attack starts where the envelope leaves 20 % of its rise above the floor.
        threshold = floor + ATTACK_START_FRACTION * (peak - floor)
        before = np.nonzero(env[max(0, onset - lookback) : peak_at + 1] <= threshold)[0]
        start = max(0, onset - lookback) + int(before[-1])
        after = decay_env[peak_at:limit]
        below = np.nonzero(after <= peak * 10 ** (-DECAY_DB / 20))[0]
        decay_frames = int(below[0]) if below.size else len(after)
        hits.append((peak, (peak_at - start) * frame_ms, decay_frames * frame_ms))
    if not hits:
        return none
    strongest = max(peak for peak, _, _ in hits)
    valid = [h for h in hits if h[0] >= strongest * 10 ** (-HIT_FLOOR_DB / 20)]
    return {
        "hits": len(valid),
        "attackMs": round(float(np.median([h[1] for h in valid])), 1),
        "decayMs": round(float(np.median([h[2] for h in valid])), 1),
    }
