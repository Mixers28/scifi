"""End-to-end fighter service. Interact only with the shipping build and its real controls."""

from pathlib import Path
import hashlib
import json
import os
import subprocess
import sys
from browser import game_browser, serve, sync_playwright

root = Path(os.getenv("EVIDENCE", "scratch/maintenance/browser"))
root.mkdir(parents=True, exist_ok=True)
source = Path(os.getenv("GAME_DIR", "dist"))
url = os.getenv("GAME_URL") or serve(str(source))
campaign = "ov-sol-v1"
drill = "ov-sol-wing-drill-v1"
workshop = "ov-sol-workshop-v1"


def fixture(key):
    return json.loads((Path("examples/wing") / (key + ".json")).read_text())


def crowded():
    # Use a commissioned carrier so its 16th berth is legitimate. Only the
    # empty airframes and stored hull kits are synthetic stress conditions.
    return json.loads(
        subprocess.check_output(
            [
                "node",
                "--input-type=module",
                "-e",
                """
import {readFileSync} from 'node:fs'
import {act,readSave} from './src/sol/campaign.js'
const s=readSave(readFileSync('examples/wing/after.json','utf8'))
const fit=JSON.parse(readFileSync('examples/wing/Vigil-Wing.ovhull','utf8'))
fit.wing=[{name:'W'.repeat(18),kit:'111020',n:16}]
const id=act(s,'outfit',{id:null,fit}).id
import {relief} from './src/sol/pilots.js'
s.airDamage[id]=Array(16).fill(0)
relief(s)
s.yard.frames=14
if (!readSave(JSON.stringify(s))) throw Error('Invalid stress save')
console.log(JSON.stringify(s))
""",
            ]
        )
    )


def run(pw, case):
    mobile = "phone" in case
    viewport = (390, 844) if mobile else (1440, 900)
    b = game_browser(pw, "lite" in case)
    version = b.browser_type.name
    p = b.new_page(
        viewport=dict(zip(("width", "height"), viewport)),
        has_touch=mobile,
        is_mobile=mobile and version != "firefox",
    )
    p.set_default_timeout(26000)
    errors = []
    info = dict(
        case=case,
        engine=version,
        version=b.version,
        errors=errors,
        viewport=viewport,
        actions=[],
        screens=[],
    )
    p.on("pageerror", lambda e: errors.append(e.stack[:400]))
    p.on(
        "console",
        lambda m: errors.append(m.text[:240])
        if m.type == "error" and ("THREE." in m.text or "WebGL" in m.text)
        else None,
    )

    def hit(selector):
        item = p.locator(selector + ":visible").first
        if mobile:
            item.tap()
        else:
            item.click()
        info["actions"].append(selector)
        assert not errors, errors

    def cmd(s):
        hit('[data-cmd="' + s + '"]')

    def air(s):
        hit('[data-air="' + s + '"]')

    def val(key=campaign):
        return p.evaluate(
            'k=>JSON.parse((k==="ov-sol-wing-drill-v1"?sessionStorage:localStorage).getItem(k))',
            key,
        )

    def shot(name):
        p.wait_for_timeout(240)
        path = root / (case + "-" + name + ".png")
        p.screenshot(path=path, timeout=42000)
        info["screens"].append(path.name)
        assert not errors, errors

    def load(route, stored=None):
        if stored:
            p.add_init_script(
                """
            for(const [k,v] of Object.entries("""
                + json.dumps(stored, ensure_ascii=True)
                + """)){
              if(!localStorage.getItem(k))localStorage.setItem(k,JSON.stringify(v))
            }"""
            )
        base = (source / "index.html").resolve().as_uri() if "offline" in case else url
        response = p.goto(base + route, wait_until="domcontentloaded", timeout=82000)
        if response:
            info["status"] = response.status
        if not os.getenv("GAME_URL"):
            info["sha256"] = hashlib.sha256(
                (source / "index.html").read_bytes()
            ).hexdigest()
        p.wait_for_selector("#awViewport")
        info["renderer"] = p.get_attribute("#awViewport", "data-renderer")
        assert not errors, errors

    def reload():
        p.reload(wait_until="domcontentloaded", timeout=74000)
        p.wait_for_selector("#awViewport")
        assert not errors, errors

    def inspect(states):
        p.wait_for_selector("#wbList .wbCraft")
        actual = p.locator(".wbCraft").evaluate_all("els=>els.map(e=>e.dataset.state)")
        assert actual == states, actual

    def tactical(states):
        p.wait_for_selector("#awFlights .awFlight")
        actual = p.locator(".awFlight").evaluate_all("els=>els.map(e=>e.dataset.phase)")
        assert actual == states, actual
        return p.locator(".awFlight").all_inner_texts()

    def layout(name):
        info[name] = []
        for w, h in [
            (320, 568),
            (360, 740),
            (375, 667),
            (377, 812),
            (416, 896),
            (440, 896),
            (390, 844),
            (430, 932),
            (640, 360),
            (740, 360),
            (844, 390),
            (932, 430),
            (768, 1024),
            (900, 700),
            (1000, 600),
            (1280, 720),
            (1440, 900),
            (1920, 1080),
        ]:
            p.set_viewport_size(dict(width=w, height=h))
            p.wait_for_timeout(150)
            issues = p.evaluate("""()=>{
              const flags=[]
              const header=document.querySelector('.awHeader'), footer=document.querySelector('.awFooter')
              for(const el of document.querySelectorAll('.awHeader,.awContent,.awRight,.awFooter,#wbList,.wbCraft,#wbWhere, .awHome, #awStats, .awFooter button,.awTools,.awRow, .awName, #wbSerial')) {
                if(!el.clientWidth)continue
                const r=el.getBoundingClientRect()
                if(r.left<-1||r.right>innerWidth+1||el.scrollWidth>el.clientWidth+2)
                   flags.push([el.id||el.className, 'width',r.left,r.right,el.clientWidth,el.scrollWidth])
              }
              const measure=(key)=>document.querySelector(key)?.getBoundingClientRect()
              if(footer.getBoundingClientRect().bottom>innerHeight+1)flags.push('footer')
              if(measure('.awStage').height<90)flags.push(['stage',measure('.awStage').height])
              if(innerWidth==390 && innerHeight==844 && document.querySelector('#wbKit').clientWidth && measure('#wbKit').bottom>footer.getBoundingClientRect().top)flags.push('kit')
              return flags
            }""")
            info[name].append([w, h, issues])
            if issues:
                shot(name + "-" + str(w) + "x" + str(h))

    try:
        if case.startswith("layout"):
            load("#wing-drill")
            layout("service")
            air("bench")
            layout("designer")
            bad = [r for prop in ("service", "designer") for r in info[prop] if r[2]]
            assert not bad, bad
        elif case.startswith("drill"):
            initial, lab = fixture("before"), fixture("restored")
            load("#wing-drill", {campaign: initial, workshop: lab})
            inspect(["damaged", "grounded", "lost"])
            assert "4 alloy" in p.text_content("#wbAll")
            shot("return")
            air("inspect:1")
            assert "Grounded" in p.text_content("#awStats")
            shot("grounded")
            air("inspect:2")
            assert "Blueprint" in p.text_content("#awClass")
            air("site:carrier")
            assert "6 alloy" in p.text_content("#wbAll")
            shot("lost")
            air("kits")
            assert "1 alloy + 1 kit" in p.text_content("#wbOne")
            air("single")
            shot("confirm")
            air("cancel")
            assert val(drill) is None
            air("single")
            air("confirm")
            first = val(drill)
            assert first["airDamage"] == {"1": [77, 16, 50]}, first["airDamage"]
            assert (
                first["day"] == 536
                and first["alloy"] == 939
                and first["yard"]["frames"] == 2
            )
            assert first["damage"] == fixture("after")["damage"]
            p.wait_for_timeout(1090)
            shot("rebuilt")
            reload()
            inspect(["damaged", "grounded", "ready"])
            assert val(drill) == first
            air("bench")
            assert p.locator("#awRepairLink").is_visible()
            air("minus:0")
            assert "Service" in p.text_content("#awNotice")
            assert val(drill) == first
            air("bench")
            p.select_option("#awCarrier", "0")
            assert p.locator(".wbCraft").count() == 0
            assert "No custom craft" in p.text_content("#wbList")
            p.select_option("#awCarrier", "1")
            air("restore")
            air("confirm")
            inspect(["ready"] * 3)
            second = val(drill)
            assert (
                "airDamage" not in second
                and second["day"] == 537
                and second["alloy"] == 937
            )
            assert second["yard"]["frames"] == 2
            shot("restored")
            hit("#wbDone")
            shot("chart")
            cmd("menu")
            cmd("resetDrill")
            cmd("restartDrill")
            inspect(["damaged", "grounded", "lost"])
            assert val(drill) == fixture("after")
            cmd("exitDrill")
            assert val(campaign) == initial and val(workshop) == lab
            cmd("menu")
            cmd("startWingDrill")
            inspect(["damaged", "grounded", "lost"])
            cmd("exitDrill")
            assert val(campaign) == initial and val(workshop) == lab
            info["conditions"] = [
                first["airDamage"],
                second.get("airDamage"),
                val(drill)["airDamage"],
            ]
        elif case.startswith("stress"):
            initial = crowded()
            load("#wing-service", {campaign: initial})
            inspect(["lost"] * 16)
            air("inspect:15")
            air("site:carrier")
            air("kits")
            assert "36 alloy + 14 kits" in p.text_content("#wbAll")
            layout("full")
            p.set_viewport_size(dict(width=320, height=568))
            shot("small")
            air("restore")
            shot("quote")
            air("confirm")
            inspect(["ready"] * 16)
            final = val()
            assert "4" not in final["airDamage"] and "frames" not in final["yard"]
            assert final["airDamage"]["1"] == initial["airDamage"]["1"]
            assert final["alloy"] >= initial["alloy"] - 36
            info.update(amount=16, alloy=36, kits=14, day=final["day"])
            assert not [r for r in info["full"] if r[2]], info["full"]
        elif case.startswith("yard"):
            initial = fixture("after")
            load("#wing-service", {campaign: initial})
            inspect(["damaged", "grounded", "lost"])
            air("exit")
            cmd("repairs:1")
            orders = '#dcOrders [data-cmd="wingService:1"]'
            p.wait_for_selector(orders)
            assert "2 damaged" in p.text_content(orders) and "1 lost" in p.text_content(
                orders
            )
            shot("damage")
            hit(orders)
            inspect(["damaged", "grounded", "lost"])
            air("inspect:1")
            air("site:yard")
            air("single")
            air("confirm")
            inspect(["damaged", "ready", "lost"])
            air("exit")
            p.wait_for_selector(orders)
            assert "1 damaged" in p.text_content(orders) and "1 lost" in p.text_content(
                orders
            )
            cmd("close")
            cmd("wingService")
            inspect(["damaged", "ready", "lost"])
            air("site:yard")
            air("kits")
            air("restore")
            air("confirm")
            inspect(["ready"] * 3)
            hit("#wbDone")
            assert not p.locator(".wbAlert:visible").count()
            cmd("repairs:1")
            p.wait_for_selector("#dcOrders")
            assert not p.locator(orders).count()
            assert val()["damage"] == initial["damage"] and "airDamage" not in val()
            assert val()["alloy"] == 938 and val()["yard"]["frames"] == 2
            info.update(spent=2, kits=1, day=val()["day"])
        elif case.startswith("sortie"):
            source_state = fixture("after")
            load("#wing-service", {campaign: source_state})
            air("bench")
            hit("#awTest")
            rows = tactical(["ready"] * 3)
            assert all("100%" in s for s in rows)
            cmd("interrupt")
            cmd("backYard")
            assert val() == source_state
            air("exit")
            shot("chart")
            cmd("fight")
            rows = tactical(["ready", "grounded", "lost"])
            assert "84%" in rows[0] and "32%" in rows[1] and "0%" in rows[2]
            shot("offline")
            hit("#awUnit2")
            assert (
                p.is_disabled("#awLaunch")
                and p.is_disabled("#awCycle")
                and p.is_disabled("#awFollow")
            )
            hit("#awUnit1")
            assert p.is_disabled("#awLaunch") and p.is_disabled("#awCycle")
            hit("#awAll")
            hit("#awLaunch")
            p.wait_for_selector("#awUnit0[data-phase=attack]", timeout=60000)
            cmd("interrupt")
            cmd("leave")
            cmd("withdraw")
            after = val()
            assert (
                after["airDamage"]["1"][1:] == [16, 0]
                and after["airDamage"]["1"][0] <= 77
            )
            assert after["day"] == 534
            reload()
            inspect(["damaged", "grounded", "lost"])
            air("kits")
            air("restore")
            air("confirm")
            assert "airDamage" not in val()
            hit("#wbDone")
            cmd("fight")
            rows = tactical(["ready"] * 3)
            assert all("100%" in s for s in rows)
            hit("#awLaunch")
            p.wait_for_function(
                "()=>[...document.querySelectorAll('.awFlight')].every(d=>d.dataset.phase==='attack')",
                timeout=53000,
            )
            shot("launch")
        elif case.startswith("campaign"):
            load("#wing")
            hit("#awSave")
            hit("#awAssign")
            air("plus:0")
            air("exit")
            cmd("fight")
            p.wait_for_selector("#awLaunch")
            hit("#awCycle")
            cmd("rate")
            p.wait_for_selector(".wingResult", timeout=105000)
            before = val()
            assert before["battles"] == 1 and before["airDamage"]["0"][0] < 92, before
            assert "damaged" in p.text_content(".wingResult")
            shot("won")
            cmd("recover")
            after = val()
            assert after["alloy"] == before["alloy"] + 14
            assert after["airDamage"] == before["airDamage"]
            reload()
            hit("#awRepairLink")
            inspect(["damaged", "damaged"])
            air("site:carrier")
            air("single")
            air("confirm")
            paid = val()
            assert paid["airDamage"]["0"] == [92, after["airDamage"]["0"][1]]
            assert paid["alloy"] < after["alloy"]
            reload()
            air("exit")
            cmd("fight")
            rows = tactical(["ready", "ready"])
            assert "100%" in rows[0] and "100%" not in rows[1]
            shot("second")
            info.update(hp=before["airDamage"], paid=paid["airDamage"], nextBattle=rows)
        else:
            raise ValueError(case)
        assert not errors, errors
        print("PASS", version, case, info["renderer"], flush=True)
    except Exception:
        print("ERROR", version, case, errors, flush=True)
        if not p.is_closed():
            print(p.locator("body").inner_text()[-540:], flush=True)
            p.screenshot(path=root / (case + "-error.png"))
        raise
    finally:
        (root / (case + ".json")).write_text(json.dumps(info, indent=2) + "\n")
        b.close()


with sync_playwright() as pw:
    for case in sys.argv[1:] or [
        "drill",
        "drill-phone",
        "layout-lite",
        "sortie-phone-lite",
        "campaign-lite",
        "yard-lite",
        "yard-phone-lite",
        "stress-lite",
    ]:
        run(pw, case)
