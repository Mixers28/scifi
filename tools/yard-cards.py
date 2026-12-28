"""Resize the actual Cycles renders to small WebP thumbnails for the workshop."""

import json
from pathlib import Path
import subprocess

folder = Path("assets/blueprints")
folder.mkdir(parents=True, exist_ok=True)
ev = Path("game-dev/slices/shipyard/evidence")
for ship in json.loads((ev / "workshop.json").read_text())["ships"]:
    source = ev / ship["images"][0]
    target = folder / (ship["name"].lower() + ".webp")
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-v",
            "error",
            "-i",
            str(source),
            "-vf",
            "scale=440:248:flags=lanczos",
            "-frames:v",
            "1",
            "-q:v",
            "87",
            "-c:v",
            "libwebp",
            str(target),
        ],
        check=True,
    )
    print(ship["name"], target.stat().st_size)
