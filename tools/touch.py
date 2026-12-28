"""Exercise touch input, viewport changes, and the self-contained game with no network."""

import json
from pathlib import Path
from browser import serve, chrome, sync_playwright

out = Path("game-dev/slices/sol/evidence/skirmish")
out.mkdir(parents=True, exist_ok=True)
errors = []
screens = []


def check(p):
    p.on("pageerror", lambda error: errors.append(str(error)))
    p.on("console", lambda msg: errors.append(msg.text) if msg.type == "error" else None)
    p.set_default_timeout(4400)


def snap(p, name):
    p.wait_for_timeout(340)
    p.screenshot(path=out / (name + ".png"))
    screens.append(name)


with sync_playwright() as pw:
    b = chrome(pw)
    page = b.new_page(
        viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True, device_scale_factor=2
    )
    check(page)
    page.goto(serve() + "#skirmish")
    page.evaluate("document.fonts.ready")
    c = page.context.new_cdp_session(page)

    def touch(kind, *xy):
        c.send(
            "Input.dispatchTouchEvent",
            {"type": kind, "touchPoints": [{"x": xy[0], "y": xy[1]}] if xy else []},
        )

    snap(page, "mobile")
    page.tap("#guide")
    page.tap("#gotIt")
    for i in [2, 1, 3]:
        page.tap('[data-index="' + str(i) + '"]')
        assert page.locator(".shipCard[aria-pressed=true]").get_attribute("data-index") == str(i)
    page.tap("#launch")
    page.wait_for_timeout(820)
    touch("touchStart", 345, 343)
    page.wait_for_timeout(480)
    touch("touchEnd")
    page.wait_for_timeout(450)
    score = int(page.inner_text("#points"))
    assert score > 0, score
    heat = int(page.inner_text("#temp").replace("%", ""))
    assert heat < 4, heat
    page.tap('[data-order="0"]')
    page.tap('[data-order="2"]')
    assert page.locator('[data-order="0"]').is_disabled()
    snap(page, "mobile-battle")
    page.tap("#pause")
    page.tap("#pausedSound")
    page.tap("#pausedSound")
    page.tap("#openGuide")
    page.tap("#gotIt")
    assert page.is_visible("#resume")
    page.tap("#resume")
    page.set_viewport_size({"width": 844, "height": 390})
    page.wait_for_timeout(580)
    page.tap("#pause")
    snap(page, "mobile-pause")
    page.tap("#back")
    assert page.inner_text("#details h1") == "NOMAD"
    snap(page, "landscape")
    # Full screen and help at a selection of short, narrow, tablet and desktop viewports.
    sizes = [
        (320, 568),
        (360, 720),
        (390, 844),
        (412, 915),
        (1024, 768),
        (768, 1024),
        (1024, 1024),
        (844, 390),
        (667, 375),
        (568, 320),
        (1280, 720),
        (1440, 900),
        (1536, 864),
        (1920, 1080),
        (2160, 900),
    ]
    layout = []
    for w, h in sizes:
        page.set_viewport_size({"width": w, "height": h})
        page.wait_for_timeout(85)
        for k in range(4):
            page.keyboard.press(str(k + 1))
            metrics = page.evaluate("""()=>{
     const off=[],clipped=[],zones=[]
     const measure=sel=>Array.from(document.querySelectorAll(sel)).map(el=>[el,el.getBoundingClientRect()])
     for(const [el,r] of measure('h1,.stat,#details p, #difficulty,#launch,.shipCard strong,.tool,.wordmark,#inspect,.type')){
      if(!r.height||!r.width)continue
      if(r.top<-.5||r.left<-.5||r.right>innerWidth+.5||r.bottom>innerHeight+.5)off.push(el.id||el.className||el.tagName)
      if(el.scrollWidth>el.clientWidth+1||el.scrollHeight>el.clientHeight+1)clipped.push(el.id||el.className||el.tagName)
     }
     for(const [el,r] of measure('.shipCard strong')){
       let p=el.parentElement.getBoundingClientRect()
       if(r.right>p.right+1||r.left<p.left-1)clipped.push(el.innerText)
     }
     return {off,clipped}
    }""")
            if any(metrics.values()):
                layout.append([w, h, k, metrics])
    page.close()
    # An isolated document cannot access persistent storage. Inject only the compiled HTML, offline.
    offline = b.new_context(
        offline=True, viewport={"width": 1366, "height": 768}, reduced_motion="reduce"
    )
    p = offline.new_page()
    check(p)
    req = []
    p.on("request", lambda r: req.append(r.url[:80]) if not r.url.startswith("data:") else None)
    p.set_content(Path("dist/index.html").read_text())
    p.locator("#solHead [data-cmd=skirmish]").click()
    p.wait_for_function(
        "Array.from(document.querySelectorAll('#hangar img')).every(img=>img.naturalWidth>0)"
    )
    p.click("#launch")
    p.keyboard.down("Space")
    p.wait_for_timeout(1600)
    p.keyboard.up("Space")
    assert int(p.inner_text("#points")) > 0
    p.click("#pause")
    p.click("#back")
    assert not req, req
    b.close()
    print("Offscreen or clipped elements:", layout)
    log = {
        "mobile": {
            "touch_fire_score": score,
            "heat_after_release": heat,
            "test_context": "Chromium, touch mobile emulation, DPR 2",
        },
        "sizes": sizes,
        "layout_flags": layout,
        "standalone_network_requests": req,
        "captures": screens,
        "errors": errors,
    }
    (out / "devices.json").write_text(json.dumps(log, indent=2))
    assert not layout, layout
    assert not errors, errors
    print("Touch and offline tests passed")
