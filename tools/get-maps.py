"""Download optional, attributed maps for the art rebuild.

No network request is made by the game. Use --verify-only to audit a local
set. Never replace a file whose content has changed upstream.
"""

from pathlib import Path
import argparse, hashlib, urllib.request

base = "https://www.solarsystemscope.com/textures/download/"
overrides = {
    "earth_detail.jpg": "8k_earth_daymap.jpg",
    "clouds_detail.jpg": "8k_earth_clouds.jpg",
    "rings.png": "2k_saturn_ring_alpha.png",
}
parser = argparse.ArgumentParser()
parser.add_argument("--verify-only", action="store_true")
args = parser.parse_args()
maps = Path("scratch/sol/maps")
maps.mkdir(exist_ok=True, parents=True)
for line in Path("game-dev/slices/sol/planet-inputs.sha256").read_text().splitlines():
    sha, name = line.split()
    f = maps / name
    url = base + overrides.get(name, "2k_" + name)
    if f.is_file():
        data = f.read_bytes()
    elif args.verify_only:
        raise FileNotFoundError(f)
    else:
        with urllib.request.urlopen(url, timeout=60) as response:
            data = response.read()
    if hashlib.sha256(data).hexdigest() != sha:
        raise ValueError("Unexpected texture or local changes in " + name + " from " + url)
    if not f.exists():
        f.write_bytes(data)
    print(name, len(data), url, flush=True)
