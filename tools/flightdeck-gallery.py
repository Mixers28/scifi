"""Capture comparable game views, export the example ships and check small displays."""

import json
import os
import struct
from hashlib import sha256
from pathlib import Path

from browser import chrome, serve, sync_playwright

out = Path(os.getenv("EVIDENCE", "scratch/ports/gallery"))
out.mkdir(parents=True, exist_ok=True)
build = Path(os.getenv("GAME_DIR", "dist"))
current = serve(build)
prior = os.getenv("PREVIOUS_GAME_DIR")
errors = []
outcomes = {
    "sha256": sha256((build / "index.html").read_bytes()).hexdigest(),
    "models": {},
    "layouts": [],
}


def visit(browser, url, name, old=False):
    page = browser.new_page(
        viewport={"width": 1440, "height": 900},
        accept_downloads=True,
        reduced_motion="reduce",
    )
    page.set_default_timeout(36000)
    page.on("pageerror", lambda e: errors.append(str(e)))
    base = ("prior-" if old else "") + name.lower()
    try:
        page.goto(url + "#workshop/" + name.lower())
        page.wait_for_selector("#snapScene[data-renderer=webgl]")
        assert page.input_value("#snapName") == name
        page.locator("#snapClean").click()
        page.wait_for_timeout(250)
        page.screenshot(path=out / (base + "-yard.png"))
        page.locator(".snapRender").screenshot(path=out / (base + ".png"))
        if old or name == "Breakwater":
            return
        plan = json.loads(
            (Path("examples/flightdeck") / (name + ".ovhull")).read_text()
        )
        grid, _, ports = plan["grid"].partition(".")
        with page.expect_download() as export:
            page.locator('[data-snap="export"]:visible').first.click()
        dest = out / (name + ".glb")
        export.value.save_as(dest)
        raw = dest.read_bytes()
        magic, v, n, j, kind = struct.unpack_from("<4sIII4s", raw)
        assert magic == b"glTF" and v == 2 and n == len(raw) and kind == b"JSON"
        model = json.loads(raw[20 : 20 + j])
        nodes = model["nodes"]
        vessel = next(
            node for node in nodes if node.get("extras", {}).get("vessel") == name
        )
        # Workshop exports also include the active research modifiers.
        kit = vessel["extras"]["kit"]
        assert all(kit[key] == value for key, value in plan.items())
        sections = [nodes[idx] for idx in vessel["children"]]
        fitted = [
            part["extras"]["launchPort"]
            for part in sections
            if "launchPort" in part["extras"]
        ]
        assert len(fitted) == len(ports) // 2
        assert len(sections) == len(grid) // 4 + 1
        outcomes["models"][name] = {
            "parts": len(sections),
            "ports": len(fitted),
            "bytes": len(raw),
        }
        print(name, outcomes["models"][name], flush=True)
        page.click("#snapDeck")
        page.wait_for_selector("#fdPlay")
        page.click("#fdPlay")
        assert page.get_attribute("#fdStage", "data-departed") == "1"
        page.screenshot(path=out / (base + "-launch.png"))
        if name == "Vigil":
            page.click('[data-face="2"]')
            page.screenshot(path=out / "top.png")
            for width, height in [
                (320, 568),
                (360, 640),
                (375, 812),
                (390, 844),
                (430, 932),
                (540, 900),
                (568, 320),
                (667, 375),
                (844, 390),
                (960, 540),
                (768, 1024),
                (1024, 768),
                (1366, 768),
                (1920, 1080),
            ]:
                page.set_viewport_size(dict(width=width, height=height))
                page.wait_for_timeout(110)
                issues = page.evaluate("""()=>{
                  const nodes=[...document.querySelectorAll('#snapDialog>section,#snapDialog button,#snapDialog select,#fdStage')].filter(n=>n.offsetWidth)
                  const bad=nodes.filter(el=>{
                    const box=el.getBoundingClientRect()
                    return box.left < -1 || box.right>innerWidth+1 ||
                      (el.tagName!=='SELECT'&&el.scrollWidth>el.clientWidth+2)||
                      (el.tagName==='BUTTON'&&el.scrollHeight>el.clientHeight+3)
                  })
                  return bad.map(el=>[el.id||el.dataset.snap||el.tagName,el.clientWidth,el.scrollWidth,el.scrollHeight])
                }""")
                if issues:
                    page.screenshot(path=out / f"size-{width}.png")
                    errors.append([width, height, issues])
                outcomes["layouts"].append([width, height])
        assert not errors, errors
    finally:
        page.close()


with sync_playwright() as p:
    b = chrome(p)
    try:
        if prior:
            outcomes["previous"] = sha256(
                (Path(prior) / "index.html").read_bytes()
            ).hexdigest()
            visit(b, serve(prior), "Breakwater", True)
        for name in ("Breakwater", "Wayfarer", "Shearwater", "Vigil"):
            visit(b, current, name)
        assert not errors, errors
        outcomes["browser"] = b.version
        (out / "result.json").write_text(json.dumps(outcomes, indent=2) + "\n")
        print("PASS", len(outcomes["layouts"]), "flight deck views")
    finally:
        b.close()
