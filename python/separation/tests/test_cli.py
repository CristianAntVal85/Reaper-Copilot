import json
import os
import subprocess
import sys

import numpy as np
import pytest
import soundfile as sf

from conftest import SR, saw_note
from separation.cli import main

PITCHES = [60, 64, 67, 72, 71, 67, 64, 62]
EIGHTH = 60 / 150 / 2  # 0.2 s: eighth notes at 150 BPM
STEP = EIGHTH / 2  # one 1/16 step


@pytest.fixture(scope="module")
def melody(tmp_path_factory):
    path = tmp_path_factory.mktemp("melody") / "melody.wav"
    audio = np.concatenate([saw_note(p, EIGHTH) for p in PITCHES])
    sf.write(path, audio, SR, subtype="PCM_16")
    return path


def run(capsys, *argv):
    code = main([str(a) for a in argv])
    captured = capsys.readouterr()
    return code, captured.out, captured.err


def test_transcribe_synthetic_melody(capsys, melody):
    code, out, _ = run(capsys, "transcribe", "--start-sec", 0, "--end-sec", 8 * EIGHTH, melody)
    assert code == 0
    result = json.loads(out)
    assert result["schemaVersion"] == 1
    assert result["segment"] == {"startSec": 0.0, "endSec": 1.6}
    notes = result["notes"]
    assert [n["pitch"] for n in notes] == PITCHES
    for index, note in enumerate(notes):
        assert abs(note["startSec"] - index * EIGHTH) <= STEP
        assert 0 <= note["amplitude"] <= 1
        assert note["endSec"] > note["startSec"]


def test_transcribe_times_are_relative_to_segment(capsys, melody):
    code, out, _ = run(capsys, "transcribe", "--start-sec", 4 * EIGHTH, "--end-sec", 8 * EIGHTH, melody)
    assert code == 0
    notes = json.loads(out)["notes"]
    assert [n["pitch"] for n in notes] == PITCHES[4:]
    assert abs(notes[0]["startSec"]) <= STEP


def test_separate_writes_four_stems(capsys, tmp_path):
    t = np.arange(int(5 * SR)) / SR
    mix = (0.4 * np.sin(2 * np.pi * 55 * t) + 0.2 * np.sin(2 * np.pi * 880 * t)).astype(np.float32)
    source = tmp_path / "mix.wav"
    sf.write(source, mix, SR, subtype="PCM_16")
    out_dir = tmp_path / "stems"
    code, out, _ = run(capsys, "separate", "--start-sec", 0.5, "--end-sec", 4.5, "--out", out_dir, source)
    assert code == 0
    assert json.loads(out) == {
        "schemaVersion": 1,
        "model": "htdemucs",
        "segment": {"startSec": 0.5, "endSec": 4.5},
        "stems": ["drums", "bass", "other", "vocals"],
        "sampleRate": 44100,
    }
    for name in ["drums", "bass", "other", "vocals"]:
        info = sf.info(out_dir / f"{name}.wav")
        assert info.channels == 2
        assert info.samplerate == 44100
        assert info.subtype == "PCM_16"
        assert abs(info.frames - 4 * SR) <= 2
    # same call again: the output folder must not exist
    code, _, err = run(capsys, "separate", "--start-sec", 0.5, "--end-sec", 4.5, "--out", out_dir, source)
    assert code == 1
    assert err.startswith("analysis_failed:")


def test_missing_arguments_exit_1(capsys, melody):
    with pytest.raises(SystemExit) as exit_info:
        main(["transcribe", str(melody)])
    assert exit_info.value.code == 1
    assert "analysis_failed: invalid arguments" in capsys.readouterr().err
    with pytest.raises(SystemExit) as exit_info:
        main(["separate", "--start-sec", "0", "--end-sec", "2", str(melody)])
    assert exit_info.value.code == 1
    with pytest.raises(SystemExit) as exit_info:
        main([])
    assert exit_info.value.code == 1


def test_nonexistent_file_exit_2(capsys, tmp_path):
    code, _, err = run(capsys, "transcribe", "--start-sec", 0, "--end-sec", 2, tmp_path / "nope.wav")
    assert code == 2
    assert err.startswith("file_not_found:")
    code, _, _ = run(capsys, "separate", "--start-sec", 0, "--end-sec", 2, "--out", tmp_path / "o", tmp_path / "nope.wav")
    assert code == 2
    assert not (tmp_path / "o").exists()


def test_not_audio_exit_3(capsys, tmp_path):
    fake = tmp_path / "fake.wav"
    fake.write_bytes(b"not audio at all")
    code, _, err = run(capsys, "transcribe", "--start-sec", 0, "--end-sec", 2, fake)
    assert code == 3
    assert err.startswith("unsupported_format:")


@pytest.mark.parametrize(
    ("start", "end"),
    [(0, 0.3), (-1, 2), (0, 61), (1, 1.2), (0.5, 9)],
)
def test_segment_out_of_range_exit_4(capsys, melody, tmp_path, start, end):
    code, _, err = run(capsys, "transcribe", "--start-sec", start, "--end-sec", end, melody)
    assert code == 4
    assert err.startswith("out_of_range:")
    code, _, _ = run(capsys, "separate", "--start-sec", start, "--end-sec", end, "--out", tmp_path / "o", melody)
    assert code == 4
    assert not (tmp_path / "o").exists()


def test_segment_over_60_seconds_exit_4(capsys, tmp_path):
    long = tmp_path / "long.wav"
    sf.write(long, np.zeros(70 * 8000, dtype=np.float32), 8000, subtype="PCM_16")
    code, _, _ = run(capsys, "transcribe", "--start-sec", 0, "--end-sec", 61, long)
    assert code == 4


def test_missing_weights_exit_5(melody, tmp_path):
    env = {**os.environ, "HF_HOME": str(tmp_path / "empty-hf"), "HUGGINGFACE_HUB_CACHE": str(tmp_path / "empty-hf"),
           "TORCH_HOME": str(tmp_path / "empty-torch"), "XDG_CACHE_HOME": str(tmp_path / "empty-cache")}
    result = subprocess.run(
        [sys.executable, "-m", "separation", "separate", "--start-sec", "0", "--end-sec", "1",
         "--out", str(tmp_path / "out"), str(melody)],
        env=env, capture_output=True, text=True, timeout=120,
    )
    assert result.returncode == 5
    assert result.stderr.startswith("stems_unavailable:")
    assert not (tmp_path / "out").exists()
