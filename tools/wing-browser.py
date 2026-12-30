"""Real UI journeys for the wing designer, live combat and mobile controls."""

from browser import game_browser, serve, sync_playwright
from pathlib import Path
import hashlib
import json
import os
import struct
from urllib.parse import quote
import sys

folder = Path(os.getenv("EVIDENCE", "scratch/wing/flights"))
folder.mkdir(exist_ok=True, parents=True)
source = os.getenv("GAME_DIR", "dist")
base = os.getenv("GAME_URL") or serve(source)
save = "ov-sol-v1"


def check(pw, case):
    mobile = "phone" in case
    browser = game_browser(pw, "lite" in case)
    runtime = browser.browser_type.name
    width, height = (390, 844) if mobile else (1440, 900)
    p = browser.new_page(
        viewport=dict(width=width, height=height),
        has_touch=mobile,
        is_mobile=mobile and runtime != "firefox",
        accept_downloads=True,
    )
    p.set_default_timeout(32000)
    errors = []
    log = {"browser": runtime + " " + browser.version, "case": case, "actions": []}
    p.on("pageerror", lambda e: errors.append(str(e) + " " + str(e.stack)[:250]))
    p.on(
        "console",
        lambda m: errors.append(m.text[:240])
        if m.type == "error" and ("THREE." in m.text or "WebGL" in m.text)
        else None,
    )

    def hit(css):
        it = p.locator(css + ":visible").first
        if mobile:
            it.tap()
        else:
            it.click()
        log["actions"].append(css)
        assert not errors, errors

    def cmd(key):
        hit('[data-cmd="' + key + '"]')

    def wing(key):
        hit('[data-air="' + key + '"]')

    def shot(suffix):
        p.wait_for_timeout(150)
        p.screenshot(path=folder / (case + "-" + suffix + ".png"), timeout=25000)
        assert not errors, errors

    def saved():
        return p.evaluate("(key)=>JSON.parse(localStorage.getItem(key))", save)

    def phase(state, num=0):
        p.wait_for_selector(
            "#awUnit" + str(num) + '[data-phase="' + state + '"]', timeout=94000
        )

    def change(index, value):
        p.select_option('[data-part="' + str(index) + '"]', str(value))

    def trial():
        hit("#awTest")
        p.wait_for_selector("#awLaunch")
        assert (
            "Wing trials" in p.inner_text("#engagement")
            or "WING TRIALS" in p.inner_text("#engagement").upper()
        )

    def exit_trial():
        cmd("interrupt")
        cmd("backYard")
        p.wait_for_selector("#awViewport")

    def monitor():
        p.evaluate(r"""()=>{
        const root=document.querySelector('#awFlights')
        window.telemetry=[]
        const report=()=>{
          const r=[...root.children].map(e=>[e.dataset.phase,e.innerText.split('\n').join(' ')])
          const last=window.telemetry.at(-1)
          if(!last||last[1].some((value,i)=>value[0]!==r[i][0]))window.telemetry.push([document.querySelector('#timer').textContent,r])
        }
        new MutationObserver(report).observe(root,{subtree:true,childList:true,attributes:true,attributeFilter:['data-phase']})
        report()}""")

    def results():
        trace = p.evaluate("window.telemetry")
        log["trace"] = trace
        # The trace records every change to either aircraft. Count transitions
        # for the first one only, including when its wingmate finishes service.
        states = []
        for _, units in trace:
            phase = units[0][0]
            if not states or phase != states[-1]:
                states.append(phase)
        return states

    def layout(kind):
        sizes = [
            (320, 568),
            (360, 780),
            (375, 667),
            (390, 844),
            (412, 915),
            (540, 720),
            (768, 1024),
            (820, 1180),
            (640, 360),
            (844, 390),
            (932, 430),
            (1024, 768),
            (1180, 820),
            (1366, 768),
            (1440, 900),
            (1920, 1080),
        ]
        checks = []
        for w, h in sizes:
            p.set_viewport_size(dict(width=w, height=h))
            p.wait_for_timeout(110)
            problems = p.evaluate(
                """(kind)=>{
              const issues=[]
              const where=kind==='hangar'?'#solPanel':'#wingDisplay'
              const root=document.querySelector(where)
              for(const e of [root,...root.querySelectorAll('button,select,input,.awRight,.awTools,.awHeader,.awContent,.awFooter,.awKit,.awRow,#awDrawer,.awOrder,.awOrders')]){
               if(!e.clientWidth)continue
               const r=e.getBoundingClientRect()
               const k=e.id||e.className||e.dataset.air||e.dataset.cmd
               if(e.scrollWidth>e.clientWidth+3&&e.tagName!=='INPUT'&&e.tagName!=='SELECT')issues.push([k,'overflow',e.scrollWidth-e.clientWidth])
               if(r.left< -1||r.right>innerWidth+1)issues.push([k,'boundary',r.left,r.right])
              }
              if(kind==='flight'){
                const r=root.getBoundingClientRect(),controls=document.querySelector('#viewModes').getBoundingClientRect(),end=document.querySelector('#flightBottom').getBoundingClientRect()
                if(r.top<controls.bottom-2||r.bottom>end.top+2)issues.push(['overlay',r.top,r.bottom,controls.bottom,end.top])
              }
              return issues
            }""",
                kind,
            )
            checks.append([w, h, problems])
            if problems:
                print(kind, w, h, problems, flush=True)
                shot(kind + "-" + str(w))
        log[kind] = checks
        p.set_viewport_size(dict(width=width, height=height))

    try:
        route = "#workshop/vigil" if "builder" in case else "#wing"
        if case.startswith("squadron"):
            plan = json.loads(
                (
                    Path("examples/wing")
                    / (case.split("-")[1] + "-" + case.split("-")[2] + ".ovhull")
                ).read_text()
            )
            route = "#workshop/plan/" + quote(
                json.dumps(plan, separators=(",", ":")), safe=""
            )
        elif "workshop" in case:
            route = "#workshop/wing"
        response = p.goto(base + route, wait_until="domcontentloaded", timeout=72000)
        if response:
            log["status"] = response.status
        if not os.getenv("GAME_URL"):
            log["sha256"] = hashlib.sha256(
                (Path(source) / "index.html").read_bytes()
            ).hexdigest()
        if case.startswith("squadron"):
            p.wait_for_selector("#snapName")
            assert p.input_value("#snapName") == plan["name"]
            hit("#snapAir")
            assert p.locator(".awRow").count() == len(plan["wing"])
            shot("roster")
            trial()
            assert p.locator(".awFlight").count() == sum(f["n"] for f in plan["wing"])
            hit("#awLaunch")
            phase("attack")
            hit("#awRecall")
            p.wait_for_function(
                "Array.from(document.querySelectorAll('.awFlight')).every(e=>e.dataset.phase==='ready')",
                timeout=73000,
            )
            shot("recovered")
            assert saved() is None
        elif "builder" in case:
            p.wait_for_selector("#snapName")
            assert p.input_value("#snapName") == "Vigil"
            hit("#snapAir")
            p.wait_for_selector("#awAssign")
            assert p.is_disabled("#awCarrier")
            assert "16" in p.inner_text("#awCount")
            p.fill("#awName", "Pathfinder")
            hit("#awSave")
            hit("#awAssign")
            wing("plus:0")
            p.select_option("#awPlans", "p2")
            hit("#awAssign")
            shot("draft")
            wing("exit")
            p.wait_for_selector("#snapSave")
            hit("#snapSave")
            stored = p.evaluate(
                "JSON.parse(localStorage.getItem('ov-sol-workshop-v1')).yard.plans"
            )
            assert [f["n"] for f in stored[-1]["wing"]] == [2, 1]
            hit("#snapAir")
            trial()
            assert p.locator(".awFlight").count() == 3
            hit("#awLaunch")
            phase("attack")
            shot("deck")
            hit("#awRecall")
            p.wait_for_function(
                "document.querySelectorAll('.awFlight[data-phase=ready]').length===3",
                timeout=70000,
            )
            exit_trial()
            wing("exit")
            assert p.input_value("#snapName") == "Vigil"
            assert saved() is None
        else:
            p.wait_for_selector("#awViewport")
            log["renderer"] = p.get_attribute("#awViewport", "data-renderer")
            if "lite" in case and runtime == "chromium":
                assert log["renderer"] == "canvas"
            if case.startswith("models"):
                log["models"] = []
                for i, (name, kit) in enumerate(
                    [
                        ("Shrike", "000101"),
                        ("Peregrine", "111020"),
                        ("Osprey", "222212"),
                    ]
                ):
                    p.select_option("#awPlans", "p" + str(i))
                    shot(name)
                    with p.expect_download() as download:
                        hit("#awGlb")
                    path = folder / (name + ".glb")
                    download.value.save_as(path)
                    data = path.read_bytes()
                    size = struct.unpack("<I", data[12:16])[0]
                    meta = json.loads(data[20 : 20 + size].decode())
                    node = next(
                        n
                        for n in meta["nodes"]
                        if n.get("extras", {}).get("kit") == kit
                    )
                    assert node["name"] == name
                    log["models"].append(
                        {
                            "name": name,
                            "kit": kit,
                            "parts": [
                                meta["nodes"][j]["name"] for j in node["children"]
                            ],
                            "sha256": hashlib.sha256(data).hexdigest(),
                        }
                    )
            elif case.startswith("design"):
                shot("fighter")
                p.select_option("#awPlans", "p0")
                shot("interceptor")
                p.fill("#awName", "Aurora Nine")
                change(1, 2)
                change(2, 1)
                change(3, 0)
                change(4, 2)
                wing("paint:4")
                hit("#awSave")
                assert saved()["hangar"] == [dict(name="Aurora Nine", kit="021024")]
                hit("#awAssign")
                assert "Aurora Nine" in p.text_content("#awRoster")
                wing("plus:0")
                wing("minus:0")
                p.select_option("#awPlans", "p2")
                hit("#awAssign")
                assert p.is_disabled("#awAssign")
                shot("gunship")
                p.reload()
                p.wait_for_selector("#awAssign")
                assert p.input_value("#awName") == "Aurora Nine"
                assert p.locator(".awRow").count() == 2
                wing("view:top")
                shot("top")
                wing("view:home")
                if not mobile:
                    with p.expect_download() as download:
                        hit("#awGlb")
                    path = folder / (case + ".glb")
                    download.value.save_as(path)
                    data = path.read_bytes()
                    magic, version, total, n = struct.unpack("<4sIII", data[:16])
                    meta = json.loads(data[20 : 20 + n].decode())
                    assert magic == b"glTF" and version == 2 and total == len(data)
                    node = next(
                        o
                        for o in meta["nodes"]
                        if o.get("extras", {}).get("kit") == "021024"
                    )
                    assert len(node["children"]) == 9
                    log["model"] = {
                        "bytes": total,
                        "nodes": len(node["children"]),
                        "kit": node["extras"]["kit"],
                    }
                change(2, 0)
                assert "refit" in p.text_content("#awAssign").lower()
                hit("#awAssign")
                assert saved()["yard"]["ships"]["0"]["wing"][0]["kit"] == "020024"
                assert saved()["hangar"][0]["kit"] == "021024"
                hit("#awSave")
                hit("#awConfirm")
                assert saved()["hangar"][0]["kit"] == "020024"
                hit("#awDelete")
                hit("#awConfirm")
                assert (
                    "hangar" not in saved()
                    and len(saved()["yard"]["ships"]["0"]["wing"]) == 2
                )
                wing("exit")
                cmd("fleet")
                cmd("air:0")
                assert p.locator(".awRow").count() == 2
            elif case.startswith("layout"):
                hit("#awSave")
                hit("#awAssign")
                wing("plus:0")
                layout("hangar")
                trial()
                cmd("plan")
                layout("flight")
                assert not [
                    issues
                    for name in ["hangar", "flight"]
                    for _, _, issues in log[name]
                    if issues
                ]
            elif case.startswith("campaign"):
                hit("#awAssign")
                wing("plus:0")
                wing("exit")
                cmd("fight")
                p.wait_for_selector("#awLaunch")
                cmd("weapon:1")
                phase("attack")
                assert p.locator(".awFlight").count() == 2
                hit("#awUnit0")
                hit("#awRecall")
                phase("return")
                assert p.get_attribute("#awUnit1", "data-phase") != "return"
                shot("recall")
                hit("#awAll")
                hit("#awCycle")
                assert p.get_attribute("#awCycle", "aria-pressed") == "true"
                phase("service")
                shot("service")
                p.wait_for_selector(
                    "#awUnit0[data-phase=attack],#awUnit0[data-phase=launch]",
                    timeout=82000,
                )
                shot("second")
            else:
                hit("#awSave")
                hit("#awAssign")
                p.select_option("#awPlans", "p2")
                hit("#awAssign")
                initial = saved()
                trial()
                phase("ready")
                monitor()
                if "dockview" in case:
                    # Pause with the in-game control as soon as a landing is visible.
                    p.evaluate("""()=>{
                     const row=document.querySelector('#awUnit0')
                     const obs=new MutationObserver(()=>{
                       if(row.dataset.phase!=='dock')return
                       obs.disconnect()
                       document.querySelector('[data-cmd="plan"]').click()
                     })
                     obs.observe(row,{attributes:true,attributeFilter:['data-phase']})
                    }""")
                shot("ready")
                cmd("plan")
                if not mobile:
                    p.keyboard.press("2")
                    assert "queued" in p.text_content("#awUnit0").lower()
                    hit("#awUnit0")
                    p.keyboard.press("l")
                    assert "queued" not in p.text_content("#awUnit0").lower()
                    assert "queued" in p.text_content("#awUnit1").lower()
                    hit("#awAll")
                    hit("#awRecall")
                    assert "queued" not in p.text_content("#awUnit1").lower()
                hit("#awLaunch")
                assert "queued" in p.text_content("#awUnit0").lower()
                assert p.get_attribute("#awUnit0", "data-phase") == "ready"
                cmd("plan")
                phase("attack")
                shot("launch")
                p.wait_for_function(
                    "!document.querySelector('#awUnit0').textContent.includes('8/8')",
                    timeout=75000,
                )
                shot("attack")
                phase("return")
                shot("recovery")
                if "dockview" in case:
                    phase("dock")
                    p.wait_for_selector("#ordersPaused:visible")
                    shot("approach")
                    cmd("plan")
                phase("service")
                shot("service")
                phase("ready")
                assert "100%" in p.text_content("#awUnit0")
                assert "8/8" in p.text_content("#awUnit0")
                hit("#awCycle")
                phase("attack")
                hit("#awRecall")
                assert p.get_attribute("#awCycle", "aria-pressed") == "false"
                phase("ready")
                states = results()
                assert all(
                    x in states
                    for x in ["launch", "attack", "return", "dock", "service", "ready"]
                ), states
                assert states.count("launch") == 2
                exit_trial()
                assert saved() == initial
                assert p.locator(".awRow").count() == 2
        assert not errors, errors
        print("PASS", case, log.get("renderer", ""), flush=True)
    except Exception:
        print("ERROR", case, errors, flush=True)
        if not p.is_closed():
            print(p.locator("body").inner_text()[-480:], flush=True)
            shot("failure")
        raise
    finally:
        log["errors"] = errors
        (folder / (case + ".json")).write_text(json.dumps(log, indent=2) + "\n")
        browser.close()


with sync_playwright() as pw:
    for case in sys.argv[1:] or ["design", "flight", "flight-phone-lite"]:
        check(pw, case)
