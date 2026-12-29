"""Freeform hull integration tests. Uses only public UI and fresh local browser contexts."""

import hashlib, json, os, sys, struct, statistics
from pathlib import Path
from browser import serve, chrome, sync_playwright

root = Path(os.getenv("GAME_DIR", "dist"))
ev = Path(os.getenv("EVIDENCE", "game-dev/slices/breach/evidence"))
work = Path(os.getenv("YARD_WORK", "scratch/breach/exported"))
for folder in (ev, work):
    folder.mkdir(exist_ok=True, parents=True)
url = serve(str(root))
digest = hashlib.sha256((root / "index.html").read_bytes()).hexdigest()


def glb(path):
    data = path.read_bytes()
    magic, v, size, n, js = struct.unpack_from("<4sIII4s", data)
    assert (magic, v, size, js) == (b"glTF", 2, len(data), b"JSON")
    return json.loads(data[20 : 20 + n])


class Test:
    def __init__(self, pw, mode):
        self.mode = mode
        self.lite = mode in ("edit", "touch", "layout", "legacy", "saves", "limits", "software")
        self.tapping = mode in ("touch", "layout", "touch3d")
        self.browser = chrome(pw, ["--disable-webgl"] if self.lite else [])
        self.p = p = self.browser.new_page(
            viewport=dict(width=390, height=844) if self.tapping else dict(width=1440, height=900),
            has_touch=self.tapping,
            is_mobile=self.tapping,
            accept_downloads=True,
        )
        self.errors = []
        self.stats = dict(
            sha256=digest,
            engine=self.browser.version,
            mode=mode,
            renderer="canvas" if self.lite else "webgl",
            captures=[],
        )
        p.set_default_timeout(22000)
        p.on("pageerror", lambda e: self.error(str(e) + str(e.stack)[:420]))
        p.on(
            "console",
            lambda m: self.error(m.text[:240]) if m.type == "error" or "Using canvas" in m.text else None,
        )

    def error(self, str):
        print(str, flush=True)
        self.errors.append(str)

    def go(self, route="workshop/build"):
        self.sandbox = route.startswith("workshop")
        self.p.goto(url + "?case=" + self.mode + route.replace("/", "") + "#" + route)
        if route in ("shipyard", "workshop", "workshop/new"):
            self.p.wait_for_selector("#yardShip")
        elif route:
            self.ready()
        else:
            self.p.wait_for_selector("#sol")

    def ready(self):
        self.p.wait_for_selector("#snapScene[data-renderer=" + ("canvas" if self.lite else "webgl") + "]")

    def state(self, workshop=None):
        if workshop is None:
            workshop = self.sandbox
        return self.p.evaluate(
            "key=>JSON.parse(localStorage.getItem(key))", "ov-sol-workshop-v1" if workshop else "ov-sol-v1"
        )

    def shot(self, name, ms=360):
        self.p.wait_for_timeout(ms)
        self.p.screenshot(path=ev / (name + ".png"))
        self.stats["captures"].append(name)
        assert not self.errors, self.errors

    def hit(self, css):
        button = self.p.locator(css + ":visible").first
        if self.tapping:
            button.tap()
        else:
            button.click()

    def s(self, op):
        self.hit('[data-snap="' + op + '"]')

    def skip_construction(self):
        # The percentage counter moves the Skip button during the short weld.
        # Use keyboard activation so pointer stability checks don't outlive it.
        button = self.p.locator('#snapConstruction [data-snap="skip"]')
        assert button.is_visible() and button.is_enabled()
        button.press("Enter")
        assert self.p.is_hidden("#snapConstruction")

    def c(self, op):
        self.hit(("#solPanel " if self.p.is_visible("#solDialog") else "#sol ") + '[data-cmd="' + op + '"]')

    def y(self, op):
        self.hit('[data-yd="' + op + '"]')

    def side(self, d):
        self.hit('[data-side="' + str(d) + '"]')

    def rename(self, name):
        self.p.fill("#snapName", name)
        self.p.locator("#snapName").blur()

    def count(self):
        return int(self.p.inner_text("#snapCount").split("/")[0])

    def status(self):
        return self.p.inner_text("#snapStatus")

    def active(self):
        return self.p.inner_text("#snapSelected strong")

    def pt(self, css):
        a = self.p.locator(css + ":visible").first.bounding_box()
        return a["x"] + a["width"] / 2, a["y"] + a["height"] / 2

    def pointer(self, a, b, screenshot=None):
        p = self.p
        p.mouse.move(*a)
        p.mouse.down()
        p.mouse.move(*b, steps=12)
        if screenshot:
            self.shot(screenshot, 180)
        p.mouse.up()
        p.wait_for_timeout(295)

    def drag(self, part, d, pic=None):
        self.pointer(self.pt('[data-tool="' + part + '"]'), self.pt('[data-side="' + str(d) + '"]'), pic)

    def plane(self):
        return self.p.locator("#snapStage").bounding_box()

    def build(self, refit=False):
        before = self.state()
        self.s("apply")
        assert self.p.is_visible("#snapDialog")
        self.s("confirm")
        self.p.wait_for_selector("#snapDialog", state="hidden")
        state = self.state()
        assert state and before != state
        if before:
            assert state["day"] == before["day"] + (2 if refit else 8)
        return state

    def check(self):
        assert not self.errors, self.errors
        assert self.p.is_disabled("#snapTest") == False, self.status()

    def save(self, tag):
        p = self.p
        with p.expect_download() as file:
            self.s("plans")
            self.s("file")
        path = work / (tag + ".ovhull")
        file.value.save_as(path)
        f = json.loads(path.read_text())
        self.s("back")
        return f

    def export(self, tag):
        p = self.p
        f = self.save(tag)
        with p.expect_download(timeout=65000) as file:
            self.s("export")
        path = work / (tag + ".glb")
        file.value.save_as(path)
        g = glb(path)
        nodes = g["nodes"]
        blocks = [n for n in nodes if "cellId" in n.get("extras", {})]
        vessel = next(n for n in nodes if "vessel" in n.get("extras", {}))
        key = vessel["extras"]
        assert all(key["kit"][k] == v for k, v in f.items()), key
        assert key["pitchMeters"] == 20 and len(blocks) == self.count()
        assert len(blocks) == len(f["grid"].partition(".")[0]) // 4 + 1
        for n in blocks:
            p = n["extras"]["cell"]
            transform = n.get("translation", [0] * 3)
            scale = vessel.get("scale", [1] * 3)
            assert all(abs(transform[i] * scale[i] - p[i] * 20) < 0.0001 for i in range(3)), (
                transform,
                scale,
                p,
            )
        self.stats[tag] = dict(
            parts=len(blocks),
            frame=key["frame"],
            length=key["lengthMeters"],
            meshes=len(g["meshes"]),
            digest=hashlib.sha256(path.read_bytes()).hexdigest(),
        )

    def edit(self):
        self.go()
        p = self.p
        assert self.count() == 1
        assert p.is_disabled("#snapTest") and p.is_disabled("#snapApply")
        self.rename("Firefly")
        self.side(0)
        assert self.count() == 2 and self.active() == "Truss"
        self.s("cat:gun")
        self.drag("bastion", 0, "fallback-drag")
        assert self.count() == 3 and self.active() == "Flak battery", (self.active(), self.status())
        self.s("step:1")
        self.s("remove")
        assert self.count() == 3 and "Connect" in self.status(), self.status()
        self.s("step:1")
        self.s("mirror")
        self.s("cat:engine")
        self.side(4)
        assert self.count() == 5 and self.active() == "Inertial drive", self.status()
        self.s("tool:vector")
        self.s("swap")
        assert self.active() == "Vector drive"
        self.s("turn")
        self.s("roll")
        assert "Top" in p.inner_text("#snapSelected").title()
        self.s("align")
        assert p.is_hidden("#snapAlign")
        self.s("undo")
        assert not p.is_hidden("#snapAlign")
        p.keyboard.press("Control+Shift+z")
        assert p.is_hidden("#snapAlign")
        self.s("mirror")
        self.s("step:5")
        assert self.active() == "Command core"
        self.s("cat:bay")
        self.side(3)
        self.s("step:2")
        self.s("cat:power")
        self.side(2)
        assert self.count() == 7
        self.s("tool:double")
        self.s("swap")
        self.check()
        self.shot("fallback-assembly")
        self.s("save")
        saved = self.state()
        fit = saved["yard"]["plans"][0]
        assert fit["name"] == "Firefly" and len(fit["grid"]) == 24
        self.s("balance")
        self.s("stats")
        assert "Center of mass" in p.inner_text("#snapDialog")
        self.s("back")
        self.s("test")
        p.wait_for_selector("#timer", state="attached")
        p.keyboard.press("Escape")
        self.c("backYard")
        self.ready()
        assert self.state() == saved and self.count() == 7
        assert self.active() == "Split arrays"
        self.s("undo")
        assert self.active() == "Solar wings"
        self.s("redo")
        assert self.active() == "Split arrays"
        current = self.build()
        assert current["yard"]["ships"]["4"] == fit
        self.skip_construction()
        self.s("exit")
        assert p.is_hidden("#solDialog")
        self.c("yard")
        self.ready()
        assert self.count() == 7 and p.input_value("#snapName") == "Firefly"
        self.s("manifest")
        self.hit('#snapDialog .sfList button:has-text("Flak battery")')
        self.s("cat:gun")
        self.s("tool:rotary")
        self.s("swap")
        changed = self.build(True)
        assert changed["yard"]["ships"]["4"]["gun"] == "rotary"
        self.skip_construction()
        self.s("exit")
        self.c("fleet")
        assert "Custom hull" in p.inner_text("#solPanel")
        self.c("inspect:4")
        self.shot("fallback-inspect")
        self.c("close")
        self.c("menu")
        self.c("codes")
        (ev / "firefly.ov").write_text(p.input_value("#solCode"))
        self.stats.update(saved=fit, refit=changed["yard"]["ships"]["4"], day=changed["day"])

    def touch3d(self):
        self.touch()

    def touch(self):
        self.go("build")
        p = self.p
        self.shot("phone-" + self.mode + "-core")
        self.s("cat:engine")
        self.side(1)
        assert self.active() == "Chemical rockets"
        self.s("step:0")
        assert self.active() == "Command core"
        self.s("cat:gun")
        self.side(0)
        self.s("roll")
        self.s("roll")
        self.s("roll")
        self.s("roll")
        self.s("step:1")
        self.s("cat:bay")
        self.s("mirror")
        self.side(4)
        assert self.count() == 5
        self.s("mirror")
        self.s("step:5")
        self.s("cat:power")
        self.side(2)
        self.check()
        assert self.count() == 6
        self.s("paint:0")
        self.s("livery:2")
        self.shot("phone-" + self.mode + "-draft")
        self.s("save")
        old = self.state()
        assert old["yard"]["plans"][0]["paint"] == 2
        assert p.is_disabled("#snapApply")
        self.s("test")
        p.wait_for_selector("#timer", state="attached")
        self.shot("phone-" + self.mode + "-flight", 700)
        self.c("interrupt")
        self.c("backYard")
        self.ready()
        assert self.count() == 6 and self.state() == old
        self.s("plans")
        self.s("new")
        assert self.count() == 1
        self.s("plans")
        self.s("load:0")
        assert self.count() == 6
        self.s("exit")
        self.c("yard")
        self.y("construct")
        self.ready()
        assert self.count() == 1
        self.s("plans")
        self.s("sample:3")
        assert self.count() == 25
        self.check()
        assert self.p.is_disabled("#snapApply")
        self.s("top")
        self.shot("phone-" + self.mode + "-top")
        self.s("clean")
        self.s("home")
        self.s("exit")
        self.c("fleet")
        self.c("foundry")
        self.ready()
        self.stats["plan"] = old["yard"]["plans"][0]

    def layout(self):
        self.go()
        p = self.p
        dims = [
            (320, 568),
            (360, 640),
            (375, 812),
            (390, 844),
            (414, 896),
            (430, 932),
            (480, 800),
            (540, 900),
            (600, 800),
            (720, 1280),
            (768, 1024),
            (820, 1180),
            (880, 1000),
            (930, 850),
            (1024, 768),
            (1136, 700),
            (1280, 720),
            (1366, 768),
            (1440, 900),
            (1680, 1050),
            (1920, 1080),
            (2560, 1440),
            (568, 320),
            (640, 360),
            (667, 375),
            (720, 405),
            (740, 360),
            (820, 380),
            (844, 390),
            (932, 430),
            (960, 540),
            (1024, 600),
        ]
        failures = []

        def check(label):
            for w, h in dims:
                p.set_viewport_size(dict(width=w, height=h))
                p.wait_for_function("""() => {
                    const stage=document.getElementById('snapStage')
                    const canvas=document.getElementById('snapGuides')
                    const ratio=Math.min(window.devicePixelRatio||1,2)
                    return canvas.width===Math.round(stage.clientWidth*ratio)
                      && canvas.height===Math.round(stage.clientHeight*ratio)
                }""")
                p.evaluate(
                    "()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))"
                )
                data = p.evaluate("""() => {
                 const $=q=>document.querySelector(q),bad=[]
                 for(const sel of ['#solPanel','.sfHeader','.sfBench','.sfTools','.sfSceneBase','.sfRight','.sfSelected','.sfFooter','.sfStats','.sfTabs','.sfButtons','#snapPorts','.sfSource','.sfFiles']){
                  const el=$(sel)
                  if(!el||!el.offsetWidth)continue
                  if(el.scrollWidth>el.clientWidth+2||el.scrollHeight>el.clientHeight+3)
                    bad.push([sel,'overflow',el.scrollWidth-el.clientWidth,el.scrollHeight-el.clientHeight])
                 }
                 if(!$('#snapDialog').hidden){
                   for(const el of document.querySelectorAll('#snapDialog>section,#snapDialog button, #snapDialog .sfImport, #snapDialog .shopLibrary')){
                     if(!el.offsetWidth)continue
                     if(el.scrollWidth>el.clientWidth+2||el.tagName==='BUTTON'&&el.scrollHeight>el.clientHeight+3)
                       bad.push([el.dataset.snap||el.className||el.tagName,'clip',el.scrollWidth-el.clientWidth,el.scrollHeight-el.clientHeight])
                   }
                   return bad
                 }
                 const list=Array.from($('.foundry').querySelectorAll('button,select,input')).filter(b=>b.offsetWidth&&!b.closest('#snapRack,#snapDialog'))
                 const id=b=>b.dataset.snap||b.id||b.dataset.side
                 const bounds=list.map(b=>b.getBoundingClientRect())
                 bounds.forEach((r,i)=>{
                    const a=list[i],k=id(a)
                    if (r.top< -1||r.left< -1||r.bottom>innerHeight+1||r.right>innerWidth+1)bad.push([k,'viewport'])
                    bounds.slice(i+1).forEach((q,j)=>{
                      if(Math.min(r.right,q.right)-Math.max(r.left,q.left)>2&&Math.min(r.bottom,q.bottom)-Math.max(r.top,q.top)>2)bad.push([k,id(list[i+j+1]),'overlap'])
                    })
                 })
                 const desc=$('#snapDesc'),ports=$('#snapPorts')
                 if(desc.offsetWidth && ports.offsetWidth) {
                   const bottom = desc.getBoundingClientRect().top + desc.scrollHeight
                   if(bottom>ports.getBoundingClientRect().top+2)bad.push(['description','ports','overlap'])
                 }
                 const stage=$('#snapStage')
                 if(stage.clientHeight<100)bad.push(['stage',stage.clientHeight])
                 if($('#snapRack').clientHeight<44)bad.push(['rack',$('#snapRack').clientHeight])
                 return bad
                }""")
                if data:
                    print(label, w, h, data[:4], flush=True)
                    failures.append([label, w, h, data])
                    p.screenshot(path=work / ("layout-" + label + str(w) + "x" + str(h) + ".png"))

        check("core")
        p.set_viewport_size(dict(width=1200, height=750))
        self.s("plans")
        check("gallery")
        p.set_viewport_size(dict(width=390, height=844))
        self.shot("phone-library")
        self.s("sample:3")
        self.s("cat:bay")
        self.s("tool:hive")
        self.rename("Constructor Mk III")
        check("large")
        p.set_viewport_size(dict(width=1280,height=720))
        self.s("stress")
        self.s("manifest")
        self.hit('#snapDialog .sfList button:has-text("Releases")')
        self.shot("stress-1280")
        check("stress")
        cases=["core", "gallery", "large", "stress"]
        self.stats.update(
            viewports=dims, scenarios=cases, count=len(dims) * len(cases), failures=failures
        )
        (work / "layout.json").write_text(json.dumps(self.stats))
        assert not failures, len(failures)

    def models(self):
        self.go()
        for index, name in enumerate(["Kite", "Harrier", "Prospect", "Auriga", "Longbow"]):
            self.s("plans")
            if not index:
                self.shot("hulls-library", 480)
            self.s("sample:" + str(index))
            self.p.wait_for_function('n=>document.querySelector("#snapName").value===n', arg=name)
            self.check()
            self.shot("design-" + name.lower(), 540)
            self.export(name)

    def aim(self, doc=None):
        p = self.p
        self.c("rate")
        p.evaluate("""()=>{
          const el=i=>document.getElementById(i),fire=i=>{const b=el('cmd'+i);if(b&&!b.classList.contains('waiting'))b.click()}
          const auto=setInterval(()=>{
            if(!el('timer')||el('solDialog').open){clearInterval(auto);return}
            fire(4);fire(0);fire(1)
            const [hp,full]=el('flightHp').textContent.replaceAll(',','').split('/').map(Number)
            if(hp<full*.77)fire(2)
            if(el('signal').textContent.includes('Beam lock'))fire(3)
            if(el('cmd6')?.classList.contains('urgent'))fire(6)
            fire(7);fire(5)
          },230)
        }""")

    def journey(self):
        self.go()
        p = self.p
        self.shot("orbit-core")
        self.rename("Pathfinder")
        self.side(0)
        self.s("cat:gun")
        self.drag("spinal", 0, "orbit-ghost")
        assert self.active() == "Mass driver", (self.active(), self.status())
        self.s("step:1")
        self.s("step:1")
        self.s("mirror")
        self.s("cat:bay")
        self.drag("mixed", 4, "orbit-mirror")
        assert self.count() == 5 and self.active() == "Multi-role bay"
        self.s("cat:engine")
        self.side(1)
        assert self.count() == 7 and self.active() == "Inertial drive"
        self.s("mirror")
        self.s("step:0")
        self.s("step:5")
        assert self.active() == "Command core"
        self.s("cat:power")
        self.s("tool:solar")
        self.side(2)
        self.shot("orbit-power")
        assert p.is_disabled("#snapTest") and "power" in self.status().lower()
        self.s("step:3")
        self.s("cat:power")
        self.s("tool:core")
        self.side(3)
        assert self.count() == 9
        self.check()
        self.s("paint:3")
        self.s("save")
        baseline = self.state()
        self.s("balance")
        self.shot("orbit-trim")
        self.s("balance")
        self.s("split")
        self.shot("orbit-split")
        self.s("split")
        self.s("clean")
        self.shot("orbit-inspect", 580)
        self.s("clean")
        self.s("stats")
        self.shot("orbit-handling")
        self.s("back")
        self.s("test")
        p.wait_for_selector("#timer", state="attached")
        p.keyboard.press("v")
        self.aim()
        self.shot("orbit-action", 1200)
        p.keyboard.press("v")
        self.shot("orbit-tactical", 1250)
        p.wait_for_selector("#solDialog[open]", timeout=150000)
        assert "trial" in p.inner_text("#modalHeading").lower()
        self.shot("orbit-score")
        self.c("backYard")
        self.ready()
        assert self.state() == baseline and self.count() == 9
        assert self.active() == "Flux reactor"
        self.check()
        self.s("apply")
        self.shot("orbit-order")
        self.s("confirm")
        self.shot("orbit-weld", 860)
        p.wait_for_selector("#snapConstruction", state="hidden")
        commissioned = self.state()
        assert commissioned["hull"] == 4
        assert commissioned["yard"]["ships"]["4"] == baseline["yard"]["plans"][0]
        self.export("Pathfinder")
        self.s("exit")
        assert p.is_hidden("#solDialog")
        self.shot("orbit-bridge")
        self.c("fleet")
        self.c("inspect:4")
        self.shot("orbit-fleet", 800)
        self.c("model:split")
        self.c("model:next")
        self.shot("orbit-exploded", 800)
        self.c("model:focus")
        self.shot("orbit-isolated", 850)
        self.c("yard:4")
        self.ready()
        assert self.count() == 9
        self.s("manifest")
        self.hit('#snapDialog .sfList button:has-text("Mass driver")')
        self.s("cat:gun")
        self.s("tool:prism")
        self.s("swap")
        modified = self.build(True)
        assert modified["yard"]["ships"]["4"]["gun"] == "prism"
        assert modified["yard"]["ships"]["4"]["grid"] != commissioned["yard"]["ships"]["4"]["grid"]
        self.skip_construction()
        self.s("exit")
        self.c("menu")
        self.c("codes")
        (ev / "pathfinder.ov").write_text(p.input_value("#solCode"))
        p.goto(url + "?case=reload#workshop")
        self.ready()
        assert self.state() == modified and self.count() == 9
        self.s("exit")
        self.c("yard")
        self.ready()
        self.s("fixed")
        assert p.input_value("#yardName") != "Pathfinder"
        self.y("plans")
        self.y("load:0")
        self.ready()
        assert self.count() == 9
        self.stats.update(
            startDay=baseline["day"],
            refitDay=modified["day"],
            cost=baseline["alloy"] - commissioned["alloy"],
            flight=p.input_value("#snapName"),
        )

    def formation(self):
        """Two different commissioned hulls act as an independent flagship and escort."""
        p = self.p
        self.go("workshop/harrier")
        assert self.count() == 15
        first = self.build()
        p.wait_for_selector("#snapConstruction", state="hidden")
        self.s("exit")
        p.keyboard.press("b")
        self.ready()
        assert self.count() == 1
        self.s("plans")
        self.s("sample:3")
        assert self.count() == 25
        second = self.build()
        p.wait_for_selector("#snapConstruction", state="hidden")
        self.s("exit")
        assert second["escort"] == first["hull"] != second["hull"]
        designs = second["yard"]["ships"]
        for ship, name in ((second["escort"], "Harrier"), (second["hull"], "Auriga")):
            expected = json.loads((Path("models/foundry") / (name + ".ovhull")).read_text())
            assert designs[str(ship)] == expected
        self.c("fleet")
        self.shot("tandem-berths", 485)
        p.keyboard.press("Escape")
        p.wait_for_selector("#solDialog", state="hidden")
        self.c("menu")
        self.c("codes")
        code = p.input_value("#solCode")
        assert code.startswith("OV1.")
        (ev / "formation.ov").write_text(code)
        p.keyboard.press("Escape")
        if p.is_visible("#solDialog"):
            p.keyboard.press("Escape")
        self.c("fight")
        p.wait_for_selector("#timer:visible")
        self.aim()
        self.shot("tandem-orbit", 680)
        p.keyboard.press("v")
        self.shot("tandem-follow", 500)
        p.keyboard.press("v")
        p.keyboard.press("g")
        self.shot("tandem-tactical", 600)
        p.wait_for_selector("#solDialog[open]", timeout=150000)
        self.shot("tandem-complete")
        title = p.inner_text("#modalHeading")
        won = self.state()
        assert "lost" not in title.lower() and won["battles"] == second["battles"] + 1, title
        assert won["yard"]["ships"] == designs
        assert self.state(False) is None
        self.stats.update(
            ships=designs,
            flagship=won["hull"],
            escort=won["escort"],
            result=title,
            advanced=won["battles"] - second["battles"],
            campaign_unchanged=True,
        )

    def gestures(self):
        self.go()
        p = self.p
        self.side(1)
        prior = p.evaluate("localStorage.getItem('ov-sound')")
        p.keyboard.press("m")
        assert p.get_attribute("#snapMirror", "aria-pressed") == "true"
        assert p.evaluate("localStorage.getItem('ov-sound')") == prior
        p.keyboard.press("m")
        self.s("step:0")
        self.s("cat:engine")
        self.side(4)
        self.s("manifest")
        self.hit('#snapDialog .sfList button:has-text("Command core")')
        p.keyboard.press("g")
        assert p.get_attribute("#snapMove", "aria-pressed") == "false"
        self.s("step:4")
        assert self.active() == "Inertial drive"
        p.keyboard.press("g")
        self.s("step:5")
        self.s("step:1")
        assert self.active() == "Inertial drive"
        assert p.get_attribute("#snapMove", "aria-pressed") == "true"
        self.side(1)
        assert self.count() == 3 and self.active() == "Inertial drive"
        assert "+2 / 0 / 0" in p.inner_text("#snapSelected"), p.inner_text("#snapSelected")
        p.keyboard.press("Control+z")
        assert "+1" in p.inner_text("#snapSelected")
        p.keyboard.press("Control+Shift+z")
        assert "+2" in p.inner_text("#snapSelected")
        p.keyboard.press("t")
        assert "90°" in p.inner_text("#snapSelected")
        self.s("side")
        p.wait_for_timeout(340)
        self.shot("gesture-side")
        rect = self.plane()
        # Mirror-free side view. The command module is one pitch left of the
        # truss and the engine one pitch right. Drag across the whole hull.
        x, y = rect["x"] + rect["width"] * 0.5, rect["y"] + rect["height"] * 0.5
        pitch = min(
            (rect["width"] * 0.48 - 10) / 1.54,
            (rect["height"] * 0.48 - 10) / 0.54,
            min(rect["width"], rect["height"]) * 0.427,
        )
        self.s("step:0")
        self.s("step:0")
        assert self.active() == "Command core"
        p.wait_for_timeout(295)
        self.pointer((x + pitch, y), self.pt('[data-side="2"]'), "gesture-drag")
        assert self.count() == 3 and self.active() == "Inertial drive", self.active()
        assert "0 / +1 / 0" in p.inner_text("#snapSelected"), p.inner_text("#snapSelected")
        self.s("home")
        self.pointer((x - 160, y - 110), (x - 24, y - 35))
        p.mouse.move(x, y)
        p.mouse.wheel(0, -120)
        p.wait_for_timeout(240)
        assert p.inner_text("#snapZoom") != "100%"
        p.keyboard.press("Home")
        p.wait_for_timeout(280)
        assert p.inner_text("#snapZoom") == "100%"
        self.s("fit")
        self.check()
        self.shot("gesture-free")
        self.s("save")
        before = self.state()
        plan = self.save("Transfer")
        assert before["yard"]["plans"][0] == plan
        self.s("new")
        self.ready()
        self.s("plans")

        def upload(raw):
            p.set_input_files(
                "#snapInput", {"name": "test.ovhull", "mimeType": "application/json", "buffer": raw}
            )
            p.wait_for_timeout(230)

        for raw in [
            b"x" * 5000,
            b"null",
            b'{"grid":"!"}',
            json.dumps({**plan, "grid": plan["grid"] * 2}).encode(),
        ]:
            upload(raw)
            assert "valid .ovhull" in p.inner_text("#snapDialog")
            assert self.state() == before
        upload((work / "Transfer.ovhull").read_bytes())
        p.wait_for_selector("#snapDialog", state="hidden")
        assert self.save("Roundtrip") == plan
        assert self.state() == before
        self.stats.update(transfer=plan, malformed_rejected=4, across_hull=True)

    def exchange(self):
        import base64

        self.go("")
        p = self.p
        original = (ev / "page-foundry.ov").read_text().strip()
        s = json.loads(base64.b64decode(original[4:]).decode())
        self.c("menu")
        self.c("codes")
        p.fill("#solCode", original)
        self.c("reviewCode")
        self.c("confirmRestore")
        assert self.state() == s
        self.c("yard")
        self.ready()
        fit = s["yard"]["ships"][str(s["hull"])]
        assert p.input_value("#snapName") == fit["name"] == "Ardent"
        assert self.count() == 1 + len(fit["grid"].partition(".")[0]) // 4
        self.shot("page-to-webgl")
        assert self.save("Ardent") == fit
        self.s("plans")
        self.s("retrofit:0")
        assert self.count() == 2 + len(fit["grid"].partition(".")[0]) // 4
        self.s("undo")
        assert self.save("Ardent") == fit
        self.s("exit")
        self.c("menu")
        self.c("codes")
        assert p.input_value("#solCode") == original
        self.stats.update(from_page=fit, save_unchanged=True)

    def software(self):
        self.metrics()

    def metrics(self):
        p = self.p
        p.set_viewport_size(dict(width=1280, height=720))
        self.go()
        info = p.evaluate("""()=>{
            const c=document.querySelector('.snapRender'),g=c.getContext('webgl2')
            if(!g)return {kind:"canvas"}
            const ext=g.getExtension('WEBGL_debug_renderer_info')
            return {kind:"webgl",driver:ext?g.getParameter(ext.UNMASKED_RENDERER_WEBGL):g.getParameter(g.RENDERER)}
        }""")
        self.stats.update(viewport=[1280, 720], graphics=info, timing={})

        def sample(key, trial=False):
            data = p.evaluate(
                """trial=>new Promise(resolve=>{
               const logs=[],el=document.getElementById('snapStage')
               let last,ticks=0;
               const step=t=>{
                 if(!trial)el.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}))
                 if(ticks>6)logs.push(t-last)
                 last=t
                 if(++ticks===79)resolve(logs)
                 else requestAnimationFrame(step)
               }
               requestAnimationFrame(step)
            })""",
                trial,
            )
            assert len(data) == 72
            self.stats["timing"][key] = dict(
                frame_total=len(data),
                median_ms=round(statistics.median(data), 2),
                mean_fps=round(1000 / statistics.mean(data), 1),
                p95_ms=round(sorted(data)[68], 2),
            )
            print(self.mode, key, self.stats["timing"][key], flush=True)

        sample("core")
        for i in [1, 4]:
            self.s("plans")
            self.s("sample:" + str(i))
            p.wait_for_timeout(520)
            sample("orbit-" + str(self.count()))
        assert self.count() == 48 and p.locator("[data-side]").count() == 0
        self.s("home")
        self.s("manifest")
        self.hit('#snapDialog .sfList button:has-text("Mass driver")')
        self.s("move")
        p.wait_for_selector("#snapHandles [data-side]:visible")
        assert p.locator("[data-side]").count() > 0
        self.s("move")
        self.s("test")
        p.wait_for_selector("#timer:visible")
        p.keyboard.press("v")
        p.keyboard.press("2")
        p.wait_for_timeout(629)
        self.shot("heavy-flight-" + self.mode)
        sample("48-trial", True)
        assert p.is_visible("#timer")
        p.keyboard.press("Escape")
        self.c("backYard")
        self.ready()
        assert self.count() == 48

    def run(self):
        try:
            getattr(self, self.mode)()
            assert not self.errors, self.errors
            (ev / ("foundry-" + self.mode + ".json")).write_text(json.dumps(self.stats, indent=2) + "\n")
            print("PASS", self.mode, self.stats, flush=True)
        except Exception:
            print(
                "FAIL",
                self.mode,
                self.p.evaluate("document.getElementById('solPanel')?.innerText.slice(-800)"),
                flush=True,
            )
            self.p.screenshot(path=work / ("failed-" + self.mode + ".png"))
            raise
        finally:
            self.browser.close()


if __name__ == "__main__":
    with sync_playwright() as pw:
        for case in sys.argv[1:] or ["edit"]:
            Test(pw, case).run()
