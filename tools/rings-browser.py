"""Fly the Saturn expedition through visible controls in fresh browser contexts."""

import hashlib
import json
import os
import sys
from pathlib import Path
from browser import game_browser, serve, sync_playwright

out = Path(os.getenv("EVIDENCE", "scratch/evidence/rings"))
out.mkdir(parents=True, exist_ok=True)
folder = Path(os.getenv("GAME_DIR", "dist")).resolve()
url = serve(str(folder))


def play(pw, case):
    phone = "phone" in case
    offline = "offline" in case
    lite = "lite" in case
    b = game_browser(pw, lite)
    print(case, b.browser_type.name, b.version, flush=True)
    p = b.new_page(
        viewport=dict(width=390, height=844) if phone else dict(width=1440, height=900),
        has_touch=phone,
        is_mobile=phone and b.browser_type.name != "firefox",
    )
    p.set_default_timeout(30000)
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.on("request", lambda r: errors.append(r.url[:120])
         if r.url.startswith("http") and (offline or not r.url.startswith(url)) else None)
    if offline:
        p.route("http**", lambda r: r.abort())
    asset = folder / ("Into-the-Rings.html" if offline and (folder / "Into-the-Rings.html").exists() else "index.html")
    report = dict(case=case, engine=b.browser_type.name, browser=b.version, errors=errors, captures=[],
                  sha256=hashlib.sha256(asset.read_bytes()).hexdigest())

    def snap(name):
        p.screenshot(path=out / (case + "-" + name + ".png"), animations="disabled")
        report["captures"].append(name)
        print(case, name, flush=True)

    def click(key):
        el = p.locator('[data-rg="' + key + '"]:visible').first
        if phone:
            el.tap()
        else:
            el.click()

    def phase(value):
        p.locator('#ringFlight[data-phase="' + value + '"]').wait_for(timeout=65000)

    def storage():
        return p.evaluate("""() => {
          const read = s => Object.entries(s).filter(([k]) => k.startsWith("ov-"))
          return [read(localStorage), read(sessionStorage)]
        }""")

    def bounds():
        # Catch hidden and overhanging controls across phone rotations.
        clipped = p.evaluate("""() => [...document.querySelectorAll('#ringFlight button')]
          .filter(b => b.getClientRects().length)
          .filter(b => {
            const r = b.getBoundingClientRect()
            return r.left < -1 || r.top < -1 || r.bottom > innerHeight + 1 || r.right > innerWidth + 1
          }).map(b => b.outerHTML.slice(0, 85))""")
        assert not clipped, (p.viewport_size, clipped)

    def rotate():
        for w, h in [(320, 568), (568, 320), (844, 390), (390, 844)]:
            p.set_viewport_size(dict(width=w, height=h))
            p.wait_for_timeout(180)
            bounds()
            if w == 844:
                snap("landscape-" + p.get_attribute("#ringFlight", "data-phase"))

    def fly_through():
        # All finds are stored. Stay on manual thrust from the deck through
        # the powered spine and beyond the stern, then turn back with L.
        def bearing(distance):
            p.wait_for_function(r"""limit => {
              const m = document.querySelector('#rg-goal').textContent.match(/([\d.]+) (k?m)/)
              return m && Number(m[1]) * (m[2] === "km" ? 1000 : 1) >= limit
            }""", arg=distance)

        p.keyboard.down("w")
        p.keyboard.down("Shift")
        bearing(165)
        assert int(p.text_content("#rg-speed").split()[0]) > 95
        snap("boost")
        p.keyboard.up("Shift")
        p.locator("#rg-prompt", has_text="Inside the Caldera").wait_for()
        bearing(421)
        snap("powered")
        bearing(904)
        p.keyboard.up("w")
        p.keyboard.down("x")
        p.wait_for_function("document.querySelector('#rg-speed').textContent === '0 m/s'")
        p.keyboard.up("x")
        assert p.text_content("#rg-health") == "92 / 92"
        snap("beyond")
        report["manual_pass"] = True

    def recover(name, count):
        assert name in p.inner_text("#rg-goal"), p.inner_text("#rg-goal")
        click("interact")
        fight = case == "desktop" and name == "Ion cache"
        if fight:
            p.wait_for_function("""() => {
              const text = document.querySelector('#rg-goal').textContent
              return Number(text.split('·')[1].trim().split(' ')[0]) < 232
            }""")
            p.keyboard.down("Space")
        p.locator("#rg-nav", has_text="In range").wait_for()
        if fight:
            p.keyboard.up("Space")
            click("pause")
            report["sentries"] = p.text_content("#rg-guards")
            assert not report["sentries"].startswith("0"), report["sentries"]
            snap("sentries")
            click("resume")
        snap(name.split()[0].lower())
        click("interact")
        p.locator("#rg-holds", has_text=str(count) + " aboard").wait_for()

    try:
        if not offline:
            p.goto(url)
            p.locator("#flagImage").wait_for()
            p.locator('#solHead [data-cmd="menu"]').click()
            p.locator('[data-cmd="codes"]:visible').first.click()
            p.fill("#solCode", Path("examples/breach/Pioneer-IV.txt").read_text().strip())
            p.locator('[data-cmd="reviewCode"]').click()
            p.locator('[data-cmd="confirmRestore"]').click()
            p.locator('#saveWarning[aria-busy="true"]').wait_for(state="detached")
            before = storage()
            assert before[0]
            p.locator('#solHead [data-cmd="menu"]').click()
            snap("menu")
            p.locator('[data-cmd="rings"]:visible').first.click()
        else:
            p.goto(asset.as_uri() + ("#rings" if asset.name == "index.html" else ""))
            before = storage()
        phase("bay")
        p.evaluate("document.fonts.ready")
        p.wait_for_timeout(850)
        renderer = p.get_attribute("#ringFlight", "data-renderer")
        report["renderer"] = renderer
        if b.browser_type.name == "chromium":
            assert renderer == ("canvas" if lite else "webgl"), renderer
        bounds()
        snap("deck")
        click("help")
        p.locator("#rg-heading", has_text="Flight controls").wait_for()
        click("resume")
        click("fighterNext")
        click("carrierNext")
        if not offline:
            assert "Pioneer IV" in p.inner_text("#rg-carrier")
        p.wait_for_timeout(310)
        snap("ship")
        click("view-fighter")
        click("fighterPrev")
        if phone:
            rotate()
        click("launch")
        phase("launch")
        p.wait_for_timeout(520)
        snap("launch")
        phase("free")
        click("scan")
        snap("scan")
        bounds()
        if phone:
            rotate()
            click("interact")
            p.locator("#rg-nav", has_text="Guidance active").wait_for()
            p.mouse.move(138, 415)
            p.mouse.down()
            p.mouse.move(179, 385, steps=4)
            p.wait_for_timeout(155)
            p.mouse.up()
            p.locator("#rg-nav", has_text="Signal").wait_for()
            click("fire")
        else:
            p.keyboard.press("h")
            p.locator('#ringFlight[data-clean="true"]').wait_for()
            snap("flight-view")
            p.keyboard.press("h")
            p.keyboard.down("d")
            p.keyboard.down("w")
            p.wait_for_timeout(340)
            p.keyboard.up("d")
            p.keyboard.up("w")
            p.keyboard.press("Space")
        p.locator("#rg-ammo", has_text="7").wait_for()
        click("pause")
        p.locator("#rg-heading", has_text="Flight paused").wait_for()
        speed = p.inner_text("#rg-speed")
        p.wait_for_timeout(310)
        assert speed == p.inner_text("#rg-speed")
        click("resume")
        if case.startswith("loss"):
            click("cycle")
            click("cycle")
            click("interact")
            p.locator('#ringFlight[data-phase="lost"]').wait_for(timeout=85000)
            snap("lost")
            click("recover")
            phase("bay")
            assert "safe" in p.inner_text("#rg-title").lower()
            click("launch")
            phase("free")
            click("recall")
        else:
            recover("Distress", 1)
            recover("Flight recorder", 2)
            recover("Ion cache", 3)
            click("interact")
        phase("dock")
        p.wait_for_timeout(1250)
        snap("return")
        phase("bay")
        bounds()
        snap("unload")
        if not case.startswith("loss"):
            assert "3 of 3" in p.inner_text("#rg-brief")
            click("launch")
            phase("free")
            assert "3 delivered" in p.inner_text("#rg-holds").lower()
            assert p.inner_text("#rg-ammo").endswith("8")
            if case == "desktop":
                fly_through()
            p.keyboard.press("l")
            phase("bay")
            click("reset")
            click("clear")
            assert "rings" in p.inner_text("#rg-title").lower()
            click("exit")
        else:
            click("exit")
            click("leave")
        p.locator("#strategy:visible").wait_for()
        assert storage() == before
        assert not p.locator("#ringFlight canvas").count()
        p.keyboard.press("r")
        phase("bay")
        assert "rings" in p.inner_text("#rg-title").lower()
        p.keyboard.press("Escape")
        p.locator("#strategy:visible").wait_for()
        assert storage() == before
        assert not errors, errors
        report["passed"] = True
        print("PASS", case, renderer, "saves unchanged", flush=True)
    except Exception:
        print("FAIL", case, errors, p.inner_text("body")[-800:], flush=True)
        snap("failed")
        raise
    finally:
        (out / (case + ".json")).write_text(json.dumps(report, indent=2))
        b.close()


if __name__ == "__main__":
    with sync_playwright() as pw:
        for case in sys.argv[1:] or ["desktop", "phone", "loss-lite", "offline"]:
            play(pw, case)
