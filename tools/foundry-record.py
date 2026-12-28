"""Play and record an actual hull build with public controls in a fresh browser.

The frame clock advances in equal steps, so a slow renderer can finish each
image. The game, its loadouts, flight solution, UI and cameras are unmodified.
The Web Audio timeline uses a matching offline sink. --proof samples keyframes.
"""

from browser import chrome, serve, sync_playwright
import base64, hashlib, json, math, os, sys, wave
from pathlib import Path
from datetime import datetime, timezone

proof = "--proof" in sys.argv
source = Path(os.getenv("GAME_DIR", "dist"))
out = Path("scratch/freeform") / ("storyboard" if proof else "film")
out.mkdir(parents=True, exist_ok=True)
fps = 30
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
    const bus=new OfflineAudioContext(1,48000*65,48000)
    window.renderBus=bus
    window.AudioContext=function(){
      return new Proxy(bus,{get(o,k){
        if(k=='currentTime')return window.captureStart?(performance.now()-window.captureStart)/1000:0
        if(k=='state')return 'running'
        return typeof o[k]=='function'?o[k].bind(o):o[k]
      }})
    }""")
    p.goto(serve(str(source)) + "#workshop/build")
    p.wait_for_selector('#snapScene[data-renderer="webgl"]')
    p.evaluate("document.fonts.ready")
    p.locator("#snapName").click()
    p.fill("#snapName", "Pathfinder")
    p.locator("#snapName").blur()
    p.locator('[data-snap="paint:3"]').click()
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

    def snap(d):
        p.locator('[data-side="' + str(d) + '"]').first.evaluate("e=>e.click()")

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

    def fit(d):
        snap(d)
        take(10)
        take(11, still=True)

    def drag(k, side):
        a, b = center('[data-tool="' + k + '"]')
        u, v = center('[data-side="' + str(side) + '"]')
        p.mouse.move(a, b)
        p.mouse.down()

        def motion(i):
            t = 0.5 - 0.5 * math.cos((i + 1) / 19 * math.pi)
            p.mouse.move(a * (1 - t) + u * t, b * (1 - t) + v * t - 34 * math.sin(t * math.pi))

        take(19, motion)
        take(15, still=True)
        p.mouse.up()
        take(10)
        p.mouse.move(4, 5)
        take(11, still=True)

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
        cue("CORE", "Snap a truss to the bow of the command core.")
        tally(1)
        take(27, still=True)
        drag("truss", 0)
        tally(2)
        cue("WEAPONS", "Drag a mass driver onto the truss.")
        trigger("cat:gun")
        take(19, still=True)
        drag("spinal", 0)
        tally(3)
        cue("DRONE BAYS", "Select the core. Use Mirror to add two bays.")
        trigger("step:1")
        take(6, still=True)
        trigger("step:1")
        trigger("mirror")
        trigger("cat:bay")
        take(21, still=True)
        drag("mixed", 4)
        tally(5)
        cue("ENGINES", "Add a drive behind each bay. Keep the exhaust clear.")
        trigger("cat:engine")
        take(17, still=True)
        drag("main", 1)
        tally(7)
        cue("POWER", "Add solar panels above the core and a flux reactor below it.")
        trigger("mirror")
        trigger("step:0")
        trigger("step:5")
        trigger("cat:power")
        take(15, still=True)
        fit(2)
        tally(8)
        trigger("step:3")
        take(9, still=True)
        drag("core", 3)
        tally(9)
        trigger("balance")
        take(30, still=True)
        trigger("balance")
        trigger("save")
        cue("INSPECTION", "Separate the modules and orbit the hull to inspect each joint.")
        trigger("split")
        trigger("clean")
        take(8, still=True)
        orbit(62, 217, 27)
        trigger("split")
        take(18, still=True)
        orbit(52, -230, 25)
        trigger("home")
        cue("ASSEMBLY", "Review the cost and commission Pathfinder in Neptune orbit.")
        trigger("apply")
        take(49, still=True)
        trigger("confirm")
        take(106)
        assert not p.is_visible("#snapConstruction")
        state = p.evaluate("JSON.parse(localStorage.getItem('ov-sol-workshop-v1'))")
        plan = state["yard"]["ships"][str(state["hull"])]
        assert plan["name"] == "Pathfinder" and plan == state["yard"]["plans"][0]
        assert len(plan["grid"]) == 32
        report["plan"] = plan
        trigger("clean")
        orbit(38, 79, -9)
        cue("LAUNCH", "Take Pathfinder into battle.")
        trigger("exit")
        take(34, still=True)
        report["launch"] = current_frame
        p.locator('#sol [data-cmd="fight"]:visible').first.evaluate("e=>e.click()")
        take(15)
        assert p.is_visible("#timer")
        p.keyboard.press("v")
        take(11)
        cue("CONTACT", "Send out recon and strike drones. Press R to fire the railgun.")

        def pilot(i):
            actions = {
                0: ["5"],
                5: ["2"],
                15: ["1"],
                24: ["r"],
                64: ["h"],
                138: ["f"],
                174: ["1"],
                191: ["r"],
                210: ["h"],
                223: ["4"],
                237: ["2"],
                248: ["1"],
            }
            if i == 130:
                cue("DEFENSE", "Press F for a flak curtain and X to brake under fire.")
            for k in actions.get(i, []):
                p.keyboard.press(k)
            if i == 24:
                p.keyboard.down("w")
            if i == 58:
                p.keyboard.up("w")
            if i == 183:
                p.keyboard.press("x")

        take(270, pilot)
        assert p.is_visible("#timer")
        report["end_time"] = p.inner_text("#timer")
        report["duration"] = elapsed / 1000
        report["title"] = "Orbital Vanguard · Foundry"
        assert len(frames) == current_frame and elapsed < 64500 and not errors, errors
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
