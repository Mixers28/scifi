"""Drive the shipping HTML with browser input, without modifying game state."""

from browser import serve, chrome, sync_playwright
from pathlib import Path
import time, json, hashlib, sys, statistics, os

game_dir = Path(os.environ.get("GAME_DIR", "dist"))
out = Path(os.environ.get("EVIDENCE", "game-dev/slices/breach/evidence")) / "skirmish"
out.mkdir(parents=True, exist_ok=True)


def run(pw, url):
    b = chrome(pw)
    page = b.new_page(viewport={"width": 1280, "height": 720}, device_scale_factor=1)
    page.set_default_timeout(5000)
    errors = []
    screens = []
    actions = []
    log = []
    external = []
    page.on("pageerror", lambda err: errors.append(str(err)))
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.on(
        "request",
        lambda r: external.append(r.url[:160])
        if r.url.startswith("http") and not r.url.startswith(url)
        else None,
    )
    page.goto(url + "#skirmish")
    page.evaluate("document.fonts.ready")
    perf = page.evaluate(
        """()=>{const el=document.createElement('canvas'), gl=el.getContext('webgl2');return {ua:navigator.userAgent, gpu:gl?.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL)}}"""
    )

    def snap(name, delay=0):
        page.wait_for_timeout(delay)
        page.screenshot(path=out / (name + ".png"))
        screens.append(name)

    def press(key):
        page.keyboard.press(str(key))
        actions.append(str(key))

    page.wait_for_timeout(430)
    snap("hangar")
    assert page.locator(".shipCard").count() == 4
    for i in range(4):
        page.locator(".shipCard").nth(i).click()
        assert page.locator(".shipCard[aria-pressed=true]").count() == 1
        assert (
            page.locator("#details h1").inner_text().lower()
            == ["leviathan-l", "phalanx", "colossus", "nomad"][i]
        )
        snap("carrier-" + str(i), 400)
    page.click("#difficulty")
    assert page.inner_text("#level").lower() == "veteran"
    page.click("#difficulty")
    page.click("#guide")
    snap("manual", 310)
    page.click("#gotIt")
    page.click("#audio")
    assert page.locator("#audio").get_attribute("aria-label") == "Enable sound"
    page.click("#audio")
    press("1")
    page.wait_for_timeout(470)
    page.mouse.move(982, 250)
    page.mouse.down()
    page.mouse.move(867, 325, steps=5)
    page.mouse.up()
    page.wait_for_selector("#zoom")
    snap("inspection", 550)
    page.click("#smaller")
    page.click("#larger")
    page.click("#reset")
    assert page.is_visible("#hero")
    page.click("#launch")
    page.wait_for_timeout(800)
    # Shoot the first scout, then verify pause, manual and restart before the scored run.
    page.mouse.move(1280 / 2 + (0.73 * 1280 / 2), 720 / 2 - 205)
    page.mouse.down()
    page.mouse.move(1020, 165, steps=15)
    page.wait_for_timeout(500)
    page.mouse.up()
    assert int(page.inner_text("#points")) > 0, "mouse did not hit the first scout"
    press("Escape")
    snap("pause", 380)
    assert page.is_visible("#resume")
    page.click("#openGuide")
    press("Escape")
    page.wait_for_selector("#resume")
    page.click("#resume")
    page.wait_for_timeout(300)
    page.evaluate('window.dispatchEvent(new Event("blur"))')
    page.wait_for_selector("#resume")
    page.click("#retry")
    assert int(page.inner_text("#points")) == 0
    page.evaluate(
        """()=>{window.intervals=[]; let prev;function sample(t){ if(prev)intervals.push(t-prev);prev=t;if(intervals.length<240)requestAnimationFrame(sample)}requestAnimationFrame(sample)}"""
    )
    for wave in range(3):
        start = time.monotonic()
        print("Wave", wave + 1, flush=True)
        page.wait_for_function(
            "wave => document.querySelector('#waveCount').innerText.trim()==='WAVE 0'+wave+' / 03'",
            arg=wave + 1,
        )
        page.keyboard.down("Space")
        actions.append("Space down")
        launched = set()
        images = set()
        while time.monotonic() - start < 65:
            elapsed = time.monotonic() - start
            if page.is_visible("dialog"):
                break
            if wave == 0:
                timers = [(3.4, 1), (6.6, 4), (9, 3), (19.8, 1)]
            elif wave == 1:
                timers = [(2.1, 1), (4, 4), (8.5, 3), (18.8, 1), (20.5, 4), (24, 3)]
            else:
                timers = [(1.8, 1), (3, 4), (18.3, 1), (19.3, 4), (17.35, 3)]
            for at, key in timers:
                if elapsed >= at and at not in launched:
                    launched.add(at)
                    press(key)
            hp = page.inner_text("#hull").split(" / ")
            if hp[0] != hp[-1] and not page.locator('[data-order="1"]').is_disabled():
                press(2)
            for at, name in [
                [(1.84, "opening"), (4.1, "strike")],
                [(8.9, "siege"), (13.8, "battle")],
                [(14.6, "boss"), (17.14, "charge"), (18.72, "interrupt")],
            ][wave]:
                if elapsed > at and name not in images:
                    snap(name)
                    images.add(name)
            page.wait_for_timeout(92)
        page.keyboard.up("Space")
        actions.append("Space up")
        page.wait_for_selector("dialog")
        status = page.inner_text("#dialogTitle")
        score = page.inner_text("#points")
        result = {
            "wave": wave + 1,
            "elapsed": round(time.monotonic() - start, 2),
            "title": status,
            "score": score,
            "hull": page.inner_text("#hull"),
        }
        log.append(result)
        print(result, flush=True)
        snap("after-wave-" + str(wave + 1), 330)
        if wave < 2:
            assert status == "CHOOSE AN UPGRADE", result
            page.click("#upgrade-" + ["burst", "arc"][wave])
        else:
            assert status == "MISSION COMPLETE", result
            assert int(score) > 12000
            page.click("#back")
    assert page.is_visible("#hangar")
    intervals = page.evaluate("intervals")
    perf.update(
        {
            "duration_ms": sum(intervals),
            "frames": len(intervals),
            "median_ms": round(statistics.median(intervals), 2),
            "p95_ms": round(sorted(intervals)[int(len(intervals) * 0.95)], 2),
            "viewport": "1280x720 dpr1",
            "mode": "headless Chromium, requestAnimationFrame intervals from active combat after restart, including screenshots",
        }
    )
    print(perf, flush=True)
    assert len(intervals) >= 100 and perf["median_ms"] <= 33.4
    page.click("#launch")
    page.wait_for_selector("#dialog[open] .defeat", timeout=42000)
    assert page.inner_text("#dialogTitle") == "CARRIER LOST"
    snap("defeat", 370)
    page.click("#retry")
    assert page.inner_text("#hull") == "1,200 / 1,200"
    assert page.inner_text("#points") == "000000"
    page.click("#pause")
    page.click("#back")
    assert page.is_visible("#hangar")
    print("Defeat and retry verified", flush=True)
    result = {
        "build": hashlib.sha256((game_dir / "index.html").read_bytes()).hexdigest(),
        "chromium": b.version,
        "captures": screens,
        "waves": log,
        "actions": actions,
        "defeat_and_retry": True,
        "performance": perf,
        "errors": errors,
        "external_requests": external,
    }
    (out / "browser.json").write_text(json.dumps(result, indent=2))
    b.close()
    assert not errors, errors
    assert not external, external
    print("Passed", flush=True)


if __name__ == "__main__":
    with sync_playwright() as pw:
        run(pw, sys.argv[1] if len(sys.argv) > 1 else serve(str(game_dir)))
