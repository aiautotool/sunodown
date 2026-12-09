"""Verify the actual MP4 exported inside an Android emulator."""
import json
import pathlib
import re
import subprocess
import sys

folder = pathlib.Path(sys.argv[1])
video = folder / "rubic-native-smoke.mp4"
played = json.loads((folder / "voice.json").read_text())
assert played["acceptedMoveVoiceMs"] > 300 and played["movieBytes"] == video.stat().st_size
assert video.stat().st_size > 80000
meta = json.loads(subprocess.check_output(["ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", str(video)]))
visual = next(s for s in meta["streams"] if s["codec_type"] == "video")
audio = next(s for s in meta["streams"] if s["codec_type"] == "audio")
assert visual["codec_name"] == "h264" and (visual["width"], visual["height"]) == (432, 768), meta
assert audio["codec_name"] == "aac" and audio["channels"] == 1, audio
v_end = float(visual.get("start_time", 0)) + float(visual["duration"])
a_end = float(audio.get("start_time", 0)) + float(audio["duration"])
assert 8 < v_end < 60 and abs(v_end-a_end) < .25, (v_end, a_end)
mix = subprocess.run(["ffmpeg", "-hide_banner", "-i", str(video), "-vn", "-af", "volumedetect", "-f", "null", "-"], text=True, capture_output=True, check=True).stderr
peak = re.search(r"max_volume:\s+([-\d.]+) dB", mix)
assert peak and float(peak.group(1)) > -24, mix
def grab(sec, name):
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-ss", str(sec), "-i", str(video), "-frames:v", "1", str(folder / name)], check=True)
grab(.4, "before.png")
grab(v_end-.4, "after.png")
assert (folder / "before.png").read_bytes() != (folder / "after.png").read_bytes(), "visual never changed"
report = {"videoSeconds": v_end, "audioSeconds": a_end, "peakDb": float(peak.group(1)), **played}
(folder / "report.json").write_text(json.dumps(report, indent=2))
print(json.dumps(report))

# Bright cube paint must not touch screen edges in this fixture.
for name in ["before.png", "after.png"]:
    pixels = subprocess.check_output(["ffmpeg", "-v", "error", "-i", str(folder/name),
        "-vf", "crop=432:360:0:170", "-pix_fmt", "rgb24", "-f", "rawvideo", "-"])
    for yy in range(360):
        for xx in (*range(0,9),*range(423,432)):
            rgb = pixels[(yy*432+xx)*3:(yy*432+xx)*3+3]
            assert max(rgb) < 135, f"cube touches the horizontal frame edge in {name} at {xx},{yy}"
