import argparse
import json
import math
import os
import sys
from pathlib import Path

from separation import __version__
from separation.errors import SeparationError, separation_failed


class _Parser(argparse.ArgumentParser):
    def error(self, message: str):  # argparse exits with 2, which means "file not found" here
        self.print_usage(sys.stderr)
        sys.stderr.write(f"analysis_failed: invalid arguments\ndetail: {message}\n")
        raise SystemExit(1)


def _finite(text: str) -> float:
    value = float(text)
    if not math.isfinite(value):
        raise argparse.ArgumentTypeError("must be a finite number")
    return value


def _build_parser() -> argparse.ArgumentParser:
    parser = _Parser(prog="separation")
    parser.add_argument("--version", action="version", version=__version__)
    commands = parser.add_subparsers(dest="command", required=True, parser_class=_Parser)
    separate = commands.add_parser("separate", help="split a segment into drums, bass, other and vocals")
    separate.add_argument("--start-sec", type=_finite, required=True)
    separate.add_argument("--end-sec", type=_finite, required=True)
    separate.add_argument("--out", type=Path, required=True)
    separate.add_argument("path", type=Path)
    transcribe = commands.add_parser("transcribe", help="transcribe the notes of a segment and print JSON")
    transcribe.add_argument("--start-sec", type=_finite, required=True)
    transcribe.add_argument("--end-sec", type=_finite, required=True)
    transcribe.add_argument("path", type=Path)
    return parser


def main(argv: list[str] | None = None) -> int:
    # Weights are downloaded by `pnpm stems:setup`; at runtime there is no network.
    os.environ["HF_HUB_OFFLINE"] = "1"
    parser = _build_parser()
    args = parser.parse_args(argv)
    try:
        try:
            if args.command == "separate":
                from separation.separate import separate

                result = separate(args.path, args.start_sec, args.end_sec, args.out)
            else:
                from separation.transcribe import transcribe

                result = transcribe(args.path, args.start_sec, args.end_sec)
        except SeparationError:
            raise
        except Exception as error:
            raise separation_failed("unexpected error", f"{type(error).__name__}: {error}") from error
    except SeparationError as error:
        sys.stderr.write(f"{error.code}: {error}\n")
        if error.detail:  # debugging aid for a person at the terminal; callers must not forward it
            sys.stderr.write(f"detail: {error.detail}\n")
        return error.exit_code
    sys.stdout.write(json.dumps(result, allow_nan=False) + "\n")
    return 0
