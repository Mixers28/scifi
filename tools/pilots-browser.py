"""Exercise the built game through the player controls with isolated saves."""

from pathlib import Path
import hashlib
import json
import os
import sys
from browser import game_browser, read_save, serve, sync_playwright

root = Path(os.getenv("EVIDENCE", "scratch/pilots/browser"))
root.mkdir(parents=True, exist_ok=True)
source = Path(os.getenv("GAME_DIR", "dist"))
url = os.getenv("GAME_URL") or serve(str(source))
campaign = "ov-sol-v1"
drill = "ov-sol-pilot-drill-v1"
wing = "ov-sol-wing-drill-v1"
workshop = "ov-sol-workshop-v1"


def fixture(key):
    return json.loads((Path("examples/wing") / (key + ".json")).read_text())


def run(pw, case):
    phone = "phone" in case
    viewport = (390, 844) if phone else (1440, 900)
    b = game_browser(pw, "lite" in case)
    engine = b.browser_type.name
    p = b.new_page(
        viewport=dict(zip(("width", "height"), viewport)),
        has_touch=phone,
        is_mobile=phone and engine != "firefox",
        reduced_motion="reduce" if "reduced" in case else "no-preference",
    )
    p.set_default_timeout(18500)
    errors = []
    info = dict(
        case=case,
        engine=engine,
        version=b.version,
        errors=errors,
        viewport=viewport,
        actions=[],
        screens=[],
    )
    p.on("pageerror", lambda e: errors.append(e.stack[:420]))
    p.on(
        "console",
        lambda m: errors.append(m.text[:210])
        if m.type == "error" and ("THREE." in m.text or "WebGL" in m.text)
        else None,
    )

    def hit(sel):
        item = p.locator(sel + ":visible").first
        if phone:
            item.tap()
        else:
            item.click()
        info["actions"].append(sel)
        assert not errors, errors

    def pr(name):
        hit('[data-pr="' + name + '"]')

    def cmd(name):
        hit('[data-cmd="' + name + '"]')

    def air(name):
        hit('[data-air="' + name + '"]')

    def val(key=drill):
        return read_save(p, key)

    def wait(sel):
        p.locator(sel).first.wait_for(state="visible")
        assert not errors, errors

    def shot(name, pause=145):
        if pause:
            p.wait_for_timeout(pause)
        path = root / (case + "-" + name + ".png")
        p.screenshot(path=path, timeout=42000)
        info["screens"].append(path.name)
        assert not errors, errors

    def load(route, stored=None):
        if stored:
            p.add_init_script(
                "for(const [k,v] of Object.entries("
                + json.dumps(stored, ensure_ascii=True)
                + ")){if(!localStorage.getItem(k))localStorage.setItem(k,JSON.stringify(v))}"
            )
        base = (source / "index.html").resolve().as_uri() if "offline" in case else url
        res = p.goto(base + route, wait_until="domcontentloaded", timeout=82000)
        if res:
            info["status"] = res.status
        # Firefox returns no network Response for a file:// navigation.
        if not os.getenv("GAME_URL"):
            info["sha256"] = hashlib.sha256(
                (source / "index.html").read_bytes()
            ).hexdigest()
        p.evaluate("document.fonts.ready")
        assert not errors, errors

    try:
        if case.startswith("drill"):
            previous = {campaign: fixture("before"), workshop: fixture("restored")}
            load("#rescue-drill", previous)
            wait(".prFeedModel canvas")
            info["renderer"] = p.locator(".prFeedModel").get_attribute("data-renderer")
            assert "Hana Sato" in p.locator("#prRecord").inner_text()
            assert "20 XP" in p.locator("#prRecord").inner_text()
            shot("beacon", 475)
            pr("send")
            state = val()
            assert state["day"] == 534 and state["pilots"][2] == [-1, 20, 1, 1, 1, 18]
            if "reduced" not in case:
                shot("rendezvous", 1340)
                shot("clamp", 1120)
            wait('[data-pr="build"]')
            shot("reserve")
            pr("build")
            assert (
                p.locator('[data-air="inspect:2"]').get_attribute("aria-pressed")
                == "true"
            )
            air("kits")
            shot("order")
            air("single")
            air("confirm")
            rebuilt = val()
            assert rebuilt["airDamage"]["1"] == [77, 16, 50]
            assert rebuilt["yard"]["frames"] == 2 and rebuilt["pilots"][3][0] == 18
            shot("built")
            hit("#wbDone")
            wait('[data-pr="assign"]')
            assert p.locator("#prSeats").input_value() == "18"
            shot("assign")
            pr("assign")
            assigned = val()
            assert assigned["pilots"][2] == [18, 20, 1, 1, 1, -1]
            assert assigned["pilots"][3][0] == -1
            shot("assigned")
            p.reload(wait_until="domcontentloaded", timeout=82000)
            wait("#prRoster")
            assert val() == assigned
            pr("pick:2")
            assert "Hana Sato" in p.locator("#prRecord").inner_text()
            assert p.locator("#prSeats").input_value() == "18"
            p.locator("#prSeats").select_option("16")
            pr("assign")
            assert (
                val()["pilots"][0] == [18, *assigned["pilots"][0][1:]]
                and val()["pilots"][2][0] == 16
            )
            p.locator("#prSeats").select_option("18")
            pr("assign")
            assert val()["pilots"] == assigned["pilots"]
            cmd("exitDrill")
            wait("#strategy")
            assert val(wing) is None and all(
                val(key) == v for key, v in previous.items()
            )
            info["saved"] = assigned["pilots"]
            info["campaignUnchanged"] = True
        elif case.startswith("guided"):
            previous = {campaign: fixture("before"), workshop: fixture("restored")}
            load("#rescue-flight", previous)
            wait('[data-cmd="pilotFlight"]')
            shot("briefing")
            cmd("pilotFlight")
            wait("#battlePlane")
            info["renderer"] = p.locator("#cameraSwitch").inner_text()
            cmd("rate")
            p.locator("#awSAR[data-phase=signal]").wait_for(
                state="visible", timeout=170000
            )
            wait("#ordersPaused")
            assert "Echo" in p.locator("#ordersPaused").text_content()
            assert "Rescue" in p.locator("#ordersPaused").text_content()
            assert p.locator("#awTrack").get_attribute("aria-pressed") == "true"
            shot("signal")
            assert val() == fixture("before")
            if phone:
                hit("#awRescue")
            else:
                p.keyboard.press("b")
            p.locator("#ordersPaused").wait_for(state="hidden")
            wait("#awSAR[data-phase=outbound]")
            shot("outbound", 0)
            p.locator("#awSAR[data-phase=return]").wait_for(
                state="visible", timeout=75000
            )
            cmd("plan")
            shot("pickup")
            cmd("plan")
            p.locator(".prLog.rescued").wait_for(state="visible", timeout=185000)
            info["victory"] = p.locator("#modalHeading").text_content()
            info["debrief"] = p.locator(".prLog").all_text_contents()
            assert val()["pilots"][2] == [-1, 20, 1, 1, 1, 18]
            shot("victory")
            cmd("pilots")
            wait('[data-pr="build"]')
            assert "Hana Sato" in p.locator("#prRecord").text_content()
            pr("build")
            air("single")
            air("confirm")
            hit("#wbDone")
            pr("assign")
            assert val()["pilots"][2] == [18, 20, 1, 1, 1, -1]
            shot("return")
            cmd("exitDrill")
            assert all(val(key) == v for key, v in previous.items())
            info["campaignUnchanged"] = True
        elif case.startswith("career"):
            load("#pilots")
            wait(".prEmpty")
            shot("empty")
            hit('.prEmpty [data-pr="hangar"]')
            wait("#awAssign")
            p.select_option("#awPlans", "p0")
            p.fill("#awName", "Glacier")
            hit("#awAssign")
            air("plus:0")
            hit("#awPilots")
            wait("#prRecord")
            assert p.locator(".prRow").count() == 2
            assert p.locator(".prIdentity h3").text_content() == "Vega"
            assert "Glacier 01" in p.locator(".prAssignHead").text_content()
            p.locator("#prSeats").select_option("1")
            pr("assign")
            assert val(campaign)["pilots"] == [[1, 0, 0, 0, 0, -1], [0, 0, 0, 0, 0, -1]]
            shot("swapped")
            cmd("close")
            if phone:
                hit('.solTools [data-cmd="menu"]')
                hit('#solPanel [data-cmd="pilots"]')
            else:
                p.keyboard.press("p")
            wait(".prDossier")
            assert "Glacier 02" in p.locator(".prAssignHead").text_content()
            info["fresh"] = val(campaign)["pilots"]
            veteran = json.loads(Path("examples/pilots/captain.json").read_text())
            p.evaluate(
                "([k,v])=>localStorage.setItem(k,JSON.stringify(v))",
                [campaign, veteran],
            )
            p.reload(wait_until="domcontentloaded", timeout=82000)
            wait("#prRoster")
            if phone:
                p.locator("#prChoose").select_option("2")
            else:
                pr("pick:2")
            assert p.locator(".prRank").text_content() == "Captain"
            assert "+12%" in p.locator(".prStats").text_content()
            assert "258 XP" in p.locator("#prRecord").text_content()
            shot("captain")
            hit(".prGuide summary")
            assert "145 XP" in p.locator(".prGuide").inner_text()
            info["veteran"] = val(campaign)["pilots"][2]
            assert val(campaign) == veteran
            legacy = fixture("after")
            del legacy["pilots"]
            p.evaluate(
                "([k,v])=>localStorage.setItem(k,JSON.stringify(v))", [campaign, legacy]
            )
            p.reload(wait_until="domcontentloaded", timeout=82000)
            wait("#prRoster")
            assert p.locator(".prRow").count() == 2
            assert val(campaign) == legacy
            info["legacy"] = True
            remote = fixture("after")
            remote["pilots"][2][-1] = "earth"
            p.evaluate(
                "([k,v])=>localStorage.setItem(k,JSON.stringify(v))", [campaign, remote]
            )
            p.reload(wait_until="domcontentloaded", timeout=82000)
            wait('[data-pr="plot"]')
            assert "Earth" in p.locator(".prOrder").text_content()
            assert not p.locator('[data-pr="send"]').count()
            shot("remote")
            pr("plot")
            wait("#strategy")
            assert val(campaign) == remote
            info["locateOnly"] = True
        elif case.startswith("layout"):
            load("#rescue-drill")
            info["dimensions"] = []

            def check(stage, selectors):
                for w, h in [
                    (320, 568),
                    (360, 740),
                    (375, 667),
                    (390, 844),
                    (430, 932),
                    (640, 360),
                    (740, 360),
                    (844, 390),
                    (932, 430),
                    (768, 1024),
                    (820, 1180),
                    (900, 700),
                    (1000, 600),
                    (1280, 720),
                    (1366, 768),
                    (1440, 900),
                    (1920, 1080),
                ]:
                    p.set_viewport_size(dict(width=w, height=h))
                    p.wait_for_timeout(120)
                    sizes = p.evaluate(
                        """selectors=>{const out={};for(const sel of selectors){
                    const item=document.querySelector(sel)
                    if(!item||!item.clientWidth) continue
                    const r=item.getBoundingClientRect()
                    const hidden=item.scrollWidth-item.clientWidth
                    if(hidden>2||r.x<-1||r.right>innerWidth+1)out[sel]=[r.x,r.width,hidden]
                    }return out}""",
                        selectors,
                    )
                    info["dimensions"].append([stage, w, h, sizes])
                    if (
                        sizes
                        or (w == 320 and stage in ("beacon", "assignment"))
                        or (w in (740, 1280) and stage == "beacon")
                    ):
                        shot(stage + str(w))

            common = [
                "#solPanel",
                ".prShell",
                ".prHeader",
                ".prTools",
                ".prFooter",
                ".prDossier",
                "#prRecord",
                ".prIdentity",
                ".prStats",
                ".prAssignment",
                "#prJob",
                ".prSignal",
                ".prOrder",
                "[data-pr=send]",
                ".prAcademy",
            ]
            wait(".prFeed")
            check("beacon", common)
            pr("send")
            pr("skip")
            check("assignment", common)
            pr("build")
            check(
                "service",
                [
                    "#solPanel",
                    ".awHeader",
                    ".awBrand",
                    ".awTools",
                    ".awFooter",
                    "#awStats",
                    "#wbStock",
                    "#wbWhere",
                    "#wbOne",
                ],
            )
            air("single")
            air("confirm")
            check(
                "replacement",
                [
                    "#solPanel",
                    ".awHeader",
                    ".awTools",
                    ".awFooter",
                    "#wbDone",
                    "#wbAll",
                ],
            )
            hit("#wbDone")
            pr("assign")
            check("active", common)
            pr("hangar")
            check(
                "air", ["#solPanel", ".awHeader", ".awTools", ".awFooter", ".awBrand"]
            )
            issues = [entry for entry in info["dimensions"] if entry[-1]]
            assert not issues, issues[:7]
        elif case.startswith("pair"):
            # Issue standard controls on their display transitions, so a busy
            # renderer does not miss the brief overlap of the two emergencies.
            load("", {campaign: fixture("before")})
            wait('[data-cmd="fight"]')
            cmd("fight")
            wait("#awCycle")
            p.evaluate("""() => {
              const get=id=>document.getElementById(id)
              let sent=0
              const timer=new MutationObserver(()=>{
                if(get('timer').textContent!=='00:01')return
                timer.disconnect()
                // Descend before launching so Atlas is still being towed
                // when Echo ejects on the inertial flight path.
                const descend=document.querySelector('#sortie [data-cmd="lower"]')
                descend.click()
                descend.click()
                get('awCycle').click()
              })
              timer.observe(get('timer'),{childList:true})
              const sar=new MutationObserver(()=>{
                if(get('awSAR').dataset.phase!=='signal')return
                if(!sent) {
                  sent++
                  get('awTrack').click()
                  get('awRescue').click()
                }else {
                  sar.disconnect()
                  document.querySelector('[data-cmd="plan"]').click()
                }
              })
              sar.observe(get('awSAR'),{attributes:true,attributeFilter:['data-phase']})
            }""")
            p.locator("#ordersPaused").wait_for(state="visible", timeout=125000)
            assert "Echo" in p.locator("#awBeacon").text_content()
            assert "Atlas safe" in p.locator("#awUplink").text_content()
            assert "Follow Echo" in p.locator("#awTrack").get_attribute("aria-label")
            shot("dual")
            hit("#awTrack")
            assert p.locator("#awSAR").get_attribute("data-tracking") == "Echo"
            shot("switch")
            hit("#awRescue")
            wait("#awSAR[data-phase=outbound]")
            hit("#awTrack")
            assert p.locator("#awTrack").get_attribute("aria-pressed") == "false"
            cmd("plan")
            p.locator(".prDebrief").wait_for(timeout=99000)
            info["saved"] = val(campaign)["pilots"]
            assert info["saved"][1][4] == 1
            assert info["saved"][2][4] == 1 or info["saved"][2][-1] == "saturn"
            info["cycled"] = True
        elif case.startswith("flight"):
            load("", {campaign: fixture("before")})
            wait('[data-cmd="fight"]')
            cmd("fight")
            wait("#awCycle")
            # Match the two-second launch in the pilot ejection simulation.
            p.wait_for_function(
                "document.getElementById('timer')?.textContent==='00:02'", timeout=84000
            )
            hit("#awCycle")
            p.locator("#awSAR[data-phase=signal]").wait_for(
                state="visible", timeout=125000
            )
            cmd("plan")
            wait("#ordersPaused")
            info["signal"] = p.locator("#awBeacon").inner_text()
            info["time"] = p.locator("#timer").text_content()
            assert "SOS" in info["signal"]
            assert not p.locator("#awRescue").is_disabled()
            shot("sos")
            cmd("wing:toggle")
            hit("#awTrack")
            assert p.locator("#awTrack").get_attribute("aria-pressed") == "true"
            if phone:
                hit("#awRescue")
            else:
                p.keyboard.press("b")
            wait("#awSAR[data-phase=outbound]")
            shot("pod")
            assert val(campaign) == fixture("before")
            if "abandon" in case:
                cmd("interrupt")
                cmd("leave")
                cmd("withdraw")
                wait(".prFeed")
                lost = val(campaign)
                assert any(row[-1] == "saturn" for row in lost["pilots"])
                shot("abandon")
                pr("send")
                assert not any(row[-1] == "saturn" for row in val(campaign)["pilots"])
                info["saved"] = val(campaign)["pilots"]
            else:
                cmd("plan")
                # Under fire a new SOS can take priority while the camera
                # is still on the first drone. Follow the actual pickup.
                sar = p.locator("#awSAR")
                p.locator("#awSAR[data-tracked-phase=return]").wait_for(
                    state="visible", timeout=95000
                )
                cmd("plan")
                shot("tow")
                tracked = sar.get_attribute("data-tracking")
                assert tracked and tracked.upper() in info["signal"], tracked
                assert "safe" in p.locator("#awUplink").text_content().lower()
                if sar.get_attribute("data-phase") == "signal":
                    assert tracked in p.locator("#awUplink").text_content()
                    assert p.is_visible("#awRescue")
                    hit("#awTrack")
                    info["next"] = sar.get_attribute("data-tracking")
                    assert info["next"] and info["next"] != tracked
                cmd("plan")
                p.locator(".prDebrief").wait_for(timeout=99000)
                shot("debrief")
                info["saved"] = val(campaign)["pilots"]
                assert sum(row[4] for row in info["saved"]) >= 1, info["saved"]
                assert any(row[-1] == "saturn" for row in info["saved"]), info["saved"]
                assert p.locator(".prLog.adrift").count() >= 1
                cmd("pilots")
                wait(".prFeed")
                pr("send")
                pr("skip")
                assert sum(row[4] for row in val(campaign)["pilots"]) >= 2
                shot("both")
        else:
            raise ValueError(case)
        assert not errors, errors
        info["ok"] = True
        print(case, engine, info.get("renderer"), "OK", flush=True)
    except Exception:
        print(case, errors, p.locator("body").inner_text()[-580:], flush=True)
        p.screenshot(path=root / (case + "-failed.png"), timeout=40000)
        raise
    finally:
        (root / (case + ".json")).write_text(json.dumps(info, indent=2) + "\n")
        b.close()


if __name__ == "__main__":
    with sync_playwright() as pw:
        for case in sys.argv[1:] or ["drill", "drill-phone-lite"]:
            run(pw, case)
