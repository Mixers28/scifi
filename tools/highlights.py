"""Assemble short real-time excerpts. No synthetic frames or replacement music."""

import bisect
import json
from pathlib import Path
import subprocess

folder = Path("scratch/record")
data = json.loads((folder / "take.json").read_text())
t = data["markers"]
stamps = data["frames"]
fps = 30
sections = [
    (t["start"] + 0.27, t["wave1"] + 5.17),
    (t["end1"] - 0.68, t["wave2"] + 0.58),
    (t["wave2"] + 6.34, t["wave2"] + 10.72),
    (t["wave3"] + 12.26, min(t["end3"] + 2.41, stamps[-1] - 0.05)),
]
assert all(stamps[0] <= a < b <= stamps[-1] for a, b in sections)
tracks = []
picks = []
for i, (start, end) in enumerate(sections):
    length = round((end - start) * fps)
    for j in range(length):
        stamp = start + j / fps
        frame = bisect.bisect_right(stamps, stamp) - 1
        picks.append(folder / ("f%06d.jpg" % frame))
    offset = start - t["audio"]
    duration = length / fps
    tracks.append(
        f"[1:a]atrim=start={offset:.5f}:duration={duration:.6f},asetpts=PTS-STARTPTS,"
        f"afade=t=in:st=0:d=0.04,afade=t=out:st={duration - 0.12:.4f}:d=0.12[a{i}]"
    )
final = "".join("[a%d]" % i for i in range(len(tracks)))
tracks.append(final + f"concat=n={len(tracks)}:v=0:a=1,volume=3dB,alimiter=limit=0.89:level=0[all]")
target = "Orbital-Vanguard-Gameplay.mp4"
process = subprocess.Popen(
    [
        "ffmpeg",
        "-v",
        "error",
        "-y",
        "-f",
        "image2pipe",
        "-vcodec",
        "mjpeg",
        "-r",
        str(fps),
        "-i",
        "-",
        "-i",
        str(folder / "take.webm"),
        "-filter_complex",
        ";".join(tracks),
        "-map",
        "0:v",
        "-map",
        "[all]",
        "-c:v",
        "libx264",
        "-threads",
        "4",
        "-preset",
        "fast",
        "-crf",
        "17",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-b:a",
        "160k",
        "-movflags",
        "+faststart",
        target,
    ],
    stdin=subprocess.PIPE,
)
for pick in picks:
    process.stdin.write(pick.read_bytes())
process.stdin.close()
assert process.wait() == 0
print(len(picks), "frames,", len(set(picks)), "unique frame sources,", len(picks) / fps, "seconds")
