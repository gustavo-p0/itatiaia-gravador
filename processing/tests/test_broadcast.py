import os
import tempfile
import unittest
import wave
from pathlib import Path

from processing.broadcast import broadcast_clock


class BroadcastClockTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        self.parts = self.root / "concat_list.txt"
        self.parts.write_text("file 'itatiaia_part_1.wav'\nfile 'itatiaia_part_2.wav'\n")
        self.start = 1_798_600_000_000
        self.wav("itatiaia_part_1.wav", 10.5, self.start + 10_500)
        self.wav("itatiaia_part_2.wav", 5, self.start + 18_500)

    def wav(self, name, duration, end=None):
        path = self.root / name
        with wave.open(str(path), "wb") as audio:
            audio.setparams((1, 2, 44100, 0, "NONE", "not compressed"))
            audio.writeframes(b"\x00\x00" * round(44100 * duration))
        if end:
            os.utime(path, ns=(end * 1_000_000, end * 1_000_000))
        return path

    def test_raw_audio_keeps_initial_offset_and_gap(self):
        audio = self.wav("raw.wav", 15.5)
        self.assertEqual(broadcast_clock(self.parts, audio), f"0:{self.start}|10500:{self.start + 13500}")

    def test_actual_trim_and_gap_instead_of_nominal_recording_length(self):
        audio = self.wav("processed.wav", 11.25)
        self.assertEqual(broadcast_clock(self.parts, audio), f"0:{self.start + 4250}|6250:{self.start + 13500}")

    def test_trim_can_remove_an_entire_part(self):
        audio = self.wav("processed.wav", 4)
        self.assertEqual(broadcast_clock(self.parts, audio), f"0:{self.start + 14500}")

    def test_inconsistent_length_does_not_create_a_clock(self):
        with self.assertRaises(ValueError):
            broadcast_clock(self.parts, self.wav("raw.wav", 17))

    def test_excessive_fragmentation_never_exceeds_drive_property_limit(self):
        self.parts.write_text("".join(f"file 'itatiaia_part_{i}.wav'\n" for i in range(1, 9)))
        for i in range(1, 9):
            self.wav(f"itatiaia_part_{i}.wav", 1, self.start + i * 2000)
        with self.assertRaisesRegex(ValueError, "oversized"):
            broadcast_clock(self.parts, self.wav("raw.wav", 8))
