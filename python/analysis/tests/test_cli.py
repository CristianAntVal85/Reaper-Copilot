import subprocess
import sys

import pytest

from analysis import __version__


def test_version_flag_prints_package_version():
    result = subprocess.run(
        [sys.executable, "-m", "analysis", "--version"],
        capture_output=True,
        text=True,
        check=True,
    )
    assert result.stdout.strip() == __version__


def test_unexpected_failure_message_is_fixed_and_detail_goes_on_its_own_line(
    monkeypatch, capsys, tmp_path
):
    from analysis import cli

    def boom(path, target_bpm, start_sec, end_sec):
        raise RuntimeError(f"internal failure at {tmp_path}/secret")

    monkeypatch.setattr(cli, "analyze", boom)
    assert cli.main(["analyze", str(tmp_path / "x.wav")]) == 1
    lines = capsys.readouterr().err.splitlines()
    assert lines[0] == "analysis_failed: unexpected error"
    assert str(tmp_path) not in lines[0]
    assert lines[1].startswith("detail: RuntimeError:")


def _half_silent_tone(write_wav):
    import numpy as np

    sr = 44100
    t = np.arange(sr * 2) / sr
    tone = (0.5 * np.sin(2 * np.pi * 440 * t)).astype(np.float32)
    tone[: sr] = 0
    return write_wav("half.wav", tone)


def test_segment_measures_only_the_range_and_keeps_file_fields(write_wav):
    from analysis.cli import analyze

    path = _half_silent_tone(write_wav)
    whole = analyze(path, None)
    part = analyze(path, None, 1.0, 2.0)
    assert whole["segment"] is None
    assert part["segment"] == {"startSec": 1.0, "endSec": 2.0}
    assert part["file"] == whole["file"]
    assert part["loudness"]["integratedLufs"] > whole["loudness"]["integratedLufs"]


def test_segment_end_within_tolerance_crops_to_the_end(write_wav):
    from analysis.cli import analyze

    part = analyze(_half_silent_tone(write_wav), None, 1.0, 2.0005)
    assert part["segment"]["endSec"] == 2.0005 or part["segment"]["endSec"] == 2.001


def test_only_one_segment_argument_is_an_argument_error(write_wav, capsys):
    from analysis import cli

    path = _half_silent_tone(write_wav)
    for flag, value in (("--start-sec", "0.5"), ("--end-sec", "1.5")):
        with pytest.raises(SystemExit) as exit_info:
            cli.main(["analyze", str(path), flag, value])
        assert exit_info.value.code == 1
        assert "analysis_failed" in capsys.readouterr().err


@pytest.mark.parametrize(
    "start,end", [("0", "2.5"), ("1.8", "2"), ("-0.1", "1")]
)
def test_invalid_segment_exits_4_with_out_of_range(write_wav, capsys, start, end):
    from analysis import cli

    path = _half_silent_tone(write_wav)
    code = cli.main(["analyze", str(path), "--start-sec", start, "--end-sec", end])
    assert code == 4
    assert capsys.readouterr().err.startswith("out_of_range:")
