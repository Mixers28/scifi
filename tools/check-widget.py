"""Check the self-contained Page fragment with and without a state bridge.

Prefer the official render.py test frame when present. The standalone
fallback reproduces the script-only sandbox and serves no third-party code.
"""

from pathlib import Path
from browser import chrome, sync_playwright, serve
import os
import json
import base64
import html
import hashlib
import subprocess

root = Path(os.environ.get("WIDGET_WORK", "scratch/widget"))
root.mkdir(parents=True, exist_ok=True)
target = Path(os.environ.get("EVIDENCE", "game-dev/slices/recovery/evidence"))
target.mkdir(parents=True, exist_ok=True)
fragment = Path(os.environ.get("WIDGET_DIR", "page")) / "orbital-vanguard.html"
official = Path("scratch/viz/scripts/render.py")
checkpoints = root / "checkpoints"
subprocess.run(
    ["node", "tools/sol-tour.js"],
    stdout=subprocess.DEVNULL,
    check=True,
    env={**os.environ, "CHECKPOINTS": str(checkpoints)},
)
if official.exists():
    subprocess.run(
        [
            "python3",
            str(official),
            str(fragment.resolve()),
            str((root / "index.html").resolve()),
            "--force",
        ],
        check=True,
    )
else:
    base = "<meta charset=utf-8><style>body{margin:0;font:14px sans-serif;--foreground:#111;--border:#ccc} .viz-row{display:flex;flex-wrap:wrap;gap:6px}</style>"
    data = html.escape(base + fragment.read_text(), quote=True)
    (root / "index.html").write_text(
        '<!doctype html><meta charset="utf-8"><style>body{margin:0}iframe{display:block;width:100%;height:100vh;border:0}</style>'
        '<iframe sandbox="allow-scripts" srcdoc="'
        + data
        + '"></iframe>'
    )


def encoded(s):
    return "OV1." + base64.b64encode(json.dumps(s, ensure_ascii=False).encode()).decode()


def readcode(text):
    assert text.startswith("OV1.")
    return json.loads(base64.b64decode(text[4:]).decode())


def fixture(name):
    s = json.loads((checkpoints / (name + ".json")).read_text())
    s["log"] = s["log"][:15]
    return s


bridge = """
window.writes=[]
window.openai={widgetState:null,
  setWidgetState(data){
      window.writes.push(data)
      window.openai.widgetState=data
      dispatchEvent(new CustomEvent('openai:set_globals',{detail:{globals:{widgetState:data}}}))
      return Promise.resolve()
  }
}
"""
errors = []
captures = []
with sync_playwright() as pw:
    url = serve(str(root))
    browser = chrome(pw)
    p = browser.new_page(viewport={"width": 1000, "height": 1000})
    p.set_default_timeout(7200)
    p.on("pageerror", lambda e: errors.append(e.stack))
    p.route(
        "https://**/*",
        lambda route: route.fulfill(status=200, content_type="application/javascript", body=""),
    )
    if official.exists():
        p.add_init_script("""
        window.writes=[]
        addEventListener('openai:set_globals', e=>{
          const detail=e.detail?.globals
          if(!detail?.widgetState||Object.keys(detail).length!==1||window.sendingFixture)return
          window.writes.push(detail.widgetState)
        })""")
    else:
        p.add_init_script(bridge)
    p.goto(url)
    p.frame_locator("iframe").locator("#ov-details").wait_for()
    f = next(frame for frame in p.frames if frame.locator("#ov-details").count())

    def snap(tag):
        p.wait_for_timeout(240)
        p.screenshot(path=target / (tag + ".png"), full_page=True)
        captures.append(tag)

    def cmd(action):
        f.locator('[data-do="' + action + '"]').first.click()
        # Loading portraits affects the frame and its parent at different
        # times. Let both settle before aiming at a new row.
        if action == "fleet" and f.locator("img[data-sprite]").count():
            f.wait_for_function("()=>Array.from(document.images).every(x=>x.complete)")
            p.wait_for_timeout(145)

    def choose(site):
        f.locator("#ov-site").select_option(site)

    def size(width, height):
        p.set_viewport_size(dict(width=width, height=height))
        p.wait_for_timeout(285)
        bounds = f.evaluate("""() => [document.documentElement.scrollWidth,innerWidth]""")
        assert bounds[0] <= bounds[1] + 1, bounds

    def text():
        return f.locator("#ov-details").inner_text()

    def writes():
        return f.evaluate("window.writes")

    def send(data):
        f.evaluate(
            """d => {window.sendingFixture=true;window.openai.widgetState=d
          dispatchEvent(new CustomEvent('openai:set_globals',{detail:{globals:{widgetState:d}}}));window.sendingFixture=false}""",
            data,
        )

    def code():
        return f.locator("#ov-code").input_value()

    def finish():
        assert not errors, errors[:1]
        f.locator('[data-do="pause"]').wait_for(state="detached", timeout=65000)
        assert not errors, errors[:2]

    def fight(launch=True):
        if launch:
            cmd("fight")
        cmd("rate")
        f.evaluate("""() => {
           function action(i){let el=document.querySelector('[data-do="fire:'+i+'"]');if(el)el.click()}
           function tick(){
              const hint=document.getElementById('ov-feedback').textContent
              if(!document.getElementById('ov-hull')){clearInterval(interval);return}
              action(4);action(0);action(1)
              const nums=document.getElementById('ov-hull').textContent.match(/[0-9]+/g).map(Number)
              if(nums[0]<nums[1]*.81)action(2)
              if(hint.includes('Beam lock'))action(3)
              if(hint.includes('missiles'))action(6)
              action(7);action(5)
           }
           const interval=setInterval(tick,210);tick()
        }""")

    def yard_suite():
        def choose_module(slot, part):
            cmd("mount:" + slot)
            f.locator("#ov-part").select_option(part)
            assert f.locator("#ov-part").input_value() == part

        def order():
            cmd("review")
            cmd("confirmFit")
            return writes()[-1]["privateContent"]["campaign"]

        size(924, 1080)
        n = len(writes())
        send({"privateContent": {"campaign": fixture("saturn")}})
        assert len(writes()) == n
        cmd("yard")
        assert "Vector drive" in text()
        cmd("yard:new")
        f.locator("#ov-name").fill("Kestrel")
        f.locator("#ov-paint").select_option("4")
        cmd("basics")
        choose_module("engine", "vector")
        choose_module("gun", "spinal")
        choose_module("bay", "hive")
        assert "more power" in text()
        assert f.locator('[data-do="review"]').is_disabled()
        choose_module("power", "core")
        choose_module("extra", "ring")
        snap("page-shipyard")
        for w in [744, 390, 340, 320]:
            size(w, 1000)
        snap("page-shipyard-phone")
        size(940, 1110)
        assert len(writes()) == n
        cmd("trial")
        assert "Kestrel" in f.locator("#ov-stock").inner_text()
        cmd("fire:7")
        cmd("fire:1")
        cmd("camera")
        snap("page-trial")
        cmd("abort")
        assert f.locator("#ov-name").input_value() == "Kestrel"
        cmd("fleet")
        cmd("keep")
        assert len(writes()) == n
        data = order()
        assert len(writes()) == n + 1
        assert data["hull"] == 4 and data["escort"] == 1
        assert data["yard"]["ships"]["4"] == dict(
            name="Kestrel",
            frame=0,
            gun="spinal",
            engine="vector",
            bay="hive",
            power="core",
            extra="ring",
            paint=4,
        )
        cmd("inspect:4")
        snap("page-keel")
        cmd("map")
        snap("page-flagship")
        cmd("log")
        cmd("codes")
        assert readcode(code()) == data
        (target / "page-shipyard.ov").write_text(code())
        cmd("fleet")
        cmd("yard:4")
        choose_module("engine", "main")
        before = order()
        cmd("yard:0")
        choose_module("engine", "vector")
        after = order()
        assert after["yard"]["ships"]["0"]["engine"] == "vector"
        assert after["cores"] == before["cores"] and "vector" not in after["yard"]["made"]
        assert after["day"] == before["day"] + 2
        cmd("flag:0")
        cmd("scrap:4")
        cmd("recycle")
        assert 4 not in writes()[-1]["privateContent"]["campaign"]["owned"]
        cmd("log")
        cmd("codes")
        f.locator("#ov-code").fill((target / "page-shipyard.ov").read_text())
        cmd("restore")
        cmd("load")
        assert writes()[-1]["privateContent"]["campaign"] == data
        cmd("yard")
        cmd("library")
        cmd("writePlan")
        assert writes()[-1]["privateContent"]["campaign"]["yard"]["plans"] == [data["yard"]["ships"]["4"]]
        snap("page-plans")
        cmd("copy:0")
        assert f.locator("#ov-name").input_value() != "Kestrel"
        assert f.locator("#ov-part").input_value() == "spinal"
        cmd("library")
        cmd("erase:0")
        cmd("erasePlan")
        assert "plans" not in writes()[-1]["privateContent"]["campaign"]["yard"]
        cmd("map")
        cmd("discard")
        fight()
        cmd("camera")
        cmd("camera")
        p.wait_for_timeout(240)
        assert "Kestrel" in f.locator("#ov-stock").inner_text()
        cmd("camera")
        snap("page-live-sortie")
        finish()
        assert "Orbit secured" in text(), text()
        assert writes()[-1]["privateContent"]["campaign"]["battles"] == data["battles"] + 1
        cmd("home")
        assert not errors, errors[:1]
        print("Page built, tested, refitted, recycled and restored Kestrel", flush=True)
        for which in ("07-Shipyard", "08-Fleet"):
            sample = Path("examples/" + which + ".txt").read_text().strip()
            cmd("log")
            cmd("codes")
            f.locator("#ov-code").fill(sample)
            cmd("restore")
            cmd("load")
            current = writes()[-1]["privateContent"]["campaign"]
            assert readcode(sample) == current
            assert len(current["yard"]["plans"]) == 8
            if which.startswith("07"):
                cmd("yard")
                cmd("library")
                # The eighth plan can be below the frame's scroll edge.
                # Exercise keyboard activation on the last New ship button.
                f.locator('[data-do="copy:7"]').press("Enter")
                assert f.locator("#ov-name").input_value() == "Peregrine"
                assert f.locator('[data-do="review"]').is_enabled()
                cmd("map")
            else:
                assert len(current["yard"]["ships"]) == 8
                cmd("fleet")
                size(354, 880)
                cmd("yard:8")
                assert f.locator("#ov-name").input_value() == "Halcyon"
                snap("page-shipyard-fleet")
                cmd("map")
        print("Page loaded all eight plans and the commissioned fleet.", flush=True)

    def magpie_suite():
        # This sample starts with the same Earth cargo that crossed over from WebGL.
        plan = json.loads(Path("examples/breach/Magpie.ovhull").read_text())
        data = Path("examples/breach/Magpie.txt").read_text().strip()
        size(390, 960)
        cmd("log")
        cmd("codes")
        f.locator("#ov-code").fill(data)
        cmd("restore")
        cmd("load")
        start = writes()[-1]["privateContent"]["campaign"]
        assert start == readcode(data)
        assert start["alloy"] == 24 and start["yard"]["made"] == {
            "boost": 1,
            "strike": 1,
        }
        cmd("yard")
        cmd("library")
        cmd("copy:0")
        assert f.locator("#ov-name").input_value() == "Magpie"
        assert f.locator("#ov-installed option").count() == 8
        assert f.locator("[data-do=review]").is_enabled()
        cmd("review")
        snap("page-magpie-order")
        # The full-page capture resizes the outer iframe while the host
        # restores its scroll position. Use native keyboard activation
        # here. The other two commissioning cases use pointer input.
        confirm = f.locator("[data-do=confirmFit]")
        assert confirm.is_visible() and confirm.is_enabled()
        confirm.press("Enter")
        confirm.wait_for(state="detached")
        ship = writes()[-1]["privateContent"]["campaign"]
        assert ship["hull"] == 4 and ship["yard"]["ships"]["4"] == plan, (
            ship["hull"],
            ship["yard"]["ships"].get("4"),
            text()[-400:],
        )
        assert ship["cores"] == start["cores"] == 3 and ship["day"] == start["day"] + 8
        snap("page-magpie")
        cmd("log")
        cmd("codes")
        assert readcode(code()) == ship and not errors
        (target / "starter-page.json").write_text(
            json.dumps(
                {
                    "sha256": hashlib.sha256(fragment.read_bytes()).hexdigest(),
                    "official_frame": official.exists(),
                    "browser": browser.version,
                    "ship": plan,
                    "cores": ship["cores"],
                    "days": ship["day"] - start["day"],
                    "errors": errors,
                    "save_code_round_trip": True,
                },
                indent=2,
            )
            + "\n"
        )
        cmd("map")
        print(
            "Page restored, commissioned and exported Magpie with both captured systems.",
            flush=True,
        )

    def hull_suite():
        def field(key):
            return f.locator("#ov-" + key)

        def select(key, value):
            field(key).select_option(str(value))

        def count(n):
            assert field("installed").locator("option").count() == n, (n, text()[:250])

        def enabled(action, value=True):
            assert f.locator(f'[data-do="{action}"]').first.is_enabled() == value, (action, text()[-360:])

        def state():
            return writes()[-1]["privateContent"]["campaign"]

        def start():
            cmd("yard")
            cmd("forge")
            assert "Hull builder" in text()

        def check_out():
            cmd("review")
            cmd("confirmFit")
            return state()

        def pos(x=0, y=0, z=0):
            return (x + 15) * 1024 + (y + 15) * 32 + z + 15

        def pick(x=0, y=0, z=0):
            select("installed", pos(x, y, z))

        def assert_part(x=0, y=0, z=0):
            assert int(field("installed").input_value()) == pos(x, y, z), field("installed").input_value()

        size(925, 1230)
        fresh = fixture("saturn")
        send({"privateContent": {"campaign": fresh}})
        n = len(writes())
        start()
        count(1)
        enabled("review", False)
        enabled("trial", False)
        enabled("remove", False)
        snap("page-foundry-core")
        scene = field("scene")
        rect = scene.bounding_box()
        scene.click(position=dict(x=rect["width"] * 0.50, y=rect["height"] * 0.09))
        count(2)
        assert_part(y=1)
        cmd("roll")
        assert "90°" in text()
        cmd("step:1")
        count(3)
        pick(y=1)
        cmd("remove")
        count(3)
        assert "Connect every module" in text()
        pick(1, 1)
        cmd("move")
        pick()
        cmd("step:0")
        count(3)
        assert_part(-1)
        cmd("undo")
        count(3)
        cmd("redo")
        assert_part(-1)
        select("kind", "gun")
        select("brush", "spinal")
        cmd("swap")
        pick()
        cmd("pair")
        select("kind", "bay")
        cmd("step:4")
        count(5)
        snap("page-foundry-pair")
        cmd("pair")
        pick()
        select("kind", "engine")
        select("brush", "vector")
        cmd("step:1")
        select("facing", 0)
        enabled("trial", False)
        cmd("align")
        cmd("basics")
        assert "power" in text()
        field("name").fill("Ardent")
        select("paint", 5)
        enabled("trial")
        enabled("review")
        for width in (1024, 810, 736, 540, 440, 390, 340, 320):
            size(width, 1100)
        snap("page-foundry-phone")
        p.emulate_media(color_scheme="dark")
        size(390, 1280)
        cmd("centerHull")
        snap("page-foundry-phone-dark")
        p.emulate_media(color_scheme="light")
        size(900, 1170)
        snap("page-foundry-ready")
        cmd("trial")
        assert "Ardent" in field("stock").inner_text()
        cmd("fire:1")
        cmd("camera")
        snap("page-foundry-sortie")
        cmd("abort")
        assert field("name").input_value() == "Ardent"
        assert field("paint").input_value() == "5"
        cmd("map")
        cmd("keep")
        assert len(writes()) == n, (n, len(writes()))
        cmd("library")
        cmd("writePlan")
        plan = state()["yard"]["plans"][-1]
        assert (
            plan["name"] == "Ardent"
            and plan["engine"] == "vector"
            and plan["gun"] == "spinal"
            and plan["grid"]
        )
        cmd("keep")
        first = check_out()
        assert first["yard"]["ships"][str(first["hull"])] == plan
        assert first["day"] == fresh["day"] + 8
        cmd("inspect:" + str(first["hull"]))
        assert "Bays ×2" in text()
        snap("page-foundry-inspect")
        cmd("yard:" + str(first["hull"]))
        pick(0, 1)
        cmd("remove")
        assert "1 alloy returned" in text()
        second = check_out()
        # A two-day refit can also cross the weekly mine payout.
        assert second["day"] == first["day"] + 2
        income = int(
            subprocess.check_output(
                [
                    "node",
                    "--input-type=module",
                    "-e",
                    """import {weekly,NAV_DAYS} from './src/sol/campaign.js'
            const s=JSON.parse(process.argv[1])
            let n=0; for(let i=0;i<2;i++){ s.day++
              if(!(s.day%NAV_DAYS)) n+=Math.floor(weekly(s)+(s.day%14===0?.5:0)) }
            console.log(n)""",
                    json.dumps(first),
                ]
            )
        )
        assert second["alloy"] == first["alloy"] + income + 1, (first["alloy"], income, second["alloy"])
        cmd("log")
        cmd("codes")
        (target / "page-foundry.ov").write_text(code())
        assert readcode(code()) == second
        cmd("yard")
        cmd("library")
        cmd("retro:0")
        assert "Ardent" == field("name").input_value()
        third = check_out()
        assert third["yard"]["ships"][str(first["hull"])] == plan
        cmd("yard")
        cmd("library")
        cmd("example:3")
        assert "Auriga" == field("name").input_value()
        count(25)
        enabled("trial")
        enabled("review", False)
        snap("page-foundry-auriga")
        cmd("library")
        cmd("example:4")
        count(48)
        enabled("step:4", False)
        p.emulate_media(color_scheme="dark")
        snap("page-foundry-longbow-dark")
        p.emulate_media(color_scheme="light")
        cmd("library")
        for index, (name, size_n, style) in enumerate(
            [
                ("Calypso", 18, "orbital"),
                ("Breakwater", 44, "rampart"),
                ("Javelin", 43, "delta"),
                ("Orrery", 41, "halo"),
            ],
            5,
        ):
            cmd("example:" + str(index))
            count(size_n)
            assert field("style").input_value() == style and field("name").input_value() == name
            enabled("trial")
            if name == "Calypso":
                before_cut = len(writes())
                enabled("testHit", False)
                pick(x=1)
                assert "releases 9" in text()
                cmd("testHit")
                count(8)
                enabled("trial", False)
                assert "9 more detached" in text() and "Engines ×0" in text()
                snap("page-cut")
                cmd("undo")
                count(18)
                assert_part(x=1)
                enabled("trial")
                cmd("redo")
                count(8)
                cmd("undo")
                count(18)
                assert len(writes()) == before_cut
            cmd("library")
        for i, name, sections in [(9, "Vigil", 47), (10, "Shearwater", 23), (11, "Wayfarer", 9)]:
            cmd("example:" + str(i))
            assert field("name").input_value() == name
            count(sections)
            enabled("trial")
            cmd("library")
        cmd("example:0")
        count(7)
        cmd("forge")
        count(1)
        select("brush", "drum")
        cmd("step:0")
        select("deck","strike")
        cmd("launchFace:4")
        count(2)
        assert field("deck").input_value()=="strike"
        cmd("unfit")
        count(2)
        select("kind","structure")
        select("brush", "orb")
        cmd("step:0")
        count(3)
        select("style", "rampart")
        assert field("style").input_value() == "rampart"
        cmd("undo")
        assert field("style").input_value() == "orbital"
        cmd("redo")
        cmd("basics")
        snap("page-pressure")
        cmd("fleet")
        cmd("discard")
        # Restore a save made through the full WebGL game, if available.
        cargo = target / "pending-salvage.ov"
        if cargo.exists():
            cmd("log")
            cmd("codes")
            data = readcode(cargo.read_text())
            field("code").fill(cargo.read_text())
            cmd("restore")
            cmd("load")
            assert data == state()
            assert data["crates"]["earth"].get("strike") and data["crates"]["earth"].get("boost")
            cmd("recover")
            recovered = state()
            assert "crates" not in recovered and recovered["yard"]["made"] == data["crates"]["earth"]
            snap("page-cross-recovery")
            cmd("install:boost")
            check_out()
            assert state()["alloy"] == recovered["alloy"]
            assert state()["yard"]["ships"]["0"]["engine"] == "boost"
            cmd("log")
            cmd("codes")
            (target / "page-refitted.ov").write_text(code())
            cmd("map")
        saved = target / "pathfinder.ov"
        if saved.exists():
            cmd("log")
            cmd("codes")
            data = readcode(saved.read_text().strip())
            field("code").fill(saved.read_text().strip())
            cmd("restore")
            cmd("load")
            assert data == state()
            cmd("yard")
            carried = data["yard"]["ships"][str(data["hull"])]
            count(len(carried["grid"].partition(".")[0]) // 4 + 1)
            assert field("name").input_value() == carried["name"]
            cmd("map")
        assert not errors, errors
        print(
            "Page freeform builder, hit tests, move, mirror, trial, save, refit, undo and cross-edition import passed",
            flush=True,
        )

    def wing_suite():
        start = json.loads(
            subprocess.check_output(
                [
                    "node",
                    "--input-type=module",
                    "-e",
                    "import {newCampaign} from './src/sol/campaign.js';console.log(JSON.stringify(newCampaign()))",
                ]
            )
        )
        send({"privateContent": {"campaign": start}})
        cmd("fleet")
        cmd("air:0")
        f.locator("#ov-pilot").fill("Pulse")
        f.locator("#ov-air2").select_option("0")
        f.locator("#ov-air3").select_option("2")
        cmd("fileCraft")
        cmd("embark")
        cmd("embark")
        cmd("land:0")
        data = writes()[-1]["privateContent"]["campaign"]
        assert data["hangar"] == [{"name": "Pulse", "kit": "110220"}]
        assert data["yard"]["ships"]["0"]["wing"] == [
            dict(name="Pulse", kit="110220", n=1)
        ]
        snap("page-air")
        cmd("yard")
        cmd("trial")
        cmd("fire:1")
        f.wait_for_function(
            "document.getElementById('ov-flights').textContent.includes('attack')"
        )
        cmd("recall")
        f.wait_for_function(
            "document.getElementById('ov-flights').textContent.includes('ready')",
            timeout=23000,
        )
        cmd("cycleWing")
        f.wait_for_function(
            "document.getElementById('ov-flights').textContent.includes('attack')"
        )
        cmd("abort")
        cmd("log")
        cmd("codes")
        assert readcode(code()) == data
        print(
            "Page assigned a fighter and completed a recovery and relaunch", flush=True
        )

    def maintenance_suite():
        base = json.loads(Path("examples/wing/after.json").read_text())
        send({"privateContent": {"campaign": base}})
        begin = len(writes())
        cmd("fleet")
        cmd("air:1")
        cmd("land:1")
        assert "Wing service" in f.locator("#ov-feedback").inner_text()
        cmd("bench:1")
        assert all(s in text() for s in ("Peregrine 01", "Shrike 01", "Shrike 02", "Grounded", "Lost"))
        assert "4 alloy · 2 days" in text()
        cmd("site:carrier")
        assert "6 alloy · 5 days" in text()
        cmd("tail:0")
        cmd("bookWing")
        cmd("backWing")
        assert len(writes()) == begin
        cmd("bookWing")
        cmd("payWing")
        first = writes()[-1]["privateContent"]["campaign"]
        assert first["airDamage"]["1"] == [92, 16, 0]
        cmd("site:yard")
        cmd("tail:2")
        cmd("useKit")
        assert "0 alloy + 1 kit" in text()
        size(390,844)
        snap("page-wing-service")
        cmd("bookWing")
        cmd("payWing")
        second = writes()[-1]["privateContent"]["campaign"]
        assert second["airDamage"]["1"] == [92, 16, 50] and second["yard"]["frames"] == 2
        assert second["alloy"] == base["alloy"] - 1
        cmd("bookWing")
        cmd("payWing")
        final = writes()[-1]["privateContent"]["campaign"]
        assert "airDamage" not in final
        assert final["damage"] == base["damage"]
        assert final["day"] == base["day"] + 4
        assert len(writes()) == begin + 3
        cmd("log")
        cmd("codes")
        assert readcode(code()) == final
        assert not errors, errors
        size(1000,1000)
        print("Page reopened the Saturn wing, blocked a free replacement, canceled, repaired and rebuilt", flush=True)

    def pilot_suite():
        base = json.loads(Path("examples/wing/after.json").read_text())
        send({"privateContent": {"campaign": base}})
        begin = len(writes())
        cmd("pilots")
        assert "Hana Sato" in text() and "20 XP" in text()
        size(390, 844)
        snap("page-pilot")
        cmd("rescuePilots")
        rescued = writes()[-1]["privateContent"]["campaign"]
        assert rescued["day"] == 534 and rescued["pilots"][2] == [-1, 20, 1, 1, 1, 18]
        cmd("bench:1")
        cmd("tail:2")
        cmd("useKit")
        cmd("bookWing")
        cmd("payWing")
        cmd("pilots")
        assert f.locator("#ov-cockpit").input_value() == "18"
        cmd("assignPilot")
        final = writes()[-1]["privateContent"]["campaign"]
        assert final["pilots"][2] == [18, 20, 1, 1, 1, -1] and final["pilots"][3][0] == -1
        assert final["airDamage"]["1"] == [77, 16, 50] and len(writes()) == begin + 3
        snap("page-reassigned")
        cmd("log")
        cmd("codes")
        assert readcode(code()) == final
        size(1000, 1000)
        send({"privateContent": {"campaign": json.loads(Path("examples/wing/before.json").read_text())}})
        # The sandbox has its own animation clock. Follow the real HUD on
        # each frame. Cap long frames just as the game does, so a slow
        # machine still launches in the same window and can order pickup.
        f.evaluate("""() => {
          const action = name => document.querySelector('[data-do="' + name + '"]')
          action("fight").click()
          let last = performance.now(), elapsed = 0, launched = false
          function watch(t) {
            const flights = document.querySelector('#ov-flights')
            if (!flights) return
            elapsed += Math.max(0, Math.min(t - last, 100))
            last = t
            if (!launched && elapsed >= 2510) {
              action("cycleWing").click()
              launched = true
            }
            const rescue = action("rescue")
            if (rescue && !rescue.hidden && !rescue.disabled) rescue.click()
            if (flights.textContent.includes("safe")) {
              action("pause").click()
              return
            }
            requestAnimationFrame(watch)
          }
          requestAnimationFrame(watch)
        }""")
        f.wait_for_function(
            "()=>!document.querySelector('#ov-flights') || document.querySelector('#ov-flights').textContent.includes('safe')",
            timeout=60000,
        )
        assert "Atlas safe" in f.locator("#ov-flights").inner_text(), text()
        snap("page-pickup")
        cmd("abort")
        cmd("exit")
        last = writes()[-1]["privateContent"]["campaign"]
        assert any(p[4] for p in last["pilots"])
        assert not errors, errors
        print(
            "Page rescued, replaced, reassigned, restored via code and recovered a live ejection",
            flush=True,
        )

    def link_suite():
        # From a fresh Earth save, lose just the engine. Local defense is still legal.
        base = json.loads(
            subprocess.check_output(
                [
                    "node",
                    "--input-type=module",
                    "-e",
                    "import {newCampaign} from './src/sol/campaign.js';console.log(JSON.stringify(newCampaign()))",
                ]
            )
        )
        base["damage"] = {"0": [1000000, 1000000, 1000000, 0, 1000000, 1000000]}
        send({"privateContent": {"campaign": base}})
        f.locator('[data-do="service"]').wait_for()
        assert not f.locator('[data-do="flank"]').count()
        assert f.locator('[data-do="fight"]').is_enabled()
        snap("page-stranded")
        cmd("service")
        cmd("serviceJob:dock")
        cmd("map")
        fixed = writes()[-1]["privateContent"]["campaign"]
        assert "damage" not in fixed and fixed["day"] == 1 and fixed["alloy"] == 8
        assert f.locator('[data-do="flank"]').is_enabled()

        # Repair the very same damage as the headless campaign, using the compact UI.
        begin = len(writes())
        incoming = (target / "incoming.ov").read_text()
        size(390, 910)
        cmd("log")
        cmd("codes")
        f.locator("#ov-code").fill(incoming)
        cmd("restore")
        assert len(writes()) == begin
        cmd("load")
        assert writes()[-1]["privateContent"]["campaign"] == readcode(incoming)
        snap("page-mars")
        cmd("service")
        for k in ["drum", "strike", "rotary"]:
            snap("page-fit-" + k)
            cmd("fitPart:" + k)
        assert len(writes()) == begin + 4
        snap("page-rebuilt")
        cmd("log")
        cmd("codes")
        assert readcode(code()) == writes()[-1]["privateContent"]["campaign"]
        (target / "outgoing.ov").write_text(code())
        assert not errors, errors
        print(
            "PASS Page repaired the drive, imported the Mars fleet, replaced three sections and exported it",
            flush=True,
        )

    def vector_suite(career=False):
        begin = len(writes())
        size(375, 960)
        cmd("orbit")
        f.locator('[data-nav="bank"]').select_option("60")
        assert "+0.24" in text(), text()
        cmd("nav:edge")
        snap("page-banked")
        f.locator('[data-nav="case"]').select_option("4")
        assert "103°" in text(), text()
        f.locator('[data-nav="stern"]').select_option("0")
        assert "Masked 00:00:00" in text()
        f.locator('[data-nav="stern"]').select_option("1")
        f.locator('[data-nav="level"]').select_option("-1")
        snap("page-below")
        cmd("nav:go")
        cmd("nav:step")
        assert "Z -" in text(), text()
        for _ in range(2):
            cmd("nav:step")
        assert "Clock held" in text()
        cmd("nav:arm")
        for _ in range(2):
            cmd("nav:step")
        assert "Cut early" in text(), text()
        cmd("nav:cut")
        f.get_by_text("Engage fleet", exact=True).wait_for()
        assert "Behind the fleet" in text()
        cmd("nav:engage")
        f.wait_for_function(
            '()=>document.getElementById("ov-status")?.innerText.includes("Alt -")'
        )
        assert "Hidden aft" in f.locator("#ov-feedback").inner_text()
        snap("page-ambush")
        if career:
            fight(False)
            f.locator("#ov-hull").wait_for(state="detached", timeout=42000)
            assert "Fleet intercepted" in text(), text()
            cmd("home")
        else:
            cmd("abort")
        assert len(writes()) == begin and not errors, errors
        size(1000, 1000)
        if career:
            cmd("flank")
            assert "Practice" not in text(), text()
            cmd("nav:go")
            cmd("nav:arm")
            for _ in range(6):
                cmd("nav:step")
            cmd("nav:engage")
            assert "Alt -" not in f.locator("#ov-status").inner_text()
            assert len(writes()) == begin
            fight(False)
            f.locator("#ov-hull").wait_for(state="detached", timeout=42000)
            p.wait_for_timeout(380)
            assert len(writes()) == begin + 1, (len(writes()), text()[:180])
            assert writes()[-1]["privateContent"]["campaign"]["day"] > 0
        assert not errors, errors
        print("Page flight plane, combat handoff and save isolation passed", flush=True)

    def orbit_suite(career=False):
        begin = len(writes())
        cmd("orbit")
        assert "+0.53" in text()
        size(350, 960)
        snap("page-orbit")
        f.locator('[data-nav="side"]').select_option("-1")
        assert "-0.66" in text()
        f.locator('[data-nav="side"]').select_option("1")
        cmd("nav:go")
        cmd("nav:step")
        cmd("nav:step")
        assert "178°" in text(), text()
        snap("page-orbit-cue")
        cmd("nav:cut")
        cmd("nav:step")
        cmd("nav:step")
        assert "Missed" in text()
        cmd("nav:reset")
        f.locator('[data-nav="case"]').select_option("2")
        size(900, 960)
        cmd("nav:go")
        cmd("nav:arm")
        for _ in range(4):
            cmd("nav:step")
        assert "Velocity matched" in text()
        snap("page-orbit-match")
        cmd("nav:back")
        assert len(writes()) == begin and not errors, errors
        if career:
            sample = json.loads(Path("examples/recovery/fixed.json").read_text())
            send({"privateContent": {"campaign": sample}})
            choose("l1")
            cmd("orbit")
            cmd("nav:go")
            cmd("nav:step")
            cmd("nav:step")
            cmd("nav:arm")
            cmd("nav:step")
            cmd("nav:step")
            assert len(writes()) == begin
            cmd("nav:land")
            p.wait_for_timeout(400)
            assert len(writes()) == begin + 1, len(writes())
            dest = writes()[-1]["privateContent"]["campaign"]
            assert dest["here"] == "l1" and dest["day"] > sample["day"]
            assert "via Luna" in dest["log"][0]["text"]
        size(1000, 1000)
        assert not errors, errors
        print("Page orbit comparison, missed turn, transfer and checkpoint checks passed", flush=True)

    def drift_suite():
        begin = len(writes())
        cmd("drift")
        assert f.locator("#ov-stick button").count() == 8
        size(390, 920)
        snap("page-drift")
        cmd("approach")
        for step in ["Flip & burn", "Approach"]:
            f.locator('[data-do="approach"]').filter(has_text=step).wait_for(timeout=23000)
            snap("page-drift-" + step.split()[0].lower())
            cmd("approach")
        finish()
        assert "Velocity matched" in text(), text()
        snap("page-drift-end")
        cmd("drift")
        cmd("helm")
        f.locator("#ov-stick").wait_for(state="hidden")
        cmd("helm")
        f.locator("#ov-stick").wait_for(state="visible")
        p.keyboard.down("w")
        p.wait_for_timeout(420)
        p.keyboard.up("w")
        cmd("cut")
        cmd("pause")
        assert " · 0 u/s · " not in f.locator("#ov-status").inner_text()
        cmd("abort")
        cmd("exit")
        assert len(writes()) == begin and not errors, errors
        size(1000, 1000)
        print(
            "Drift run, return to map, keys, controls and save isolation passed",
            flush=True,
        )

    try:
        if os.environ.get("LINKS_ONLY"):
            link_suite()
            raise SystemExit(0)
        if os.environ.get("VECTOR_ONLY"):
            vector_suite(True)
            raise SystemExit(0)
        if os.environ.get("ORBIT_ONLY"):
            orbit_suite(True)
            raise SystemExit(0)
        if os.environ.get("DRIFT_ONLY"):
            drift_suite()
            raise SystemExit(0)
        if os.environ.get("PILOT_ONLY"):
            pilot_suite()
            raise SystemExit(0)
        if os.environ.get("MAINTENANCE_ONLY"):
            maintenance_suite()
            raise SystemExit(0)
        if os.environ.get("WING_ONLY"):
            wing_suite()
            raise SystemExit(0)
        if os.environ.get("MAGPIE_ONLY"):
            magpie_suite()
            raise SystemExit(0)
        if os.environ.get("FOUNDRY_ONLY"):
            hull_suite()
            raise SystemExit(0)
        if os.environ.get("YARD_ONLY"):
            yard_suite()
            raise SystemExit(0)
        snap("page-open")
        orbit_suite()
        vector_suite()
        drift_suite()
        assert not writes()
        cmd("yard")
        cmd("library")
        cmd("sample")
        assert f.locator("#ov-name").input_value() == "Asteria"
        assert f.locator('[data-do="review"]').is_disabled() and f.locator('[data-do="trial"]').is_enabled()
        cmd("map")
        assert not writes()
        print("State host", f.evaluate("Object.keys(window.openai||{})"), flush=True)
        cmd("fleet")
        cmd("inspect:1")
        snap("page-ring")
        rect = f.locator("#ov-scene").bounding_box()
        p.mouse.move(rect["x"] + 280, rect["y"] + 100)
        p.mouse.down()
        p.mouse.move(rect["x"] + 479, rect["y"] + 123, steps=4)
        p.mouse.up()
        cmd("inspect:2")
        cmd("inspect:3")
        cmd("map")
        size(390, 980)
        snap("page-phone")
        size(932, 1000)
        choose("luna")
        snap("page-luna-map")
        choose("earth")
        fight()
        cmd("raise")
        p.wait_for_timeout(505)
        cmd("pause")
        snap("page-combat")
        cmd("scope")
        for part in [1, 2, 3, 4, 5]:
            cmd("aim:" + str(part))
        assert "drive" in f.locator("#ov-scope").inner_text().lower()
        snap("page-focus")
        cmd("look:ship")
        f.locator("#ov-focus").select_option("2")
        assert f.locator("#ov-focus").input_value() == "2"
        cmd("look:target")
        size(375, 1010)
        snap("page-focus-phone")
        cmd("endScope")
        cmd("watch")
        assert "Stop tracking" in f.locator('[data-do="watch"]').inner_text()
        snap("page-tracking")
        cmd("watch")
        size(930, 1000)
        cmd("camera")
        cmd("camera")
        size(375, 970)
        snap("page-mobile-orders")
        size(932, 1000)
        cmd("camera")
        cmd("lower")
        cmd("pause")
        finish()
        assert "Orbit secured" in text(), text()
        print("Page won Earth", flush=True)
        states = writes()
        assert len(states) == 1, [s["modelContent"] for s in states]
        cmd("salvage")
        cmd("rate")
        cmd("approach")
        finish()
        assert "Wreck recovered" in text()
        print("Page docked")
        assert "damage" in states[0]["privateContent"]["campaign"]
        assert (
            writes()[-1]["privateContent"]["campaign"]["damage"]
            == states[0]["privateContent"]["campaign"]["damage"]
        )
        cmd("install:vector")
        assert "Damage control" in text()
        cmd("serviceJob:dock")
        assert "damage" not in writes()[-1]["privateContent"]["campaign"]
        cmd("install:vector")
        assert f.locator("#ov-part").input_value() == "vector"
        cmd("map")
        cmd("discard")
        assert len(writes()) == 3
        choose("luna")
        cmd("fly")
        cmd("skip")
        cmd("extract")
        cmd("approach")
        cmd("rate")
        f.evaluate("""() => {
            const next=setInterval(()=>{
              const action=document.querySelector('[data-do="approach"]')
              if(!action){clearInterval(next);return}
              if(document.querySelector('#ov-extra').textContent.startsWith('+'))action.click()
            },270)
        }""")
        finish()
        assert "Cargo secured" in text(), text()
        print("Page mined Luna")
        cmd("home")
        cmd("research")
        cmd("study:ion")
        cmd("log")
        cmd("codes")
        earned = readcode(code())
        assert "ion" in earned["tech"] and earned == writes()[-1]["privateContent"]["campaign"]
        (target / "page-luna.ov").write_text(code())
        print("Page exported Luna checkpoint", flush=True)
        f.locator("#ov-code").fill("bad code")
        cmd("restore")
        assert "invalid" in f.locator("#ov-feedback").inner_text()
        f.locator("#ov-code").fill(encoded(fixture("jupiter")))
        cmd("restore")
        cmd("load")
        assert writes()[-1]["privateContent"]["campaign"] == fixture("jupiter")
        n = len(writes())
        incoming = {"privateContent": {"campaign": fixture("neptune")}}
        send(incoming)
        assert len(writes()) == n and "Neptune" in f.locator("#ov-stock").inner_text()
        send(None)
        send({"privateContent": {"campaign": {}}})
        assert len(writes()) == n
        fight()
        p.wait_for_timeout(1200)
        snap("page-neptune")
        finish()
        print(text()[:150], flush=True)
        assert "Sol liberated" in text()
        cmd("recover")
        cmd("next")
        cmd("select:pluto")
        # Flight is blocked after a late hit takes out the flagship or an
        # escort drive. Fly the recovery route through the normal controls.
        recovery_orders = 0
        while "A disabled ship is holding the fleet here" in text():
            assert recovery_orders < 3
            cmd("service")
            if f.locator('[data-do="tow:earth"]').count():
                cmd("tow:earth")
                recovery_orders += 1
                assert writes()[-1]["privateContent"]["campaign"]["here"] == "earth"
            if f.locator('[data-do="serviceJob:reserve"]').count():
                cmd("serviceJob:reserve")
            elif f.locator('[data-do="serviceJob:dock"]').count():
                cmd("serviceJob:dock")
            else:
                f.locator('[data-do^="fitPart:"]:enabled').last.click()
            recovery_orders += 1
            cmd("map")
            # A tow returns to the ordinary map. Use its destination list
            # instead of the frontier shortcut on the victory screen.
            choose("pluto")
        assert len(writes()) == n + 2 + recovery_orders
        cmd("fly")
        cmd("skip")
        assert writes()[-1]["privateContent"]["campaign"]["here"] == "pluto"
        snap("page-frontier")
        records = writes()
        assert len(records) == n + 3 + recovery_orders, len(records)
        lengths = [len(json.dumps(item, ensure_ascii=False).encode()) for item in records]
        assert max(lengths) < 16384
        p.emulate_media(color_scheme="dark")
        size(740, 920)
        snap("page-dark")
        size(350, 890)
        choose("luna")
        snap("page-luna-phone")
        cmd("log")
        cmd("codes")
        assert readcode(code())["here"] == "pluto"
        yard_suite()
        hull_suite()
        magpie_suite()
        wing_suite()
        maintenance_suite()
        pilot_suite()
        lengths = [len(json.dumps(item, ensure_ascii=False).encode()) for item in writes()]
        assert max(lengths) < 16384
        assert not errors, errors
        report = {
            "bytes": fragment.stat().st_size,
            "sha256": hashlib.sha256(fragment.read_bytes()).hexdigest(),
            "browser": browser.version,
            "official_frame": official.exists(),
            "host": "official local script-only host"
            if official.exists()
            else "local mock of state interface",
            "write_sizes": lengths,
            "play": [
                "Earth",
                "salvage",
                "Fire control module selection and subsystem focus",
                "orbital, rampart, delta and halo patterns, early round parts and revisions",
                "Calypso pressure sphere cut, 8 of 18 remaining, undo and redo with no host writes",
                "Luna",
                "mining",
                "ion",
                "export",
                "import",
                "orbital navigation, missed flip, lunar pass and solar intercept",
                "banked course, masked fleet intercept and combat from below the plane",
                "host update",
                "Neptune",
                "victory",
                "Pluto",
                "shipyard",
                "salvaged drive",
                "trial",
                "build",
                "refit",
                "recycle",
                "save code",
                "eight saved blueprints",
                "full custom fleet",
                "freeform 3D hulls, 6 faces, move, rotate, mirror",
                "freeform trial, plans, commissioning and refit",
                "freeform save codes and reload",
                "Persistent pilot roster, manual rescue in orbit and battle, reassignment and saved careers",
                "Persistent wing, shipyard and carrier work orders with salvaged kits",
            ],
            "captures": captures,
            "errors": errors,
        }
        (target / "page.json").write_text(json.dumps(report, indent=2))
    except Exception:
        snap("page-failed")
        print("Failed", p.url, errors, text()[:480], f.locator("#ov-feedback").inner_text(), flush=True)
        raise
    finally:
        browser.close()
