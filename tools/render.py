"""Render the catalog and combat sprites, or compare a new assembly with saved inputs."""

import argparse
import base64
import hashlib
import json
from pathlib import Path
import subprocess
from browser import chrome, serve, sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument("models", type=int, choices=range(5), nargs="*")
parser.add_argument("--verify", action="store_true")
args = parser.parse_args()
folder = Path("scratch/render")
folder.mkdir(exist_ok=True, parents=True)
records = Path("game-dev/slices/sol/evidence/skirmish")
records.mkdir(exist_ok=True, parents=True)
(folder / "index.html").write_text(
    '<meta charset=utf-8><link rel="icon" href="data:,"><script src="render.js"></script>'
)
subprocess.run(
    [
        "node_modules/.bin/esbuild",
        "tools/render-art.js",
        "--bundle",
        "--outfile=scratch/render/render.js",
    ],
    check=True,
)


def digest(data):
    return hashlib.sha256(data).hexdigest()


reports = {}
comparisons = {}
errors = []
with sync_playwright() as pw:
    browser = chrome(pw)
    page = browser.new_page()
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.on("console", lambda msg: errors.append(msg.text) if msg.type == "error" else None)
    page.goto(serve(str(folder)))
    for index in args.models or range(5):
        for view in ["foe"] if index == 4 else ["hero", "card", "unit"]:
            data = page.evaluate("([i, v])=>window.renderModel(i,v)", [index, view])
            name = view + str(index)
            img = data["image"]
            assert img.startswith("data:image/webp;base64,")
            pixels = base64.b64decode(img.split(",")[1])
            assert len(pixels) > 4000
            path = Path("assets", name + ".webp")
            if args.verify:
                baseline = json.loads((records / "geometry.json").read_text())[name]
                comparisons[name] = {
                    "sha256": digest(pixels),
                    "same_pixels_file": path.read_bytes() == pixels,
                    "same_triangles": data["stats"]["triangles"] == baseline["triangles"],
                    "same_draw_calls": data["stats"]["calls"] == baseline["calls"],
                }
            else:
                path.write_bytes(pixels)
            print(name, data["stats"], flush=True)
            reports[name] = data["stats"]
    browser.close()
assert not errors, errors
if args.verify:
    (records / "repeat-art.json").write_text(json.dumps(comparisons, indent=2))
    assert all(d["same_triangles"] and d["same_draw_calls"] for d in comparisons.values())
elif not args.models:
    (records / "geometry.json").write_text(json.dumps(reports, indent=2))
