"""Exercise the orbital shipyard through the same controls available to a player.

Run tools/check-widget.py first to also check the compact game's save code.
Tests never read an existing browser profile or an online campaign.
"""

from pathlib import Path
from browser import chrome, serve, sync_playwright
import base64, hashlib, json, os, statistics, struct, sys

root = Path(os.environ.get("GAME_DIR", "dist"))
ev = Path(os.environ.get("EVIDENCE", "game-dev/slices/breach/evidence"))
ev.mkdir(parents=True, exist_ok=True)
build = hashlib.sha256((root / "index.html").read_bytes()).hexdigest()
work = Path(os.environ.get("YARD_WORK", "scratch/yard/exported"))
work.mkdir(parents=True, exist_ok=True)
url = serve(str(root))


def decode(value):
    assert value.startswith("OV1.")
    return json.loads(base64.b64decode(value[4:]).decode())


def glbdata(path):
    binary = Path(path).read_bytes()
    magic, version, size, jslen, kind = struct.unpack_from("<4sIII4s", binary)
    assert (magic, version, size, kind) == (b"glTF", 2, len(binary), b"JSON")
    info = json.loads(binary[20 : 20 + jslen])
    nodes = info["nodes"]
    vessel = next(n for n in nodes if "vessel" in n.get("extras", {}))
    objects = [n for n in nodes if "children" in n and "mesh" not in n]
    groups = [n["extras"]["socket"] for n in nodes if "socket" in n.get("extras", {})]
    return dict(
        name=vessel["name"],
        kit=vessel["extras"]["kit"],
        length=vessel["extras"]["lengthMeters"],
        sockets=groups,
        groups=len(objects),
        meshes=len(info["meshes"]),
        bytes=len(binary),
        sha256=hashlib.sha256(binary).hexdigest(),
    )


class Run:
    def __init__(self, pw, suite):
        self.suite = suite
        self.lite = suite in ("layout", "portable")
        self.use_touch = suite in ("layout", "touch")
        self.browser = chrome(pw, ["--disable-webgl"] if self.lite else [])
        self.capture = []
        self.results = {}
        self.errors = []
        self.p = p = self.browser.new_page(
            viewport=dict(width=390, height=844) if self.use_touch else dict(width=1440, height=900),
            has_touch=self.use_touch,
            is_mobile=self.use_touch,
        )
        p.set_default_timeout(18000)
        p.on("pageerror", lambda e: self.errors.append(e.stack))
        p.on(
            "console",
            lambda m: self.errors.append(m.text[:360])
            if m.type == "error" or "Switching to software" in m.text
            else None,
        )
        p.on(
            "request",
            lambda request: self.errors.append("External " + request.url[:90])
            if request.url.startswith(("http:", "https:")) and not request.url.startswith(url)
            else None,
        )
        p.goto(url)
        if suite == "portable":
            p.context.set_offline(True)
        p.evaluate("document.fonts.ready")

    def snap(self, n, delay=460):
        self.p.wait_for_timeout(delay)
        self.p.screenshot(path=ev / (n + ".png"))
        self.capture.append(n)
        print(n, flush=True)
        assert not self.errors, self.errors[:2]

    def state(self):
        return self.p.evaluate("JSON.parse(localStorage.getItem('ov-sol-v1'))")

    def modal(self):
        return self.p.locator("#solDialog[open]").count() > 0

    def press(self, k):
        self.p.keyboard.press(k)

    def hit(self, el):
        if self.use_touch:
            el.tap()
        else:
            el.click()

    def c(self, key):
        prefix = "#solPanel " if self.modal() else "#sol "
        self.hit(self.p.locator(prefix + '[data-cmd="' + key + '"]:visible').first)

    def y(self, key):
        self.hit(self.p.locator('[data-yd="' + key + '"]:visible').first)

    def fill(self, name):
        self.p.locator("#yardName").fill(name)
        self.p.locator("#yardName").blur()

    def refit(self, slot, part):
        self.y("slot:" + slot)
        self.y("equip:" + part)

    def bill(self, shipid=None):
        self.y("apply")
        assert self.p.is_visible("#yardConfirm")
        self.y("confirm")
        self.p.wait_for_selector("#yardConfirm", state="hidden")
        s = self.state()
        i = shipid if shipid is not None else s["hull"]
        fit = s["yard"]["ships"][str(i)]
        assert fit["name"] == self.p.input_value("#yardName")
        return s

    def codein(self, value):
        self.c("menu")
        self.c("codes")
        self.p.fill("#solCode", value)
        self.c("reviewCode")
        self.c("confirmRestore")
        assert self.state() == decode(value)

    def codeout(self):
        self.c("menu")
        self.c("codes")
        t = self.p.input_value("#solCode")
        self.press("Escape")
        if self.modal():
            self.press("Escape")
        return t

    def export(self, tag, save=None):
        p = self.p
        path = work / (tag + ".glb")
        with p.expect_download(timeout=40000) as d:
            self.y("glb")
        d.value.save_as(path)
        result = glbdata(path)
        self.results[tag] = result
        print("GLB", result, flush=True)
        if save:
            kit = save["yard"]["ships"][str(save["hull"])]
            assert all(result["kit"][k] == v for k, v in kit.items())
        return result

    def play(self, trial=False):
        p = self.p
        self.c("rate")
        p.evaluate(r"""() => {
            const find = id=>document.getElementById(id)
            function action(id){const el=find('cmd'+id);if(el&&!el.classList.contains('waiting'))el.click()}
            const timer=setInterval(()=>{
             if(!find('timer')||find('solDialog').open){clearInterval(timer);return}
             action(4);action(0);action(1)
             const [hp,full]=find('flightHp').textContent.replaceAll(',','').split('/').map(Number)
             if(hp<full*.82||/Escort [0-7]?\d%/.test(find('wingState').textContent))action(2)
             if(find('signal').textContent.includes('Beam lock'))action(3)
             if(find('cmd6')?.classList.contains('urgent'))action(6)
             action(7);action(5)
            },205)
        }""")

    def finish(self):
        self.p.wait_for_selector("#solDialog[open]", timeout=130000)
        assert not self.errors, self.errors[:2]
        return self.p.inner_text("#modalHeading").lower()

    def size(self, w, h):
        self.p.set_viewport_size(dict(width=w, height=h))
        self.p.wait_for_timeout(155)

    def drag(self):
        p = self.p
        loc = p.locator("#dockCanvas")
        box = loc.bounding_box()
        x, y = box["x"] + 0.5 * box["width"], box["y"] + 0.55 * box["height"]
        if self.use_touch:
            session = p.context.new_cdp_session(p)

            def event(name, x=0, y=0):
                session.send(
                    "Input.dispatchTouchEvent",
                    dict(
                        type=name,
                        touchPoints=[]
                        if name == "touchEnd"
                        else [dict(x=x, y=y, radiusX=3, radiusY=3, id=1)],
                    ),
                )

            event("touchStart", x, y)
            for i in range(1, 6):
                event("touchMove", x - 15 * i, y + 4 * i)
            event("touchEnd")
            session.detach()
        else:
            p.mouse.move(x, y)
            p.mouse.down()
            p.mouse.move(x + box["width"] * 0.095, y + box["height"] * 0.09, steps=5)
            p.mouse.up()

    def shared(self):
        p = self.p
        code = (ev / "page-shipyard.ov").read_text()
        self.codein(code)
        saved = self.state()
        self.c("yard")
        assert p.input_value("#yardName") == "Kestrel"
        assert "Vector drive" in p.inner_text('[data-hardpoint="engine"]')
        self.snap("kestrel-imported", 1280)
        self.y("spec")
        self.snap("kestrel-spec")
        self.y("back")
        self.export("Kestrel", saved)
        self.y("split")
        self.snap("kestrel-exploded", 1180)
        self.y("exit")
        assert self.codeout() == code
        self.c("fleet")
        self.snap("kestrel-fleet")
        self.c("inspect:4")
        self.snap("kestrel-inspector", 1100)
        self.press("Escape")
        if self.modal():
            self.press("Escape")
        self.c("fight")
        self.play()
        self.snap("kestrel-duo", 1200)
        self.press("v")
        self.snap("kestrel-live", 850)
        self.press("v")
        self.snap("kestrel-top", 380)
        self.press("v")
        outcome = self.finish()
        assert "lost" not in outcome and self.state()["battles"] == saved["battles"] + 1, outcome
        self.snap("kestrel-victory")
        self.c("recover")
        self.results["summary"] = {
            "at": saved["here"],
            "outcome": outcome,
            "cores": self.state()["drops"] - saved["drops"],
        }

    def artist(self):
        p = self.p
        code = Path("examples/03-Saturn.txt").read_text().strip()
        self.codein(code)
        saved = self.state()
        self.press("y")
        self.y("new")
        self.fill("Asteria")
        self.y("paint:4")
        self.snap("asteria-keel", 950)
        self.y("equip:spinal")
        self.refit("engine", "vector")
        self.refit("bay", "hive")
        self.refit("power", "solar")
        assert p.is_disabled("#yardTrial") and p.is_disabled("#yardApply")
        self.snap("asteria-overdraw", 920)
        self.y("equip:double")
        self.refit("extra", "ring")
        self.snap("asteria-ring", 1280)
        self.y("split")
        self.snap("asteria-separated", 1200)
        self.y("split")
        self.drag()
        self.snap("asteria-rotated", 900)
        self.y("home")
        self.y("manifest")
        self.snap("asteria-storage")
        self.y("back")
        self.y("apply")
        self.snap("asteria-review")
        self.y("back")
        assert self.state() == saved
        self.y("test")
        self.play(True)
        self.press("v")
        self.snap("asteria-sim", 760)
        self.press("v")
        assert "trial" in self.finish()
        self.snap("asteria-score")
        self.c("backYard")
        assert self.state() == saved and p.input_value("#yardName") == "Asteria"
        commissioned = self.bill()
        assert commissioned["hull"] == 4 and commissioned["escort"] == saved["hull"]
        assert commissioned["day"] == saved["day"] + 8
        self.snap("asteria-assembly", 1410)
        p.wait_for_selector("#buildStrip", state="hidden")
        self.snap("asteria-commissioned", 950)
        self.export("Asteria", commissioned)
        self.y("exit")
        packed = self.codeout()
        data = decode(packed)
        assert data["yard"] == commissioned["yard"]
        (ev / "asteria.ov").write_text(packed)
        p.reload()
        assert self.state() == commissioned
        self.snap("asteria-bridge", 880)
        self.c("menu")
        with p.expect_download() as dl:
            self.c("export")
        dl.value.save_as(work / "Asteria.json")
        assert json.loads((work / "Asteria.json").read_text()) == commissioned
        if self.modal():
            self.press("Escape")
        self.results["ship"] = commissioned["yard"]["ships"]["4"]

    def journey(self):
        p = self.p
        self.c("fight")
        self.play()
        self.snap("earth-defence", 850)
        assert "secured" in self.finish()
        self.c("salvage")
        self.c("approach")
        self.c("rate")
        assert "recovered" in self.finish()
        recovered = self.state()
        assert recovered["drops"] >= 3 and "yard" not in recovered
        self.snap("intact-drive")
        self.c("yard:fit-vector")
        assert "Vector drive" in p.inner_text('[data-hardpoint="engine"]')
        self.snap("first-fit", 1100)
        self.y("apply")
        assert "0 alloy" in p.inner_text("#yardConfirm").lower()
        self.y("confirm")
        once = self.state()
        assert once["yard"]["ships"]["0"]["engine"] == "vector" and once["day"] == recovered["day"] + 2
        assert once["cores"] == recovered["cores"]
        self.y("equip:main")
        self.bill()
        self.y("new")
        self.fill("Meridian")
        self.y("equip:bastion")
        self.y("manifest")
        self.y("pick:vector")
        self.refit("bay", "drill")
        self.y("apply")
        assert p.get_attribute('[data-hardpoint="power"]', "aria-pressed") == "true"
        self.y("equip:solar")
        self.snap("first-ship", 940)
        self.y("apply")
        self.y("back")
        self.y("test")
        self.press("Escape")
        self.c("backYard")
        assert p.input_value("#yardName") == "Meridian"
        after = self.bill()
        assert after["hull"] == 4 and after["escort"] == 0
        assert after["yard"]["made"] == {"bastion": 1, "drill": 1}
        income = 2 * (after["day"] // 7 - recovered["day"] // 7)
        assert after["alloy"] == recovered["alloy"] - 34 + income
        assert after["cores"] == recovered["cores"]
        self.y("exit")
        assert "Meridian".lower() in p.inner_text("#flagName").lower()
        self.c("fight")
        self.play()
        self.snap("earth-escort", 1850)
        assert "patrol" in self.finish()
        self.c("recover")
        self.c("atlas")
        self.c("select:luna")
        self.c("fly")
        if p.locator("#flightInfo button:visible").count():
            self.c("skip")
        p.wait_for_selector("#flightInfo", state="hidden")
        luna = self.state()
        assert luna["here"] == "luna"
        self.snap("mining-brief")
        self.c("extract")
        self.c("rate")
        self.c("approach")
        p.evaluate("""() => {
          const timer=setInterval(()=>{
           let a=document.getElementById('approach')
           if (!a||document.querySelector('#solDialog[open]')){clearInterval(timer);return}
           if (a.textContent.trim().toLowerCase()==='approach')a.click()
          },210)
        }""")
        self.snap("meridian-mines", 2300)
        assert "cargo" in self.finish()
        mined = self.state()
        assert mined["mined"]["luna"] == 1 and mined["alloy"] - luna["alloy"] >= 33
        self.c("bridge")
        self.c("fleet")
        self.c("flag:0")
        self.c("unassign")
        self.snap("reserve")
        self.c("recycle:4")
        self.c("scrap:4")
        recycled = self.state()
        assert recycled["owned"] == [0] and recycled["alloy"] == mined["alloy"] + 10
        self.c("yard:0")
        self.y("manifest")
        self.snap("recovered-spares")
        self.y("pick:drill")
        refit = self.bill()
        assert refit["alloy"] == recycled["alloy"] + 2 * (refit["day"] // 7 - recycled["day"] // 7)
        self.results.update(
            freeDrive=once["yard"]["ships"]["0"]["engine"],
            firstBuild=after["yard"]["ships"]["4"],
            cost=34,
            won=mined["battles"],
            alloyMined=mined["alloy"] - luna["alloy"],
            salvage=mined["drops"],
            refund=10,
        )

    def basic(self):
        p = self.p
        tag = self.suite
        self.c("yard")
        self.y("new")
        self.y("stock")
        self.fill("Mira")
        self.refit("engine", "boost")
        self.drag()
        self.y("out")
        self.snap(tag + "-rotate", 920)
        self.y("home")
        self.y("slot:engine")
        self.y("remove")
        assert p.is_disabled("#yardApply") and p.is_disabled("#yardTrial")
        self.y("stock")
        self.y("slot:gun")
        self.y("equip:rotary")
        self.snap(tag + "-design", 760)
        if self.lite:
            assert "lite" in p.inner_text("#dockNote").lower()
        self.y("test")
        self.snap(tag + "-test", 1450)
        self.c("interrupt")
        self.c("backYard")
        assert p.input_value("#yardName") == "Mira"
        self.y("exit")
        self.y("back")
        self.y("exit")
        self.y("confirm")
        self.c("yard")
        self.y("equip:rotary")
        self.fill("Resolute")
        self.y("paint:3")
        final = self.bill()
        assert final["alloy"] == 4 and final["yard"]["ships"]["0"]["gun"] == "rotary"
        self.y("exit")
        self.snap(tag + "-bridge")
        if self.lite:
            p.context.set_offline(False)
        p.reload()
        if self.lite:
            p.context.set_offline(True)
        assert self.state() == final
        self.c("fleet")
        self.c("inspect:0")
        self.snap(tag + "-inspect", 710)
        self.c("yard:0")
        self.refit("gun", "battery")
        self.y("manifest")
        self.y("back")
        self.bill()
        self.y("manifest")
        assert "rotary" in p.inner_text("#yardConfirm").lower()
        self.results.update(
            verified=[
                "drag",
                "fit",
                "remove",
                "abort trial",
                "discard",
                "commit",
                "reload",
                "inspect",
                "swap",
                "storage",
            ]
        )

    touch = basic
    portable = basic

    def plans(self):
        p = self.p
        self.c("yard")
        self.y("new")
        self.fill("Horizon")
        self.refit("gun", "spinal")
        self.refit("engine", "vector")
        self.y("plans")
        self.snap("plans-first")
        self.y("record")
        s = self.state()
        partial = s["yard"]["plans"][0]
        assert partial["name"] == "Horizon" and partial["power"] is None
        assert s["day"] == 0 and s["alloy"] == 10
        self.y("exit")
        assert not self.modal()
        p.reload()
        self.c("yard")
        self.y("plans")
        self.snap("plans-load")
        self.y("load:0")
        assert p.input_value("#yardName") == "Horizon"
        self.y("stock")
        self.refit("power", "core")
        self.refit("bay", "hive")
        self.y("plans")
        self.y("record")
        self.y("confirm")
        self.y("exit")
        s = self.state()
        assert s["yard"]["plans"][0]["power"] == "core"
        assert not s["yard"]["made"]
        self.c("yard")
        self.y("plans")
        self.y("retrofit:0")
        assert p.input_value("#yardName") == "Leviathan-L"
        assert not p.is_disabled("#yardTrial") and p.is_disabled("#yardApply")
        self.snap("plans-retrofit")
        self.y("exit")
        self.y("confirm")
        self.c("yard")
        self.y("plans")
        self.y("forget:0")
        self.y("confirm")
        assert "plans" not in self.state()["yard"]
        self.y("sample")
        assert (
            p.input_value("#yardName") == "Asteria"
            and p.is_disabled("#yardApply")
            and not p.is_disabled("#yardTrial")
        )
        self.y("exit")
        assert not self.modal()
        p.goto(url + "#asteria")
        p.reload()
        p.wait_for_selector("#yardName")
        assert p.input_value("#yardName") == "Asteria"
        self.y("exit")
        self.results["checks"] = ["save unfinished", "restore", "update", "copy", "refit", "delete"]

    def models(self):
        p = self.p
        self.codein(Path("examples/05-Pluto.txt").read_text().strip())
        before = self.state()
        self.c("yard")
        self.y("new")
        self.y("stock")
        snapshots = [
            ("Meridian", 0, 0, "bastion", "boost", "drill", "solar", "armor"),
            ("Tethys", 1, 1, "spinal", "vector", "hive", "double", "radiator"),
            ("Peregrine", 2, 2, "battery", "cruise", "strike", "core", "veil"),
            ("Halcyon", 3, 3, "rotary", "rift", "hospital", "double", "ring"),
            ("Umbra", 1, 4, "prism", "vector", "hive", "double", "bare"),
            ("Rook", 3, 5, "battery", "main", "mixed", "slim", "bare"),
        ]
        previous = {}
        for name, frame, color, *gear in snapshots:
            self.fill(name)
            p.select_option("#yardFrame", str(frame))
            self.y("paint:" + str(color))
            for slot, part in zip(("gun", "engine", "bay", "power", "extra"), gear):
                self.refit(slot, part)
            self.y("slot:gun")
            self.snap("model-" + name.lower(), 1060)
            info = self.export(name)
            assert info["length"] == [120, 250, 500, 200][frame]
            assert info["kit"]["name"] == name and info["kit"]["paint"] == color
            assert set(info["sockets"]) == set(
                ["gun", "engine", "bay", "power"] + (["extra"] if gear[-1] != "bare" else [])
            )
            assert not previous.get(info["sha256"])
            previous[info["sha256"]] = True
            if name in ("Tethys", "Peregrine", "Halcyon"):
                self.y("split")
                self.snap("pieces-" + name.lower(), 970)
                self.y("split")
        # This draft exactly matches the Rook example in Plans. It can
        # always be reopened, so leaving it should need no discard prompt.
        assert p.input_value("#yardName") == "Rook"
        self.y("exit")
        p.wait_for_selector("#yardName", state="hidden")
        assert not self.modal() and self.state() == before
        # A renamed example is a personal edit and does require confirmation.
        self.c("yard")
        self.y("plans")
        self.y("sample:6")
        assert p.input_value("#yardName") == "Rook"
        self.fill("Rook II")
        self.y("exit")
        self.y("back")
        assert p.input_value("#yardName") == "Rook II"
        self.y("exit")
        self.y("confirm")
        p.wait_for_selector("#yardName", state="hidden")
        assert not self.modal() and self.state() == before

    def launch(self):
        p = self.p
        self.codein(Path("examples/03-Saturn.txt").read_text().strip())
        self.c("yard")
        self.y("new")
        self.y("stock")
        self.fill("Aurora")
        p.wait_for_selector("#dockWires circle")
        # Hit the rings that follow actual vertices, in both assembly states.
        for key in ("engine", "bay"):
            if key == "bay":
                self.y("split")
            p.wait_for_selector("#dockCanvas[data-ready=true]")
            dot = p.locator('[data-pin="' + key + '"] circle').first
            box = dot.evaluate("n=>n.getBoundingClientRect().toJSON()")
            p.mouse.click(box["x"] + box["width"] * 0.5, box["y"] + box["height"] * 0.5)
            assert p.get_attribute('[data-hardpoint="' + key + '"]', "aria-pressed") == "true"
        self.y("split")
        self.refit("engine", "vector")
        self.refit("bay", "hive")
        self.refit("power", "double")
        self.refit("extra", "ring")
        self.snap("aurora-ready", 1010)
        data = self.bill()
        assert data["hull"] == 4
        self.snap("weld-start", 60)
        self.snap("weld-mid", 830)
        self.snap("weld-finish", 785)
        p.wait_for_selector("#buildStrip", state="hidden")
        self.snap("aurora-ready2", 700)
        assert self.state() == data and not p.locator("#splitView[aria-pressed=true]").count()
        self.y("new")
        self.y("stock")
        self.fill("Endeavour")
        self.y("apply")
        # Capture the committed state and press Skip in the same browser task.
        # Waiting across rendered frames can exceed the entire 3.85 s animation on a slow GPU.
        data = p.locator('[data-yd="confirm"]:visible').evaluate("""confirm => {
            confirm.click()
            const skip = document.querySelector('[data-yd="skipBuild"]')
            if (!skip.getClientRects().length) throw Error('Missing Skip during construction')
            const saved = JSON.parse(localStorage.getItem('ov-sol-v1'))
            skip.click()
            return saved
        }""")
        assert data["yard"]["ships"][str(data["hull"])]["name"] == "Endeavour"
        assert not p.is_visible("#buildStrip") and data == self.state()
        p.emulate_media(reduced_motion="reduce")
        self.y("new")
        self.y("stock")
        self.fill("Columbia")
        data = self.bill()
        assert not p.is_visible("#buildStrip") and data == self.state()
        self.results["checks"] = ["3D pin hit", "exploded pin hit", "assembly", "skip", "reduced motion"]

    def layout(self):
        dims = [
            (320, 568),
            (360, 640),
            (375, 667),
            (390, 844),
            (412, 915),
            (480, 760),
            (520, 780),
            (580, 740),
            (712, 966),
            (760, 880),
            (768, 1024),
            (820, 1180),
            (920, 1050),
            (1024, 768),
            (568, 320),
            (575, 375),
            (667, 375),
            (700, 412),
            (844, 390),
            (915, 412),
            (960, 540),
            (1024, 576),
            (1174, 620),
            (1280, 720),
            (1366, 768),
            (1536, 864),
            (1920, 1080),
            (2160, 900),
        ]
        p = self.p
        self.codein((ev / "page-shipyard.ov").read_text())
        self.c("yard")
        failures = []

        def check(scene):
            for w, h in dims:
                self.size(w, h)
                issues = p.evaluate("""()=>{
                  const q=s=>document.querySelector(s)
                  const tag=n=>n.dataset?.yd||n.id||n.className
                  const fixed=['.ydTop','.ydBody','.ydFoot','.ydLeft','.ydRight','.ydToolbar','.ydHead','.ydMeters','.ydComparison','.ydConfig','.ydCommit','.ydCargo','.ydCost','#solPanel']
                  const bad=[]
                  for(const sel of fixed){
                    const el=q(sel)
                    if(!el||!el.offsetWidth)continue
                    if(el.scrollWidth>el.clientWidth+2||el.scrollHeight>el.clientHeight+3)bad.push([sel,'overflow',el.scrollWidth-el.clientWidth,el.scrollHeight-el.clientHeight])
                  }
                  const controls=[...q('#solPanel').querySelectorAll('button,select,input')].filter(el=>el.offsetWidth&&!el.closest('#rack,#yardConfirm'))
                  const rects=controls.map(el=>el.getBoundingClientRect())
                  rects.forEach((r,i)=>{
                    const k=tag(controls[i])
                    if(r.left < -1||r.top< -1||r.right>innerWidth+1||r.bottom>innerHeight+1)bad.push([k,'edge'])
                    rects.slice(i+1).forEach((a,j)=>{
                      if(Math.min(a.right,r.right)-Math.max(a.left,r.left)>2&&Math.min(a.bottom,r.bottom)-Math.max(a.top,r.top)>2)bad.push([k,'overlap',tag(controls[i+1+j])])
                    })
                  })
                  if(q('#rack').clientHeight<56)bad.push(['rack','height',q('#rack').clientHeight])
                  if(q('#dockCanvas').clientHeight<60)bad.push(['model','height',q('#dockCanvas').clientHeight])
                  return bad
                }""")
                if issues:
                    failures.append([w, h, scene, issues])
                    print("Layout", w, h, scene, issues[:4], flush=True)
                    self.snap("layout-" + scene + "-" + str(w) + "-" + str(h), 80)

        check("existing")
        self.y("new")
        self.fill("Test carrier 33880")
        check("empty")
        self.y("stock")
        self.refit("bay", "hive")
        self.refit("gun", "spinal")
        self.refit("engine", "vector")
        self.refit("power", "core")
        self.refit("extra", "ring")
        check("full")
        for w, h in [(320, 568), (390, 844), (768, 1024), (568, 320), (844, 390), (1280, 720)]:
            self.size(w, h)
            self.y("apply")
            assert p.is_visible('[data-yd="confirm"]')
            self.y("back")
            self.y("manifest")
            self.y("back")
        self.results.update(sizes=dims, count=len(dims) * 3, failures=failures)
        (ev / "yard-bounds.json").write_text(json.dumps(self.results, indent=2))
        assert not failures, failures[:3]

    def workshop(self):
        p = self.p

        def sandbox():
            return p.evaluate("JSON.parse(localStorage.getItem('ov-sol-workshop-v1'))")

        def switch():
            self.c("menu")
            self.c("switchProfile")

        p.set_default_timeout(30000)
        self.codein(Path("examples/01-Luna.txt").read_text().strip())
        old = self.state()
        assert sandbox() is None
        self.c("menu")
        self.snap("workshop-menu")
        self.c("switchProfile")
        assert p.url.endswith("#workshop")
        assert p.input_value("#yardName") == "Asteria" and p.is_enabled("#yardApply")
        assert self.state() == old and sandbox() is None
        self.snap("workshop-ready", 1200)
        self.y("plans")
        assert p.locator(".shopLibrary img").count() == 8
        p.wait_for_function(
            "Array.from(document.querySelectorAll('.shopLibrary img')).every(im=>im.naturalWidth>0)"
        )
        self.snap("workshop-gallery")
        sizes = [
            (320, 568),
            (390, 844),
            (667, 375),
            (844, 390),
            (768, 1024),
            (1280, 720),
            (1920, 1080),
            (1440, 900),
        ]
        for w, h in sizes:
            self.size(w, h)
            data = p.evaluate("""()=>{
            const nodes = document.querySelectorAll('#yardConfirm>section,.shopLibrary,.shopLibrary button')
            return [...nodes].filter(el=>el.scrollWidth>el.clientWidth+1).map(el=>[el.tagName,el.className,el.clientWidth,el.scrollWidth])
            }""")
            assert not data, (w, h, data)
            if w in (390, 667):
                self.snap("workshop-" + str(w))
        self.y("sample:7")
        assert p.input_value("#yardName") == "Peregrine"
        assert p.is_enabled("#yardApply")
        self.y("plans")
        self.y("sample:3")
        assert p.input_value("#yardName") == "Tethys"
        assert p.is_enabled("#yardApply")
        self.y("test")
        self.press("Escape")
        self.c("backYard")
        assert p.input_value("#yardName") == "Tethys"
        assert "yard" not in sandbox()
        self.fill("Horizon")
        self.y("plans")
        self.y("record")
        assert len(sandbox()["yard"]["plans"]) == 1
        self.y("apply")
        self.y("confirm")
        p.wait_for_selector("#buildStrip", state="hidden")
        ship = sandbox()
        assert ship["yard"]["ships"]["4"]["name"] == "Horizon" and ship["hull"] == 4
        assert self.state() == old
        self.y("exit")
        self.snap("workshop-bridge", 980)
        switch()
        assert not p.url.endswith("#workshop")
        assert self.state() == old and self.codeout() == Path("examples/01-Luna.txt").read_text().strip()
        switch()
        assert p.input_value("#yardName") == "Horizon" and ship == sandbox()
        p.reload()
        p.wait_for_selector("#yardName")
        assert p.input_value("#yardName") == "Horizon" and ship == sandbox()
        self.y("exit")
        self.c("menu")
        self.c("restart")
        self.snap("workshop-reset")
        self.c("confirmRestart")
        assert p.input_value("#yardName") == "Asteria"
        assert self.state() == old and "yard" not in sandbox()
        assert sandbox()["here"] == "neptune" and len(sandbox()["tech"]) == 9
        for tag, expected in [("new", "Kestrel"), ("umbra", "Umbra")]:
            p.goto(url + "#workshop/" + tag)
            p.reload()
            p.wait_for_selector("#yardName")
            assert p.input_value("#yardName") == expected
        self.y("exit")
        switch()
        assert self.state() == old
        assert p.locator("#profileTitle").inner_text().lower() == "vanguard"
        self.c("yard")
        self.y("plans")
        self.y("sample:4")
        assert p.input_value("#yardName") == "Umbra"
        assert p.is_enabled("#yardTrial") and p.is_disabled("#yardApply")
        self.snap("workshop-locked", 940)
        self.y("exit")
        assert self.state() == old
        self.results.update(
            verified=[
                "separate storage",
                "8 example designs",
                "new draft links",
                "all research",
                "sample flight",
                "save plan",
                "build ship",
                "persist",
                "reset workshop",
                "switch back",
                "campaign gates",
            ],
            sizes=sizes,
            planet=old["here"],
            workshop=ship["here"],
        )

    def gallery(self):
        # Verify the playable gallery through real save-code imports, without
        # replacing any local or hosted campaign outside this throwaway profile.
        p = self.p
        p.set_default_timeout(48000)
        self.codein(Path("examples/07-Shipyard.txt").read_text().strip())
        bank = self.state()
        plans = bank["yard"]["plans"]
        assert len(plans) == 8 and not bank["yard"]["ships"]
        self.c("yard")
        self.y("plans")
        self.snap("designer-library")
        self.y("load:7")
        assert p.input_value("#yardName") == "Peregrine"
        assert p.is_enabled("#yardTrial") and p.is_enabled("#yardApply")
        self.y("exit")
        assert self.state() == bank
        self.codein(Path("examples/08-Fleet.txt").read_text().strip())
        full = self.state()
        assert self.codeout() == Path("examples/08-Fleet.txt").read_text().strip()
        assert len(full["yard"]["ships"]) == 8
        self.c("yard")
        assert p.locator("#yardShip option").count() == len(full["owned"])
        for i, ship in full["yard"]["ships"].items():
            p.select_option("#yardShip", i)
            assert p.input_value("#yardName") == ship["name"]
            assert ship in plans
            assert p.is_enabled("#yardTrial")
        self.snap("designer-flagship", 1150)
        self.y("new")
        self.y("stock")
        assert p.is_disabled("#yardApply") and p.is_enabled("#yardTrial")
        self.y("exit")
        self.y("confirm")
        self.c("fleet")
        assert p.locator(".fleetItem").count() == 12
        p.locator('[data-cmd="yard:11"]').scroll_into_view_if_needed()
        self.snap("designer-roster", 830)
        self.c("flag:8")
        assert self.state()["hull"] == 8
        if self.modal():
            self.press("Escape")
        self.c("fight")
        self.play()
        self.snap("designer-neptune", 1130)
        title = self.finish()
        assert "liberated" in title, title
        self.results.update(
            blueprints=len(plans),
            custom_berths=8,
            flagship=full["yard"]["ships"]["8"]["name"],
            destination=full["here"],
            outcome=title,
        )
        self.snap("designer-won")

    def measure(self):
        p = self.p
        self.codein((ev / "page-shipyard.ov").read_text())
        self.size(1280, 720)
        self.c("fight")
        self.press("v")
        self.c("rate")
        self.c("rate")
        self.press("2")
        p.wait_for_timeout(450)
        self.snap("timing-ship", 50)
        collect = p.evaluate("""async()=>new Promise(resolve=>{
          let t0, data=[], start=document.querySelector('#timer').textContent
          function frame(t){
            if(t0)data.push(t-t0)
            t0=t
            const time=document.querySelector('#timer')?.textContent
            if(data.length>=144||!time)return resolve({start,time,data})
            requestAnimationFrame(frame)
          }
          requestAnimationFrame(frame)
        })""")
        data = collect["data"]
        assert len(data) == 144 and collect["time"] and collect["start"] != collect["time"]
        self.results.update(
            n=len(data),
            median_ms=round(statistics.median(data), 2),
            p95_ms=round(sorted(data)[int(0.95 * len(data)) - 1], 2),
            mean_ms=round(statistics.mean(data), 2),
            mean_fps=round(1000 / statistics.mean(data), 1),
            start=collect["start"],
            end=collect["time"],
            scene="Custom flagship and escort over Saturn, follow camera",
            size=[1280, 720],
        )
        print(self.results)

    def run(self):
        try:
            getattr(self, self.suite)()
            assert not self.errors, self.errors[:2]
            report = dict(
                build=build,
                browser=self.browser.version,
                suite=self.suite,
                results=self.results,
                captures=self.capture,
                errors=self.errors,
            )
            (ev / ("yard-" + self.suite + ".json")).write_text(json.dumps(report, indent=2))
            print(self.suite, "PASS", flush=True)
        except Exception:
            self.p.screenshot(path=ev / ("failed-" + self.suite + ".png"))
            print(
                "Errors",
                self.errors[:2],
                "Dialog",
                self.p.inner_text("#solPanel")[:280] if self.modal() else "-",
                flush=True,
            )
            raise
        finally:
            self.browser.close()


if __name__ == "__main__":
    with sync_playwright() as pw:
        for suite in sys.argv[1:] or ["artist", "shared"]:
            Run(pw, suite).run()
