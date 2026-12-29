"""Exercise the shipped files in temporary, clean directories.

Use --gallery to test the staged design pack (--quick skips the flights), --review
to test the current board, --library for the hosted catalog, or no flags to
extract and verify both archives.
Pass --offline-ci to use a local npm cache for dependency installation.
"""

import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
from zipfile import ZipFile

from archive_tools import digest, read, root
from browser import sync_playwright, chrome, serve

name = "Orbital-Vanguard-Foundry"
tmp = root / "scratch/freeform"
tmp.mkdir(parents=True, exist_ok=True)
slice_path = Path("game-dev/slices/freeform")
ev = root / slice_path / "evidence"
screen_sizes = [
    (320, 568),
    (390, 844),
    (667, 375),
    (768, 1024),
    (912, 719),
    (1024, 768),
    (1280, 720),
    (1440, 900),
    (1920, 1080),
]
report = {}
images = tmp / "verification"
images.mkdir(exist_ok=True)
expected = digest(root / "dist/index.html")


def unpack(file, dest):
    assert digest(file) == manifest[file.name]["sha256"]
    with ZipFile(file) as z:
        assert z.testzip() is None
        keys = z.namelist()
        assert len(set(keys)) == len(keys) == manifest[file.name]["entries"]
        assert all(not Path(p).is_absolute() and ".." not in Path(p).parts for p in keys)
        z.extractall(dest)
    print("Extracted", len(keys), "files from", file.name, flush=True)
    report[file.name] = dict(bytes=file.stat().st_size, entries=len(keys), sha256=digest(file))


def run(src, *args):
    print("Checking", " ".join(args[:4]), flush=True)
    process = subprocess.run(
        args,
        cwd=src,
        env={
            k: v
            for k, v in os.environ.items()
            if k
            not in {
                "EVIDENCE",
                "GAME_DIR",
                "GAME_FILE",
                "WIDGET_DIR",
                "OUT",
                "YARD_WORK",
                "NODE_PATH",
                "PYTHONPATH",
            }
        },
        capture_output=True,
        text=True,
    )
    if process.returncode:
        print(process.stdout[-550:], process.stderr[-540:], flush=True)
        process.check_returncode()
    return process.stdout


def validate_source(src):
    cache = root / "scratch/npm-cache"
    args = ["npm", "ci", "--no-audit", "--no-fund"]
    if "--offline-ci" in sys.argv:
        args += ["--offline", "--cache=" + str(cache)]
    run(src, *args)
    assert all(
        (src / "node_modules" / pkg / "package.json").is_file()
        for pkg in read(src / "package.json")["dependencies"]
    )
    for folder in ["dist/index.html", "page/orbital-vanguard.html"]:
        p = src / folder
        assert digest(p) == digest(root / folder)
        # In the temporary extraction, set aside the pre-built copies before rebuilding.
        p.rename(src.parent / (p.name + ".before"))
    run(src, "npm", "run", "build")
    for f in ["dist/index.html", "page/orbital-vanguard.html"]:
        assert (src / f).read_bytes() == (root / f).read_bytes(), f
    results = run(src, "npm", "test")
    n = int(re.search(r"pass +(\d+)", results).group(1))
    assert n > 0 and re.search(r"fail +0\b", results) and re.search(r"skipped +0\b", results)
    run(src, "node", "tools/foundry-career.js", "--verify")
    run(src, "node", "tools/examples.js", "--verify")
    run(src, "npm", "run", "release")
    for suffix in ["-Source.zip", "-Designs.zip"]:
        output = src / (name + suffix)
        assert digest(output) == manifest[output.name]["sha256"], output.name
    print("Regenerated both archives exactly from the extracted source.", flush=True)
    assert (src / slice_path / "parts.json").read_bytes() == (root / slice_path / "parts.json").read_bytes()
    report["rebuild"] = {
        "npm": " ".join(args[:2]),
        "offline": "--offline-ci" in sys.argv,
        "tests": n,
        "game": digest(src / "dist/index.html"),
        "page": digest(src / "page/orbital-vanguard.html"),
        "career": "verified",
        "parts": "identical",
        "archives": "identical",
    }
    print(n, "tests passed, identical game, Page, parts and campaign checkpoints", flush=True)


def proof(folder, kind="gallery", quick=False):
    errors = []
    outbound = []
    with sync_playwright() as pw:
        b = pw.firefox.launch(executable_path=pw.firefox.executable_path)
        context = b.new_context(offline=True, viewport=dict(width=1440, height=900), accept_downloads=True)
        context.on(
            "request",
            lambda req: outbound.append(req.url[:70]) if req.url.startswith(("http:", "https:")) else None,
        )

        def blank():
            p = context.new_page()
            p.set_default_timeout(19000)
            p.on("pageerror", lambda error: errors.append(str(error)[:180]))
            return p

        p = blank()
        index = folder / ("Open Workshop.html" if kind == "gallery" else "review.html")
        p.goto(index.as_uri())
        p.evaluate("""async()=>{await document.fonts.ready; await Promise.all([...document.images].map(img=>{
            img.loading='eager';return img.decode()
        }))}""")
        contents = p.locator("img").count()
        assert contents > 5
        for w, h in screen_sizes:
            p.set_viewport_size(dict(width=w, height=h))
            p.evaluate("()=>new Promise(r=>requestAnimationFrame(()=>r(true)))")
            result = p.evaluate(
                """()=>[document.documentElement.scrollWidth, [...document.querySelectorAll('header,article,.bar,.row,figcaption,li, .step,dt,dd,nav')].filter(el=>el.scrollWidth>el.clientWidth+2&&el.offsetWidth>0).map(el=>el.tagName+' '+el.className)]"""
            )
            assert result == [w, []], (kind, w, result)
            if w in [390, 1440]:
                p.screenshot(path=images / f"{kind}-{w}.png")
        p.set_viewport_size(dict(width=1440, height=900))
        if kind == "gallery":
            assert digest(folder / "Play.html") == expected
            cards = p.locator("article")
            assert cards.count() == 6
            for index in range(cards.count()):
                card = cards.nth(index)
                toggle = card.locator("button.open")
                assert toggle.get_attribute("aria-pressed") == "false"
                toggle.click()
                assert card.locator("img:visible").get_attribute("src").endswith("-060.png")
                if index == 1:
                    p.screenshot(path=images / "separate.png")
                toggle.click()
                assert card.locator("img:visible").get_attribute("src").endswith("-001.png")
            if not quick:
                saved = []
                for i in range(6):
                    card = cards.nth(i)
                    label = card.locator("h3").inner_text()
                    print("Checking link to", label, flush=True)
                    q = blank()
                    q.goto(
                        (folder / "Play.html").as_uri()
                        + card.locator(".action").get_attribute("href").split("Play.html")[1]
                    )
                    q.wait_for_selector("#snapScene[data-renderer]")
                    assert q.input_value("#snapName") == ("Kestrel" if label == "Pathfinder" else label)
                    if label != "Pathfinder":
                        assert (
                            int(q.inner_text("#snapCount").split("/")[0])
                            == len(read(folder / (label + ".ovhull"))["grid"].partition(".")[0]) // 4 + 1
                        )
                    q.close()
                # Test each authored file by loading it via the game's own file dialog.
                for file in sorted(folder.rglob("*.ovhull")):
                    q = blank()
                    q.goto((folder / "Play.html").as_uri() + "#workshop/build")
                    q.wait_for_selector("#snapScene[data-renderer]")
                    q.locator('[data-snap="plans"]:visible').first.click()
                    with q.expect_file_chooser() as picker:
                        q.locator('[data-snap="import"]:visible').first.click()
                    picker.value.set_files(str(file))
                    layout = read(file)
                    q.wait_for_function(
                        "name=>document.getElementById('snapName').value===name", arg=layout["name"]
                    )
                    count = int(q.inner_text("#snapCount").split("/")[0])
                    assert count == len(layout["grid"].partition(".")[0]) // 4 + 1 and q.is_enabled("#snapTest"), file.name
                    q.locator('[data-snap="plans"]:visible').first.click()
                    with q.expect_download() as data:
                        q.locator('[data-snap="file"]:visible').first.click()
                    assert read(data.value.path()) == layout
                    # Open the imported ship in a live trial and verify the exact draft returns.
                    if q.locator('[data-snap="file"]:visible').count():
                        q.locator('[data-snap="back"]:visible').first.click()
                    q.locator("#snapTest").click()
                    q.wait_for_selector("#timer:visible")
                    q.keyboard.press("2")
                    q.locator('#sol [data-cmd="interrupt"]:visible').first.click()
                    q.locator('#solPanel [data-cmd="backYard"]:visible').first.click()
                    q.wait_for_selector("#snapName:visible")
                    assert q.input_value("#snapName") == layout["name"]
                    assert int(q.inner_text("#snapCount").split("/")[0]) == count
                    q.locator('[data-snap="plans"]:visible').first.click()
                    with q.expect_download() as data:
                        q.locator('[data-snap="file"]:visible').first.click()
                    assert read(data.value.path()) == layout
                    print("Flew and recovered", layout["name"], count, flush=True)
                    q.close()
                    saved.append([file.name, count])
                assert len(saved) == 10
                report["plans"] = saved
                print("Checked six starting links and round-tripped ten blueprints.", flush=True)
                # Load the paired workshop checkpoint through the same review dialog as the player.
                p.locator("#formation .action").click()
                p.wait_for_selector("#snapScene[data-renderer]")
                p.locator('[data-snap="exit"]:visible').first.click()
                p.locator('#sol [data-cmd="menu"]:visible').first.click()
                with p.expect_file_chooser() as picker:
                    p.locator('#solPanel [data-cmd="import"]:visible').first.click()
                checkpoint = folder / "examples/09-Formation.json"
                picker.value.set_files(str(checkpoint))
                p.wait_for_selector('#solPanel [data-cmd="confirmRestore"]')
                assert "only your workshop save" in p.inner_text("#solPanel")
                p.locator('#solPanel [data-cmd="confirmRestore"]').click()
                p.wait_for_function(
                    "()=>document.getElementById('flagName').innerText.toUpperCase().includes('AURIGA')"
                )
                state = p.evaluate("JSON.parse(localStorage.getItem('ov-sol-workshop-v1'))")
                assert state == read(checkpoint)
                assert p.evaluate("localStorage.getItem('ov-sol-v1')") is None
                assert state["yard"]["ships"][str(state["hull"])] == read(folder / "Auriga.ovhull")
                assert state["yard"]["ships"][str(state["escort"])] == read(folder / "Harrier.ovhull")
                report["formation"] = dict(flagship="Auriga", escort="Harrier", day=state["day"])
                print("Imported formation to practice storage only.", flush=True)
            p.goto((folder / "Open Workshop.html").as_uri())
            p.locator(".hero .action").first.click()
            p.wait_for_selector("#snapCount")
            assert p.inner_text("#snapCount").startswith("1 /")
            p.locator('[data-snap="fit"]:visible').first.click()
            assert p.is_enabled("#snapTest")
            assert p.evaluate("localStorage.getItem('ov-sol-v1')") is None
        assert not errors and not outbound, (errors, outbound)
        report[kind] = dict(
            browser=b.version,
            widths=[w for w, h in screen_sizes],
            images=contents,
            errors=errors,
            outbound=outbound,
        )
        print("Verified", kind, "at", len(screen_sizes), "sizes,", contents, "images.", flush=True)
        b.close()


def library_check():
    """Follow the hosted editor links, download a plan and check optional video playback."""
    url = serve(str(root / "dist"))
    base = url + "library/"
    errors = []
    with sync_playwright() as pw:
        b = chrome(pw)
        p = b.new_page(viewport=dict(width=1440, height=900), accept_downloads=True)
        p.on("pageerror", lambda err: errors.append(str(err)))
        p.on("response", lambda r: errors.append(r.url[:128]) if r.status >= 400 else None)
        p.on(
            "request",
            lambda r: errors.append(r.url[:128])
            if r.url.startswith("http") and not r.url.startswith(url)
            else None,
        )
        p.goto(base)
        assert p.locator("article").count() == 6
        for w, h in screen_sizes:
            p.set_viewport_size(dict(width=w, height=h))
            assert p.evaluate("document.documentElement.scrollWidth") == w
        p.screenshot(path=images / "library-large.png")
        p.set_viewport_size(dict(width=390, height=844))
        p.screenshot(path=images / "library-small.png")
        if p.locator("#film video").count():
            p.locator('a[href="#film"]').click()
            p.screenshot(path=images / "library-film-small.png")
            p.set_viewport_size(dict(width=1440, height=900))
            p.locator("#film video").scroll_into_view_if_needed()
            p.evaluate(
                "async()=>{const v=document.querySelector('#film video'); v.muted=true; await v.play()}"
            )
            p.wait_for_function("()=>document.querySelector('#film video').currentTime>1")
            state = p.evaluate(
                "()=>{const v=document.querySelector('#film video');v.pause();return [v.videoWidth,v.videoHeight,v.duration]}"
            )
            assert state[:2] == [1440, 900] and 37 < state[2] < 39
            p.screenshot(path=images / "library-film.png")
            p.evaluate("""async()=>{const v=document.querySelector('#film video');
                v.playbackRate=5; await v.play()}""")
            p.wait_for_function("()=>document.querySelector('#film video').ended")
            assert p.evaluate("document.querySelector('#film video').error === null")
            print("Played movie", state, flush=True)
        p.set_viewport_size(dict(width=1440, height=900))
        p.locator('nav a[href="#ships"]').click()
        card = p.locator("article").filter(has_text="Harrier")
        card.locator("button").click()
        assert card.locator("img:visible").get_attribute("src").endswith("-060.png")
        with p.expect_download() as f:
            card.locator('a[href="Harrier.ovhull"]').click()
        assert f.value.path().read_bytes() == (root / "models/foundry/Harrier.ovhull").read_bytes()
        card.locator("a.action").click()
        p.wait_for_selector("#snapScene[data-renderer]")
        assert p.input_value("#snapName") == "Harrier" and p.inner_text("#snapCount").startswith("15 /")
        assert p.is_enabled("#snapTest")
        p.screenshot(path=images / "library-editor.png")
        p.goto(base)
        p.locator(".hero .action").first.click()
        p.wait_for_selector("#snapScene[data-renderer]")
        assert p.inner_text("#snapCount").startswith("1 /")
        assert p.evaluate("localStorage.getItem('ov-sol-v1')") is None
        assert not errors, errors
        print(
            "Verified library at",
            len(screen_sizes),
            "sizes with Harrier, a fresh core and a plan download.",
            flush=True,
        )
        b.close()


if "--library" in sys.argv:
    library_check()
elif "--gallery" in sys.argv:
    proof(tmp / "gallery", quick="--quick" in sys.argv)
    if "--quick" not in sys.argv:
        report["build"] = expected
        (ev / "gallery.json").write_text(json.dumps(report, indent=2) + "\n")
elif "--review" in sys.argv:
    proof(root / slice_path, "review")
else:
    meta = read(root / f"{name}-Manifest.json")
    manifest = {a["filename"]: a for a in meta["artifacts"]}
    assert all(digest(root / path) == entry["sha256"] for path, entry in manifest.items())
    assert meta["game"] == expected == digest(root / (name + ".html"))
    with tempfile.TemporaryDirectory(dir=tmp) as folder:
        source = Path(folder) / "source"
        designs = Path(folder) / "designs"
        unpack(root / f"{name}-Designs.zip", designs)
        unpack(root / f"{name}-Source.zip", source)
        validate_source(source)
        proof(source / slice_path, "review")
        proof(designs, "gallery")
        for f in (source / "models/foundry").glob("*"):
            assert (designs / f.name).read_bytes() == f.read_bytes()
    (root / f"{name}-Verification.json").write_text(json.dumps(report, indent=2) + "\n")
    print("Verified release", meta["version"], flush=True)
