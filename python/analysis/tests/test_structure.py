import json
import subprocess
import sys

import numpy as np
import pytest

BPM = 170.0
SR = 22050
BEAT = 60.0 / BPM
BAR = 4 * BEAT
# bars: intro 8, kick 16, pre-drop 4, drop 16, breakdown 8, tail 4
SECTIONS = [("intro", 8), ("groove", 16), ("pre_drop", 4), ("drop", 16), ("breakdown", 8), ("outro", 4)]


def run(*args: str):
    return subprocess.run([sys.executable, "-m", "analysis", *args], capture_output=True, text=True)


def _tone(freq, seconds, amp):
    t = np.arange(int(seconds * SR)) / SR
    return amp * np.sin(2 * np.pi * freq * t)


def _kick(rng, loud: bool):
    n = int(0.18 * SR)
    t = np.arange(n) / SR
    body = np.sin(2 * np.pi * (55 * t + 90 * (1 - np.exp(-30 * t)) / 30)) * np.exp(-t * 18)
    noise = np.convolve(rng.standard_normal(n), np.ones(8) / 8, mode="same") * np.exp(-t * 35)
    return (0.9 * body + (0.6 if loud else 0.35) * noise)


def _hat(rng):
    n = int(0.03 * SR)
    spectrum = np.fft.rfft(rng.standard_normal(n))
    spectrum[np.fft.rfftfreq(n, 1 / SR) < 5000] = 0  # keep it out of the mid band
    return np.fft.irfft(spectrum, n) * np.exp(-np.arange(n) / 150)


def synthetic_song() -> np.ndarray:
    rng = np.random.default_rng(7)
    out = np.zeros(int(56 * BAR * SR) + SR)

    def at(bar_index, sound, beat_offset=0.0):
        start = int(round((bar_index * BAR + beat_offset) * SR))
        out[start : start + len(sound)] += sound[: len(out) - start]

    def fill(first, count, sound):
        out[int(first * BAR * SR) : int(first * BAR * SR) + len(sound)] += sound[: len(out) - int(first * BAR * SR)]

    fill(0, 8, _tone(440, 8 * BAR, 0.12))
    for bar in range(8, 24):  # kick section: kick on every beat, mids, little sub
        for beat in range(4):
            at(bar, 0.5 * _kick(rng, False), beat * BEAT)
    for bar in range(24, 28):  # pre-drop: no bass, fast high hits
        for step in range(16):
            hit = _hat(rng)
            at(bar, 0.3 * hit, step * BEAT / 4)
    drop = _tone(55, 16 * BAR, 0.45)
    fill(28, 16, drop)
    for bar in range(28, 44):
        for beat in range(4):
            at(bar, 1.0 * _kick(rng, True), beat * BEAT)
    fill(44, 8, _tone(660, 8 * BAR, 0.1))
    fill(52, 4, _tone(330, 4 * BAR, 0.1))
    return (out / np.abs(out).max() * 0.9).astype(np.float32)


@pytest.fixture
def song(write_wav):
    return write_wav("song.wav", synthetic_song(), SR)


def _structure(path, *extra):
    result = run("structure", *extra, "--", str(path))
    assert result.returncode == 0, result.stderr
    return json.loads(result.stdout)


def test_synthetic_song_boundaries_and_roles(song):
    data = _structure(song)
    assert abs(data["bpm"] - BPM) <= 0.5
    assert data["firstDownbeatSec"] < BAR / 2 or data["firstDownbeatSec"] > BAR * 0.9
    assert data["beatsPerBar"] == 4
    expected_starts = [0, 8, 24, 28, 44, 52]
    starts = [s["startBar"] - 1 for s in data["sections"]]
    assert len(starts) == len(expected_starts), data["sections"]
    for found, expected in zip(starts, expected_starts):
        assert abs(found - expected) <= 1
    roles = [s["role"] for s in data["sections"]]
    assert roles[3] == "drop"
    assert roles[2] == "pre_drop"
    assert roles[0] == "intro"
    assert roles[-1] == "outro"
    assert sum(s["bars"] for s in data["sections"]) in range(55, 58)
    for s in data["sections"]:
        assert s["bars"] >= 4
        assert s["endSec"] > s["startSec"] >= 0


def test_target_bpm_gives_the_same_structure(song):
    free = _structure(song)
    targeted = _structure(song, "--target-bpm", "172")
    assert [s["role"] for s in free["sections"]] == [s["role"] for s in targeted["sections"]]


def test_missing_file_exits_2(tmp_path):
    result = run("structure", "--", str(tmp_path / "nope.wav"))
    assert result.returncode == 2
    assert result.stderr.startswith("file_not_found:")


def test_not_audio_exits_3(tmp_path):
    path = tmp_path / "x.wav"
    path.write_bytes(b"not audio at all")
    result = run("structure", "--", str(path))
    assert result.returncode == 3
    assert result.stderr.startswith("unsupported_format:")


def test_invalid_target_bpm_exits_1(song):
    assert run("structure", "--target-bpm", "-5", "--", str(song)).returncode == 1
