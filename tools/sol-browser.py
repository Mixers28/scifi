"""Play an entire campaign through visible controls, never writing game state."""

from browser import read_save, chrome, serve, sync_playwright
from pathlib import Path
import json
import os
import hashlib
import subprocess
import sys

base = Path(os.environ.get("GAME_DIR", "dist"))
loop = "--loop" in sys.argv
default = "scratch/evidence/loop" if loop else "game-dev/slices/recovery/evidence"
evidence = Path(os.environ.get("EVIDENCE", default))
foundry = "--foundry" in sys.argv
orbital = "--orbit" in sys.argv
if foundry:
    evidence = evidence / "pioneer"
evidence.mkdir(exist_ok=True, parents=True)
route = ["node", "tools/foundry-career.js", "--json", "--ports"] if foundry else ["node", "tools/sol-tour.js"]
steps = json.loads(subprocess.check_output(route))["steps"]
if orbital or not foundry:
    # Use the earnings from Neptune to upgrade before the last encounter.
    # Pioneer keeps its custom hull and only needs the beam upgrade.
    last = next(s for s in steps if s["type"] == "win" and s["site"] == "pluto")
    upgrades = [("research", "beam")]
    if not foundry:
        upgrades.append(("commission", 2))
    for action, arg in upgrades:
        item = next(s for s in steps if s["type"] == action and s.get("arg") == arg)
        assert item["site"] == last["site"]
        steps.remove(item)
        steps.insert(steps.index(last), item)
ship_actions = []
services = []
log = []
errors = []
external = []
images = []


def browser_run(pw):
    build = hashlib.sha256((base / "index.html").read_bytes()).hexdigest()
    url = serve(str(base))
    b = chrome(pw)
    p = b.new_page(viewport={"width": 1280, "height": 720})
    p.set_default_timeout(21000)
    navigations = []
    p.on("framenavigated", lambda f: navigations.append(f.url) if f == p.main_frame else None)
    p.on("pageerror", lambda e: errors.append(e.stack))
    p.on("console", lambda m: errors.append(m.text[:550]) if m.type == "error" else None)
    p.on(
        "request",
        lambda r: external.append(r.url[:120])
        if r.url.startswith("http") and not r.url.startswith(url)
        else None,
    )

    def snap(tag):
        p.screenshot(path=evidence / (tag + ".png"))
        images.append(tag)

    def state():
        return read_save(p)

    def modal():
        return p.locator("#solDialog[open]").count() > 0

    def cmd(key):
        prefix = "#solPanel " if modal() else "#sol "
        selector = prefix + '[data-cmd="' + key + '"]:visible'
        try:
            p.locator(selector).first.click()
        except Exception:
            print(
                "CLICK",
                key,
                p.locator(selector).first.evaluate("""n=>{
             let r=n.getBoundingClientRect()
             return [r.toJSON(),getComputedStyle(n).pointerEvents,document.elementsFromPoint(r.x+r.width/2,r.y+r.height/2).map(x=>x.id||x.tagName)]
            }""")
                if p.locator(selector).count()
                else None,
                flush=True,
            )
            raise

    def press(key):
        p.keyboard.press(key)

    def close():
        if modal():
            press("Escape")

    def complete():
        p.wait_for_selector("#solDialog[open]", timeout=78000)
        return p.inner_text("#modalHeading").lower()

    def play(site, patrol=False, retry=False):
        # The commander reads cues from the HUD. The 2x button, pause and
        # weapons are the same controls a player can press on screen.
        cmd("fight")
        p.wait_for_timeout(225)
        if site == "earth" and not patrol:
            press("Space")
            for k in ["5", "1", "2"]:
                press(k)
            p.wait_for_function("document.querySelectorAll('.weapon.queued').length===3")
            snap("earth-queue")
            press("Space")
        if retry and site == "pluto":
            # Split the two lines of fire and descend below the dreadnoughts.
            press("Space")
            for key in ["g", "g", "q", "q", "q"]:
                press(key)
            assert p.inner_text("#formation").lower() == "flank"
            press("Space")
        cmd("rate")
        p.evaluate(r"""() => {
           const find = id => document.getElementById(id)
           function action(id){const el=find('cmd'+id);if(el && !el.classList.contains('waiting'))el.click()}
           function tick(){
              if (!find('timer')||find('solDialog').open) {clearInterval(timer);return}
              action(4); action(0); action(1);
              const [hp,full]=find('flightHp').textContent.replaceAll(',','').split('/').map(Number)
              if(hp < full*.82 || /Escort [0-7]?\d%/.test(find('wingState').textContent))action(2);
              if(find('signal').textContent.includes('Beam lock'))action(3)
              if(find('cmd6')?.classList.contains('urgent'))action(6)
              action(7);action(5);
           }
           const timer=setInterval(tick,210);tick()
        }""")
        if site == "earth" and not patrol:
            p.wait_for_timeout(900)
            snap("earth-orbit")
            press("v")
            p.wait_for_timeout(800)
            snap("earth-follow")
            press("v")
            p.wait_for_timeout(130)
            snap("earth-tactical")
            if not orbital:
                press("v")
        if site in ["mars", "jupiter", "saturn", "neptune", "pluto"]:
            p.wait_for_timeout(890)
            snap(site + "-battle")
        result = complete()
        if (orbital or loop) and not retry and "disabled" in result:
            snap(site + "-disabled")
            cmd("bridge")
            assert state().get("damage")
            service()
            assert state()["here"] == site
            return play(site, patrol=patrol, retry=True)
        assert "lost" not in result and "disabled" not in result, site + " " + result
        if patrol:
            assert "patrol complete" in result, result
            snap("patrol-" + str(state()["patrols"]))
        elif site in ["earth", "neptune", "pluto"]:
            snap(site + "-won")
        assert state()["wreck"][site]

    def upgrade(item):
        """Physically select each part and port. Compare the result with the independent route."""
        before = state()
        assert item["site"] == before["here"]
        target = item["arg"]["fit"]
        first = item["arg"]["id"] is None
        close()
        press("b" if first else "y")
        p.wait_for_selector('#snapScene[data-renderer="webgl"]')
        if first:
            assert p.inner_text("#snapCount").startswith("1 /")
        else:
            assert (
                before["hull"] == 4 and p.input_value("#snapName") == before["yard"]["ships"]["4"]["name"]
            )
        p.fill("#snapName", target["name"])
        p.locator("#snapName").blur()

        def button(key):
            p.locator('[data-snap="' + key + '"]:visible').first.click()

        for key in item["buttons"]:
            if key == "confirm":
                assert p.inner_text("#snapTitle") == "Flight deck"
                assert p.input_value("#fdRole") == "hive"
                assert "STARBOARD" in p.inner_text("#fdBearing").upper()
                snap("refit-port")
            button(key)
        assert int(p.inner_text("#snapCount").split("/")[0]) == item["parts"]
        assert p.is_enabled("#snapApply"), p.inner_text("#snapStatus")
        assert state() == before
        button("save")
        assert state()["yard"]["plans"][-1] == target
        p.wait_for_timeout(560)
        snap("kit-" + item["site"])
        button("apply")
        quote = p.inner_text("#snapDialog .ydBill").lower()
        assert quote == f"{8 if first else 2} days · {item['cost']} alloy · {item['extraCores']} cores", (
            quote
        )
        button("confirm")
        after = state()
        assert after["yard"]["ships"]["4"] == target
        assert after["hull"] == 4 and after["escort"] == 0
        assert after["day"] - before["day"] == (8 if first else 2)
        assert after["cores"] == before["cores"] - item["extraCores"]
        assert after["alloy"] >= before["alloy"] - item["cost"]
        ship_actions.append(
            dict(
                site=before["here"],
                kit=target,
                actions=len(item["buttons"]),
                parts=item["parts"],
                day=after["day"],
                drops=after["drops"],
                quote=quote,
            )
        )
        p.wait_for_selector("#snapConstruction", state="hidden")
        button("exit")
        p.wait_for_selector("#solDialog", state="hidden")
        assert state() == after
        snap("ready-" + item["site"])

    def service():
        # Respond to the actual state, since combat timing and hit locations
        # can differ from the headless reference on a slow or fast renderer.
        before = state()
        if not before.get("damage"):
            return
        origin = before["here"]
        close()
        press("d")
        p.wait_for_selector("#dcOrders")
        for count in range(60):
            current = state()
            if not current.get("damage"):
                break
            target = int(p.get_attribute("#solPanel", "data-ship"))
            if str(target) not in current["damage"]:
                p.locator("#dcChoose").select_option(next(iter(current["damage"])))
                continue
            opts = p.locator("#dcOrders [data-dc]:enabled").evaluate_all("xs=>xs.map(x=>x.dataset.dc)")
            action = next((k for k in ["dock", "reserve", "drones", "tow"] if k in opts), None)
            if not action:
                action = next((k for k in opts if k.startswith("part:")), None)
            assert action, (opts, p.inner_text("#dcOrders"))
            p.locator('[data-dc="' + action + '"]').click()
            # A completed job hides the progress row. Test the skip button
            # and click it within one browser task, as for map transfers.
            p.evaluate("""()=>{
                const btn=document.querySelector('#dcProgress:not([hidden]) [data-dc=skip]')
                if(btn?.getClientRects().length)btn.click()
            }""")
            p.wait_for_selector("#dcProgress[hidden]", state="attached")
            after = state()
            assert after["day"] > current["day"]
            services.append(
                dict(
                    ship=target,
                    job=action,
                    origin=current["here"],
                    at=after["here"],
                    days=after["day"] - current["day"],
                )
            )
        assert not state().get("damage")
        close()
        if state()["here"] != origin:
            cmd("atlas")
            cmd("select:" + origin)
            cmd("fly")
            p.evaluate("""()=>{
                const btn=document.querySelector('#flightInfo [data-cmd=skip]')
                if(btn?.getClientRects().length)btn.click()
            }""")
            p.wait_for_selector("#flightInfo", state="hidden")
            assert state()["here"] == origin

    def run_step(item):
        site = item["site"]
        k = item["type"]
        arg = item.get("arg")
        if k == "win":
            play(site)
        elif k == "patrol":
            play(site, patrol=True)
        elif k == "refit":
            before = state()
            cmd("fleet")
            cmd("yard:0")
            p.locator('[data-yd="slot:engine"]').click()
            p.locator('[data-yd="equip:boost"]').click()
            p.locator("#yardApply").click()
            p.locator('[data-yd="confirm"]').click()
            assert state()["yard"]["ships"]["0"]["engine"] == "boost"
            assert state()["day"] == before["day"] + 2
            snap("post-campaign-refit")
            p.locator('[data-yd="exit"]').first.click()
        elif k == "outfit":
            upgrade(item)
        elif k == "dock":
            cmd("salvage")
            cmd("approach")
            cmd("rate")
            if site == "earth":
                p.wait_for_timeout(1900)
                snap("recovery")
            assert "recovered" in complete()
            assert site not in state()["wreck"]
            close()
            service()
        elif k == "recover":
            cmd("recover")
            service()
        elif k == "fly" and orbital and site == "l1":
            close()
            before = state()
            cmd("select:l1")
            press("g")
            p.wait_for_selector("[data-course=via]")
            assert p.input_value("[data-course=via]") == "luna"

            def flight_order(order):
                p.locator('[data-orbit="' + order + '"]:visible').first.click()

            flight_order("launch")
            flight_order("rate")
            flight_order("rate")
            p.wait_for_selector('#orbital[data-phase="cue"]', timeout=70000)
            snap("lunar-flip")
            flight_order("arm")
            p.wait_for_selector('#orbital[data-phase="arrived"]', timeout=45000)
            assert state() == before
            flight_order("dock")
            assert "via Luna" in state()["log"][0]["text"]
            snap("lunar-arrival")
        elif k == "fly":
            close()
            if site in ("jupiter", "neptune"):
                cmd("orbits")
                p.wait_for_selector("#orbit-globes:visible")
                p.wait_for_selector("#solToast", state="hidden")
            cmd("atlas")
            cmd("select:" + site)
            if arg.get("fast"):
                cmd("travelMode")
                cmd("fast")
            cmd("fly")
            if site == "mars":
                p.wait_for_timeout(780)
                snap("transfer-to-mars")
            if site in ("jupiter", "neptune"):
                p.wait_for_timeout(1080)
                snap("transfer-to-" + site)
            # Arrivals can finish during a map screenshot. Click only if the
            # actual skip control is still visible in that animation frame.
            p.evaluate("""() => {
                const skip = document.querySelector('#flightInfo [data-cmd=skip]')
                if (skip?.getClientRects().length) skip.click()
            }""")
            p.wait_for_selector("#flightInfo", state="hidden")
            assert state()["here"] == site
            if site in ("jupiter", "neptune"):
                p.wait_for_selector("#flightInfo", state="hidden")
                cmd("orbits")
                p.wait_for_selector("#chart:visible")
            if site in ["luna", "jupiter", "pluto"]:
                snap(site + "-map")
        elif k == "extract":
            cmd("extract")
            cmd("rate")
            cmd("approach")
            if site == "bennu":
                p.wait_for_timeout(1300)
                snap("asteroid-mining")
            p.evaluate(r"""() => {
              const timer=setInterval(()=>{
                let a=document.getElementById('approach');
                if (!a||document.querySelector('#solDialog[open]')){clearInterval(timer);return}
                if (a.textContent.trim().toLowerCase()==='approach')a.click()
              },210)
            }""")
            assert "cargo" in complete()
            close()
        elif k == "build":
            cmd("buildInfo")
            cmd("build")
        elif k == "research":
            cmd("lab")
            if arg == "twin":
                snap("tech")
            cmd("study:" + arg)
            assert arg in state()["tech"]
        elif k == "defend":
            cmd("raids")
            snap("raids")
            cmd("defend:" + arg)
            close()
        elif k in ["flag", "escort", "commission"]:
            cmd("fleet")
            cmd("unassign" if k == "escort" and arg is None else k + ":" + str(arg))
            close()
            assert state()["escort" if k == "escort" else "hull"] == arg
        else:
            raise ValueError(k)
        s = state()
        assert s["here"] == site
        assert s["alloy"] >= 0 and s["cores"] >= 0
        assert not errors, errors[:1]
        log.append(
            {key: s[key] for key in ["day", "here", "battles", "alloy", "cores", "hull", "escort"]}
            | {"action": k}
        )
        print(len(log), k, site, s["day"], s["alloy"], s["cores"], flush=True)

    p.goto(url)
    p.evaluate("document.fonts.ready")
    p.wait_for_timeout(450)
    snap("campaign")
    try:
        assert state() is None, "Playthrough requires a fresh browser profile"
        for i, item in enumerate(steps):
            run_step(item)
        assert len(state()["visited"]) == 21 and "neptune" in state()["cleared"]
        assert len(state()["tech"]) == 9
        if foundry:
            assert len(ship_actions) == 4 and state()["owned"] == [0, 4]
            assert state()["yard"]["plans"] == [q["kit"] for q in ship_actions]
            assert state()["yard"]["ships"]["4"]["name"] == "Pioneer IV"
        else:
            assert len(state()["owned"]) == 4
        cmd("atlas")
        snap("all-sites")
        close()
        cmd("fleet")
        snap("all-hulls")
        close()
        if loop:
            # Continue from the real Pluto recovery in the same document.
            # No reload, save import, storage injection or direct game calls.
            before = state()
            assert "pluto" in before["cleared"] and not before["wreck"]
            for action, arg in [
                ("fly", {"id": "earth"}), ("patrol", None), ("recover", None),
                ("refit", None), ("flag", 0), ("patrol", None), ("recover", None),
            ]:
                run_step({"type": action, "site": "earth", "arg": arg})
            after = state()
            assert after["battles"] == before["battles"] + 2
            assert after["patrols"] == before["patrols"] + 2
            assert after["drops"] > before["drops"] and not after["wreck"]
            assert after["cleared"] == before["cleared"] and after["tech"] == before["tech"]
            assert len(navigations) == 1, navigations
            assert p.is_hidden("#saveWarning")
            snap("continuous-return")
            print("Continuous route complete. Checking persistence separately.", flush=True)
        navigations_before_reload = len(navigations)
        saved = state()
        p.reload()
        p.wait_for_selector("#flagImage")
        assert state() == saved
        cmd("menu")
        cmd("codes")
        code = p.locator("#solCode").input_value()
        assert code.startswith("OV1.")
        (evidence / "all-sites.ov").write_text(code)
        if loop:
            # Only reset the disposable profile after proving the completed
            # campaign can be resumed. Free play itself must never reset it.
            cmd("menu")
            cmd("restart")
            cmd("confirmRestart")
            fresh = state()
            assert fresh["day"] == fresh["battles"] == fresh["patrols"] == 0
            assert fresh["visited"] == ["earth"] and fresh["owned"] == [0]
            assert not fresh["cleared"] and not fresh["tech"] and not fresh.get("yard")
            assert p.is_visible('#briefing [data-cmd="fight"]')
            snap("new-campaign")
        print("Complete", len(log), "actions", len(saved["visited"]), "locations", flush=True)
        assert not external and not errors, (external, errors)
        proof = {
            "build": build,
            "browser": b.version,
            "actions": log,
            "lunar_intercept": orbital,
            "hull_changes": ship_actions,
            "service_orders": services,
            "final": saved,
            "screens": images,
            "errors": errors,
            "outbound": external,
            "continuous": loop,
            "navigations_before_reload": navigations_before_reload,
        }
        (evidence / "browser.json").write_text(json.dumps(proof, indent=2, ensure_ascii=False))
    except Exception:
        snap("failed")
        print("ERRORS", errors[:2], p.locator("#sol").inner_text()[:620], flush=True)
        raise
    finally:
        b.close()


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser_run(pw)
