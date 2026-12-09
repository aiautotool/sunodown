"""Check the three actual narration cues are not moved by AAC export."""
from array import array
import json
from math import sqrt
from pathlib import Path
import subprocess
import sys

video = Path(sys.argv[1])
assets = Path(sys.argv[2])
lengths = json.loads((assets / "timing.json").read_text())
cues = [
    ("story-open-white-cross.m4a", 410_000),
    ("move-U-prime-plain.m4a", 700_000),
    ("teach-white-cross-done.m4a", 410_000),
]
rate = 6000
width = 1200
limit = 720

def pcm(path):
    arr = array("h")
    arr.frombytes(subprocess.check_output([
        "ffmpeg", "-v", "error", "-i", str(path), "-vn", "-ac", "1",
        "-ar", str(rate), "-f", "s16le", "-",
    ]))
    if sys.byteorder != "little":
        arr.byteswap()
    return arr

def energy(samples):
    return sum(a * a for a in samples)

exported = pcm(video)
position = 0
for file, hold in cues:
    reference = pcm(assets / file)
    anchor = max(range(600, len(reference) - width - 600, 300),
                 key=lambda i: energy(reference[i:i + width]))
    signal = reference[anchor:anchor + width]
    power = energy(signal)
    center = round(position * rate / 1_000_000) + anchor
    def match(at):
        part = exported[at:at + width]
        return sum(a*b for a,b in zip(signal, part)) / sqrt(max(1, power * energy(part)))
    lo = max(0, center - limit)
    hi = min(len(exported) - width, center + limit)
    best = max(range(lo, hi + 1), key=match)
    score, delay = match(best), (best - center) * 1000 / rate
    print(f"{file}: correlation {score:.3f}, position error {delay:+.2f} ms")
    assert score >= .75 and abs(delay) < 85, f"{file}: cue did not stay at its intended moment"
    t = position + lengths[file] + 100_000 + hold
    samples = (t * 24000 + 999999) // 1000000
    position = ((samples + 1023) // 1024) * 1024 * 1000000 // 24000
