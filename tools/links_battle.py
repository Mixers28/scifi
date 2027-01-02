"""Continue from the actual phone checkpoint in a fresh WebGL session."""

import base64
from datetime import datetime, timezone, timedelta
import json
import os

from browser import game_browser, serve


def defend_luna(pw, s, out):
    url = serve(os.environ.get("GAME_DIR", "dist"))
    errors = []
    b = game_browser(pw)
    p = b.new_page(viewport={"width": 1440, "height": 900}, reduced_motion="no-preference")
    p.set_default_timeout(16000)
    p.on("pageerror", lambda e: errors.append(str(e)))
    instant = datetime(2032, 4, 12, tzinfo=timezone.utc)
    p.clock.install(time=instant)
    p.clock.pause_at(instant + timedelta(seconds=2))

    def snap(name):
        p.screenshot(path=out / (name + ".png"))
        assert not errors, errors

    def tick(n=1):
        for i in range(n):
            p.clock.fast_forward(100)

    def button(loc):
        target = p.locator(loc + ":visible").first
        target.wait_for()
        target.scroll_into_view_if_needed()
        box = target.bounding_box()
        p.mouse.click(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
        tick(2)

    def cmd(name):
        button(
            ("#solPanel" if p.locator("#solDialog[open]").count() else "#sol")
            + ' [data-cmd="'
            + name
            + '"]'
        )

    def nav(name):
        button('#orbital [data-orbit="' + name + '"]')

    def phase():
        return p.locator("#orbital").get_attribute("data-phase")

    def save():
        return json.loads(p.evaluate("localStorage.getItem('ov-sol-v1')"))

    try:
        p.goto(url)
        p.wait_for_selector("#sol")
        tick(8)
        cmd("menu")
        cmd("codes")
        p.locator("#solCode").fill("OV1." + base64.b64encode(json.dumps(s).encode()).decode())
        cmd("reviewCode")
        cmd("confirmRestore")
        tick(33)
        assert save() == s
        snap("wayfarer-map")
        cmd("flank")
        tick(4)
        button('[data-choice=side][data-value="-1"]')
        tick(4)
        snap("wayfarer-course")
        nav("launch")
        nav("next")
        snap("wayfarer-mask")
        nav("next")
        for _ in range(6):
            if phase() == "cue":
                break
            nav("next")
        assert phase() == "cue"
        nav("arm")
        nav("next")
        nav("next")
        snap("wayfarer-cut")
        nav("cut")
        tick(4)
        assert phase() == "arrived"
        snap("wayfarer-arrived")
        nav("engage")
        tick(4)
        sector = p.locator("#sortie")
        assert sector.get_attribute("data-gravity") == "luna"
        assert sector.get_attribute("data-approach") == "aft"
        assert int(p.inner_text("#heightRead").replace("−", "-")) < 0
        assert "Wayfarer" in sector.inner_text() or "WAYFARER" in sector.inner_text()
        snap("wayfarer-ambush")
        if not p.locator("#awCycle:visible").count():
            p.keyboard.press("k")
        tick(4)
        button("#awCycle")
        tick(3)
        snap("wayfarer-pilots")
        p.keyboard.press("k")
        tick(2)
        assert save() == s
        # Use the same launch, fire and 2x controls available to the player.
        p.keyboard.press("Tab")
        tick(1)
        for i in range(164):
            if p.locator("#solDialog[open]").count():
                break
            if i % 3 == 0:
                for n in ["5", "1", "2", "3", "7", "8", "6"]:
                    p.keyboard.press(n)
            tick(1)
            if i in (4, 13, 28, 53, 80, 120):
                snap("wayfarer-" + str(i))
        if not p.locator("#solDialog[open]").count():
            tick(22)
        snap("wayfarer-result")
        after = save()
        assert after["day"] == s["day"] + 1 and not after["raiders"]
        assert after["battles"] == s["battles"] + 1
        assert after["wreck"]["luna"] and after["crates"]["luna"]
        assert after["damage"] != s["damage"]
        assert len(after["airDamage"][str(s["hull"])]) == 2
        for old, new in zip(s["pilots"], after["pilots"], strict=True):
            assert new[0] == old[0] and new[1] > old[1] and new[3] >= old[3] + 2
        print(
            "PASS Wayfarer resumed from the phone, flew below Luna, launched both fighters twice and stopped the raid",
            flush=True,
        )
        (out / "result.json").write_text(json.dumps(after, indent=2))
    except Exception:
        snap("failed")
        raise
    finally:
        b.close()
