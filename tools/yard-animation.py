"""Record the in-game shipyard at fixed frame intervals.

The game and all game inputs match the live take. Only the animation clock
is stepped so that software WebGL can finish each render before capture.
"""

from datetime import datetime, timezone
from pathlib import Path
from browser import chrome, serve, sync_playwright
import hashlib, json, math

root = Path("scratch/yard-film")
folder = root / "assembly"
folder.mkdir(parents=True, exist_ok=True)
url = serve()
fps = 30
shots = {}
errors = []
num = 0
elapsed = 0
storage = []
asset = Path("dist/index.html")
build = hashlib.sha256(asset.read_bytes()).hexdigest()
assert json.loads((root / "take.json").read_text())["build"] == build

with sync_playwright() as pw:
    b = chrome(pw)
    p = b.new_page(
        viewport=dict(width=1440, height=900), device_scale_factor=1, reduced_motion="no-preference"
    )
    p.set_default_timeout(30000)
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.clock.install()
    p.goto(url)
    p.evaluate("document.fonts.ready")
    p.wait_for_timeout(400)

    def cmd(key):
        prefix = "#solPanel " if p.locator("#solDialog[open]").count() else "#sol "
        p.locator(prefix + '[data-cmd="' + key + '"]:visible').first.click()

    def yard(key):
        p.locator('[data-yd="' + key + '"]:visible').first.click()

    def keypress(key):
        p.locator('[data-yd="' + key + '"]:visible').first.evaluate("(el)=>el.click()")

    def frames(title, count, hold=0, step=None):
        global num, elapsed
        print(title, num, count, hold, flush=True)
        sequence = []
        for i in range(count):
            if step:
                step(i)
            ms = round((num + 1) * 1000 / fps)
            p.clock.run_for(ms - elapsed)
            elapsed = ms
            output = f"k{num:05d}.jpg"
            p.screenshot(path=folder / output, type="jpeg", quality=95, timeout=30000)
            sequence.append(output)
            num += 1
        if hold:
            sequence.extend([output] * hold)
        shots[title] = sequence
        assert not errors, errors

    # Import the same game-generated checkpoint that the live take uses.
    cmd("menu")
    with p.expect_file_chooser() as picker:
        cmd("import")
    picker.value.set_files(root / "saves/saturn.json")
    cmd("confirmRestore")
    cmd("yard")
    p.wait_for_selector('#dockCanvas[data-ready="true"]')
    yard("new")
    p.locator("#yardName").fill("Asteria")
    p.locator("#yardName").blur()
    yard("paint:4")
    p.wait_for_selector('#dockCanvas[data-ready="true"]')
    p.mouse.move(1, 1)
    # Stop at a known frame. No game functions, assets or state are replaced.
    pause = datetime.fromtimestamp(p.evaluate("Date.now()") / 1000 + 0.5, tz=timezone.utc)
    p.clock.pause_at(pause)
    p.clock.run_for(720)
    frames("New keel at Saturn", 1, 34)
    for label, mount, part in [
        ("Mass driver", "gun", "spinal"),
        ("Vector drive", "engine", "vector"),
        ("Swarm forge", "bay", "hive"),
        ("Split arrays", "power", "double"),
        ("Habitat ring", "extra", "ring"),
    ]:
        keypress("slot:" + mount)
        p.clock.run_for(460)

        def install(i):
            if i == 1:
                keypress("equip:" + part)

        frames(label, 26, 22, install)
        assert p.get_attribute("#dockCanvas", "data-ready") == "true"
    keypress("split")
    frames("Exploded view", 27, 41)
    assert p.is_enabled("#yardApply") and p.is_enabled("#yardTrial")
    keypress("apply")
    p.clock.run_for(410)
    frames("Build order", 1, 53)
    keypress("confirm")

    def welding(i):
        if i in [2, 24, 50, 75, 90, 114]:
            storage.append(
                [i, p.locator("#buildPercent").text_content(), p.locator("#buildPhase").text_content()]
            )

    frames("Assembly drones", 129, 12, welding)
    assert not p.is_visible("#buildStrip") and p.get_attribute("#dockCanvas", "data-ready") == "true"
    assert len({s[2] for s in storage}) == 5, storage
    assert p.evaluate("JSON.parse(localStorage.getItem('ov-sol-v1')).yard.ships[4].name") == "Asteria"
    print("Assembly", storage, flush=True)
    bounds = p.locator("#dockCanvas").bounding_box()
    x = bounds["x"] + bounds["width"] * 0.5
    y = bounds["y"] + bounds["height"] * 0.47
    p.mouse.move(x, y)
    p.mouse.down()

    def inspect(i):
        if i < 90:
            f = 0.5 - 0.5 * math.cos(math.pi * (i + 1) / 90)
            p.mouse.move(
                x - bounds["width"] * 0.287 * f,
                y + bounds["height"] * (0.108 * math.sin(f * math.pi) - 0.034 * f),
            )
        elif i == 90:
            p.mouse.up()

    frames("Preflight inspection", 103, 14, inspect)
    assert not p.is_visible("#buildStrip")
    print("Recorded", num, "unmodified game frames at", fps, "fps.", flush=True)
    report = dict(build=build, browser=b.version, errors=errors, assembly=storage, frames=shots, fps=fps)
    (folder / "record.json").write_text(json.dumps(report))
    b.close()
