"""Exercise 3D approaches through the compiled game's actual controls."""

import hashlib
import json
import os
from pathlib import Path
import sys
from datetime import datetime, timedelta, timezone

from browser import game_browser, serve, sync_playwright

out = Path(os.environ.get("EVIDENCE", "scratch/vector/browser"))
out.mkdir(parents=True, exist_ok=True)
folder = Path(os.environ.get("GAME_DIR", "dist"))
url = os.environ.get("GAME_URL") or serve(str(folder))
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
    pc = "desktop" in case
    career = "campaign" in case
    manual = "manual" in case
    other = next(
        (name for name in ("bennu", "io", "saturn") if name in case.split("-")), None
    )
    below = phone or "below" in case
    unit = "m" if other == "bennu" else "km"
    full = not ("quick" in case or "live" in case or "offline" in case)
    lite = "lite" in case
    size = (390, 844) if phone else (1440, 900)
    b = game_browser(pw, lite)
    engine = b.browser_type.name
    p = b.new_page(
        viewport=dict(zip(("width", "height"), size)),
        has_touch=phone,
        is_mobile=phone and engine != "firefox",
        reduced_motion="reduce" if phone else "no-preference",
    )
    p.set_default_timeout(14000)
    data = {
        "case": case,
        "browser": engine,
        "version": b.version,
        "viewport": size,
        "checks": [],
        "captures": [],
        "errors": [],
    }
    if "live" not in case:
        data["game"] = hashlib.sha256((folder / "index.html").read_bytes()).hexdigest()
    p.on(
        "pageerror", lambda e: data["errors"].append(str(e) + " " + str(e.stack)[:260])
    )
    instant = datetime(2032, 4, 12, tzinfo=timezone.utc)
    p.clock.install(time=instant)
    p.clock.pause_at(instant + timedelta(seconds=2))

    def tick(count=1):
        for _ in range(count):
            p.clock.fast_forward(100)
        assert not data["errors"], data["errors"][:2]

    def item(selector):
        return p.locator(selector).first

    def text(selector):
        return item(selector).text_content().strip()

    def save():
        return p.evaluate("key=>localStorage.getItem(key)", SAVE)

    def center(selector):
        el = item(selector)
        el.scroll_into_view_if_needed()
        assert el.is_visible() and el.is_enabled(), selector
        rect = el.bounding_box()
        x, y = rect["x"] + rect["width"] / 2, rect["y"] + rect["height"] / 2
        assert el.evaluate(
            "(el,[x,y])=>el.contains(document.elementFromPoint(x,y))", [x, y]
        ), (selector, x, y)
        return (x, y)

    def tap(key, wait=1):
        selector = key if key[0] in "[.#" else '#orbital [data-orbit="' + key + '"]'
        x, y = center(selector)
        (p.touchscreen.tap if phone else p.mouse.click)(x, y)
        tick(wait)

    def cmd(key, root="#sortie"):
        tap(root + ' [data-cmd="' + key + '"]')

    def choice(key, value):
        tap(f'[data-choice="{key}"][data-value="{value}"]')
        assert (
            item(f'[data-choice="{key}"][data-value="{value}"]').get_attribute(
                "aria-pressed"
            )
            == "true"
        )

    def select(key, value):
        p.select_option('[data-course="' + key + '"]', value)
        tick(3)

    def phase():
        return item("#orbital").get_attribute("data-phase")

    def advance(target):
        for _ in range(8):
            if phase() == target:
                return
            assert phase() in ("flying", "paused"), (phase(), target)
            tap("next")
        raise AssertionError((phase(), target))

    def passed(s):
        print(case, s, flush=True)
        data["checks"].append(s)

    def shot(name):
        filename = case + "-" + name + ".png"
        p.screenshot(path=out / filename)
        data["captures"].append(filename)

    def layout(chart=True):
        for w, h in sizes:
            p.set_viewport_size({"width": w, "height": h})
            tick(2)
            issues = p.evaluate(
                """chart=>{
              let problems=[]
              const selectors=chart?['#orbital','.ov-top','.ov-view','.ov-track','.ov-actions','.ov-scroll','.ov-panel']:['.missionActions']
              for(const k of selectors){
                const q=document.querySelector(k)
                if(q.scrollWidth>q.clientWidth+2)problems.push([k,q.scrollWidth,q.clientWidth])
                let r=q.getBoundingClientRect()
                if(r.x < -1 || r.right > innerWidth+1 || r.bottom >innerHeight+1)problems.push([k,r.x,r.right,r.bottom])
              }
              if(chart){
                if(!document.querySelector('.ov-space canvas').width)problems.push('empty canvas')
                const ticks=Array.from(document.querySelectorAll('.ov-stages button'),e=>e.getBoundingClientRect())
                for(let i=1;i<ticks.length;i++)if(ticks[i].left<ticks[i-1].right-1)problems.push('timeline overlap')
              }
              return problems
            }""",
                chart,
            )
            assert not issues, (w, h, issues)
            if chart:
                center(".ov-actions button")
            else:
                center(".missionActions [data-cmd=flank]")
            if w in [320, 667, 1280]:
                shot(
                    ("layout-" if chart else "bridge-")
                    + (phase() + "-" if chart else "")
                    + str(w)
                )
        p.set_viewport_size(dict(zip(("width", "height"), size)))
        tick(2)
        passed(str(len(sizes)) + " viewport layouts and command hit targets")

    def instruments():
        for w, h in sizes:
            p.set_viewport_size(dict(width=w, height=h))
            tick(3)
            issues = p.evaluate("""()=>{
              const problems=[]
              for(const selector of ['#levels','#altitude','#planeRate','#navStrip','#vectorData','#navModes','#vecStop','#vecSpeed','#vecSlip']){
                const node=document.querySelector(selector)
                const r=node.getBoundingClientRect()
                if(!r.width)continue
                if(node.scrollWidth>node.clientWidth+1||r.x<-1||r.right>innerWidth+1||r.bottom>innerHeight+1)problems.push([selector,node.scrollWidth,node.clientWidth,r.x,r.right])
              }
              return problems
            }""")
            assert not issues, (w, h, issues)
            if w in (320, 375, 568, 844):
                shot("hud-" + str(w))
        p.set_viewport_size(dict(zip(("width", "height"), size)))
        tick(3)
        passed(str(len(sizes)) + " sizes with orbital instruments inside the viewport")

    def battle():
        tap("engage", 3)
        assert item("#sortie").is_visible()
        attr = p.evaluate('({...document.querySelector("#sortie").dataset})')
        assert attr["gravity"] == (other or ("luna" if manual else "earth")), attr
        assert attr["approach"] == ("front" if manual else "aft"), attr
        z = int(text("#heightRead").replace("−", "-"))
        lower = 2 if other == "bennu" else 15 if (manual or other == "io") else 65
        assert z < -lower if below else z > lower, z
        assert text("#altitude span") == "Alt " + unit
        rate = text("#planeRate")
        assert rate.startswith("↑" if below else "↓") and rate.endswith(
            (" km/s", " m/s")
        ), rate
        assert text("#vecSpeed").endswith((" m/s", " km/s"))
        assert text("#vecStop").endswith(" " + unit)
        if other == "bennu":
            assert 0 < float(rate[1:].split()[0]) < 0.01 and rate.endswith(" m/s"), rate
        cue = text("#signal")
        assert "Below" in cue if below else "Above" in cue, cue
        assert f"{abs(z)} {unit}" in cue, (z, cue)
        if manual:
            assert "Tracked" in cue
        else:
            assert "Hidden aft" in cue
        if not lite and engine == "chromium":
            assert item("#depthView").is_visible()
        data["entry"] = {"z": z, "rate": rate, "signal": cue, **attr}
        shot("entry")
        passed(
            "actual out-of-plane position, gravity well and sensor status at battle entry"
        )
        if "touch" in case:
            # Tap the projected starboard boat at its rendered position in the
            # fixed 390x844 exercise, then reacquire the lead contact.
            assert phone and engine == "chromium"
            cmd("plan")
            assert "Interceptor" in text("#cycle")
            p.touchscreen.tap(225, 193)
            tick(2)
            assert "Missile boat" in text("#cycle"), text("#cycle")
            shot("lock")
            p.touchscreen.tap(190, 232)
            tick(2)
            assert "Interceptor" in text("#cycle"), text("#cycle")
            passed("touch selection of a boat and the lead interceptor in portrait 3D")
            cmd("plan")
        if "hud" in case:
            cmd("plan")
            instruments()
            cmd("plan")
        if not full:
            return
        if phone:
            cmd("plan")
        else:
            p.keyboard.press("Space")
            tick()
        assert item("#ordersPaused").is_visible()
        shot("orders")
        cmd("weapon:0")
        cmd("weapon:1")
        cmd("plan")
        tick(5)
        shot("salvo")
        cmd("rate")
        assert "2" in text("#rate")
        for i in range(45):
            tick(4)
            if item("#solDialog").is_visible():
                break
            if i == 3:
                shot("engaged")
            if i % 2 == 1:
                for k in [0, 1, 2, 6]:
                    el = item("#cmd" + str(k))
                    if (
                        el.is_visible()
                        and el.is_enabled()
                        and "ready" in el.text_content().lower()
                    ):
                        tap("#cmd" + str(k))
        assert item("#solDialog").is_visible(), text("#timer")
        result = text("#solDialog")
        data["result"] = result[:100]
        shot("result")
        if career:
            assert save() and save() != before, result[:60]
            assert "disabled" not in result[:70].lower(), result[:140]
            passed("a real intercept resolves to a campaign checkpoint")
            snapshot = save()
            p.reload()
            tick(3)
            assert save() == snapshot
            passed("campaign checkpoint survives a reload")
        else:
            assert "Fleet intercepted" in result, result[:140]
            assert save() == before, "training wrote campaign data"
            passed("live tactical victory leaves the campaign untouched")
            cmd("retry", "#solDialog")
            assert phase() == "plot"
            assert item("[data-choice=side][aria-pressed=true]").get_attribute(
                "data-value"
            ) == ("-1" if phone else "1")
            tap("exit")
            assert item("#strategy").is_visible() and save() == before
            passed("retry preserves the selected approach and exit returns to the map")

    try:
        origin = (
            (folder / "index.html").resolve().as_uri() if "offline" in case else url
        )
        route = "" if career else "#orbit" if manual else "#ambush"
        p.goto(origin + route, wait_until="load", timeout=65000)
        p.evaluate("document.fonts.ready")
        tick(4)
        before = save()
        if career:
            shot("bridge")
            if "layout" in case:
                layout(False)
            cmd("flank", ".missionActions")
            assert "Campaign" in text(".ov-top")
            tap("exit")
            assert save() == before
            if phone:
                cmd("flank", ".missionActions")
            else:
                p.keyboard.press("i")
                tick()
            passed("bridge intercept command, clean abort and campaign re-entry")
        if manual:
            select("bank", "-60" if phone else "60")
            tap("flyby")
            tap("edge")
            shot("flyby")
            assert item("[data-orbit=edge]").get_attribute("aria-pressed") == "true"
            tap("launch")
            tap("cut")
            p.keyboard.down("q" if phone else "e")
            p.keyboard.down("w")
            tick(3)
            p.keyboard.up("w")
            p.keyboard.up("q" if phone else "e")
            assert "°" in text("[data-reading=pitch]")
            shot("pitch")
            tap("fleet")
            passed(
                "banked flyby preview, manual pitch and direct link to the combat exercise"
            )
        assert phase() == "plot"
        shot("orbit")
        if "layout" in case and not career:
            layout()
        if full and not career:
            canvas = item(".ov-space canvas")
            start = canvas.get_attribute("aria-label")
            box = canvas.bounding_box()
            x, y = box["x"] + box["width"] * 0.48, box["y"] + box["height"] * 0.55
            if phone and engine == "chromium":
                session = p.context.new_cdp_session(p)
                for action, points in [
                    ("touchStart", [(x, y)]),
                    ("touchMove", [(x + 60, y - 25)]),
                    ("touchEnd", []),
                    ("touchStart", [(x - 30, y), (x + 30, y)]),
                    ("touchMove", [(x - 60, y), (x + 60, y)]),
                    ("touchEnd", []),
                ]:
                    session.send(
                        "Input.dispatchTouchEvent",
                        {
                            "type": action,
                            "touchPoints": [{"x": a, "y": b} for a, b in points],
                        },
                    )
                    tick(2)
                session.detach()
                assert "zoom 2.0" in canvas.get_attribute("aria-label")
            else:
                p.mouse.move(x, y)
                p.mouse.down()
                p.mouse.move(x + 56, y - 45, steps=4)
                p.mouse.up()
                tick()
            assert start != canvas.get_attribute("aria-label")
            shot("rotate")
            tap("orbit")
            assert start == canvas.get_attribute("aria-label")
            passed(
                "3D camera rotation and reset"
                + (" with touch zoom" if phone and engine == "chromium" else "")
            )
        if manual:
            select("body", "luna")
            choice("side", "0")
            assert "In plane" in text(".ov-lines")
            choice("side", "-1" if phone else "1")
            choice("stern", "false")
            assert "None" in text(".ov-lines")
            shot("front")
            tap("launch")
            advance("cue")
            tap("cut")
            assert item(".ov-helm").is_visible()
            advance("missed")
            shot("miss")
            assert save() == before
            tap("reset")
            passed("level plan, moon, head-on entry, unbraked miss and retry")
        if below:
            choice("side", "-1")
        if other:
            select("body", other)
            assert "In plane" not in text(".ov-lines")
            shot("world")
            passed("change to the selected gravity well and replot the encounter")
        if full:
            if not manual:
                select("altitude", "0.09")
                assert "110°" in text(".vf-predict"), text(".vf-predict")
            select("angle", "60")
            tap("side")
            shot("side")
            tap("orbit")
            if not manual:
                tap(".ov-stages button:nth-child(2)")
                assert "Preview 00:00:00" != text(".ov-time")
                shot("pass")
        tap("launch")
        if full and not manual:
            tap("next")
            assert phase() == "paused"
            assert "Masked" in text(".ov-clock")
            shot("masked")
            tap("next")
            assert "Line of sight" in text(".ov-clock")
            shot("visible")
        advance("cue")
        assert phase() == "cue"
        shot("flip")
        assert save() == before
        if pc:
            p.keyboard.press("x")
            tick()
        else:
            tap("arm")
        if full or "cut" in case:
            tap("next")
            tap("next")
            assert "Cut now" in text(".ov-clock")
            assert "Cut early" in text("[data-orbit=cut]")
            assert phase() == "paused"
            forecast = text(".ov-clock strong")
            if "layout" in case and not career:
                layout()
            shot("cutoff")
            if "cut" in case:
                tap("cut")
                tick(5)
                assert phase() == "arrived"
                assert forecast in text(".ov-report"), (forecast, text(".ov-report"))
                passed("early shutdown preserves the forecast vertical velocity")
            else:
                tap("finish")
                assert phase() == "arrived"
                assert forecast not in text(".ov-report"), forecast
                passed("finishing the burn changes entry speed")
        advance("arrived")
        tap("pair")
        shot("contact")
        passed("masked pass" if not manual else "direct pass")
        assert save() == before
        battle()
    except Exception:
        try:
            shot("error")
            print(
                case,
                "phase",
                phase(),
                "status",
                p.evaluate("document.querySelector('#signal')?.innerText"),
                data["errors"][:2],
            )
        except Exception:
            pass
        raise
    finally:
        (out / (case + ".json")).write_text(json.dumps(data, indent=2) + "\n")
        b.close()


with sync_playwright() as pw:
    for name in sys.argv[1:] or [
        "desktop-layout",
        "phone",
        "quick-touch-phone",
        "manual-cut-lite",
        "hud-layout-cut-lite",
        "campaign-lite",
    ]:
        check(pw, name)
