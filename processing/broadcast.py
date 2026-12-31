"""Map a prefix-trimmed recording back to the live WAV parts."""

from __future__ import annotations

import re
import sys
import wave
from pathlib import Path

SAMPLE_RATE = 44100
PROPERTY = "dn-clock"


def _frames(path: Path) -> int:
    with wave.open(str(path), "rb") as audio:
        if audio.getframerate() != SAMPLE_RATE or not audio.getnframes():
            raise ValueError("Unexpected WAV format or length")
        return audio.getnframes()


def broadcast_clock(concat_list: Path, selected: Path) -> str:
    # FFmpeg closes each live part at its last write. Walk backwards from
    # that point, keeping only the samples actually selected for encoding.
    # The consolidated and processed files have unrelated modification times.
    remaining = _frames(selected)
    points = []
    for line in reversed(concat_list.read_text(encoding="utf-8").splitlines()):
        match = re.fullmatch(r"file '(itatiaia_part_\d+\.wav)'", line)
        if not match:
            raise ValueError("Invalid capture list")
        part = concat_list.parent / match[1]
        kept = min(_frames(part), remaining)
        remaining -= kept
        end_ms = part.stat().st_mtime_ns // 1_000_000
        start_ms = end_ms - round(kept * 1000 / SAMPLE_RATE)
        offset_ms = round(remaining * 1000 / SAMPLE_RATE)
        points.append(f"{offset_ms}:{start_ms}")
        if not remaining:
            break

    value = "|".join(reversed(points))
    # Drive allows 124 bytes per custom property, including its name.
    if remaining or len(PROPERTY + value) > 124:
        raise ValueError("Incomplete or oversized broadcast clock")
    return value


if __name__ == "__main__":
    try:
        clock = broadcast_clock(Path(sys.argv[1]), Path(sys.argv[2]))
    except (OSError, ValueError, EOFError, wave.Error) as error:
        print(f"Broadcast clock unavailable: {error}", file=sys.stderr)
        sys.exit(1)
    print(f"{PROPERTY}={clock}")
