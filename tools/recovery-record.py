"""Play and record an actual withdrawal and recovery with public controls in a fresh browser.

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
out = Path("scratch/recovery") / ("storyboard" if proof else "film")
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
    p.goto(serve(str(source)) + "#campaign")
    p.wait_for_selector("#flagship")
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

    def cmd(k):
        press("cmd", k, "#solPanel " if p.locator("#solDialog[open]").count() else "#sol ")

    def profile():
        return p.evaluate("JSON.parse(localStorage.getItem('ov-sol-v1'))")

    def hold(n):
        take(2)
        take(n - 2, still=True)

    def orbit(n, dist, climb):
        box = p.locator("#dcScene").bounding_box()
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

    def dc(k):
        press("dc", k)

    def example(name):
        return json.loads(Path("examples/recovery/" + name + ".json").read_text())

    def verify(name):
        now = profile()
        expected = example(name)
        for key in expected:
            if key == "log":
                continue
            assert now.get(key) == expected[key], (name, key, now.get(key), expected[key])
        assert bool(expected.get("damage")) == bool(now.get("damage"))
        records.append(
            dict(
                frame=current_frame,
                stage=name,
                day=now["day"],
                site=now["here"],
                alloy=now["alloy"],
                damage=now.get("damage"),
            )
        )
        print("Verified", name, current_frame, flush=True)

    try:
        # Start at the earned pre-battle checkpoint. Only visible controls
        # change the campaign from here to the end of the recording.
        key = "OV1." + base64.b64encode(json.dumps(example("before")).encode()).decode()
        cmd("menu")
        cmd("codes")
        p.fill("#solCode", key)
        cmd("reviewCode")
        cmd("confirmRestore")
        p.clock.fast_forward(2950)
        verify("before")
        p.evaluate("window.captureStart=performance.now()")
        cue("MARS", "Calypso is taking fire over Mars. Watch the stern.")
        cmd("fight")
        # Set the initial camera in tactical pause, so steering is along the
        # same axis from the first physics tick, regardless of draw speed.
        p.keyboard.press("Space")
        p.mouse.move(600, 380)
        p.mouse.down()
        p.mouse.move(563, 380)
        p.mouse.up()
        p.mouse.move(5, 6)
        for _ in range(3):
            p.keyboard.press("Shift+=")
        p.clock.fast_forward(50)
        p.keyboard.press("Space")
        p.keyboard.down("a")
        take(52)
        take(62)
        cue("CONTACT", "Incoming rounds are tearing into the ship’s only drive.")
        for k in "512":
            p.keyboard.press(k)
        take(43)
        p.keyboard.press("f")
        take(29)
        p.keyboard.up("a")
        take(4)
        print(p.inner_text("#scopeState"), p.inner_text("#flightHp"), flush=True)
        assert "1 lost" in p.inner_text("#scopeState")
        p.keyboard.press("i")
        fc("ship")
        p.locator('[data-fc="pick:17"]').evaluate("el=>el.scrollIntoView({block:'nearest'})")
        cue("DAMAGE", "The drive breaks loose. Withdraw with the damage on record.")
        hold(49)
        fc("go")
        p.keyboard.press("Escape")
        hold(13)
        cmd("leave")
        hold(32)
        cmd("withdraw")
        verify("adrift")
        cue("TRIAGE", "The red outline marks a gap. Two amber sections can be patched.")
        hold(26)
        dc("split")
        orbit(33, 20, 10)
        dc("pick:16")
        hold(22)
        cue("DRONES", "A reserve carrier sends drones to repair the pressure sphere first.")
        dc("drones")
        take(78)
        verify("patched")
        hold(22)
        cue("TOW", "The hull is sound. The engine is gone. Call a tug to Earth.")
        hold(18)
        dc("tow")
        take(111)
        verify("berthed")
        cue("SPARES", "This Torch cluster came from an enemy ship over Earth.")
        x, y = center('[data-dc="part:boost"]')
        p.mouse.move(x, y)
        hold(63)
        cue("REFIT", "Fit the salvaged engine in section 18. One day, zero alloy.")
        dc("part:boost")
        p.mouse.move(5, 6)
        take(70)
        verify("fixed")
        cue("READY", "All 18 sections are back online. Thrust has risen from 14 to 92.")
        orbit(49, -49, -8)
        hold(18)
        cmd("close")
        hold(17)
        cue("TRANSFER", "Set course for Mars with the repaired carrier.")
        cmd("atlas")
        cmd("select:mars")
        hold(27)
        cmd("fly")
        take(82)
        assert profile()["here"] == "mars"
        hold(18)
        cue("RETURN", "Back in combat with a captured drive and a full hull.")
        cmd("fight")
        for k in "512":
            p.keyboard.press(k)
        p.keyboard.press("v")
        take(1)
        report["returnHP"] = p.text_content("#flightHp")
        assert report["returnHP"] == "2,119 / 2,119", report["returnHP"]
        take(25)
        p.keyboard.press("h")
        take(93)
        report["finalHP"] = p.text_content("#flightHp")
        assert profile()["yard"]["ships"]["4"]["engine"] == "boost"
        assert not profile().get("damage")
        report["duration"] = elapsed / 1000
        report["title"] = "Orbital Vanguard · Recovery"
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
            "seconds. Return hull",
            report["returnHP"],
            flush=True,
        )
    except Exception:
        print("Stopped", current_frame, errors[:2], flush=True)
        capture(99999)
        raise
    finally:
        browser.close()
