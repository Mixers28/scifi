"""Record an Air wing trial, --maintenance, --vector, --orbit, --drift or --pilots drill with the built game, in-game controls and sound.
Advance Chromium's clock at 24 fps to let the renderer finish each frame.
A short caption strip beneath the unmodified play area explains the orders.
Use --proof for a small storyboard. A full pass needs FFmpeg with drawtext.
"""

from browser import chrome, serve, sync_playwright
import base64
import hashlib
import json
import math
import os
import sys
import subprocess
import wave
from pathlib import Path
from datetime import datetime, timezone

vector = "--vector" in sys.argv
orbit = "--orbit" in sys.argv or vector
drift = "--drift" in sys.argv
service = "--maintenance" in sys.argv
pilots = "--pilots" in sys.argv
proof = "--proof" in sys.argv
source = Path(os.getenv("GAME_DIR", "dist"))
out = Path(
    os.getenv("VECTOR_TAKE", "scratch/vector/intercept")
    if vector
    else "scratch/orbit"
    if orbit
    else "scratch/vector"
    if drift
    else "scratch/pilots"
    if pilots
    else "scratch/maintenance"
    if service
    else "scratch/wing"
) / ("storyboard" if proof else "film")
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
        viewport={"width": 1280, "height": 720},
        device_scale_factor=1,
        reduced_motion="no-preference",
    )
    report["browser"] = browser.version
    p.set_default_timeout(33000)
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.on("console", lambda m: errors.append(m.text[:200]) if m.type == "error" else None)
    p.clock.install()
    p.add_init_script("""
    const bus=new OfflineAudioContext(1,48000*64,48000)
    window.renderBus=bus
    window.AudioContext=function(){
      return new Proxy(bus,{get(o,k){
        if(k=='currentTime')return window.captureStart?(performance.now()-window.captureStart)/1000:0
        if(k=='state')return 'running'
        return typeof o[k]=='function'?o[k].bind(o):o[k]
      }})
    }""")
    p.goto(
        serve(str(source))
        + (
            "#ambush"
            if vector
            else "#orbit"
            if orbit
            else "#drift"
            if drift
            else "#rescue-flight"
            if pilots
            else "#wing-drill"
            if service
            else "#wing"
        )
    )
    p.wait_for_selector(
        "#orbital [data-orbit=launch]"
        if orbit
        else "#courseTitle"
        if drift
        else '[data-cmd="pilotFlight"]'
        if pilots
        else "#wbOne"
        if service
        else "#awAssign"
    )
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
            if not proof or not frames or current_frame % 12 == 0 or n > 1 and i in (0, n // 2, n - 1):
                frames.append(capture(current_frame))
            else:
                frames.append(frames[-1])
        assert not errors, errors

    def center(css):
        box = p.locator(css).first.bounding_box()
        assert box, css
        return box["x"] + box["width"] / 2, box["y"] + box["height"] / 2

    def click(selector):
        target = p.locator(selector).first
        assert target.is_visible() and target.is_enabled(), selector
        target.evaluate("b=>b.click()")

    def select(selector, value):
        p.locator(selector).evaluate(
            "(b,k)=>{b.value=k;b.dispatchEvent(new Event('change',{bubbles:true}))}",
            value,
        )

    def rest(n):
        take(2)
        take(n - 2, still=True)

    def phase():
        return p.get_attribute("#awUnit0", "data-phase")

    def record():
        values = p.locator("#awUnit0").inner_text().replace("\n", " ")
        records.append(dict(frame=current_frame, phase=phase(), text=values))

    def until(stage, limit=18):
        for _ in range(limit * fps):
            if phase() == stage:
                record()
                return
            take(1)
        raise AssertionError([stage, phase(), current_frame])

    try:
        if not (pilots or drift or orbit):
            assert p.get_attribute("#awViewport", "data-renderer") == "webgl"
        if vector:
            before = p.evaluate("localStorage.getItem('ov-sol-v1')")
            p.mouse.click(8, 8)

            def flight_phase(name, limit):
                for _ in range(limit):
                    if p.get_attribute("#orbital", "data-phase") == name:
                        records.append(
                            dict(
                                frame=current_frame,
                                event=name,
                                time=p.locator(".ov-time").text_content(),
                            )
                        )
                        return
                    take(1)
                raise AssertionError((name, current_frame))

            def order(key):
                click('[data-orbit="' + key + '"]')

            cue(
                "FLEET ORBIT",
                "Drag to turn the chart. The red line tracks the enemy orbit.",
            )
            rest(26)
            x, y = center(".ov-space canvas")
            p.mouse.move(x, y)
            p.mouse.down()

            def sweep(i):
                t = math.sin(math.pi * (i + 1) / 48)
                p.mouse.move(x - 98 * t, y - 62 * t)

            take(48, sweep)
            p.mouse.up()
            p.mouse.move(8, 8)
            order("side")
            click('[data-choice=side][data-value="-1"]')
            cue(
                "BELOW",
                "The violet lines measure height below the plane. Follow the ship and its projection.",
            )
            rest(51)
            click('[data-choice=side][data-value="1"]')
            cue(
                "ABOVE",
                "Choose Above to cross from the other side. Keep Stern sweep for an aft attack.",
            )
            rest(56)
            p.keyboard.press("r")
            rest(12)
            order("launch")
            cue(
                "IN COVER",
                "Earth blocks the line of sight. Coast with the main engine off.",
            )
            take(102)
            assert p.locator("[data-reading=power]").text_content() == "Off"
            cue(
                "LOW PASS",
                "Gravity bends the flight path by 103 degrees before ignition.",
            )
            take(94)
            cue(
                "SIGHT",
                "The green mark is where the fleet can first see past the limb of Earth.",
            )
            take(74)
            assert "Line of sight" in p.locator(".ov-clock").text_content()
            cue(
                "INTERCEPT",
                "Both ships keep moving. The orange diamond marks the start of the flip.",
            )
            flight_phase("cue", 70)
            cue(
                "FLIP CUE",
                "Time holds here. Press X to turn and brake onto the intercept.",
            )
            rest(53)
            p.keyboard.press("x")
            cue(
                "ROTATION",
                "The carrier turns 154 degrees while its velocity keeps carrying it forward.",
            )
            take(88)
            cue(
                "BRAKING",
                "The engine fires against the approach velocity. Watch the relative speed fall.",
            )
            for _ in range(120):
                if p.locator('[data-orbit="finish"]').is_visible():
                    break
                take(1)
            assert p.locator('[data-orbit="finish"]').is_visible()
            cue(
                "BURN END",
                "Cut early to dive faster or let the engine finish the burn.",
            )
            flight_phase("arrived", 210)
            assert p.get_attribute("[data-orbit=pair]", "aria-pressed") == "true"
            assert "Behind the fleet" in p.locator(".ov-report").text_content()
            cue(
                "AFT ENTRY",
                "The carrier is 118 km above the fleet plane and descending toward the enemy.",
            )
            rest(60)
            order("engage")
            take(3)
            assert p.get_attribute("#sortie", "data-approach") == "aft"
            assert p.get_attribute("#sortie", "data-gravity") == "earth"
            assert "Hidden aft" in p.locator("#signal").text_content()
            cue(
                "SILENT RUN",
                "Position and speed carry into battle. The blue dashes predict free fall.",
            )
            take(56)
            click("#cmd0")
            click("#cmd1")
            cue(
                "FIRST STRIKE",
                "Fire a salvo from the blind side. A hit will reveal the carrier.",
            )
            take(72)
            click("#cmd4")
            click("#cmd6")
            click("#rate")
            cue(
                "PURSUIT",
                "In the moving battle frame, gravity pulls differently on each ship and round.",
            )
            take(74)
            cue(
                "CONTACT",
                "Watch the last contacts close as the carrier crosses the orbital plane.",
            )
            for i in range(225):
                if p.locator("#solDialog").is_visible():
                    break
                if i % 15 == 0:
                    for key in [0, 1, 2, 6]:
                        b = p.locator("#cmd" + str(key))
                        if b.is_enabled() and "ready" in b.inner_text().lower():
                            order_button = "#cmd" + str(key)
                            click(order_button)
                take(1)
            result = p.locator("#solDialog").text_content()
            assert "Fleet intercepted" in result, result[:140]
            records.append(
                dict(
                    frame=current_frame, event="exercise complete", result=result[:166]
                )
            )
            cue(
                "DRILL COMPLETE",
                "Return to the map for a campaign intercept. Training leaves your save intact.",
            )
            rest(52)
            assert before == p.evaluate("localStorage.getItem('ov-sol-v1')")
        elif orbit:

            def at(selector, phrase, limit=260):
                for _ in range(limit):
                    label = p.locator(selector).first.text_content()
                    if phrase in label:
                        records.append(dict(frame=current_frame, element=selector, value=label))
                        return
                    take(1)
                raise AssertionError((selector, phrase, current_frame))

            before = p.evaluate("localStorage.getItem('ov-sol-v1')")
            p.mouse.click(8, 8)
            cue("INTERCEPT", "Meet the L1 Array at the green cross. Its current position is the diamond.")
            rest(70)
            select("[data-course=side]", "-1")
            click("[data-orbit=flyby]")
            at(".ov-gain", "-0.66")
            cue("LEADING PASS", "Pass ahead of Luna to shed 0.66 km/s in the Earth frame.")
            rest(62)
            select("[data-course=side]", "1")
            at(".ov-gain", "+0.53")
            cue("TRAILING PASS", "Pass behind Luna to pick up speed. The orange diamond marks the flip.")
            rest(61)
            click("[data-orbit=launch]")
            cue("DEPARTURE", "Thrust changes velocity. The dashed purple line predicts free fall.")
            at(".ov-clock p", "Reorienting")
            cue("APPROACH", "The bow turns while the carrier keeps moving toward the Moon.")
            at(".ov-clock p", "Luna flyby")
            assert p.locator("[data-reading=power]").text_content() == "Off"
            cue("ENGINES OFF", "Watch the altitude. The chart follows Luna as the carrier draws close.")
            at(".ov-clock p", "608 km", 175)
            cue("GRAVITY ASSIST", "Lunar gravity bends the path. The ship leaves faster than it arrived.")
            at(".ov-transfer", "+0.53")
            cue("OUTBOUND", "The carrier now aims for the future position of the moving port.")
            at(".ov-phase", "Flip now")
            cue("FLIP CUE", "The clock holds before ignition. Coasting would miss by about 48,500 km.")
            rest(75)
            p.keyboard.press("x")
            cue("ROTATE", "Press X to flip. The white marker tracks velocity as the bow turns.")
            at(".ov-clock p", "Braking burn")
            cue("BRAKE", "The drive fires in the new direction to match the port velocity.")
            at(".ov-phase", "Velocity matched")
            cue("RENDEZVOUS", "In a campaign, choose Dock to advance the clock and save the flight.")
            rest(75)
            assert before == p.evaluate("localStorage.getItem('ov-sol-v1')")
        elif drift:

            def read(selector):
                return p.locator(selector).first.text_content().strip()

            def await_text(selector, phrase, limit):
                for _ in range(limit):
                    if p.locator(selector).count() and phrase in read(selector):
                        records.append(
                            dict(
                                frame=current_frame,
                                element=selector,
                                value=read(selector),
                            )
                        )
                        return
                    take(1)
                raise AssertionError((selector, phrase, current_frame))

            assert "orbit" in read("#cameraSwitch").lower()
            before = p.evaluate("localStorage.getItem('ov-sol-v1')")
            cue("MAIN DRIVE", "Hold W to make a short burn between the rocks.")
            take(33)
            p.keyboard.down("w")
            take(23)
            p.keyboard.up("w")
            p.keyboard.press("n")
            cue(
                "COAST",
                "Turn the hull with the jets. The blue track keeps going straight.",
            )
            take(6)
            initial_speed = read("#vecSpeed")
            p.keyboard.down("d")
            p.keyboard.down("ArrowUp")
            take(5)
            p.keyboard.up("ArrowUp")
            take(11)
            p.keyboard.up("d")
            take(23)
            assert read("#vecSpeed") == initial_speed
            records.append(dict(frame=current_frame, speed=initial_speed, stop=read("#vecStop")))
            cue("FLIP", "Press X to point against the drift, then burn off the speed.")
            p.keyboard.press("x")
            await_text("#courseTitle", "Match", 168)
            take(25)
            cue("APPROACH", "The wreck is moving. Approach aims to match its velocity.")
            click("#approach")
            take(82)
            cue(
                "BRAKING",
                "The blue cross predicts where a flip and burn will stop the ship.",
            )
            take(87)
            cue("RENDEZVOUS", "Match the wreck within 4 u/s and hold for 1.6 seconds.")
            await_text("#modalHeading", "Velocity matched", 410)
            take(51)
            cue(
                "SECOND RUN",
                "Turn toward a rock and accelerate. Amber marks a predicted impact.",
            )
            click('[data-cmd="retry"]')
            take(16)
            p.keyboard.down("d")
            take(7)
            p.keyboard.up("d")
            take(13)
            p.keyboard.down("w")
            await_text("#vecSubject", "Contact", 50)
            await_text("#signal", "Impact at", 83)
            p.keyboard.up("w")
            cue(
                "CONTACT",
                "The bow clips the rock. Both objects change speed and direction.",
            )
            take(75)
            assert p.evaluate("localStorage.getItem('ov-sol-v1')") == before
        elif pilots:

            def pilot_record(event):
                state = p.evaluate("JSON.parse(sessionStorage.getItem('ov-sol-pilot-drill-v1'))")
                crew = state.get("pilots", [])
                records.append(dict(frame=current_frame, event=event, day=state["day"], pilots=crew))
                return crew

            def wait_for(expression, limit=400):
                for _ in range(limit):
                    if p.evaluate(expression):
                        return
                    take(1)
                raise AssertionError([expression, current_frame])

            cue(
                "SATURN",
                "Echo flies Shrike 02. The bridge crew will handle the carrier.",
            )
            p.mouse.click(*center(".prTutorial"))
            p.mouse.move(8, 8)
            rest(62)
            click('[data-cmd="pilotFlight"]')
            cue(
                "SCRAMBLE",
                "The Phalanx opens its hull ports and launches three fighters.",
            )
            take(131)
            assert "ORBIT" in p.locator("#cameraSwitch").inner_text()
            cue("INTERCEPT", "Follow Echo through the first pass under enemy fire.")
            wait_for("!!document.querySelector('#awSAR[data-phase=signal]')")
            assert p.is_visible("#ordersPaused") and p.is_visible("#awRescue")
            assert "Echo" in p.locator("#awBeacon").text_content()
            cue("EJECTION", "Shrike 02 is gone. Echo’s capsule is still broadcasting.")
            rest(62)
            click("#awRescue")
            cue("RESCUE", "Send the Ibis drone to match the capsule’s drift.")
            wait_for("!!document.querySelector('#awSAR[data-phase=return]')")
            cue("CAPTURE", "The arms lock. Echo is safe, even if the fleet withdraws.")
            wait_for("!document.querySelector('#awSAR:not([hidden])')")
            cue(
                "ESCORT",
                "With Echo back aboard, the other fighters finish the engagement.",
            )
            click("#rate")
            wait_for("!!document.querySelector('.prLog.rescued')")
            assert pilot_record("victory")[2] == [-1, 20, 1, 1, 1, 18]
            p.locator(".prLog.rescued").evaluate('b=>b.scrollIntoView({block:"center"})')
            cue("DEBRIEF", "Two promotions. Echo keeps all 20 XP from the battle.")
            rest(76)
            cue("WRECKAGE", "Send salvage drones for alloy and intact hull kits.")
            click('[data-cmd="recover"]')
            take(40)
            p.keyboard.press("p")
            cue("RESERVE", "Hana “Echo” Sato needs a new interceptor.")
            rest(66)
            click('[data-pr="build"]')
            cue(
                "SALVAGE",
                "A salvaged hull kit reduces the alloy needed for a replacement.",
            )
            take(34)
            click("#wbKit")
            rest(37)
            click("#wbOne")
            rest(41)
            cue(
                "REBUILD",
                "Shrike 02 is rebuilt to spec. A relief pilot takes the cockpit.",
            )
            click("#awConfirm")
            take(56)
            assert pilot_record("replacement")[3][0] == 18
            click("#wbDone")
            cue(
                "ASSIGN",
                "Give Echo the new fighter. The relief pilot moves to reserve.",
            )
            rest(68)
            click('[data-pr="assign"]')
            cue(
                "ON DUTY",
                "Same pilot, new craft. Five more XP will earn Echo a promotion.",
            )
            rest(84)
            assert pilot_record("assigned")[2] == [18, 20, 1, 1, 1, -1]
        elif service:

            def bench(step):
                click(f'[data-air="{step}"]')

            def work_order():
                click("#wbOne")
                rest(29)
                click("#awConfirm")
                take(29)
                rest(10)

            def readiness():
                rows = p.locator(".wbCraft").evaluate_all("items=>items.map(d=>d.dataset.state)")
                records.append(dict(frame=current_frame, states=rows))
                return rows

            assert readiness() == ["damaged", "grounded", "lost"]
            cue("SATURN", "Two fighters came back damaged. Shrike 02 was lost.")
            x, y = center("#awViewport")
            p.mouse.move(x, y)
            p.mouse.down()
            take(
                54,
                lambda i: p.mouse.move(
                    x - 92 * (1 - math.cos((i + 1) * math.pi / 54)),
                    y + 38 * math.sin((i + 1) * math.pi / 54),
                ),
            )
            p.mouse.up()
            p.mouse.move(5, 5)
            cue("CARRIER", "Spend one alloy to repair Peregrine 01 on board Phalanx.")
            bench("site:carrier")
            rest(26)
            work_order()
            assert readiness() == ["ready", "grounded", "lost"]
            bench("view:home")
            bench("inspect:1")
            cue(
                "GROUNDED",
                "Shrike 01 is below the 35% launch threshold. Send it to the yard.",
            )
            rest(26)
            bench("site:yard")
            rest(15)
            work_order()
            assert readiness() == ["ready", "ready", "lost"]
            bench("inspect:2")
            cue("BLUEPRINT", "An empty berth keeps the lost craft’s original design.")
            rest(22)
            p.mouse.move(x, y)
            p.mouse.down()
            take(
                44,
                lambda i: p.mouse.move(
                    x + 64 * (1 - math.cos((i + 1) * math.pi / 44)),
                    y + 28 * math.sin((i + 1) * math.pi / 44),
                ),
            )
            p.mouse.up()
            p.mouse.move(5, 5)
            bench("view:home")
            cue(
                "SALVAGE",
                "A captured hull kit takes two alloy off the replacement cost.",
            )
            rest(18)
            click("#wbKit")
            rest(39)
            click("#wbOne")
            rest(30)
            cue(
                "REBUILD",
                "The yard fits the new interceptor with its original weapons and drive.",
            )
            click("#awConfirm")
            take(31)
            rest(34)
            assert readiness() == ["ready"] * 3
            state = p.evaluate("JSON.parse(sessionStorage.getItem('ov-sol-wing-drill-v1'))")
            assert state["yard"]["frames"] == 2 and "airDamage" not in state
            cue("PATROL", "Four days later the whole wing is back on the flight line.")
            click("#wbDone")
            take(24)
            click('[data-cmd="fight"]')
            take(26)
            assert phase() == "ready"
            record()
            click("#awUnit2")
            click("#awFollow")
            click("#awAll")
            take(18)
            click('[data-cmd="rate"]')
            click('[data-cmd="rate"]')
            cue("RELAUNCH", "Follow the replacement Shrike through the carrier port.")
            click("#awLaunch")
            until("launch")
            until("attack")
            take(49)
            assert p.get_attribute("#awUnit2", "data-phase") == "attack"
            cue(
                "CONTACT",
                "All three craft are back in combat. Recall early to protect them.",
            )
            click('[data-cmd="rate"]')
            take(65)
            record()
        else:
            cue("DESIGN", "Choose a fighter, its wings, weapons, engine and equipment.")
            x, y = center("#awViewport")
            p.mouse.move(x, y)
            p.mouse.down()
            take(
                52,
                lambda i: p.mouse.move(
                    x - 106 * (1 - math.cos((i + 1) * math.pi / 52)),
                    y + 32 * math.sin((i + 1) * math.pi / 52),
                ),
            )
            p.mouse.up()
            p.mouse.move(4, 5)
            click('[data-air="view:home"]')
            p.locator("#awName").evaluate(
                "e=>{e.value='Aster';e.dispatchEvent(new Event('input',{bubbles:true}))}"
            )
            click('[data-air="paint:3"]')
            cue("ASSIGN", "Save Aster and assign one copy to Leviathan-L.")
            rest(15)
            click("#awSave")
            rest(15)
            click("#awAssign")
            rest(28)
            select("#awPlans", "p2")
            cue("GUNSHIP", "Add a torpedo gunship to the two remaining berths.")
            rest(17)
            click("#awAssign")
            rest(38)
            click("#awTest")
            cue("TRIAL", "Follow Aster in a free trial above Earth.")
            take(33)
            assert phase() == "ready"
            record()
            # Half speed at the launch rail.
            speed = '[data-cmd="rate"]'
            click(speed)
            click(speed)
            click("#awLaunch")
            cue("LAUNCH", "Both craft leave through ports in the hull.")
            until("launch")
            until("attack")
            take(29)
            click(speed)
            cue(
                "ATTACK",
                "Watch the hull and magazine bars as Aster fires its railguns.",
            )
            until("return")
            cue(
                "RECOVERY",
                "Low hull or empty magazines bring a craft home automatically.",
            )
            until("dock")
            click(speed)
            click(speed)
            cue("DOCK", "Match velocity, retract the wings and glide into the port.")
            until("service")
            click(speed)
            cue("SERVICE", "The deck crew repairs the hull and refills the magazine.")
            until("ready")
            assert "100%" in records[-1]["text"] and "8/8" in records[-1]["text"]
            take(21)
            click("#awCycle")
            cue("RELAUNCH", "Auto sends the same fighter back out at full strength.")
            until("launch")
            until("attack")
            take(58)
            click("#awRecall")
            cue("RECALL", "Recall cancels automatic launches and brings the wing home.")
            until("return")
            until("dock")
            until("service")
            take(33)
        report["duration"] = elapsed / 1000
        assert elapsed < 55000 and not errors
        print(current_frame, report["duration"], "seconds", flush=True)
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

    except Exception:
        print("Stopped", current_frame, errors[:2], flush=True)
        capture(99999)
        raise
    finally:
        browser.close()


if proof:
    sys.exit(0)

# Keep all gameplay pixels and add a narrow explanatory strip below.
mono = "node_modules/@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-500-normal.woff2"
body = "node_modules/@fontsource-variable/space-grotesk/files/space-grotesk-latin-wght-normal.woff2"
divider = 289 if orbit else 235
effects = [
    "pad=1280:800:0:0:color=0x071420",
    "drawbox=x=0:y=720:w=1280:h=2:color=0x223849:t=fill",
    "drawbox=x=28:y=741:w=3:h=38:color=0xFF9448:t=fill",
    f"drawbox=x={divider}:y=741:w=1:h=38:color=0x365166:t=fill",
]
metadata = [
    ";FFMETADATA1",
    "title=Orbital Vanguard | "
    + ("3D fleet intercept" if vector else "Orbital flight" if orbit else "Drift run" if drift else "Pilot rescue" if pilots else "Wing service" if service else "Air Wing"),
    "artist=Orbital Vanguard",
]
for i, cue in enumerate(cues):
    start = cue["frame"]
    end = cues[i + 1]["frame"] if i + 1 < len(cues) else len(frames)
    text = cue["caption"]
    title = f"{i + 1:02d} / " + cue["label"]
    active = f"enable='between(n,{start},{end - 1})'"
    effects += [
        f"drawtext=expansion=none:fontfile={mono}:text='{title}':x=49:y=760-th/2:fontcolor=0xffa365:fontsize=19:{active}",
        f"drawtext=expansion=none:fontfile={body}:text='{text}':x={divider + 24 if orbit else 267}:y=760-th/2:fontcolor=0xeeffff:fontsize={22 if orbit else 23}:{active}",
    ]
    metadata += [
        "[CHAPTER]",
        f"TIMEBASE=1/{fps}",
        f"START={start}",
        f"END={end}",
        f"title={cue['label'].title()}",
    ]
(out / "chapters.txt").write_text("\n".join(metadata) + "\n")
command = [
    "ffmpeg",
    "-y",
    "-v",
    "error",
    "-f",
    "image2pipe",
    "-framerate",
    str(fps),
    "-c:v",
    "mjpeg",
    "-i",
    "-",
    "-i",
    str(out / "game.wav"),
    "-f",
    "ffmetadata",
    "-i",
    str(out / "chapters.txt"),
    "-map",
    "0:v",
    "-map",
    "1:a",
    "-map_metadata",
    "2",
    "-map_chapters",
    "2",
    "-af",
    f"afade=t=out:st={report['duration'] - 0.75}:d=0.75",
    "-vf",
    ",".join(effects),
    "-c:v",
    "libx264",
    "-crf",
    "17",
    "-preset",
    "fast",
    "-pix_fmt",
    "yuv420p",
    "-threads",
    "3",
    "-c:a",
    "aac",
    "-b:a",
    "144k",
    "-movflags",
    "+faststart",
    str(
        out
        / (
            "Orbital-Vanguard-Fleet-Intercept.mp4"
            if vector
            else "Orbital-Vanguard-Orbital-Flight.mp4"
            if orbit
            else "Orbital-Vanguard-Drift-Run.mp4"
            if drift
            else "Orbital-Vanguard-Pilot-Rescue.mp4"
            if pilots
            else "Orbital-Vanguard-Wing-Service.mp4"
            if service
            else "Orbital-Vanguard-Air-Wing.mp4"
        )
    ),
]
with subprocess.Popen(command, stdin=subprocess.PIPE) as ff:
    for image in frames:
        ff.stdin.write((out / image).read_bytes())
    ff.stdin.close()
    assert ff.wait() == 0
