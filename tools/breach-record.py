"""Play and record an actual hull build with public controls in a fresh browser.

The frame clock advances in equal steps, so a slow renderer can finish each
image. The game, its loadouts, flight solution, UI and cameras are unmodified.
The Web Audio timeline uses a matching offline sink. --proof samples keyframes.
"""

from browser import chrome, serve, sync_playwright
import base64
import hashlib
import json
import math
import os
import sys
import wave
from pathlib import Path
from datetime import datetime, timezone

proof = "--proof" in sys.argv
source = Path(os.getenv("GAME_DIR", "dist"))
out = Path("scratch/breach") / ("storyboard" if proof else "film")
out.mkdir(parents=True, exist_ok=True)
fps = 24
errors = []
records = []
cues = []
current_frame = 0
elapsed = 0
frames = []
report = dict(
    game=hashlib.sha256((source / "index.html").read_bytes()).hexdigest(),
    fps=fps,
    proof=proof,
    chapters=cues,
    frames=frames,
    checks=records,
    errors=errors,
)
with sync_playwright() as pw:
    browser = chrome(pw)
    p = browser.new_page(
        viewport={"width": 1440, "height": 810}, device_scale_factor=1, reduced_motion="no-preference"
    )
    report["browser"] = browser.version
    p.set_default_timeout(33000)
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.on("console", lambda m: errors.append(m.text[:200]) if m.type == "error" else None)
    p.clock.install()
    p.add_init_script("""
    const bus=new OfflineAudioContext(1,48000*82,48000)
    window.renderBus=bus
    window.AudioContext=function(){
      return new Proxy(bus,{get(o,k){
        if(k=='currentTime')return window.captureStart?(performance.now()-window.captureStart)/1000:0
        if(k=='state')return 'running'
        return typeof o[k]=='function'?o[k].bind(o):o[k]
      }})
    }""")
    p.goto(serve(str(source)) + "#breach")
    p.wait_for_selector("#fireControl[open] .scopeRender")
    p.evaluate("document.fonts.ready")
    p.mouse.move(8, 8)
    pause = datetime.fromtimestamp(p.evaluate("Date.now()") / 1000 + 0.6, tz=timezone.utc)
    p.clock.pause_at(pause)
    p.clock.run_for(450)
    p.evaluate("window.captureStart=performance.now()")

    def capture(i):
        fn = f"f{i:05d}.jpg"
        p.screenshot(path=out / fn, type="jpeg", quality=96, timeout=60000)
        return fn

    def cue(label, caption):
        print(current_frame, label, caption, flush=True)
        cues.append(dict(frame=current_frame, label=label, caption=caption))

    def advance(n=1):
        global elapsed, current_frame
        stop = round((current_frame + n) * 1000 / fps)
        d = stop - elapsed
        p.clock.fast_forward(d)
        elapsed = stop
        current_frame += n

    def take(n, move=None, still=False):
        global frames
        if still:
            advance(n)
            frames.extend([capture(current_frame)] * n)
            return
        for i in range(n):
            if move:
                move(i)
            advance()
            if not proof or i in (0, n // 2, n - 1):
                frames.append(capture(current_frame))
            else:
                frames.append(frames[-1])
        assert not errors, errors

    def trigger(key):
        p.locator('[data-snap="' + key + '"]').first.evaluate(
            "e=>{if(e.disabled)throw Error(e.dataset.snap);e.click()}"
        )

    def center(css):
        box = p.locator(css).first.bounding_box()
        assert box, css
        return box["x"] + box["width"] / 2, box["y"] + box["height"] / 2

    def press(kind, value, prefix=""):
        btn = p.locator(prefix + "[data-" + kind + '="' + value + '"]:visible').first
        assert btn.count() and btn.is_enabled(), (kind, value, p.locator("body").inner_text()[-150:])
        btn.evaluate("b=>b.click()")

    def fc(k):
        press("fc", k)

    def yd(k):
        press("yd", k)

    def cmd(k):
        press("cmd", k, "#solPanel " if p.locator("#solDialog[open]").count() else "#sol ")

    def profile():
        return p.evaluate("JSON.parse(localStorage.getItem('ov-sol-v1'))")

    def hold(n):
        take(2)
        take(n - 2, still=True)

    def focused():
        return p.locator("#subTarget").text_content().lower()

    def tally(n):
        value = p.inner_text("#snapCount")
        assert int(value.split("/")[0]) == n, value
        records.append(
            dict(
                frame=current_frame,
                count=n,
                selection=p.inner_text("#snapSelected strong"),
                status=p.inner_text("#snapStatus"),
            )
        )

    def orbit(n, dist, climb):
        box = p.locator("#snapStage").bounding_box()
        x, y = box["x"] + box["width"] * 0.63, box["y"] + box["height"] * 0.38
        p.mouse.move(x, y)
        p.mouse.down()

        def step(i):
            t = 0.5 - 0.5 * math.cos((i + 1) * math.pi / n)
            p.mouse.move(x - dist * t, y + climb * math.sin(t * math.pi) - 19 * t)

        take(n, step)
        p.mouse.up()
        p.mouse.move(5, 6)
        take(11)

    try:
        # Campaign. Real default ship and the invading Earth interceptors.
        cue("FIRE CONTROL", "Open fire control with I. Pick a weapon to stop incoming fire.")
        p.mouse.click(*center('[data-fc="pick:1"]'))
        hold(51)
        fc("pick:4")
        hold(30)
        cue("SPINE", "Target the spine to separate the engines and drone bay intact.")
        fc("explode")
        fc("pick:5")
        hold(58)
        fc("explode")
        hold(16)
        assert p.locator(".fcItem").count() == 6
        report["launch"] = current_frame
        fc("go")
        for k in ("5", "1", "2"):
            p.keyboard.press(k)
        cue("CONTACT", "J tracks the target. Watch the drive separate under fire.")
        take(51)
        p.keyboard.press("Tab")
        p.keyboard.press("Tab")
        for _ in range(100):
            if "hull" in focused():
                break
            take(1)
        assert "hull" in focused(), focused()
        p.keyboard.press("i")
        assert p.locator(".fcItem.lost").count() == 3, p.inner_text(".fcList")
        cue("BREAKUP", "The spine is gone. Both detached systems survived the hit.")
        hold(57)
        fc("go")
        take(52)
        p.keyboard.press("Tab")
        take(23)
        p.keyboard.press("j")
        p.keyboard.press("v")
        p.keyboard.press("Tab")
        cue("DEFENSE", "Finish the engagement to secure the wreck field.")
        take(9)
        p.keyboard.press("h")
        take(65)
        p.keyboard.press("h")
        for _ in range(16):
            if p.locator("#solDialog[open]").count():
                break
            take(12)
        assert "ORBIT SECURED" in p.inner_text("#modalHeading").upper()
        state = profile()
        assert state["crates"]["earth"].get("boost") and state["crates"]["earth"].get("strike"), state
        report["recovered"] = state["crates"]["earth"]
        cue("RECOVERY", "Send drones for the intact parts, or pilot the recovery for more salvage.")
        hold(60)
        cmd("recover")
        hold(38)
        cmd("yard")
        hold(13)
        yd("manifest")
        hold(38)
        cue("REFIT", "Install the captured Torch cluster from storage for zero alloy.")
        yd("pick:boost")
        hold(40)
        yd("apply")
        hold(42)
        before = profile()
        yd("confirm")
        hold(42)
        state = profile()
        assert state["yard"]["ships"]["0"]["engine"] == "boost" and state["alloy"] == before["alloy"]
        report["engine"] = "boost"
        yd("exit")
        cmd("menu")
        cmd("switchProfile")
        yd("construct")
        hold(11)
        cue("ORBITAL", "Snap cylinders and spheres to an exposed truss in the practice yard.")
        trigger("tool:drum")
        trigger("step:0")
        take(9)
        hold(12)
        trigger("tool:orb")
        trigger("step:0")
        take(9)
        hold(12)
        trigger("undo")
        trigger("undo")
        trigger("plans")
        hold(29)
        trigger("sample:5")
        tally(18)
        hold(27)
        cue("STRESS TEST", "B shows weak joints. This pressure shell supports nine more modules.")
        trigger("stress")
        hold(34)
        trigger("manifest")
        trigger("select:16879")
        hold(49)
        cue("TEST HIT", "K tests a direct hit. The drive breaks away with eight other parts.")
        p.keyboard.press("k")
        assert "8 / 18" in p.inner_text("#partCount")
        assert "Maneuvering jets" in p.inner_text("#impactPower")
        take(44)
        hold(23)
        cue("REBUILD", "Rebuild with the eight survivors, or undo to reinforce the original.")
        trigger("confirm")
        tally(8)
        assert p.is_disabled("#snapTest")
        hold(43)
        trigger("undo")
        tally(18)
        hold(32)
        cue("BRACE", "Select the command core. Add one truss to port and one aft of it.")
        trigger("manifest")
        trigger("select:15855")
        trigger("tool:truss")
        hold(17)
        trigger("step:4")
        take(11)
        tally(19)
        hold(21)
        trigger("step:1")
        take(11)
        tally(20)
        hold(25)
        cue("RETEST", "The same shot leaves 19 parts attached. The drive stays online.")
        trigger("stress")
        trigger("manifest")
        trigger("select:16879")
        hold(26)
        trigger("impact")
        assert "19 / 20" in p.inner_text("#partCount")
        assert "Maneuvering jets" not in p.inner_text("#impactPower")
        assert p.locator("#equipment .off").count() == 0
        report["cut"] = {"remaining": [8, 19], "drives": [0, 1], "extra_trusses": 2}
        take(46)
        hold(31)
        trigger("back")
        trigger("stress")
        trigger("undo")
        trigger("undo")
        tally(18)
        trigger("styles")
        hold(52)
        trigger("back")
        cue("RAMPART", "Drone foundries unlock plated hulls like the 44-part Breakwater.")
        trigger("plans")
        trigger("sample:6")
        tally(44)
        hold(19)
        trigger("clean")
        orbit(48, 126, 9)
        trigger("home")
        cue("DELTA", "Fusion unlocks lighter panels and swept wings for fast ships.")
        trigger("plans")
        trigger("sample:7")
        tally(43)
        hold(20)
        trigger("clean")
        orbit(48, -114, -9)
        trigger("home")
        cue("HALO", "Inertial drives unlock curved hulls. Each piece can still break away.")
        trigger("plans")
        trigger("sample:8")
        tally(41)
        hold(18)
        trigger("split")
        trigger("clean")
        orbit(33, 78, 12)
        trigger("split")
        orbit(47, -144, 19)
        hold(15)
        report["end_time"] = "Earth secure"
        report["duration"] = elapsed / 1000
        report["title"] = "Orbital Vanguard · Breach"
        assert state == profile()
        assert len(frames) == current_frame and elapsed < 81500 and not errors, errors
        pcm = p.evaluate(
            """async seconds=>{
            const buffer=await renderBus.startRendering()
            const mono=buffer.getChannelData(0)
            const data=new Int16Array(Math.ceil(seconds*48000))
            for(let j=0;j<data.length;j++)data[j]=Math.round(Math.min(1,Math.max(-1,mono[j]))*32767)
            let res='',bytes=new Uint8Array(data.buffer)
            for(let k=0;k<bytes.length;k+=32768)res+=String.fromCharCode(...bytes.subarray(k,k+32768))
            return btoa(res)
        }""",
            elapsed / 1000,
        )
        audio = base64.b64decode(pcm)
        assert any(audio)
        with wave.open(str(out / "game.wav"), "wb") as dest:
            dest.setnchannels(1)
            dest.setsampwidth(2)
            dest.setframerate(48000)
            dest.writeframes(audio)
        (out / "take.json").write_text(json.dumps(report, indent=2) + "\n")
        print(
            "Captured",
            current_frame,
            "frames,",
            elapsed / 1000,
            "seconds. Flight clock",
            report["end_time"],
            flush=True,
        )
    except Exception:
        print("Stopped", current_frame, errors[:2], flush=True)
        capture(99999)
        raise
    finally:
        browser.close()
