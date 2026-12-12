"""Heuristic song-structure proposal on a 4/4 bar grid (F7). Rules, not a trained model."""

import numpy as np
import librosa

from analysis.audio import load, to_mono
from analysis.errors import analysis_failed
from analysis.tempo import SAMPLE_RATE, estimate_tempo

SCHEMA_VERSION = 1
BEATS_PER_BAR = 4
BLOCK_BARS = 4
N_FFT = 2048
HOP = 512
PHASE_HOP = 128
MAX_SECTIONS = 32
SILENCE_DB = -20.0
STEP_DB = 6.0
DROP_TOLERANCE_DB = 1.5
PRE_DROP_MID_DROP_DB = 4.0
BREAKDOWN_SUB_DROP_DB = 8.0
BUILD_RISE_DB = 1.0
FLOOR_DB = -60.0
TIMBRE_RATIO = 4.0
TIMBRE_MIN = 0.3
AUDIBLE_DB = -30.0


def _db(power: np.ndarray | float, reference: float) -> np.ndarray | float:
    return np.maximum(10.0 * np.log10(np.maximum(power, 1e-12) / reference), FLOOR_DB)


def _grid_phase(y: np.ndarray, bpm: float) -> tuple[float, float]:
    """Seconds of the beat with most onset energy, and the beat period, on a fixed grid at `bpm`."""
    envelope = librosa.onset.onset_strength(y=y, sr=SAMPLE_RATE, hop_length=PHASE_HOP)
    period = 60.0 / bpm * SAMPLE_RATE / PHASE_HOP  # frames, fractional
    offsets = np.arange(0.0, period, 0.5)
    frames = np.arange(len(envelope))
    scores = np.empty(len(offsets))
    for i, offset in enumerate(offsets):
        positions = np.arange(offset, len(envelope) - 1, period)
        scores[i] = np.interp(positions, frames, envelope).mean() if len(positions) else 0.0
    best = float(offsets[int(np.argmax(scores))])
    return best * PHASE_HOP / SAMPLE_RATE, 60.0 / bpm


def _first_downbeat(power: np.ndarray, freqs: np.ndarray, phase: float, beat: float, duration: float) -> float:
    """Of the four beat positions in a bar, the one whose beats carry the most bass."""
    bass = power[(freqs >= 30) & (freqs <= 150)].sum(axis=0)
    frame_sec = HOP / SAMPLE_RATE
    sums = np.zeros(BEATS_PER_BAR)
    index = 0
    while phase + index * beat < duration:
        start = int((phase + index * beat) / frame_sec)
        sums[index % BEATS_PER_BAR] += bass[start : start + 5].sum()
        index += 1
    # Ties go to the earliest beat: 4-on-the-floor kicks carry no downbeat information.
    best = int(np.argmax(sums >= 0.97 * sums.max()))
    return phase + best * beat


def _bar_means(matrix: np.ndarray, lows: np.ndarray, highs: np.ndarray) -> np.ndarray:
    return np.stack([matrix[..., lo:hi].mean(axis=-1) for lo, hi in zip(lows, highs)], axis=-1)


def _boundaries(block_edges: list[int], tot, sub, mid, timbre) -> list[tuple[int, float]]:
    """Block indexes (>= 1) where a new section starts, with a strength for pruning."""
    count = len(block_edges) - 1
    if count < 2:
        return []
    levels = np.stack([tot, sub, mid])
    # A band that is silent on both sides has nothing to compare; its dB values are noise.
    audible = np.maximum(levels[:, :-1], levels[:, 1:]) > AUDIBLE_DB
    steps = np.where(audible, np.abs(np.diff(levels, axis=1)), 0.0).max(axis=0)
    distance = np.linalg.norm(np.diff(timbre, axis=0), axis=1)
    typical = float(np.median(distance))
    found = []
    for j in range(1, count):
        timbre_change = distance[j - 1] > TIMBRE_MIN and distance[j - 1] > TIMBRE_RATIO * typical
        if steps[j - 1] > STEP_DB or timbre_change:
            found.append((j, float(max(steps[j - 1] / STEP_DB, distance[j - 1] / TIMBRE_MIN if timbre_change else 0.0))))
    return found


def _roles(sections, block_flags, drops_sub: list[float]) -> list[str | None]:
    """sections: list of dicts with bars, tot, sub, mid, rise (dB, relative to the song mean)."""
    n = len(sections)
    roles: list[str | None] = [None] * n
    for i, s in enumerate(sections):
        flags = block_flags[i]
        if flags and sum(flags) * 2 >= len(flags):
            roles[i] = "drop"
    drop_idx = [i for i, r in enumerate(roles) if r == "drop"]
    for i in range(1, n):
        if roles[i] is None and sections[i]["bars"] <= 4 and i + 1 < n and roles[i + 1] == "drop":
            if sections[i - 1]["mid"] - sections[i]["mid"] >= PRE_DROP_MID_DROP_DB:
                roles[i] = "pre_drop"
    if drop_idx:
        mean_sub = float(np.mean([sections[i]["sub"] for i in drop_idx]))
        for i in range(drop_idx[0] + 1, n - 1):
            if roles[i] is None and mean_sub - sections[i]["sub"] >= BREAKDOWN_SUB_DROP_DB:
                roles[i] = "breakdown"
    for i in range(1, n - 1):
        if roles[i] is None and roles[i + 1] in ("pre_drop", "drop") and roles[i - 1] in (None, "breakdown"):
            if sections[i]["rise"] >= BUILD_RISE_DB:
                roles[i] = "build"
    if roles[0] is None:
        roles[0] = "intro"
    if n > 1 and roles[-1] is None:
        roles[-1] = "outro"
    return [r or "groove" for r in roles]


def analyze_structure(path, target_bpm: float | None = None) -> dict:
    audio = load(path)
    y = to_mono(audio, SAMPLE_RATE)
    bpm = estimate_tempo(y, target_bpm).bpm
    phase, beat = _grid_phase(y, bpm)

    power = np.abs(librosa.stft(y, n_fft=N_FFT, hop_length=HOP)) ** 2
    freqs = librosa.fft_frequencies(sr=SAMPLE_RATE, n_fft=N_FFT)
    downbeat = _first_downbeat(power, freqs, phase, beat, audio.duration_sec)
    bar = beat * BEATS_PER_BAR
    n_bars = int(round((audio.duration_sec - downbeat) / bar))
    if n_bars < 1:
        raise analysis_failed("audio is too short to find a bar")

    frame_times = librosa.frames_to_time(np.arange(power.shape[1]), sr=SAMPLE_RATE, hop_length=HOP)
    edges = np.searchsorted(frame_times, downbeat + bar * np.arange(n_bars + 1))
    lows = np.minimum(edges[:-1], power.shape[1] - 1)
    highs = np.maximum(edges[1:], lows + 1)
    highs = np.minimum(highs, power.shape[1])
    lows = np.minimum(lows, highs - 1)

    bands = {
        "tot": power.sum(axis=0),
        "sub": power[(freqs >= 30) & (freqs <= 100)].sum(axis=0),
        "mid": power[(freqs >= 300) & (freqs <= 3000)].sum(axis=0),
    }
    bar_power = {k: _bar_means(v, lows, highs) for k, v in bands.items()}
    reference = {k: float(v.mean()) + 1e-12 for k, v in bar_power.items()}

    # Silence at the end is not part of the song.
    loud = np.nonzero(_db(bar_power["tot"], reference["tot"]) >= SILENCE_DB)[0]
    n_bars = int(loud[-1]) + 1 if len(loud) else 1
    bar_power = {k: v[:n_bars] for k, v in bar_power.items()}

    chroma = librosa.feature.chroma_stft(S=power, sr=SAMPLE_RATE, n_fft=N_FFT, hop_length=HOP)
    chroma = chroma / (chroma.sum(axis=0, keepdims=True) + 1e-9)
    mel = librosa.power_to_db(librosa.feature.melspectrogram(S=power, sr=SAMPLE_RATE))
    mfcc = librosa.feature.mfcc(S=mel, n_mfcc=13)[1:] / 50.0
    timbre_bars = _bar_means(np.vstack([chroma * 4.0, mfcc]), lows, highs)[:, :n_bars]

    block_edges = list(range(0, n_bars - (n_bars % BLOCK_BARS or BLOCK_BARS) + 1, BLOCK_BARS)) or [0]
    if block_edges[-1] != n_bars:
        block_edges.append(n_bars)
    if len(block_edges) > 2 and block_edges[-1] - block_edges[-2] < BLOCK_BARS:
        del block_edges[-2]  # a short remainder joins the last block
    blocks = list(zip(block_edges[:-1], block_edges[1:]))

    def block_db(key):
        return np.array([_db(bar_power[key][a:b].mean(), reference[key]) for a, b in blocks])

    tot, sub, mid = block_db("tot"), block_db("sub"), block_db("mid")
    timbre = np.stack([timbre_bars[:, a:b].mean(axis=1) for a, b in blocks])
    found = _boundaries(block_edges, tot, sub, mid, timbre)
    while len(found) + 1 > MAX_SECTIONS:
        found.remove(min(found, key=lambda item: item[1]))
    starts = [0] + [j for j, _ in found] + [len(blocks)]
    spans = list(zip(starts[:-1], starts[1:]))  # block ranges

    flag_tot = tot >= np.percentile(tot, 75) - DROP_TOLERANCE_DB
    flag_sub = sub >= np.percentile(sub, 75) - DROP_TOLERANCE_DB
    flags = flag_tot & flag_sub
    sections = []
    block_flags = []
    for a, b in spans:
        lo, hi = blocks[a][0], blocks[b - 1][1]
        stats = {k: float(_db(bar_power[k][lo:hi].mean(), reference[k])) for k in bar_power}
        bars_db = _db(bar_power["tot"][lo:hi], reference["tot"])
        half = max(1, (hi - lo) // 2)
        sections.append(
            {
                "lo": lo,
                "hi": hi,
                "bars": hi - lo,
                "tot": stats["tot"],
                "sub": stats["sub"],
                "mid": stats["mid"],
                "rise": float(bars_db[-half:].mean() - bars_db[:half].mean()),
            }
        )
        block_flags.append([bool(f) for f in flags[a:b]])
    roles = _roles(sections, block_flags, [])

    return {
        "schemaVersion": SCHEMA_VERSION,
        "file": {"sha256": audio.sha256, "durationSec": audio.duration_sec},
        "bpm": bpm,
        "beatsPerBar": BEATS_PER_BAR,
        "firstDownbeatSec": round(downbeat, 3),
        "sections": [
            {
                "role": role,
                "startBar": s["lo"] + 1,
                "bars": s["bars"],
                "startSec": round(downbeat + s["lo"] * bar, 3),
                "endSec": round(min(downbeat + s["hi"] * bar, audio.duration_sec), 3),
                "energyDb": round(s["tot"], 2),
                "subDb": round(s["sub"], 2),
                "midDb": round(s["mid"], 2),
            }
            for role, s in zip(roles, sections)
        ],
    }
