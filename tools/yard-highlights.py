"""Use timestamped frames and the game's own audio. No synthetic footage."""

from pathlib import Path
import bisect, json, subprocess, hashlib

folder = Path("scratch/yard-film")
info = json.loads((folder / "take.json").read_text())
t = info["markers"]
stamps = info["frames"]
dest = "Orbital-Vanguard-Shipyard-Gameplay.mp4"
build = hashlib.sha256(Path("dist/index.html").read_bytes()).hexdigest()
assert build == info["build"] and not info["errors"]


def gear(label, socket):
    a = t["start-" + socket]
    z = t["finish-" + socket]
    return (label, max(a + 0.10, z - 2.02), z + 0.2)


sections = [
    ("Recovery approach", t["dock"] + 0.24, t["dock"] + 2.79),
    ("First salvage", t["loot"] + 0.1, t["loot"] + 1.93),
    ("Fit the captured drive", t["drive"] - 0.84, t["drive"] + 0.71),
    ("Blueprint gallery", t["gallery"] + 0.08, t["gallery"] + 2.04),
    ("New keel at Saturn", t["blank"] + 0.04, t["blank"] + 1.20),
    gear("Mass driver", "gun"),
    gear("Vector drive", "engine"),
    gear("Swarm forge", "bay"),
    gear("Split arrays", "power"),
    gear("Habitat ring", "extra"),
    ("Exploded view", t["rig"] + 0.27, t["parts"] + 0.72),
    ("Build order", t["manifest"] + 0.31, t["begin"] + 0.63),
    ("Assembly drones", max(t["begin"], t["built"] - 4.24), t["built"] + 0.83),
    ("Preflight inspection", t["pan"], t["broadside"] + 0.64),
    ("First engagement", t["saturn"] + 0.12, t["orbit"] - 0.58),
    ("Over Saturn", t["orbit"] + 0.05, t["orbit"] + 2.34),
    ("Fire support", t["gunfight"] + 0.06, t["gunfight"] + 2.91),
    ("Orbit secured", t["victory"] - 1.61, t["victory"] + 2.36),
]
fps = 30
frames = []
anim = folder / "assembly" / "record.json"
stepped = json.loads(anim.read_text()) if anim.exists() else None
if stepped:
    assert stepped["build"] == build and stepped["fps"] == fps and not stepped["errors"]
    assert len(stepped["frames"]) == 10
# Chromium can suppress silent Opus packets on the maps. Use their
# timestamps to restore the complete timeline before trimming any clip.
cut_names = "".join(f"[c{i}]" for i in range(len(sections)))
mix = [
    f"[1:a]aresample=48000:async=1:first_pts=0:min_hard_comp=0.07,asetpts=N/SR/TB,asplit={len(sections)}{cut_names}"
]
chapters = []
for i, (name, start, end) in enumerate(sections):
    assert start >= stamps[0] and start < end <= t["out"], name
    first = len(frames)
    count = round((end - start) * fps)
    choices = [
        min(len(stamps) - 1, bisect.bisect_right(stamps, start + j / fps) - 1) for j in range(count)
    ]
    # During fitting a slower GPU misses most of the short mount movements.
    # Prefer the game's own frame-stepped replays of those silent shots.
    replay = stepped and name in stepped["frames"]
    if replay:
        choices = [folder / "assembly" / f for f in stepped["frames"][name]]
        count = len(choices)
    else:
        choices = [folder / ("f%06d.jpg" % k) for k in choices]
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
            capture="fixed-step game render" if replay else "live capture",
        )
    )
    mix.append(
        f"[c{i}]atrim=start={off:.6f}:duration={dur:.6f},asetpts=PTS-STARTPTS,afade=in:st=0:d=0.032,afade=out:st={dur - 0.087:.5f}:d=0.087[a{i}]"
    )
mix.append("".join(f"[a{i}]" for i in range(len(sections))) + f"concat=n={len(sections)}:v=0:a=1[play]")
# Keep the original navigation cues. Carry the game's music under the
# silent workshop without mixing in any unrelated weapon sounds.
opening = next(row["starts"] for row in chapters if row["section"] == "First engagement")
o = next(row["starts"] for row in chapters if row["section"] == "First salvage") - 0.23
span = opening - o + 0.12
mix.append(
    f"[2:a]atrim=duration={span:.3f},asetpts=PTS-STARTPTS,afade=in:st=0:d=0.32,afade=out:st={span - 0.54:.3f}:d=0.54,adelay={round(o * 1000)}:all=1,volume=1.48[score]"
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
        "-i",
        str(folder / "score.wav"),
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
        "title=Orbital Vanguard · Shipyard",
        "-movflags",
        "+faststart",
        str(folder / "reel.mp4"),
    ],
    stdin=subprocess.PIPE,
)
for f in frames:
    process.stdin.write(f.read_bytes())
process.stdin.close()
assert process.wait() == 0
clip = folder / "reel.mp4"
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
            str(clip),
        ]
    )
)["streams"]
v, a = probe
assert v["codec_name"] == "h264" and a["codec_name"] == "aac"
assert int(v["nb_frames"]) == len(frames)
assert abs(float(a["duration"]) - float(v["duration"])) < 0.14
print(probe, flush=True)
clip.replace(dest)
report = {
    "build": build,
    "filename": dest,
    "sha256": hashlib.sha256(Path(dest).read_bytes()).hexdigest(),
    "chapters": chapters,
    "streams": probe,
    "notes": "Excerpts of actual play with in-game audio. Recovery and ship construction use earned Earth and Saturn checkpoints from one campaign route. Menu pauses are cut. The quiet assembly sequence uses a music-only render of the game score."
    + (
        " The shipyard runs at fixed animation steps from the same build for smooth rendering. The flight, recovery and combat shots use the live session."
        if stepped
        else ""
    ),
    "assembly_checkpoints": stepped["assembly"] if stepped else [],
}
Path("game-dev/slices/shipyard/evidence/gameplay.json").write_text(json.dumps(report, indent=2) + "\n")
