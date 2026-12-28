"""Capture the physical post-tow blueprint and mesh through the actual editor.
The service craft are standalone exports from the live Three.js constructors.
"""

import json
import os
import subprocess
import struct
import tempfile
from browser import chrome, sync_playwright, serve
from archive_tools import read, root, digest
from pathlib import Path
import shutil

out = Path(os.environ.get("RECOVERY_MODELS", root / "models/recovery"))
ev = Path(os.environ.get("EVIDENCE", root / "game-dev/slices/recovery/evidence"))
temp = root / "scratch/recovery"
for folder in [out, ev, temp]:
    folder.mkdir(exist_ok=True, parents=True)
game = root / os.environ.get("GAME_DIR", "dist")
log = {"game": digest(game / "index.html"), "meshes": {}}


def inspect(path):
    data = path.read_bytes()
    magic, v, n, j, typ = struct.unpack_from("<4sIII4s", data)
    assert (magic, v, n, typ) == (b"glTF", 2, len(data), b"JSON")
    graph = json.loads(data[20 : 20 + j])
    root = graph["nodes"][graph["scenes"][0]["nodes"][0]]
    log["meshes"][path.stem] = {
        "bytes": n,
        "sha256": digest(path),
        "meshes": len(graph["meshes"]),
        "name": root["name"],
    }
    return root, graph["nodes"]


with tempfile.TemporaryDirectory(dir=temp) as folder, sync_playwright() as pw:
    folder = Path(folder)
    b = chrome(pw, ["--disable-webgl"])
    p = b.new_page(accept_downloads=True, viewport={"width": 1440, "height": 900}, reduced_motion="reduce")
    err = []
    p.on("pageerror", lambda e: err.append(str(e)))
    p.goto(serve(str(game)) + "#recovery")
    for job in ["drones", "tow", "part:boost"]:
        p.locator(f'[data-dc="{job}"]:visible').click()
    p.locator('#dcOrders [data-cmd="yard:4"]').click()
    p.wait_for_selector("#snapName")

    def snap(key):
        return p.locator(f'[data-snap="{key}"]:visible').first.click()

    snap("plans")
    with p.expect_download() as dl:
        snap("file")
    plan = folder / "Calypso-Torch.ovhull"
    dl.value.save_as(plan)
    actual = read(plan)
    expected = read(root / "examples/recovery/fixed.json")["yard"]["ships"]["4"]
    assert actual["grid"] == expected["grid"] and actual["engine"] == "boost"
    snap("back")
    with p.expect_download(timeout=60000) as dl:
        snap("export")
    ship = folder / "Calypso-Torch.glb"
    dl.value.save_as(ship)
    info, nodes = inspect(ship)
    assert info["extras"]["kit"]["grid"] == actual["grid"]
    assert len(info["children"]) == 18
    assert nodes[info["children"][-1]]["extras"]["item"] == "boost"
    script = folder / "craft.js"
    subprocess.run(
        [
            "node_modules/.bin/esbuild",
            "tools/recovery-models.js",
            "--bundle",
            "--minify",
            "--target=es2020",
            "--outfile=" + str(script),
        ],
        check=True,
    )
    p.goto("about:blank")
    p.add_script_tag(path=str(script))
    for key, name in [(True, "Vega"), (False, "Repair-Drone")]:
        with p.expect_download() as dl:
            p.evaluate("k=>window.exportServiceCraft(k)", key)
        f = folder / (name + ".glb")
        dl.value.save_as(f)
        info, nodes = inspect(f)
        assert info["extras"]["meters"] == (30 if key else 8)
        assert len([n for n in nodes if n.get("extras", {}).get("anchor")]) == (2 if key else 1)
    assert not err, err
    log["browser"] = b.version
    b.close()
    for ext in ("*.glb", "*.ovhull"):
        for path in folder.glob(ext):
            shutil.copyfile(path, out / path.name)
    (ev / "service-craft.json").write_text(json.dumps(log, indent=2) + "\n")
    print(log)
