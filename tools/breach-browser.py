"""Test the new fire-control and recovery loop with real input on isolated origins."""

from pathlib import Path
import json
import os
import sys
import hashlib
from browser import chrome, serve, sync_playwright

root = Path(os.getenv("GAME_DIR", "dist"))
ev = Path(os.getenv("EVIDENCE", "game-dev/slices/recovery/evidence"))
work = Path(os.getenv("YARD_WORK", "scratch/breach/exported"))
for path in (ev, work):
    path.mkdir(exist_ok=True, parents=True)
url = serve(str(root))
digest = hashlib.sha256((root / "index.html").read_bytes()).hexdigest()


def run(browser, mode):
    mobile = "phone" in mode
    lite = "lite" in mode
    p = browser.new_page(
        viewport=dict(width=390, height=844) if mobile else dict(width=1440, height=900),
        is_mobile=mobile,
        has_touch=mobile,
        accept_downloads=True,
    )
    p.set_default_timeout(24000)
    errors, shots = [], []
    result = {
        "mode": mode,
        "sha256": digest,
        "engine": browser.version,
        "captures": shots,
        "errors": errors,
    }
    p.on("pageerror", lambda e: errors.append(str(e.stack)[:550]))
    p.on("console", lambda e: errors.append(e.text[:250]) if e.type == "error" else None)
    p.on(
        "request",
        lambda r: errors.append("external " + r.url[:100])
        if r.url.startswith("http") and not r.url.startswith(url)
        else None,
    )

    def click(selector):
        target = p.locator(selector + ":visible").first
        target.tap() if mobile else target.click()

    def fc(key):
        click('[data-fc="' + key + '"]')

    def snap(key):
        click('[data-snap="' + key + '"]')

    def cmd(key):
        click(
            ("#solPanel " if p.locator("#solDialog[open]").count() else "#sol ")
            + '[data-cmd="'
            + key
            + '"]'
        )

    def hit(key):
        click('[data-yd="' + key + '"]')

    def shot(tag, ms=300):
        p.wait_for_timeout(ms)
        name = mode + "-" + tag
        p.screenshot(path=ev / (name + ".png"))
        print(name, flush=True)
        assert not errors, errors
        shots.append(name)

    def state(sandbox=False):
        return p.evaluate(
            "key=>JSON.parse(localStorage.getItem(key))", "ov-sol-workshop-v1" if sandbox else "ov-sol-v1"
        )

    def go(route):
        p.goto(url + "?check=" + mode + "_" + route.replace("/", "_") + "#" + route)
        p.wait_for_selector("#sol")

    def verify_scope():
        p.wait_for_selector("#fireControl[open]")
        assert p.locator(".scopeRender").evaluate('(c)=>!!c.getContext("webgl2")') != lite
        assert p.locator(".fcItem").count() == 6
        assert p.locator(".fcItem[aria-pressed=true]").get_attribute("data-fc") == "pick:5"
        assert "drive" in p.inner_text(".fcRead").lower()

    def ready():
        p.wait_for_selector('#snapScene[data-renderer="' + ("canvas" if lite else "webgl") + '"]')

    def play():
        go("breach")
        verify_scope()
        start = state()
        shot("fire-control")
        for i in [4, 3, 2, 1, 5]:
            fc("pick:" + str(i))
            assert p.locator(".fcItem[aria-pressed=true]").get_attribute("data-fc") == "pick:" + str(i)
        fc("next")
        assert "02" in p.inner_text(".fcTarget")
        fc("prev")
        if not lite:
            fc("explode")
            shot("separate")
            fc("explode")
        fc("ship")
        shot("flagship")
        assert p.locator(".fcItem").count() == 5
        fc("enemy")
        fc("pick:5")
        assert state() == start
        fc("go")
        for key in ["5", "1", "2"]:
            p.keyboard.press(key)
        p.wait_for_function(
            "document.querySelector('#subTarget').innerText.toLowerCase().includes('hull')", timeout=28500
        )
        cmd("inspectSystems")
        shot("severed")
        if "Detached" in p.inner_text(".fcList"):
            assert len(p.locator(".fcItem.lost").all()) >= 3
        fc("go")
        cmd("rate")
        p.wait_for_selector("#solDialog[open]", timeout=65000)
        assert "orbit secured" in p.inner_text("#modalHeading").lower(), p.inner_text("#solPanel")
        shot("victory")
        before = state()
        bag = before["crates"]["earth"]
        result["intact"] = bag
        assert bag.get("boost", 0) > 0 and bag.get("strike", 0) > 0
        assert not before.get("yard")
        p.reload()
        p.wait_for_selector("#sol")
        assert state() == before
        shot("wreck-save")
        if not mobile:
            cmd("menu")
            cmd("codes")
            (ev / "pending-salvage.ov").write_text(p.input_value("#solCode"))
            p.reload()
            p.wait_for_selector("#sol")
            assert state() == before
        if mobile:
            cmd("recover")
            p.wait_for_function("!JSON.parse(localStorage.getItem('ov-sol-v1')).wreck.earth")
            shot("collected")
            cmd("repairs:0")
            p.locator('[data-dc="dock"]').click()
            p.locator('[data-dc="skip"]').click()
            assert "damage" not in state()
            cmd("close")
            cmd("yard")
            click(
                "#yardInventory button"
                if p.locator("#yardInventory button").count()
                else "[data-yd=manifest]"
            )
            hit("pick:boost")
        else:
            cmd("salvage")
            cmd("approach")
            cmd("rate")
            p.wait_for_selector("#solDialog[open]", timeout=48000)
            shot("recovered")
            cmd("yard:fit-boost")
            if p.locator(".dcRoom").count():
                p.locator('[data-dc="dock"]').click()
                p.locator('[data-dc="skip"]').click()
                assert "damage" not in state()
                cmd("yard:fit-boost")
        p.wait_for_selector("#yardApply")
        recovered = state()
        assert "crates" not in recovered and "earth" not in recovered["wreck"]
        assert recovered["yard"]["made"] == bag
        shot("storage")
        assert "storage" in p.inner_text('[data-yd="equip:boost"]').lower()
        click("#yardApply")
        assert "· 0 alloy · 0 cores" in p.inner_text("#yardConfirm .ydBill").lower()
        hit("confirm")
        installed = state()
        assert installed["yard"]["ships"]["0"]["engine"] == "boost"
        assert installed["alloy"] == recovered["alloy"]
        shot("refitted")
        result["spare_used"] = "boost"
        result["first_ship"] = installed["yard"]["ships"]["0"]
        p.reload()
        assert state() == installed

    try:
        if "combat" in mode:
            play()
        else:
            additional(mode, p, go, ready, shot, click, cmd, fc, snap, state, result, verify_scope, lite)
        assert not errors, errors
        (ev / (mode + ".json")).write_text(json.dumps(result, indent=2) + "\n")
    except BaseException:
        p.screenshot(path=work / (mode + "-failure.png"))
        print("errors:", errors[:5], "\n", p.locator("body").inner_text()[-840:], flush=True)
        raise
    finally:
        p.close()


def additional(mode, p, go, ready, shot, click, cmd, fc, snap, state, result, verify_scope, lite):
    if mode.startswith("starter"):
        folder = Path("examples/breach")
        go("")
        before = json.loads((folder / "Magpie.json").read_text())
        plan = json.loads((folder / "Magpie.ovhull").read_text())
        cmd("menu")
        if "phone" in mode:
            cmd("codes")
            p.fill("#solCode", (folder / "Magpie.txt").read_text().strip())
            cmd("reviewCode")
        else:
            with p.expect_file_chooser() as chooser:
                cmd("import")
            chooser.value.set_files(folder / "Magpie.json")
        cmd("confirmRestore")
        assert state() == before
        cmd("yard")
        click('[data-yd="plans"]')
        click('[data-yd="load:0"]')
        ready()
        assert p.input_value("#snapName") == "Magpie"
        assert p.inner_text("#snapCount").split("/")[0].strip() == "8"
        assert p.is_enabled("#snapApply")
        shot("draft", 720)
        if not lite:
            snap("clean")
            p.mouse.move(0, 0)
            shot("clean", 1250)
            snap("clean")
        snap("apply")
        quote = p.inner_text("#snapDialog .ydBill").lower()
        assert quote == "8 days · 24 alloy · 0 cores", quote
        shot("price")
        snap("confirm")
        p.wait_for_selector("#snapConstruction", state="hidden")
        after = state()
        assert after["hull"] == 4
        assert after["yard"]["ships"]["4"] == plan
        assert after["yard"]["made"] == {"boost": 1, "strike": 1}
        assert after["cores"] == 3 and after["day"] == before["day"] + 8
        shot("launched")
        if not lite:
            snap("plans")
            with p.expect_download(timeout=66000) as file:
                snap("file")
            target = work / "Magpie.ovhull"
            file.value.save_as(target)
            assert json.loads(target.read_text()) == plan
            snap("back")
            with p.expect_download(timeout=72000) as geometry:
                snap("export")
            target = work / "Magpie.glb"
            geometry.value.save_as(target)
            result.update(model=hashlib.sha256(target.read_bytes()).hexdigest())
        p.reload()
        p.wait_for_selector("#sol")
        assert state() == after
        result.update(quote=quote, parts=8, ship=plan, preserved=after["cores"])
        return
    if mode.startswith("clicks"):
        go("")
        cmd("planAttack")
        verify_scope()
        assert p.locator("[data-fc=watch]").get_attribute("aria-pressed") == "true"
        fc("watch")
        assert p.locator("[data-fc=watch]").get_attribute("aria-pressed") == "false"
        p.keyboard.press("j")
        assert p.locator("[data-fc=watch]").get_attribute("aria-pressed") == "true"

        def pick_by_marker(i):
            fc("pick:" + str(i))
            p.wait_for_timeout(85)
            pos = p.locator(".scopeCross").bounding_box()
            fc("pick:0")
            x = pos["x"] + pos["width"] / 2
            y = pos["y"] + pos["height"] / 2
            if "phone" in mode:
                p.touchscreen.tap(x, y)
            else:
                p.mouse.click(x, y)
            tag = p.locator(".fcItem[aria-pressed=true]").get_attribute("data-fc")
            return tag

        actual = []
        for i in [1, 2, 4, 5]:
            actual.append(pick_by_marker(i))
        print("Picked by model:", actual, flush=True)
        result["picks"] = actual
        shot("pick")
        assert actual == ["pick:1", "pick:2", "pick:4", "pick:5"]
        box = p.locator(".scopeRender").bounding_box()
        x, y = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
        p.mouse.move(x, y)
        p.mouse.down()
        p.mouse.move(x + 95, y + 55, steps=7)
        p.mouse.up()
        shot("orbit")
        assert p.locator(".fcItem[aria-pressed=true]").get_attribute("data-fc") == "pick:5"
        fc("home")
        fc("go")
        p.keyboard.press("Space")
        assert p.locator("#trackTarget").get_attribute("aria-pressed") == "true"
        cmd("watch")
        assert p.locator("#trackTarget").get_attribute("aria-pressed") == "false"
        p.keyboard.press("Escape")
        cmd("leave")
        shot("map")
        return
    if mode.startswith("wounds"):
        go("workshop/calypso")
        ready()
        before = state(True)
        snap("test")
        p.wait_for_function(
            """()=>{const n=document.querySelector('#scopeState');return n && n.innerText.includes('damaged')}""",
            timeout=45000,
        )
        cmd("inspectSystems")
        fc("ship")
        shot("wound")
        assert p.locator(".fcItem.hurt:not(.lost)").count()
        fc("repair")
        assert "queued" in p.inner_text(".fcFooter").lower()
        selected = p.locator(".fcItem[aria-pressed=true]").get_attribute("data-fc")
        shot("priority")
        fc("go")
        p.wait_for_function("()=>document.querySelector('#cmd2 small')?.textContent.endsWith('s')")
        shot("repairing", 420)
        p.keyboard.press("i")
        fc("ship")
        if p.locator('[data-fc="' + selected + '"]').is_enabled():
            fc(selected)
        shot("repair-status")
        fc("go")
        cmd("rate")
        p.wait_for_selector("#solDialog[open]", timeout=65000)
        assert "trial" in p.inner_text("#modalHeading").lower()
        shot("report")
        assert "affected" in p.inner_text(".lossReport summary")
        row = p.locator(".lossReport button").first
        expected = row.locator("b").inner_text().split(" · ")[0]
        row.click()
        ready()
        assert p.locator("#snapStress").get_attribute("aria-pressed") == "true"
        assert p.inner_text("#snapSelected strong").lower() == expected.lower(), (
            p.inner_text("#snapSelected strong"),
            expected,
        )
        assert p.input_value("#snapName") == "Calypso"
        assert state(True) == before and state() is None
        result["mount"] = expected
        shot("return")
        return
    if mode.startswith("impact"):
        go("workshop/calypso")
        ready()
        old = state(True)
        snap("stress")
        snap("manifest")
        snap("select:16879")
        shot("selected")
        snap("impact")
        p.wait_for_selector("#mount")
        assert "9 more detached" in p.inner_text("#dockStatus"), p.inner_text("#dockStatus")
        assert "8 / 18" in p.inner_text("#partCount")
        assert "Maneuvering jets" in p.inner_text("#impactPower")
        assert p.locator(".sfHitView canvas").evaluate("c=>!!c.getContext('webgl2')") != lite
        shot("break")
        if not lite:
            click("#separate")
            assert p.locator("#separate").get_attribute("aria-pressed") == "true"
        click("#restoreHull")
        assert "18 / 18" in p.inner_text("#partCount")
        assert p.locator('[data-snap="confirm"]').is_disabled()
        assert "Sphere" in p.locator("#mount option:checked").text_content()
        shot("reset")
        click("#testHit")
        assert "8 / 18" in p.inner_text("#partCount")
        snap("back")
        ready()
        assert p.is_hidden("#snapDialog")
        assert p.locator("#snapStage .snapRender").count() == 1
        assert "18 / 48" in p.inner_text("#snapCount")
        assert p.is_disabled("#snapUndo")
        shot("close")
        p.keyboard.press("k")
        assert "8 / 18" in p.inner_text("#partCount")
        if "bounds" in mode:
            result["layouts"] = []
            for w, h in [
                (1920, 1080),
                (1280, 720),
                (1024, 768),
                (834, 1194),
                (844, 390),
                (700, 375),
                (568, 320),
                (640, 320),
                (390, 844),
                (360, 720),
                (320, 568),
            ]:
                p.set_viewport_size({"width": w, "height": h})
                p.wait_for_timeout(220)
                r = p.evaluate("""()=>{
                   const section = document.querySelector('#snapDialog>section')
                   const parts=[section,...section.querySelectorAll('button, .sfHitPanel, .sfHitName, .sfHitView, .sfImpact, #equipment')]
                   return {overflow:parts.filter(el=>el.clientWidth && el.scrollWidth>el.clientWidth+2).map(el=>[el.id||el.outerHTML.slice(0,47),el.clientWidth,el.scrollWidth]),scroll:section.scrollHeight-section.clientHeight}
                }""")
                print(w, h, r, flush=True)
                result["layouts"].append([w, h, r])
                shot(str(w), 40)
            assert not any(x[2]["overflow"] or x[2]["scroll"] for x in result["layouts"])
            p.set_viewport_size({"width": 390, "height": 844})
        snap("confirm")
        ready()
        assert "8 / 48" in p.inner_text("#snapCount")
        assert p.is_disabled("#snapTest")
        shot("rebuild")
        snap("undo")
        assert "18 / 48" in p.inner_text("#snapCount")
        assert p.is_enabled("#snapTest")
        snap("redo")
        assert "8 / 48" in p.inner_text("#snapCount")
        snap("undo")
        snap("manifest")
        snap("select:15855")
        p.keyboard.press("k")
        assert "18 / 18" in p.inner_text("#partCount")
        assert p.is_enabled("#testHit")
        shot("critical")
        click("#testHit")
        assert "8 / 18" in p.inner_text("#partCount")
        p.select_option("#mount", index=2)
        click("#testHit")
        assert int(p.inner_text("#partCount").split("/")[0]) < 8
        p.keyboard.press("Escape")
        ready()
        assert p.is_hidden("#snapDialog")
        shot("restored")
        assert state(True) == old and state() is None
        result.update(undo=True, closed=True, branch=9, rebuilt=8, no_write=True)
        return
    if mode.startswith("brace"):
        go("workshop/calypso")
        ready()
        before = state(True)
        snap("tool:truss")
        snap("step:4")
        snap("step:1")
        snap("stress")
        snap("manifest")
        snap("select:16879")
        p.wait_for_function(
            "document.querySelector('#snapHint').textContent.includes('No other parts detach')"
        )
        shot("reinforced")
        p.locator("#snapName").fill("Calypso II")
        p.locator("#snapName").blur()

        def save_plan(label):
            snap("plans")
            with p.expect_download() as file:
                snap("file")
            path = work / (mode + "-" + label + ".ovhull")
            file.value.save_as(path)
            snap("back")
            return json.loads(path.read_text())

        normal = save_plan("hand")
        assert normal == json.loads(Path("models/breach/Calypso-II.ovhull").read_text()), normal
        go("workshop/calypso-ii")
        ready()
        assert save_plan("preset") == normal
        assert state(True) == before and state() is None
        assert p.is_enabled("#snapTest") and p.is_enabled("#snapApply")
        result.update(parts=20, extra_trusses=2, matched_blueprint=True)
        snap("test")
        p.wait_for_selector("#timer", state="attached")
        shot("trial", 900)
        p.keyboard.press("Escape")
        cmd("backYard")
        ready()
        assert p.input_value("#snapName") == "Calypso II"
        assert state(True) == before
        return
    if mode.startswith("stress"):
        go("workshop/calypso")
        ready()
        snap("stress")
        assert p.locator("#snapStress").get_attribute("aria-pressed") == "true"
        shot("risks")
        snap("manifest")
        assert "Releases 9" in p.inner_text(".sfList")
        shot("map")
        snap("select:16879")
        p.wait_for_function("document.querySelector('#snapHint').textContent.includes('releases 9')")
        shot("nine")
        p.keyboard.press("b")
        assert p.locator("#snapStress").get_attribute("aria-pressed") == "false"
        snap("manifest")
        snap("select:14831")
        p.keyboard.press("b")
        p.wait_for_function("document.querySelector('#snapHint').textContent.includes('releases 5')")
        shot("truss")
        assert state() is None
        return
    if mode.startswith("screens"):
        go("workshop/breach")
        verify_scope()
        sizes = [
            (1440, 900),
            (1280, 720),
            (1100, 603),
            (1024, 768),
            (900, 600),
            (850, 372),
            (780, 340),
            (568, 320),
            (736, 860),
            (680, 770),
            (430, 932),
            (390, 844),
            (360, 720),
            (320, 568),
        ]
        result["bounds"] = []

        def measure(tag, groups):
            report = p.evaluate(
                """groups=>{
              const overlaps=[],clipped=[]
              function select(s){return [...document.querySelectorAll(s)].filter(n=>n.offsetHeight && n.offsetWidth && getComputedStyle(n).visibility!=='hidden')}
              for (const group of groups){
                const items=select(group),rects=items.map((n)=>n.getBoundingClientRect())
                for(let i=0;i<items.length;i++){
                  let a=rects[i],el=items[i],name=el.id||el.dataset.fc||el.dataset.cmd||el.className
                  if(a.left<-2||a.top<-2||a.right>innerWidth+2||a.bottom>innerHeight+2)clipped.push(name)
                  for(let j=i+1;j<items.length;j++){
                    const b=rects[j],o=items[j]
                    if(Math.min(a.right,b.right)>Math.max(a.left,b.left)+1&&Math.min(a.bottom,b.bottom)>Math.max(a.top,b.top)+1)overlaps.push([name,o.id||o.dataset.fc||o.className])
                  }
                }
              }
              return {overlaps,clipped}
            }""",
                groups,
            )
            if report["clipped"] or report["overlaps"]:
                print(tag, report, flush=True)
            result["bounds"].append({"tag": tag, **report})

        fc("go")
        p.keyboard.press("Space")
        for w, h in sizes:
            p.set_viewport_size({"width": w, "height": h})
            p.wait_for_timeout(135)
            tag = str(w) + "x" + str(h)
            measure(
                "flight" + tag,
                [
                    "#viewModes button,#damageBoard,#ordersPaused,#levels,#flightHeader,#flightBottom",
                    "#flightBottom button",
                ],
            )
            if w in (1280, 780, 390, 320):
                shot("flight-" + tag)
            cmd("inspectSystems")
            p.wait_for_timeout(130)
            measure(
                "scope" + tag,
                [
                    ".fcHead,.fcStage,.fcTools,.fcHow,.fcRead,.fcBank,.fcShell footer",
                    ".fcTools button,.fcTools strong,.fcHow button,.fcHead button,.fcShell footer button",
                ],
            )
            if w in (1280, 780, 390, 320):
                shot("scope-" + tag)
            fc("ship")
            measure("damage" + tag, [".fcHead,.fcStage,.fcTools,.fcHow,.fcRead,.fcBank,.fcShell footer"])
            fc("go")
        assert not [b for b in result["bounds"] if b["overlaps"] or b["clipped"]]
        return
    if mode == "models":
        import struct

        go("workshop/build")
        ready()
        records = []
        for i, name in enumerate(["Calypso", "Breakwater", "Javelin", "Orrery"]):
            snap("plans")
            if not i:
                shot("library")
            snap("sample:" + str(5 + i))
            ready()
            assert p.input_value("#snapName") == name
            assert p.is_enabled("#snapTest") and p.is_enabled("#snapApply"), p.inner_text("#snapStatus")
            shot(name.lower())
            p.keyboard.press("h")
            shot(name.lower() + "-clean")
            p.keyboard.press("h")
            snap("plans")
            with p.expect_download(timeout=70000) as file:
                snap("file")
            path = work / (name + ".ovhull")
            file.value.save_as(path)
            data = json.loads(path.read_text())
            assert data["name"] == name
            snap("back")
            with p.expect_download(timeout=76000) as file:
                snap("export")
            glb = work / (name + ".glb")
            file.value.save_as(glb)
            raw = glb.read_bytes()
            magic, v, n, j, typ = struct.unpack_from("<4sIII4s", raw)
            assert (magic, v, n, typ) == (b"glTF", 2, len(raw), b"JSON")
            graph = json.loads(raw[20 : 20 + j])
            kit = next(n["extras"]["kit"] for n in graph["nodes"] if "kit" in n.get("extras", {}))
            assert all(kit[k] == v for k, v in data.items())
            cells = [n["extras"] for n in graph["nodes"] if "cellId" in n.get("extras", {})]
            assert len(cells) == 1 + len(data["grid"].partition(".")[0]) // 4
            records.append(
                {"name": name, "cells": len(cells), "bytes": n, "sha256": hashlib.sha256(raw).hexdigest()}
            )
        result["exports"] = records
        return
    if mode.startswith("style"):
        go("build")
        ready()
        snap("tool:drum")
        snap("step:0")
        snap("tool:orb")
        snap("step:0")
        if "phone" in mode:
            p.locator("#snapFacing").select_option("2")
        else:
            snap("turn")
        snap("roll")
        shot("pressure")
        snap("styles")
        assert "Research" in p.inner_text(".sfStyles")
        shot("research")
        snap("style:delta")
        assert p.is_disabled("#snapApply")
        go("workshop/calypso")
        ready()
        snap("styles")
        shot("picker")
        snap("style:rampart")
        assert "RAMPART" in p.inner_text("#snapStyle").upper()
        snap("undo")
        assert "ORBITAL" in p.inner_text("#snapStyle").upper()
        snap("redo")
        snap("save")
        saved = state(True)
        assert saved["yard"]["plans"][0]["form"] == "rampart"
        snap("apply")
        snap("confirm")
        p.wait_for_selector("#snapConstruction", state="hidden")
        assert state(True)["yard"]["ships"]["4"]["form"] == "rampart"
        shot("commissioned")
        assert state() is None
        p.reload()
        ready()
        assert state(True)["yard"]["ships"]["4"]["form"] == "rampart"
        return
    if mode.startswith("target"):
        go("workshop/breach")
        verify_scope()
        shot("spine")
        if not lite:
            fc("explode")
            shot("exploded")
            fc("explode")
        original = state(True)
        fc("ship")
        assert p.locator(".fcItem").count() == 44
        shot("breakwater")
        fc("enemy")
        fc("pick:4")
        assert "Prevent new" in p.inner_text(".fcRead")
        p.keyboard.press("6")
        assert p.locator(".fcItem[aria-pressed=true]").get_attribute("data-fc") == "pick:5"
        fc("go")
        p.wait_for_function(
            "document.querySelector('#subTarget').innerText.toLowerCase().includes('spine')"
        )
        assert p.locator("#trackTarget").get_attribute("aria-pressed") == "true"
        p.keyboard.press("r")
        shot("tracking", 280)
        p.wait_for_function("document.querySelector('#subTarget').innerText.toLowerCase().includes('hull')")
        p.wait_for_timeout(425)
        p.keyboard.press("Space")
        shot("pieces")
        p.keyboard.press("i")
        shot("detached")
        if "FRIGATE" in p.inner_text(".fcTarget").upper():
            assert p.locator(".fcItem.lost").count() >= 3
        fc("go")
        p.wait_for_selector("#ordersPaused:visible")
        p.keyboard.press("j")
        assert p.locator("#trackTarget").get_attribute("aria-pressed") == "false"
        p.keyboard.press("v")
        shot("close")
        p.keyboard.press("v")
        shot("tactical")
        p.keyboard.press("Escape")
        cmd("backYard")
        ready()
        assert state(True) == original
        assert p.input_value("#snapName") == "Breakwater"
        return
    raise ValueError(mode)


def main():
    with sync_playwright() as pw:
        for mode in sys.argv[1:] or ["combat", "combat-phone-lite"]:
            browser = chrome(pw, ["--disable-webgl"] if "lite" in mode else [])
            try:
                run(browser, mode)
            finally:
                browser.close()


if __name__ == "__main__":
    main()
