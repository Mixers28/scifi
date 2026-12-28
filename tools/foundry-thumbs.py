"""Render transparent module cards from the same geometry as the editor."""

from pathlib import Path
import base64
import subprocess
import tempfile
from browser import chrome, sync_playwright

out = Path("assets/foundry")
out.mkdir(parents=True, exist_ok=True)
with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
    script = Path(tmp) / "parts.js"
    subprocess.run(
        ["node_modules/.bin/esbuild", "tools/foundry-thumbs.js", "--bundle", "--outfile=" + str(script)],
        check=True,
    )
    browser = chrome(pw)
    page = browser.new_page()
    page.on("pageerror", lambda e: print(e))
    page.add_script_tag(path=script)
    images = page.evaluate("generateThumbs()")
    for name, data in images.items():
        (out / (name + ".webp")).write_bytes(base64.b64decode(data))
    browser.close()
    print(len(images), "parts and designs")
