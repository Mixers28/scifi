"""Write the game models as embedded binary glTF and check a round trip."""

from pathlib import Path
import base64, json, struct, hashlib, subprocess
from browser import chrome, serve, sync_playwright

root = Path("scratch/export")
out = Path("models")
out.mkdir(exist_ok=True)
root.mkdir(exist_ok=True, parents=True)
subprocess.run(
    [
        "node_modules/.bin/esbuild",
        "tools/export-fleet.js",
        "--bundle",
        "--outfile=scratch/export/export.js",
    ],
    check=True,
)
(root / "index.html").write_text(
    '<meta charset=utf-8><link rel=icon href="data:,"><script src="export.js"></script>'
)
files = []
with sync_playwright() as pw:
    browser = chrome(pw)
    page = browser.new_page()
    page.on("pageerror", lambda e: print(e.stack))
    page.on("console", lambda m: print(m.text[:190]) if m.type in ["error", "warning"] else None)
    page.goto(serve(str(root)))
    for i in range(4):
        item = page.evaluate("i=>exportHull(i)", i)
        data = base64.b64decode(item.pop("encoded"))
        magic, version, length = struct.unpack_from("<4sII", data)
        assert magic == b"glTF" and version == 2 and length == len(data)
        item["file"] = item["name"] + ".glb"
        item["sha256"] = hashlib.sha256(data).hexdigest()
        file = out / item["file"]
        file.write_bytes(data)
        files.append(item)
        print(
            item["name"],
            item["length"],
            item["tris"],
            "triangles",
            len(item["modules"]),
            "modules",
            len(data),
            "bytes",
            flush=True,
        )
    browser.close()
(out / "fleet.json").write_text(json.dumps(files, indent=2, ensure_ascii=False) + "\n")
