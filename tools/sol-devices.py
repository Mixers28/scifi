"""Input, sizing, recovery, offline and renderer checks on the shipping HTML."""

from browser import chrome, serve, sync_playwright
from pathlib import Path
import json, os, statistics, hashlib, sys, base64, subprocess

root = Path(os.environ.get("GAME_DIR", "dist"))
evidence = Path(os.environ.get("EVIDENCE", "game-dev/slices/breach/evidence"))
evidence.mkdir(parents=True, exist_ok=True)
errors = []
external = []
captures = []
checks = []
performance = {}
sizes = [
    (320, 568),
    (360, 640),
    (375, 667),
    (390, 844),
    (412, 915),
    (580, 740),
    (670, 790),
    (712, 966),
    (768, 1024),
    (820, 1180),
    (1024, 768),
    (568, 320),
    (667, 375),
    (844, 390),
    (915, 412),
    (1280, 720),
    (1366, 768),
    (1536, 864),
    (1920, 1080),
    (2160, 900),
]
url = serve(str(root))


def monitor(page):
    page.set_default_timeout(11000)
    page.on("pageerror", lambda e: errors.append(e.stack))
    page.on("console", lambda msg: errors.append(msg.text[:600]) if msg.type == "error" else None)
    page.on(
        "request",
        lambda r: external.append(r.url[:100])
        if r.url.startswith("http") and not r.url.startswith(url)
        else None,
    )


def cmd(key, touch=False):
    selector = (
        ("#solPanel " if page.locator("#solDialog[open]").count() else "#sol ")
        + '[data-cmd="'
        + key
        + '"]:visible'
    )
    action = page.locator(selector).first
    if touch:
        action.tap()
    else:
        action.click()


def snap(tag, delay=320):
    page.wait_for_timeout(delay)
    page.screenshot(path=evidence / (tag + ".png"))
    captures.append(tag)


def press(key):
    page.keyboard.press(key)


def size(w, h):
    page.set_viewport_size(dict(width=w, height=h))
    page.wait_for_timeout(167)


def state():
    return page.evaluate("JSON.parse(localStorage.getItem('ov-sol-v1'))")


def check_layout(scene, w, h):
    flags = page.evaluate("""() => {
       const bad=[],seen=[]
       for (const n of document.querySelectorAll('#solHead button,#resources button,#mapKeys button,#campaignAlerts button,#neighborhood button,#briefing h1,#briefing p,#briefing button,#sortie button,#signal,#flightHeader .vessel,.thermal,#ordersPaused')){
          const r=n.getBoundingClientRect()
          if(!r.width||!r.height||getComputedStyle(n).visibility==='hidden')continue
          const text=(n.id||n.getAttribute('data-cmd')||n.className||n.tagName)
          if(r.left<-.75||r.top<-.75||r.right>innerWidth+.75||r.bottom>innerHeight+.75)bad.push([text,'offscreen',Math.round(r.left),Math.round(r.top)])
          if(n.scrollWidth>n.clientWidth+3 || n.scrollHeight>n.clientHeight+3)bad.push([text,'overflow',n.scrollWidth-n.clientWidth,n.scrollHeight-n.clientHeight])
          if(n.tagName!=='BUTTON')continue
          for(const [x,a] of seen)if(Math.min(r.right,a.right)-Math.max(r.left,a.left)>3&&Math.min(r.bottom,a.bottom)-Math.max(r.top,a.top)>3)bad.push([text,'overlap',x])
          seen.push([text,r])
       }
       return bad
    }""")
    if flags:
        print("Layout", scene, w, h, flags[:5], flush=True)
    checks.append(dict(scene=scene, width=w, height=h, issues=flags))


def benchmark(tag):
    page.wait_for_timeout(800)
    data = page.evaluate("""()=>new Promise(resolve=>{
      let list=[],prev=0;
      const frame=t=>{
        if(prev)list.push(t-prev)
        prev=t
        if(list.length<144)requestAnimationFrame(frame)
        else resolve(list)
      }
      requestAnimationFrame(frame)
    })""")
    assert page.locator("#sortie:visible #timer").count()
    performance[tag] = stats = {
        "n": len(data),
        "median_ms": round(statistics.median(data), 3),
        "p95_ms": round(sorted(data)[int(len(data) * 0.95) - 1], 2),
        "mean_ms": round(statistics.mean(data), 3),
    }
    print("Frames", tag, stats, flush=True)


def loadcode(text):
    cmd("menu")
    cmd("codes")
    page.fill("#solCode", text)
    cmd("reviewCode")
    cmd("confirmRestore")


def checkpoint(file):
    s = json.loads(Path(file).read_text())
    s["log"] = s["log"][:15]
    return "OV1." + base64.b64encode(json.dumps(s, ensure_ascii=False).encode()).decode()


def openpage(pw, touch=False, low=False):
    global browser, page
    browser = chrome(pw, ["--disable-webgl"] if low else [])
    args = (
        dict(viewport=dict(width=390, height=844), has_touch=True, is_mobile=True, device_scale_factor=2)
        if touch
        else dict(viewport=dict(width=1280, height=720))
    )
    page = browser.new_page(**args)
    monitor(page)
    page.goto(url)
    page.evaluate("document.fonts.ready")
    page.wait_for_timeout(360)


def closepage():
    browser.close()


def layouts(pw):
    openpage(pw, low=True)
    for w, h in sizes:
        size(w, h)
        check_layout("chart", w, h)
        if (w, h) in [(320, 568), (390, 844), (844, 390), (1024, 768)]:
            snap("layout-%sx%s" % (w, h), 95)
    cmd("orbits")
    for w, h in sizes:
        size(w, h)
        check_layout("3D chart", w, h)
        if w == 320:
            snap("no-webgl-orrery")
    cmd("orbits")
    size(1280, 720)
    cmd("inspect")
    cmd("model:top")
    page.wait_for_selector("#viewPort canvas:visible")
    assert "lite" in page.inner_text("#modelHint").lower()
    snap("no-webgl-model")
    cmd("close")
    cmd("fight")
    cmd("plan")
    assert "lite" in page.inner_text("#cameraSwitch").lower()
    for w, h in sizes:
        size(w, h)
        check_layout("orders", w, h)
    size(1280, 720)
    snap("no-webgl")
    cmd("interrupt")
    cmd("leave")
    cmd("bridge")
    group = Path("scratch/device-fixtures")
    subprocess.run(
        ["node", "tools/sol-tour.js", "--energy"],
        stdout=subprocess.DEVNULL,
        check=True,
        env={**os.environ, "CHECKPOINTS": str(group)},
    )
    loadcode(checkpoint(group / "neptune.json"))
    page.wait_for_selector("#solToast", state="hidden")
    for w, h in sizes:
        size(w, h)
        check_layout("outer system", w, h)
        if w in [320, 568]:
            snap("outer-" + str(w))
    size(1280, 720)
    cmd("fight")
    cmd("plan")
    for w, h in sizes:
        size(w, h)
        check_layout("fleet-battle", w, h)
        if w in [390, 568, 1280]:
            snap("fleet-battle-" + str(w), 100)
    closepage()


def mobile(pw):
    openpage(pw, touch=True)
    tap = lambda x: cmd(x, True)
    tap("orbits")
    page.wait_for_selector("#orbit-globes:visible")
    tap("atlas")
    tap("select:luna")
    tap("zoomIn")
    tap("zoomIn")
    snap("phone-orbits")
    tap("locate")
    tap("orbits")
    tap("inspect")
    snap("phone-ship", 1300)
    tap("inspect:1")
    tap("model:top")
    snap("phone-model-top", 800)
    tap("close")
    tap("fight")
    page.wait_for_timeout(680)
    tap("plan")
    tap("weapon:0")
    tap("weapon:1")
    tap("raise")
    tap("camera")
    snap("phone-orders")
    tap("camera")
    tap("camera")
    tap("plan")
    page.touchscreen.tap(118, 467)
    page.wait_for_function("parseFloat(document.getElementById('heightRead').textContent)>30")
    tap("boost")
    tap("brake")
    tap("system")
    tap("cycle")
    snap("phone-flight")
    size(844, 390)
    tap("plan")
    snap("phone-landscape")
    tap("interrupt")
    tap("help:combat")
    snap("phone-manual")
    tap("close")
    tap("leave")
    tap("bridge")
    size(390, 844)
    tap("atlas")
    snap("phone-atlas")
    tap("close")
    tap("menu")
    tap("free")
    page.wait_for_timeout(200)
    page.touchscreen.tap(178, 315)
    page.wait_for_function(
        "['Autopilot','Flip & burn'].includes(document.getElementById('flightMotion').textContent)"
    )
    snap("phone-pilot")
    tap("leave")
    assert state()["battles"] == 0
    closepage()


def fixture(name):
    group = Path("scratch/device-fixtures")
    if not (group / (name + ".json")).is_file():
        subprocess.run(
            ["node", "tools/sol-tour.js", "--energy"],
            stdout=subprocess.DEVNULL,
            check=True,
            env={**os.environ, "CHECKPOINTS": str(group)},
        )
    return group / (name + ".json")


def navigation(pw):
    openpage(pw)
    before = state()
    press("o")
    page.wait_for_selector("#orbit-globes:visible")
    page.wait_for_selector("#solToast", state="hidden")
    assert not page.locator("#chart").is_visible()
    snap("orrery")
    assert page.locator("#orbitToggle").get_attribute("aria-pressed") == "true"
    # On a 1280×720 day-zero chart Jupiter dominates the left foreground.
    # The label moves slightly as the selection ring appears. Tap it twice.
    page.mouse.dblclick(291, 375, delay=60)
    page.wait_for_function(
        "document.querySelector('#briefing h1').textContent.toLowerCase().includes('jupiter')"
    )
    # The amber targeting ring should now be drawn in the center of the canvas.
    focused = """()=>{
      const c=document.getElementById('orbit-labels')
      const pixels=c.getContext('2d').getImageData(412,90,456,420).data
      let warm=0
      for(let j=0;j<pixels.length;j+=4){
        if(pixels[j]>245 && pixels[j+1]>138 && pixels[j+1]<175 && pixels[j+2]<95 && pixels[j+3]>205) warm++
      }
      return warm>120
    }"""
    page.wait_for_function(focused)
    snap("jupiter-orbits", 840)
    # Tap the body itself to zoom out and in again.
    page.mouse.click(640, 293)
    page.wait_for_function("() => !(" + focused + ")()")
    page.mouse.click(291, 326)
    page.wait_for_function(focused)
    press("Home")
    page.wait_for_function(
        "document.querySelector('#briefing h1').textContent.toLowerCase().includes('earth')"
    )
    page.mouse.move(500, 270)
    page.mouse.down()
    page.mouse.move(610, 279, steps=9)
    page.mouse.up()
    cmd("zoomIn")
    cmd("zoomIn")
    snap("earth-orbits")
    cmd("atlas")
    cmd("select:saturn")
    cmd("zoomIn")
    snap("saturn-orbits")
    assert state() == before
    press("Home")
    loadcode(checkpoint(fixture("luna")))
    cmd("menu")
    cmd("free")
    page.wait_for_selector("#depthView:visible")
    snap("lunar-horizon", 940)
    cmd("leave")
    assert page.locator("#orrery").is_visible()
    cmd("atlas")
    cmd("select:bennu")
    cmd("zoomIn")
    cmd("zoomIn")
    cmd("fly")
    snap("orbit-transfer", 870)
    page.wait_for_selector("#flightInfo", state="hidden")
    assert state()["here"] == "bennu"
    press("o")
    page.wait_for_selector("#chart:visible")
    assert page.locator("#orbitToggle").get_attribute("aria-pressed") == "false"
    cmd("atlas")
    cmd("select:l1")
    cmd("fly")
    cmd("skip")
    assert state()["here"] == "l1"
    press("o")
    assert page.locator("#orrery").is_visible()
    cmd("menu")
    cmd("free")
    snap("relay-array", 1050)
    cmd("leave")
    closepage()


def assembly(pw):
    openpage(pw)
    cmd("inspect")
    manifest = json.loads(Path("models/fleet.json").read_text())
    for i, ship in enumerate(manifest):
        if i > 0:
            cmd("inspect:" + str(i))
        cmd("model:split")
        page.wait_for_selector("#assemblyPanel:visible")
        assert int(page.inner_text("#partCount").split("/")[-1]) == len(ship["modules"])
        title = page.inner_text("#partLabel")
        snap("module-" + str(i), 1150)
        r = page.locator("#viewPort").bounding_box()
        if i == 0:
            # Sweep the exploded view until a different physical subassembly is selected.
            for rx, ry in [
                (0.5, 0.53),
                (0.47, 0.67),
                (0.24, 0.54),
                (0.29, 0.50),
                (0.69, 0.33),
                (0.62, 0.57),
                (0.49, 0.37),
                (0.38, 0.57),
            ]:
                page.mouse.click(r["x"] + r["width"] * rx, r["y"] + r["height"] * ry)
                if page.inner_text("#partLabel") != title:
                    break
            print("Raycast", title, "to", page.inner_text("#partLabel"), flush=True)
            assert title != page.inner_text("#partLabel")
        if i == 1:
            assert "HABITAT RING" in title.upper()
            cmd("model:focus")
            snap("ring-alone", 746)
            cmd("model:next")
            assert page.inner_text("#partLabel") != title
            cmd("model:prev")
            cmd("model:focus")
            assert page.inner_text("#partLabel") == title
            size(390, 844)
            snap("phone-modules", 838)
            size(1280, 720)
        cmd("model:split")
        page.wait_for_selector("#hullSpecs:visible")
    cmd("close")
    closepage()


def desktop(pw):
    openpage(pw)
    mute = page.locator("#solHead [data-cmd=audio]")
    before = mute.get_attribute("title")
    press("m")
    assert mute.get_attribute("title") != before
    press("m")
    assert mute.get_attribute("title") == before
    press("v")
    page.wait_for_selector("#viewPort canvas:visible")
    for i in range(4):
        if i:
            cmd("inspect:" + str(i))
        page.wait_for_selector("#viewPort canvas:visible")
        snap("carrier-" + str(i), 520)
    page.mouse.move(632, 300)
    page.mouse.down()
    page.mouse.move(463, 235, steps=6)
    page.mouse.up()
    cmd("model:in")
    cmd("model:top")
    snap("carrier-nomad-top", 480)
    press("Escape")
    cmd("menu")
    cmd("free")
    page.wait_for_selector("#depthView:visible")
    press("e")
    page.wait_for_function("parseFloat(document.getElementById('heightRead').textContent)>39")
    press("q")
    press("q")
    page.wait_for_function("parseFloat(document.getElementById('heightRead').textContent)<-25")
    press("z")
    page.keyboard.down("Shift")
    page.keyboard.down("d")
    page.wait_for_timeout(650)
    page.keyboard.up("d")
    page.keyboard.up("Shift")
    snap("free-flight", 80)
    press("x")
    page.wait_for_timeout(450)
    press("Space")
    page.wait_for_selector("#ordersPaused:visible")
    page.mouse.move(624, 320)
    page.mouse.down()
    page.mouse.move(870, 443, steps=8)
    page.mouse.up()
    page.mouse.wheel(0, -510)
    snap("orbit-zoom")
    press("Home")
    press("v")
    assert "follow" in page.inner_text("#cameraSwitch").lower()
    press("v")
    assert "tactical" in page.inner_text("#cameraSwitch").lower()
    press("v")
    press("h")
    snap("cinematic", 1820)
    assert not page.locator("#flightHeader").is_visible()
    page.mouse.click(658, 444)
    assert page.locator("#flightHeader").is_visible()
    cmd("leave")
    assert state()["battles"] == 0
    cmd("fight")
    press("Space")
    press("t")
    press("c")
    page.wait_for_function(
        "document.getElementById('subTarget').textContent.toLowerCase().includes('weapons')"
    )
    press("1")
    press("2")
    press("f")
    page.wait_for_function("document.querySelectorAll('.weapon.queued').length===3")
    press("Escape")
    cmd("planAgain")
    press("Space")
    page.wait_for_function("document.querySelectorAll('.weapon.queued').length===0")
    press("Escape")
    cmd("leave")
    cmd("bridge")
    assert state()["day"] == 0
    cmd("menu")
    cmd("codes")
    page.fill("#solCode", "OV1.zz")
    cmd("reviewCode")
    assert "check" in page.inner_text("#solCodeError").lower()
    cmd("close")
    if (evidence / "page-luna.ov").is_file():
        loadcode((evidence / "page-luna.ov").read_text())
        assert state()["here"] == "luna" and "ion" in state()["tech"]
        snap("transferred")
    loadcode(checkpoint(fixture("neptune")))
    saved = state()
    assert saved["here"] == "neptune" and "beam" in saved["tech"]
    cmd("menu")
    with page.expect_download() as downloading:
        cmd("export")
    raw = Path(downloading.value.path()).read_text()
    assert json.loads(raw) == saved
    cmd("restart")
    cmd("confirmRestart")
    assert state()["day"] == 0 and state()["here"] == "earth"
    cmd("menu")
    page.set_input_files(
        "#importSave", dict(name="reject.json", mimeType="application/json", buffer=b'{"version":1}')
    )
    page.wait_for_selector('#modalHeading:has-text("Import failed")')
    assert state()["day"] == 0
    cmd("menu")
    with page.expect_file_chooser() as picker:
        cmd("import")
    picker.value.set_files(dict(name="restore.json", mimeType="application/json", buffer=raw.encode()))
    cmd("confirmRestore")
    assert state() == saved
    cmd("fight")
    press("g")
    press("6")
    press("r")
    press("e")
    page.wait_for_timeout(340)
    snap("energy-lance", 80)
    cmd("interrupt")
    cmd("leave")
    cmd("bridge")
    assert state() == saved
    cmd("menu")
    cmd("skirmish")
    page.wait_for_selector("#launch:visible")
    page.locator('[aria-label="Back to solar campaign"]').click()
    assert state() == saved
    closepage()


def measure(pw):
    openpage(pw)
    cmd("fight")
    page.wait_for_selector("#depthView:visible")
    benchmark("orbit")
    press("v")
    benchmark("follow")
    press("v")
    benchmark("tactical")
    cmd("rate")
    page.wait_for_selector("#solDialog[open]", timeout=42000)
    assert "lost" in page.inner_text("#modalHeading").lower()
    snap("defeat")
    assert state()["battles"] == 0
    cmd("retry")
    page.wait_for_selector("#timer:visible")
    assert "00:00" in page.inner_text("#timer")
    cmd("interrupt")
    cmd("leave")
    cmd("bridge")
    assert state()["battles"] == 0
    closepage()


def offline(pw):
    global browser, page
    browser = chrome(pw)
    page = browser.new_context(offline=True, viewport=dict(width=1280, height=800)).new_page()
    monitor(page)
    page.set_content((root / "index.html").read_text())
    page.evaluate("document.fonts.ready")
    cmd("fight")
    page.wait_for_selector("#depthView:visible")
    press("1")
    press("2")
    press("5")
    snap("offline", 940)
    assert not external, external
    cmd("interrupt")
    cmd("leave")
    cmd("bridge")
    assert page.locator("#saveWarning").is_visible()
    cmd("menu")
    cmd("codes")
    assert page.locator("#solCode").input_value().startswith("OV1.")
    closepage()


def main():
    suites = {i.__name__: i for i in (layouts, mobile, navigation, assembly, desktop, offline, measure)}
    enabled = sys.argv[1:] or list(suites)
    with sync_playwright() as pw:
        try:
            for case in enabled:
                print("Checking", case, flush=True)
                suites[case](pw)
                assert not errors, errors[:3]
        except Exception:
            if "page" in globals() and not page.is_closed():
                snap("devices-failed")
            print("Errors", errors[:2], flush=True)
            raise
        report = {
            "build": hashlib.sha256((root / "index.html").read_bytes()).hexdigest(),
            "browser": browser.version,
            "tests": enabled,
            "viewports": checks,
            "frames": performance,
            "results": captures,
            "page_code_imported": "transferred" in captures,
            "errors": errors,
            "outbound": external,
        }
        filename = "performance.json" if enabled == ["measure"] else "devices.json"
        (evidence / filename).write_text(json.dumps(report, indent=2))
    assert not external and not errors, (external, errors)
    print("Layout cases", len(checks), "flagged", sum(bool(a["issues"]) for a in checks))
    assert not any(a["issues"] for a in checks)


if __name__ == "__main__":
    main()
