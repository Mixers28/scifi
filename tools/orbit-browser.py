"""Check the compiled orbit deck through its public DOM, clock and controls."""

import hashlib
import json
import os
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

from browser import game_browser, serve, sync_playwright

out = Path(os.getenv("EVIDENCE", "scratch/orbit/browser"))
out.mkdir(parents=True, exist_ok=True)
folder = Path(os.getenv("GAME_DIR", "dist"))
url = os.getenv("GAME_URL") or serve(str(folder))
SAVE = "ov-sol-v1"
sizes = [
    (1440, 900),
    (1280, 720),
    (1024, 768),
    (820, 1180),
    (768, 1024),
    (701, 490),
    (844, 390),
    (667, 375),
    (568, 320),
    (430, 932),
    (390, 844),
    (375, 667),
    (360, 740),
    (320, 568),
]


def check(pw, case):
    phone = "phone" in case
    live = "live" in case
    career = "campaign" in case
    exercise = "manual" in case
    width, height = (390, 844) if phone else (1440, 900)
    browser = game_browser(pw, "lite" in case)
    engine = browser.browser_type.name
    p = browser.new_page(
        viewport={"width": width, "height": height},
        has_touch=phone,
        is_mobile=phone and engine != "firefox",
        reduced_motion="reduce" if phone else "no-preference",
    )
    p.set_default_timeout(14000)
    report = dict(
        case=case,
        engine=engine,
        version=browser.version,
        viewport=[width, height],
        captures=[],
        checks=[],
        errors=[],
    )
    if not os.getenv("GAME_URL"):
        report["game"] = hashlib.sha256((folder / "index.html").read_bytes()).hexdigest()
    p.on("pageerror", lambda e: report["errors"].append(str(e)[:350]))
    if career:
        seed = Path("examples/recovery/fixed.json").read_text()
        p.add_init_script(
            'if(!localStorage.getItem("ov-sol-v1"))localStorage.setItem("ov-sol-v1",'
            + json.dumps(seed)
            + ")"
        )
    origin = (folder / "index.html").resolve().as_uri() if "offline" in case else url
    epoch = datetime(2032, 4, 12, tzinfo=timezone.utc)
    p.clock.install(time=epoch)
    p.clock.pause_at(epoch + timedelta(seconds=2))

    def tick(count=1, ms=100):
        for _ in range(count):
            p.clock.fast_forward(ms)
        assert not report["errors"], report["errors"]

    def item(selector):
        return p.locator(selector).first

    def text(selector):
        return item(selector).text_content().strip()

    def coords(selector):
        el = item(selector)
        el.scroll_into_view_if_needed()
        assert el.is_visible() and el.is_enabled(), selector
        box = el.bounding_box()
        x = box["x"] + box["width"] / 2
        y = box["y"] + box["height"] / 2
        assert el.evaluate("(el,[x,y])=>el.contains(document.elementFromPoint(x,y))", [x, y]), (
            selector,
            x,
            y,
        )
        return x, y

    def hit(selector):
        x, y = coords(selector)
        if phone:
            p.touchscreen.tap(x, y)
        else:
            p.mouse.click(x, y)
        tick()

    def press(k):
        p.keyboard.press(k)
        tick()

    def tap(command):
        hit('[data-orbit="' + command + '"]:visible')

    def map_tap(command):
        hit('[data-cmd="' + command + '"]:visible')

    def select(key, value):
        el = item('[data-course="' + key + '"]')
        el.scroll_into_view_if_needed()
        el.select_option(str(value))
        tick(2)

    def phase(want):
        assert item("#orbital").get_attribute("data-phase") == want, (
            want,
            text(".ov-phase"),
            text(".ov-time"),
        )

    def shot(name):
        dest = case + "-" + name + ".png"
        p.screenshot(path=out / dest)
        report["captures"].append(dest)

    def passed(msg):
        report["checks"].append(msg)
        print(case, msg, flush=True)

    def save():
        return p.evaluate('localStorage.getItem("ov-sol-v1")')

    def pinch():
        # Drive two real touch contacts through the browser. The first
        # distance doubles while the midpoint stays fixed.
        canvas = item(".ov-space canvas")
        box = canvas.bounding_box()
        x = box["x"] + box["width"] / 2
        y = box["y"] + box["height"] / 2
        session = p.context.new_cdp_session(p)
        for action, r in [("touchStart", 36), ("touchMove", 54), ("touchMove", 72), ("touchEnd", 0)]:
            contacts = [{"x": x + side * r, "y": y, "id": i} for i, side in enumerate((-1, 1))] if r else []
            session.send("Input.dispatchTouchEvent", {"type": action, "touchPoints": contacts})
            tick(2)
        session.detach()
        assert "×2.0" in canvas.get_attribute("aria-label"), canvas.get_attribute("aria-label")
        tap("course")
        assert "×1.0" in canvas.get_attribute("aria-label")
        passed("two-finger pinch doubles the scale and Course restores the chart")

    def layouts():
        for w, h in sizes:
            p.set_viewport_size({"width": w, "height": h})
            tick(2)
            problem = p.evaluate("""()=>{
              const nodes=['.ov-top','.ov-view','.ov-scroll','.ov-actions','.ov-track','.ov-panel','#orbital']
              const out=[]
              for(const sel of nodes){
                const el=document.querySelector(sel)
                if(el.scrollWidth>el.clientWidth+2)out.push([sel,el.scrollWidth,el.clientWidth])
              }
              const dock=document.querySelector('.ov-actions').getBoundingClientRect()
              if(dock.bottom>innerHeight+1)out.push('footer off screen')
              const commands=[...document.querySelectorAll('.ov-stages button')].map(el=>el.getBoundingClientRect())
              for(let i=1;i<commands.length;i++)if(commands[i].left+1<commands[i-1].right)out.push('timeline overlap')
              if(!document.querySelector('.ov-space canvas').width)out.push('empty plot')
              return out
            }""")
            assert not problem, (w, h, problem)
            coords(".ov-actions button")
            if w in [320, 667, 1280] and not exercise:
                shot("layout-" + str(w))
        p.set_viewport_size({"width": width, "height": height})
        tick(2)
        passed(str(len(sizes)) + " viewport layouts with reachable primary control")

    try:
        p.goto(origin + ("" if career else "#orbit"), timeout=75000)
        p.evaluate("document.fonts.ready")
        tick(4)
        before = save()
        if career:
            src = json.loads(before)
            map_tap("select:l1")
            map_tap("travelMode")
            map_tap("intercept")
            phase("plot")
            assert text(".ov-phase").endswith("Calypso"), text(".ov-phase")
            assert item("[data-course=from]").count() == 0
            assert item("[data-course=to] option[value=saturn]").count() == 0
            shot("plan")
            tap("launch")
            tap("exit")
            assert save() == before
            passed("aborted leg leaves the original checkpoint intact")
            press("g")
            phase("plot")
            select("wait", 3)
            if item("[data-course=fast] option[value=true]").count():
                select("fast", "true")
            assert text("[data-course=via] option:checked") == "Luna"
            tap("launch")
            for _ in range(4):
                tap("next")
            phase("cue")
            shot("turn")
            tap("cut")
            tap("next")
            tap("next")
            phase("missed")
            assert save() == before
            passed("missed course preserves the active fleet and clock")
            tap("reset")
            tap("launch")
            tap("arm")
            for _ in range(6):
                tap("next")
            phase("arrived")
            shot("match")
            assert save() == before
            tap("dock")
            after = json.loads(save())
            assert after["here"] == "l1" and after["day"] > src["day"] + 3
            assert after["log"][0]["text"].count("via Luna") == 1
            for k in ["hull", "owned", "yard", "pilots", "damage", "tech", "airDamage"]:
                assert src.get(k) == after.get(k), k
            p.reload()
            tick(3)
            assert json.loads(save()) == after
            shot("map")
            passed(
                "G reopens the plan. Dock advances time once. The fitted ship and checkpoint survive reload"
            )
            map_tap("menu")
            map_tap("orbit")
            phase("plot")
            tap("launch")
            tap("exit")
            assert json.loads(save()) == after
            passed("menu flight school leaves the career checkpoint in place")
        elif "obstructed" in case:
            select("from", "pluto")
            select("to", "mars")
            select("via", "mercury")
            select("wait", "30")
            assert item(".ov-unavailable").is_visible() and item("[data-orbit=launch]").is_disabled()
            shot("deferred")
            passed("a blocked Mercury assist warns the pilot and disables launch")
            select("wait", "scan")
            tick(15)
            assert item("[data-orbit=date-30]").is_disabled()
            assert item("[data-orbit=date-0]").is_enabled()
            shot("comparison")
            passed("comparison retains the blocked date alongside feasible options")
            tap("date-0")
            assert item("[data-orbit=launch]").is_enabled() and item(".ov-unavailable").is_hidden()
            passed("choosing a feasible date restores the route and launch control")
            tap("launch")
            tap("arm")
            for _ in range(6):
                tap("next")
            phase("arrived")
            shot("arrival")
            assert save() == before
            passed("the revised encounter completes without a practice save")
        elif exercise:
            tap("launch")
            for _ in range(4):
                tap("next")
            phase("cue")
            expected = text("[data-reading=forecast]")
            tap("cut")
            tap("next")
            tap("next")
            phase("missed")
            assert text(".ov-report h2") == expected, (expected, text(".ov-report h2"))
            shot("miss")
            passed("a late coast misses by the displayed ballistic forecast")
            tap("reset")
            tap("launch")
            for _ in range(4):
                tap("next")
            if phone:
                tap("cut")
                tap("pause")
                x, y = coords("[data-stick=port]")
                p.mouse.move(x, y)
                p.mouse.down()
                tick(3)
                p.mouse.up()
                tap("replot")
            else:
                press("n")
                tick(4)
                press("r")
            phase("paused")
            assert "corrected" in text(".ov-note"), text(".ov-note")
            shot("replot")
            tap("next")
            phase("cue")
            tap("arm")
            tap("next")
            tap("next")
            phase("arrived")
            assert "Corrections1" in text(".ov-report")
            passed("manual coast and replot from the measured state return to a matched intercept")
            tap("reset")
            select("via", "null")
            tap("launch")
            tick(4)
            press("Space")
            phase("paused")
            stamp = text(".ov-time")
            tick(7)
            assert text(".ov-time") == stamp
            if phone:
                tap("cut")
                coords("[data-stick=forward]")
                hit("[data-stick=starboard]")
                tick()
            else:
                p.keyboard.down("w")
                tick(4)
                assert text("[data-reading=power]") != "Off"
                p.keyboard.up("w")
                tick(2)
                assert text("[data-reading=power]") == "Off"
            phase("flying")
            p.evaluate('window.dispatchEvent(new Event("blur"))')
            tick()
            phase("paused")
            passed("pause, resume, manual control and loss of focus")
            tap("reset")
            select("to", "mars")
            select("via", "venus")
            shot("solar")
            select("wait", "scan")
            for _ in range(15):
                if item(".ov-dates").locator("button").count() == 15:
                    break
                tick()
            assert item(".ov-dates").locator("button").count() == 15
            row = item(".ov-dates .ov-armed")
            pick = row.get_attribute("data-orbit").split("-")[1]
            shot("scan")
            tap("date-" + pick)
            assert item("[data-course=wait]").input_value() == pick
            tap("launch")
            tap("arm")
            for _ in range(6):
                tap("next")
            phase("arrived")
            passed("15 launch dates compared and the selected solar assist completed")
            assert save() == before
        else:
            phase("plot")
            assert text(".ov-title") == "EarthL1 Array", text(".ov-title")
            assert "+0.53" in text(".ov-gain"), text(".ov-gain")
            shot("plan")
            if "layout" in case:
                layouts()
            tap("help")
            tap("hideHelp")
            tap("plus")
            assert "×1.4" in item(".ov-space canvas").get_attribute("aria-label")
            tap("minus")
            tap("course")
            if phone and engine == "chromium":
                pinch()
            if not live:
                select("side", -1)
                assert "−0.66" in text(".ov-gain") or "-0.66" in text(".ov-gain")
                tap("flyby")
                shot("leading")
                select("altitude", 0.17)
                assert "0.71" in text(".ov-gain")
                select("altitude", 0.35)
                select("side", 1)
                passed("side and altitude change the calculated gain")
                hit(".ov-stages button:nth-child(2)")
                assert item("[data-orbit=flyby]").get_attribute("aria-pressed") == "true"
                shot("preview")
            tap("launch")
            if not phone and not live:
                press("Space")
                phase("paused")
            else:
                tap("pause")
            tap("next")
            phase("paused")
            assert text("[data-reading=power]") == "Off" or "flyby" in text(".ov-clock")
            tap("next")
            assert "608 km" in text(".ov-clock")
            assert text("[data-reading=power]") == "Off"
            shot("luna")
            tap("next")
            tap("next")
            phase("cue")
            assert "178°" in text(".ov-clock")
            stamp = text(".ov-time")
            tick(4)
            assert text(".ov-time") == stamp
            shot("flip")
            passed("unpowered near pass, then automatic hold before the final flip")
            if phone:
                tap("arm")
            else:
                press("x")
            tick(14)
            assert "Flipping" in text(".ov-clock")
            shot("rotation")
            tick(17)
            assert "Braking burn" in text(".ov-clock")
            shot("burn")
            tap("next")
            phase("arrived")
            assert "0.00 m/s" in text(".ov-report")
            shot("arrived")
            tap("reset")
            passed("finite flip, braking burn, safe match and retry")
            if not live:
                select("from", "jupiter")
                tap("flyby")
                shot("io")
                select("from", "earth")
                select("to", "saturn")
                select("via", "venus")
                assert item(".ov-lines .good").count() == 1
                shot("venus")
                tap("launch")
                tap("arm")
                tap("rate")
                tap("rate")
                for _ in range(105):
                    if item("#orbital").get_attribute("data-phase") == "arrived":
                        break
                    tick()
                phase("arrived")
                passed("early arm at 12× automatically completes the Venus pass to Saturn")
            tap("exit")
            assert item("#strategy").is_visible()
            assert save() == before
            passed("practice preserves storage and returns to the chart")
        assert not report["errors"]
    except BaseException:
        shot("failure")
        print(case, report["errors"], text(".ov-phase") if item(".ov-phase").count() else "map", flush=True)
        raise
    finally:
        (out / (case + ".json")).write_text(json.dumps(report, indent=2) + "\n")
        browser.close()


with sync_playwright() as pw:
    for case in sys.argv[1:] or ["desktop-layout", "phone", "manual", "campaign"]:
        check(pw, case)
