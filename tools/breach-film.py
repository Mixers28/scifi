"""Caption and encode the browser session from breach-record.py.

Use yard-score.py for the game music stem. All the video frames are
screenshots from the running game. No optical flow or interpolation.
"""

import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import wave

proof = "--proof" in sys.argv
folder = Path("scratch/breach") / ("storyboard" if proof else "film")
score = Path("scratch/yard-film/score.wav")
output = folder / ("proof.mp4" if proof else "Orbital-Vanguard-Breach-Gameplay.mp4")
evidence = Path(os.environ.get("EVIDENCE", "game-dev/slices/breach/evidence"))
evidence.mkdir(exist_ok=True, parents=True)
session = json.loads((folder / "take.json").read_text())
assert proof == session["proof"]
frames = session.pop("frames")
fps = session["fps"]
length = len(frames) / fps
launch = session["launch"] / fps
assert abs(length - session["duration"]) < 0.001
assert len(frames) > 650 and session["checks"][-1]["count"] == 41
assert not session["errors"]
assert session["cut"] == {"remaining": [8, 19], "drives": [0, 1], "extra_trusses": 2}
mono = "node_modules/@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-500-normal.woff2"
body = "node_modules/@fontsource-variable/space-grotesk/files/space-grotesk-latin-wght-normal.woff2"
assert all(Path(font).is_file() for font in [mono, body])
filters = [
    "pad=1440:900:0:0:color=0x071420",
    "drawbox=x=0:y=810:w=1440:h=2:color=0x223849:t=fill",
    "drawbox=x=30:y=830:w=3:h=48:color=0xFF9448:t=fill",
    "drawbox=x=276:y=836:w=1:h=36:color=0x365166:t=fill",
]
chapters = session["chapters"]
meta = folder / "chapters.txt"
info = [
    ";FFMETADATA1",
    "title=Orbital Vanguard | Breach",
    "artist=Orbital Vanguard",
    "comment=Earth defense, recovery and Neptune workshop. Timed browser capture with captions.",
]
for index, chap in enumerate(chapters):
    start = chap["frame"]
    end = chapters[index + 1]["frame"] if index < len(chapters) - 1 else len(frames)
    active = f"enable='between(n,{start},{end - 1})'"
    tag = f"{index + 1:02d} / " + chap["label"]
    text = chap["caption"]
    assert not set(text).intersection(":'%\\") and len(text) <= 76
    filters.extend(
        [
            f"drawtext=fontfile={mono}:text='{tag}':x=55:y=855-th/2:fontcolor=0xff9e5d:fontsize=21:{active}",
            f"drawtext=fontfile={body}:text='{text}':x=309:y=855-th/2:fontcolor=0xe9f6ff:fontsize=28:{active}",
        ]
    )
    info.extend(
        ["[CHAPTER]", f"TIMEBASE=1/{fps}", f"START={start}", f"END={end}", f"title={chap['label'].title()}"]
    )
meta.write_text("\n".join(info) + "\n")
filters.append("format=yuv420p")
chain = "[0:v]" + ",".join(filters) + "[main];"
dock = next(ch["frame"] / fps for ch in chapters if ch["label"] == "RECOVERY")
with wave.open(str(score), "rb") as music:
    assert music.getnframes() / music.getframerate() >= length - dock + 7, (
        "Run python3 tools/yard-score.py --breach"
    )
chain += (
    f"[2:a]asplit[opening][port];[opening]atrim=duration={launch},volume=1.32,afade=t=in:st=0:d=0.7,"
    f"afade=t=out:st={launch - 1}:d=1[score];[port]atrim=start=7:duration={length - dock},asetpts=PTS-STARTPTS,"
    f"volume=1.23,afade=t=in:st=0:d=1.3,afade=t=out:st={length - dock - 2}:d=2,adelay={round(1000 * dock)}:all=1[yard];"
    f"[1:a][score][yard]amix=inputs=3:duration=first:normalize=0,volume=3dB,"
    f"alimiter=limit=0.89:level=0:latency=1,afade=t=out:st={length - 0.65}:d=0.65[mix]"
)
command = [
    "ffmpeg",
    "-hide_banner",
    "-loglevel",
    "error",
    "-y",
    "-filter_complex_threads",
    "2",
    "-f",
    "image2pipe",
    "-framerate",
    str(fps),
    "-c:v",
    "mjpeg",
    "-threads",
    "2",
    "-i",
    "pipe:0",
    "-i",
    str(folder / "game.wav"),
    "-i",
    str(score),
    "-f",
    "ffmetadata",
    "-i",
    str(meta),
    "-filter_complex",
    chain,
    "-map",
    "[main]",
    "-map",
    "[mix]",
    "-map_metadata",
    "3",
    "-map_chapters",
    "3",
    "-c:v",
    "libx264",
    "-pix_fmt",
    "yuv420p",
    "-threads",
    "4",
    "-preset",
    "veryfast" if proof else "fast",
    "-crf",
    "21" if proof else "16",
    "-force_key_frames",
    "chapters",
    "-movflags",
    "+faststart",
    "-c:a",
    "aac",
    "-b:a",
    "160k",
    "-ar",
    "48000",
    str(output),
]
with subprocess.Popen(command, stdin=subprocess.PIPE) as job:
    for f in frames:
        job.stdin.write((folder / f).read_bytes())
    job.stdin.close()
    assert job.wait() == 0

probe = json.loads(
    subprocess.check_output(
        [
            "ffprobe",
            "-loglevel",
            "error",
            "-of",
            "json",
            "-show_chapters",
            "-show_entries",
            "stream=codec_name,codec_type,width,height,sample_rate,r_frame_rate,duration,nb_frames:format=duration,size",
            str(output),
        ]
    )
)
video = next(x for x in probe["streams"] if x["codec_type"] == "video")
audio = next(x for x in probe["streams"] if x["codec_type"] == "audio")
assert video["codec_name"] == "h264" and int(video["nb_frames"]) == len(frames)
assert (video["width"], video["height"]) == (1440, 900)
assert audio["codec_name"] == "aac" and int(audio["sample_rate"]) == 48000
assert abs(float(audio["duration"]) - length) < 0.05
assert len(probe["chapters"]) == len(chapters)
subprocess.run(
    ["ffmpeg", "-hide_banner", "-loglevel", "error", "-xerror", "-i", str(output), "-f", "null", "-"],
    check=True,
)
print(
    "Verified", output, len(frames), "frames,", len(chapters), "chapters,", output.stat().st_size, "bytes"
)
if not proof:
    session["description"] = (
        "Mouse, keyboard and button inputs on fresh Campaign and Workshop profiles with a stepped clock. Game effects, score stem and captions. Encoding rate is independent of measured rendering speed."
    )
    session["sha256"] = hashlib.sha256(output.read_bytes()).hexdigest()
    session["ffmpeg"] = subprocess.check_output(["ffmpeg", "-version"], text=True).splitlines()[0]
    session["media"] = probe
    (evidence / "film.json").write_text(json.dumps(session, indent=2) + "\n")
    output.replace(Path(output.name))
