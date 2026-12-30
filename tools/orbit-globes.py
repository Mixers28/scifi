"""Rebake the six chart disks from Orbital Vanguard's own Three.js shaders."""

from pathlib import Path
import base64
import hashlib
import subprocess
import sys
from browser import chrome, sync_playwright

folder = Path("scratch/orbit")
folder.mkdir(parents=True, exist_ok=True)
script = folder / "globes.bundle.js"
subprocess.run(
    ["node_modules/.bin/esbuild", "tools/orbit-globes.js", "--bundle", "--outfile=" + str(script)],
    check=True,
)


def encode(id):
    return (
        "data:image/webp;base64,"
        + base64.b64encode(Path("assets/surfaces", id + ".webp").read_bytes()).decode()
    )


with sync_playwright() as pw:
    browser = chrome(pw)
    page = browser.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.add_script_tag(path=str(script))
    frames = page.evaluate(
        "maps=>renderMoons(maps)", {"terrain_" + k: encode(k) for k in ["ceres", "luna", "venus"]}
    )
    assert len(frames) == 6 and not errors, errors
    for name, frame in frames.items():
        data = base64.b64decode(frame)
        path = Path("assets/worlds", name + ".webp")
        assert len(data) > 2400 and data[8:12] == b"WEBP"
        if "--verify" in sys.argv:
            assert data == path.read_bytes(), name
        else:
            path.write_bytes(data)
        print(name, len(data), hashlib.sha256(data).hexdigest(), flush=True)
    browser.close()
