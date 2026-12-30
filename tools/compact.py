"""Reproduce the compact game sprites for the embedded campaign."""

from pathlib import Path
import base64, os, sys
from browser import chrome, serve, sync_playwright

foundry = "--foundry" in sys.argv or "--page" in sys.argv
target = Path(os.getenv("OUT", "assets/snap" if foundry else "assets/compact"))
target.mkdir(parents=True, exist_ok=True)
with sync_playwright() as pw:
    b = chrome(pw)
    p = b.new_page()
    p.goto(serve("assets"))
    p.add_script_tag(path="tools/compact-art.js")
    files = p.evaluate("compact(true)" if foundry else "compact()")
    total = 0
    for name, value in files.items():
        data = base64.b64decode(value)
        (target / (name + ".webp")).write_bytes(data)
        print(name, len(data))
        total += len(data)
    print(total, "bytes,", sum(len(v) for v in files.values()), "in base64")
    b.close()
