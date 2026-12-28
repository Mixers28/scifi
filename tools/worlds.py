"""Reproduce the optional planetary renders. The compiled game does not need these inputs."""

import argparse, base64, hashlib, shutil
from pathlib import Path
from browser import chrome, serve, sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument("worlds", nargs="*")
parser.add_argument("--verify", action="store_true")
parser.add_argument("--surfaces", action="store_true", help="Prepare the 3D flight texture set")
args = parser.parse_args()
render = "surfaces" if args.surfaces else "worlds"
draw = "surface" if args.surfaces else "paintWorld"
default = "mercury venus earth luna mars ceres jupiter saturn uranus neptune "
default += "sky night rings" if args.surfaces else "sun rock0 rock1 rock2 rock3 rock4 galaxy"
root = Path("scratch/sol")
root.mkdir(parents=True, exist_ok=True)
target = Path("assets") / render
target.mkdir(parents=True, exist_ok=True)
for line in Path("game-dev/slices/sol/planet-inputs.sha256").read_text().splitlines():
    digest, filename = line.split()
    f = root / "maps" / filename
    assert f.is_file() and hashlib.sha256(f.read_bytes()).hexdigest() == digest, filename
(root / "index.html").write_text(
    '<meta charset=utf-8><link rel=icon href="data:,"><script src="worlds.js"></script>'
)
shutil.copyfile("tools/" + render + ".js", root / "worlds.js")
with sync_playwright() as pw:
    b = chrome(pw)
    p = b.new_page()
    p.goto(serve(str(root)))
    for name in args.worlds or default.split():
        output = p.evaluate("name=>" + draw + "(name)", name)
        data = base64.b64decode(output.split(",")[1])
        path = target / (name + ".webp")
        assert len(data) > (50 if name == "rings" else 2000)
        if args.verify:
            assert path.read_bytes() == data, name
        else:
            path.write_bytes(data)
        print(name, len(data), hashlib.sha256(data).hexdigest(), flush=True)
    b.close()
