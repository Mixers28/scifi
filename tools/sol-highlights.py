"""Use timestamped frames and the game's own audio. No synthetic footage."""

from pathlib import Path
import bisect, json, subprocess, hashlib

folder = Path("scratch/sol-film")
info = json.loads((folder / "take.json").read_text())
t = info["markers"]
stamps = info["frames"]
dest = "Orbital-Vanguard-Sol-Gameplay.mp4"
build = hashlib.sha256(Path("dist/index.html").read_bytes()).hexdigest()
assert build == info["build"] and not info["errors"]
sections = [
    ("System chart", t["chart"], t["chart"] + 1.74),
    ("3D orbits", t["orrery"] + 0.24, t["orbits-end"] - 0.72),
    ("Leviathan-L", t["ship"] - 0.31, t["ship"] + 0.76),
    ("Phalanx", t["phalanx"], t["ring"] - 0.07),
    ("First contact", t["earth"], t["flak"] + 1.94),
    ("After action", t["secured"] + 0.12, t["secured"] + 1.46),
    ("Docking", t["dock"] + 0.13, t["dock"] + 3.46),
    ("Recovery", t["recovered"] - 2.44, t["recovered"] - 0.22),
    ("Transit", t["bennu"] + 0.21, t["arrival"] - 0.04),
    ("Prospecting", t["mine"], t["drill"] - 0.12),
    ("Research", t["research"], t["research"] + 1.37),
    ("Saturn", t["saturn"] - 0.07, t["orbit"] - 0.16),
    ("Neptune", t["neptune"], t["neptune"] + 2.35),
    ("Fleet", t["neptune-close"], t["neptune-orders"] - 0.24),
    ("Final contact", t["victory"] - 3.1, t["victory"] + 2.29),
]
fps = 30
frames = []
# Chromium can suppress silent Opus packets on the maps. Use their
# timestamps to restore the complete timeline before trimming any clip.
cut_names = "".join(f"[c{i}]" for i in range(len(sections)))
mix = [
    f"[1:a]aresample=48000:async=1:first_pts=0:min_hard_comp=0.07,asetpts=N/SR/TB,asplit={len(sections) + 1}{cut_names}[intro]"
]
chapters = []
for i, (name, start, end) in enumerate(sections):
    assert start >= stamps[0] and start < end <= t["out"], name
    first = len(frames)
    count = round((end - start) * fps)
    choices = [
        min(len(stamps) - 1, bisect.bisect_right(stamps, start + j / fps) - 1) for j in range(count)
    ]
    frames += choices
    off = start - t["audio"]
    dur = count / fps
    print(
        name, round(first / fps, 2), "s", len(set(choices)), "unique frames /", len(choices), flush=True
    )
    chapters.append(
        dict(
            section=name,
            starts=round(first / fps, 2),
            duration=round(dur, 2),
            source_frames=len(set(choices)),
        )
    )
    mix.append(
        f"[c{i}]atrim=start={off:.6f}:duration={dur:.6f},asetpts=PTS-STARTPTS,afade=in:st=0:d=0.032,afade=out:st={dur - 0.087:.5f}:d=0.087[a{i}]"
    )
mix.append("".join(f"[a{i}]" for i in range(len(sections))) + f"concat=n={len(sections)}:v=0:a=1[play]")
# The map and the shipyard are silent except for navigation sounds. Start
# the edit with the game's own score from the recovery approach.
opening = next(row["starts"] for row in chapters if row["section"] == "First contact")
o = t["dock"] - t["audio"] + 0.32
mix.append(
    f"[intro]atrim=start={o:.6f}:duration={opening:.3f},asetpts=PTS-STARTPTS,afade=in:st=0:d=0.32,afade=out:st={opening - 0.54:.3f}:d=0.54,volume=1.44[score]"
)
mix.append(
    "[play][score]amix=inputs=2:duration=first:normalize=0,volume=3dB,alimiter=limit=0.89:level=0:latency=1[a]"
)
process = subprocess.Popen(
    [
        "ffmpeg",
        "-v",
        "error",
        "-y",
        "-f",
        "image2pipe",
        "-c:v",
        "mjpeg",
        "-r",
        str(fps),
        "-i",
        "-",
        "-i",
        str(folder / "take.webm"),
        "-filter_complex",
        ";".join(mix),
        "-map",
        "0:v",
        "-map",
        "[a]",
        "-c:v",
        "libx264",
        "-threads",
        "4",
        "-preset",
        "fast",
        "-crf",
        "16",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-b:a",
        "160k",
        "-metadata",
        "title=Orbital Vanguard · Sol campaign",
        "-movflags",
        "+faststart",
        dest,
    ],
    stdin=subprocess.PIPE,
)
for f in frames:
    process.stdin.write((folder / ("f%06d.jpg" % f)).read_bytes())
process.stdin.close()
assert process.wait() == 0
probe = json.loads(
    subprocess.check_output(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "stream=codec_name,codec_type,width,height,duration,nb_frames",
            "-of",
            "json",
            dest,
        ]
    )
)["streams"]
v, a = probe
assert v["codec_name"] == "h264" and a["codec_name"] == "aac"
assert int(v["nb_frames"]) == len(frames)
assert abs(float(a["duration"]) - float(v["duration"])) < 0.14
print(probe, flush=True)
report = {
    "build": build,
    "filename": dest,
    "sha256": hashlib.sha256(Path(dest).read_bytes()).hexdigest(),
    "chapters": chapters,
    "streams": probe,
    "notes": "Real-time extracts of play with in-game sound. The opening uses the game’s recovery score. Later battles use earned saves loaded from the menu.",
}
Path("game-dev/slices/sol/evidence/gameplay.json").write_text(json.dumps(report, indent=2) + "\n")
