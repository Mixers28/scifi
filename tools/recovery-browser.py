"""Reproduce damage control on temporary origins. No shared browser profiles."""

import base64
import hashlib
import html
import json
import os
from pathlib import Path
import subprocess
import sys
from browser import serve, chrome, sync_playwright

ROOT = Path(os.environ.get("GAME_DIR", "dist"))
OUT = Path(os.environ.get("EVIDENCE", "game-dev/slices/recovery/evidence"))
OUT.mkdir(parents=True, exist_ok=True)
GAME = Path(os.environ.get("GAME_FILE", ROOT / "index.html"))
WIDGET = Path(os.environ.get("WIDGET_DIR", "page")) / "orbital-vanguard.html"
SAVE = "ov-sol-v1"
DRILL = "ov-sol-drill-v1"
WORKSHOP = "ov-sol-workshop-v1"
url = serve(str(ROOT))


def sha(f):
    return hashlib.sha256(f.read_bytes()).hexdigest()


def example(name):
    return json.loads(Path(f"examples/recovery/{name}.json").read_text())


def decode(code):
    return json.loads(base64.b64decode(code.split(".")[1]))


def code(data):
    return "OV1." + base64.b64encode(json.dumps(data).encode()).decode()


def portable(s):
    return {**s, "log": s["log"][:15]}


def same(a, b):
    diff = {k: str([a.get(k), b.get(k)])[:235] for k in set(a) | set(b) if a.get(k) != b.get(k)}
    assert not diff, diff


def size(w, h):
    return dict(width=w, height=h)


def wrap():
    folder = Path("scratch/recovery/embedded")
    folder.mkdir(exist_ok=True, parents=True)
    official = Path("scratch/viz/scripts/render.py")
    if official.exists():
        subprocess.run(
            [
                sys.executable,
                str(official),
                str(WIDGET.resolve()),
                str((folder / "index.html").resolve()),
                "--force",
            ],
            check=True,
        )
    else:
        data = html.escape(
            '<meta charset="utf-8"><style>body{margin:0;font:14px sans-serif;--foreground:#222;--border:#ccc}.viz-row{display:flex;flex-wrap:wrap;gap:6px}.form-label{display:grid;min-width:0}.form-select{max-width:100%}</style>'
            + WIDGET.read_text(),
            quote=True,
        )
        (folder / "index.html").write_text(
            '<iframe sandbox="allow-scripts" style="border:0;width:99%;height:100vh" srcdoc="'
            + data
            + '"></iframe>'
        )
    return serve(str(folder)), official.exists()


class Check:
    def __init__(self, browser, mode):
        self.lite = "lite" in mode
        self.mobile = "phone" in mode
        self.browser = browser
        offline = "offline" in mode
        self.p = p = browser.new_page(
            viewport=size(390, 844) if self.mobile else size(1440, 900),
            has_touch=self.mobile,
            is_mobile=self.mobile and "firefox" not in mode,
            offline=offline and "webkit" not in mode,
        )
        if offline:
            p.route("http**", lambda route: route.abort())
        self.errors = []
        self.checks = {
            "mode": mode,
            "game": sha(GAME),
            "browser": browser.version,
            "captures": [],
            "errors": self.errors,
        }
        self.mode = mode
        self.watch(p)
        p.on(
            "request",
            lambda r: self.errors.append("External request " + r.url[:85])
            if r.url.startswith("http") and not r.url.startswith(url)
            else None,
        )

    def watch(self, p):
        p.set_default_timeout(12000)
        p.on("pageerror", lambda e: self.errors.append(str(e.stack)[:450]))
        p.on("console", lambda m: self.errors.append(m.text[:180]) if m.type == "error" else None)

    def run(self):
        try:
            getattr(self, self.mode.split("-")[0])()
            assert not self.errors, self.errors
            self.checks["passed"] = True
            print(self.mode, "passed", flush=True)
        except Exception:
            print("Failed", self.mode, self.errors, self.p.locator("body").inner_text()[-650:], flush=True)
            self.p.screenshot(path=OUT / (self.mode + "-failure.png"))
            raise
        finally:
            self.p.close()
            (OUT / (self.mode + ".json")).write_text(
                json.dumps(self.checks, ensure_ascii=False, indent=2) + "\n"
            )

    def go(self, route=""):
        self.p.goto(
            (GAME.resolve().as_uri() if "offline" in self.mode else url) + "?run=" + self.mode + "#" + route
        )
        self.p.wait_for_selector("#sol")

    def click(self, selector):
        target = self.p.locator(selector + ":visible").first
        target.tap() if self.mobile else target.click()

    def cmd(self, name):
        where = "#solPanel " if self.p.locator("#solDialog[open]").count() else "#sol "
        self.click(where + '[data-cmd="' + name + '"]')

    def dc(self, name):
        self.click('[data-dc="' + name + '"]')

    def shot(self, name, wait=210, p=None):
        p = p or self.p
        p.wait_for_timeout(wait)
        dest = self.mode + "-" + name
        p.screenshot(path=OUT / (dest + ".png"), full_page=p != self.p)
        self.checks["captures"].append(dest)
        assert not self.errors, self.errors
        print(dest, flush=True)

    def value(self, k=SAVE):
        return self.p.evaluate(
            "k=>JSON.parse((k.includes('drill')?sessionStorage:localStorage).getItem(k))", k
        )

    def transfer(self, data):
        self.cmd("menu")
        self.cmd("codes")
        self.p.locator("#solCode").fill(data)
        self.cmd("reviewCode")
        self.cmd("confirmRestore")
        same(self.value(), decode(data))

    def exported(self):
        self.cmd("menu")
        self.cmd("codes")
        key = self.p.input_value("#solCode")
        self.cmd("close")
        return key

    def skip(self, op):
        self.dc(op)
        if self.p.locator("#dcProgress:not([hidden])").count():
            self.dc("skip")
        self.p.wait_for_selector("#dcProgress[hidden]", state="attached")

    def ready(self):
        self.p.wait_for_selector("#dcScene .scopeRender")
        is_gl = self.p.locator("#dcScene .scopeRender").evaluate("c=>!!c.getContext('webgl2')")
        if "offline" in self.mode:
            self.lite = not is_gl
            self.checks["source"] = "file URL with HTTP(S) blocked"
        self.checks["renderer"] = "webgl" if is_gl else "canvas"
        assert is_gl != self.lite
        assert not self.errors, self.errors

    def drill(self):
        p = self.p
        self.go("recovery")
        self.ready()
        assert self.value() is None and self.value(WORKSHOP) is None
        assert "Mars orbit" in p.text_content("#dcLabel")
        assert "Drive offline" in p.inner_text("#dcIdentity")
        assert p.locator(".dcModule").count() == 3
        self.shot("in-orbit")
        if not self.lite:
            self.dc("split")
            self.shot("separated")
            self.dc("split")
        self.dc("ghosts")
        assert p.locator('[data-dc="ghosts"]').get_attribute("aria-pressed") == "false"
        self.dc("ghosts")
        self.dc("pick:16")
        assert "Sphere first" in p.inner_text("#dcOrders")
        self.dc("drones")
        same(self.value(DRILL), example("patched"))
        self.shot("patching", 1120)
        p.wait_for_selector("#dcProgress[hidden]", state="attached")
        assert "2119" in p.inner_text("#dcReadout")
        assert "Drive offline" in p.inner_text("#dcIdentity")
        assert not p.locator('[data-dc="drones"]').count()
        self.shot("patched")
        p.reload()
        self.ready()
        same(self.value(DRILL), example("patched"))
        self.dc("tow")
        same(self.value(DRILL), example("berthed"))
        self.shot("in-tow", 1800)
        p.wait_for_selector("#dcProgress[hidden]", state="attached")
        self.shot("drydock")
        assert "0 alloy" in p.inner_text('[data-dc="part:boost"]')
        self.dc("part:boost")
        self.shot("fitting", 550)
        same(self.value(DRILL), example("fixed"))
        p.wait_for_selector("#dcProgress[hidden]", state="attached")
        self.shot("ready")
        assert "All systems online" in p.inner_text("#dcOrders")
        assert "92 thrust" in p.inner_text("#dcReadout")
        assert p.locator(".dcModule").count() == 18
        self.cmd("drillMars")
        self.cmd("skip")
        assert self.value(DRILL)["here"] == "mars"
        self.cmd("fight")
        self.cmd("inspectSystems")
        self.click('[data-fc="ship"]')
        self.shot("redeployed")
        assert "Torch cluster" in p.inner_text("#fireControl")
        assert self.value() is None and self.value(WORKSHOP) is None
        p.reload()
        self.ready()
        self.cmd("resetDrill")
        self.cmd("restartDrill")
        same(self.value(DRILL), example("adrift"))
        self.cmd("exitDrill")
        assert not p.url.endswith("#recovery")
        assert "Earth" in p.inner_text("#sol")
        assert not self.value() or self.value()["day"] == 0
        self.checks["milestones"] = ["adrift", "patched", "berthed", "fixed", "relaunch", "reset", "exit"]

    def layout(self):
        p = self.p
        p.emulate_media(reduced_motion="reduce")
        self.go("recovery")
        self.ready()
        stats = []

        def measure(stage):
            for w, h in [
                (320, 568),
                (360, 740),
                (390, 844),
                (414, 896),
                (540, 720),
                (590, 360),
                (591, 350),
                (667, 375),
                (740, 360),
                (812, 375),
                (844, 390),
                (768, 1024),
                (860, 1080),
                (1024, 768),
                (1280, 720),
                (1440, 900),
                (1920, 1080),
            ]:
                p.set_viewport_size(size(w, h))
                p.wait_for_timeout(90)
                data = p.evaluate("""()=>{const css=['#solPanel','.dcBody','.dcHead','.dcFoot','.dcShip','.dcCamera','#dcReadout','#dcOrders','.dcLedger','#dcFleet','.dcLegend','#dcScene'];let o={}
                for(let k of css){let el=document.querySelector(k);if(el.scrollWidth>el.clientWidth+1)o[k]=[el.scrollWidth,el.clientWidth]}
                let scene=document.querySelector('#dcScene')
                return {overflow:o,scene:[scene.clientWidth,scene.clientHeight],broken:[...document.images].filter(el=>el.closest('.dcRoom')&&el.complete&&!el.naturalWidth).length}}""")
                stats.append([w, h, stage, data])
                if data["overflow"] or data["broken"] or min(data["scene"]) < 64:
                    self.shot(stage + "-" + str(w))
                    print("bounds", stats[-1], flush=True)

        measure("orbit")
        self.skip("drones")
        self.skip("tow")
        measure("yard")
        self.skip("part:boost")
        measure("full")
        self.checks["measurements"] = stats
        assert not [x for x in stats if x[3]["overflow"] or x[3]["broken"] or min(x[3]["scene"]) < 64]

    def exchange(self):
        p = self.p
        p.emulate_media(reduced_motion="reduce")
        self.go("recovery")
        self.ready()
        self.cmd("close")
        key = self.exported()
        same(decode(key), portable(example("adrift")))
        self.checks["widget"] = sha(WIDGET)
        endpoint, official = wrap()
        self.checks["frame"] = "official" if official else "allow-scripts"
        page = self.browser.new_page(viewport=size(820, 1040))
        self.watch(page)
        page.route(
            "https://**/*",
            lambda route: route.fulfill(status=200, content_type="application/javascript", body=""),
        )
        page.add_init_script("""window.writes=[]
        addEventListener('openai:set_globals', e=>{const d=e.detail?.globals;if(d?.widgetState&&Object.keys(d).length===1)window.writes.push(d.widgetState)})""")
        if not official:
            page.add_init_script("""window.openai={widgetState:null,setWidgetState(data){window.openai.widgetState=data;
              dispatchEvent(new CustomEvent('openai:set_globals',{detail:{globals:{widgetState:data}}}));return Promise.resolve()}}""")
        page.goto(endpoint)
        page.frame_locator("iframe").locator("#ov-details").wait_for()
        f = next(v for v in page.frames if v.locator("#ov-details").count())

        def do(k):
            f.locator('[data-do="' + k + '"]').first.click()

        def load(text):
            do("log")
            do("codes")
            f.locator("#ov-code").fill(text)
            do("restore")
            do("load")

        def read():
            do("log")
            do("codes")
            return f.locator("#ov-code").input_value()

        def shot(tag, width):
            page.set_viewport_size(size(width, 1040))
            page.wait_for_timeout(260)
            assert f.evaluate("document.documentElement.scrollWidth<=innerWidth+1")
            self.shot("page-" + tag, 200, page)

        do("fleet")
        do("drill")
        assert "Drive offline" in f.inner_text("#ov-details")
        shot("drill", 736)
        do("serviceJob:drones")
        do("tow:earth")
        do("fitPart:boost")
        assert "All systems online" in f.inner_text("#ov-details")
        do("exitDrill")
        assert f.evaluate("window.writes.length") == 0
        load(key)
        do("service")
        f.locator("#ov-mount").select_option("16")
        assert "Sphere first" in f.inner_text("#ov-details")
        shot("wounds", 350)
        do("serviceJob:drones")
        assert "Drive offline" in f.inner_text("#ov-details")
        assert "2119 / 2119" in f.inner_text("#ov-details")
        do("tow:earth")
        shot("spares", 320)
        page.emulate_media(color_scheme="dark")
        shot("dock", 740)
        do("fitPart:boost")
        shot("ready", 740)
        changed = read()
        records = f.evaluate("window.writes")
        self.checks["writeBytes"] = [len(json.dumps(v, ensure_ascii=False).encode()) for v in records]
        assert len(records) == 4 and max(self.checks["writeBytes"]) < 16384
        for item, stage in zip(records, ["adrift", "patched", "berthed", "fixed"]):
            a = item["privateContent"]["campaign"]
            b = portable(example(stage))
            same(a, b)
        same(decode(changed), portable(example("fixed")))
        # A fresh real Page engagement must begin wounded after import.
        load(key)
        do("fight")
        do("scope")
        do("look:ship")
        self.shot("page-flight", p=page)
        assert "1890" in f.inner_text("#ov-hull").replace(",", "")
        do("abort")
        do("exit")
        assert "Drive offline" in f.inner_text("#ov-details")
        back = decode(read())
        assert back["day"] == 75 and back["damage"] == example("adrift")["damage"]
        page.close()
        self.cmd("menu")
        self.cmd("exitDrill")
        self.transfer(changed)
        p.reload()
        p.keyboard.press("d")
        self.ready()
        assert "92 thrust" in p.inner_text("#dcReadout")
        same(self.value(), decode(changed))
        self.shot("roundtrip")
        self.cmd("close")
        self.cmd("menu")
        self.cmd("startDrill")
        self.ready()
        self.skip("drones")
        self.cmd("exitDrill")
        same(self.value(), decode(changed))
        self.checks["drillIsolation"] = True

    def measure(self):
        # Observe actual frame intervals. No stepping, time warp or browser
        # replay. Count calls only on the damage-control inspection canvas.
        p = self.p
        p.set_viewport_size(size(1280, 720))
        p.emulate_media(reduced_motion="no-preference")
        p.add_init_script("""(()=>{
            const batches = window.workload = []
            const gl = window.WebGL2RenderingContext?.prototype
            if (!gl) return
            for (const key of ['drawElements','drawElementsInstanced','drawArrays','drawArraysInstanced']) {
                const fn = gl[key]
                gl[key] = function(...a) {
                    if (this.canvas.classList.contains('scopeRender') && window.measureService) {
                        const frame=batches[batches.length-1]
                        frame.draws++
                        if (a[0]===4) {
                            const indexed=key.includes('Elements')
                            const n=a[indexed?1:2]*(key.includes('Instanced')?a.at(-1):1)
                            frame.triangles+=n/3
                        }
                    }
                    return fn.apply(this,a)
                }
            }
        })()""")
        self.go("recovery")
        self.ready()
        self.checks.update(
            viewport=[1280, 720],
            timing={},
            clock="realtime",
            graphics=p.evaluate("""()=>{
            const c=document.querySelector('.scopeRender'),gl=c.getContext('webgl2')
            const ext=gl?.getExtension('WEBGL_debug_renderer_info')
            return {driver:gl?(ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER)):'Canvas2D',resolution:[c.width,c.height],dpr:devicePixelRatio}
        }"""),
        )
        self.dc("pick:16")
        p.wait_for_timeout(650)
        for job in ["drones", "tow", "part:boost"]:
            data = p.evaluate(
                """job=>new Promise(resolve=>{
                const batches=window.workload
                const progress=document.getElementById('dcProgress')
                const button=document.querySelector('[data-dc="'+job+'"]')
                batches.length=0
                function sample(t) {
                    if (progress.hidden) {
                        window.measureService=false
                        resolve(batches)
                        return
                    }
                    batches.push({t,draws:0,triangles:0})
                    requestAnimationFrame(sample)
                }
                requestAnimationFrame(t=>{
                    requestAnimationFrame(sample)
                    button.click()
                    batches.push({t,draws:0,triangles:0})
                    window.measureService=true
                })
            })""",
                job,
            )
            # Ignore the first interval for the click and the final drawing
            # pass that switches back to an interactive model.
            rows = data[1:-1]
            delta = sorted(b["t"] - a["t"] for a, b in zip(rows, rows[1:]))
            assert len(delta) >= 3 and delta[0] > 0, (job, len(delta))
            log = {
                "samples": len(delta),
                "medianMs": round(delta[len(delta) // 2], 1),
                "p95Ms": round(delta[round(0.95 * (len(delta) - 1))], 1),
                "fps": round(1000 * len(delta) / sum(delta), 1),
            }
            if not self.lite:
                log.update(
                    drawCalls=max(x["draws"] for x in rows),
                    triangles=round(max(x["triangles"] for x in rows)),
                )
                assert log["triangles"] > 0
            self.checks["timing"][job] = log
            print(job, log, flush=True)
        same(self.value(DRILL), example("fixed"))

    def convoy(self):
        # Extend the earned Mars checkpoint with a damaged escort and a
        # friendly lunar outpost, to exercise the selectors on both devices.
        p = self.p
        p.emulate_media(reduced_motion="reduce")
        self.go("campaign")
        fleet = portable(example("adrift"))
        fleet["bases"] = ["luna"]
        fleet["escort"] = 0
        fleet["damage"]["0"] = [700000, 1000000, 0, 1000000, 1000000, 1000000]
        self.transfer(code(fleet))
        self.cmd("fleet")
        self.cmd("repairs")
        self.ready()
        assert p.locator("#dcChoose option").count() == 2
        p.locator("#dcChoose").select_option("0")
        assert "Guns offline" in p.inner_text("#dcIdentity")
        dest = p.locator("#dcDest")
        assert dest.locator("option").count() == 2
        dest.select_option("luna")
        assert "Tow to Luna" in p.inner_text('[data-dc="tow"]')
        self.shot("choose")
        self.skip("tow")
        towed = self.value()
        assert towed["here"] == "luna" and towed["day"] == fleet["day"] + 30
        assert towed["damage"] == fleet["damage"] and towed["alloy"] >= fleet["alloy"]
        self.shot("luna")
        self.skip("dock")
        escort = self.value()
        assert escort["damage"] == {"4": fleet["damage"]["4"]} and escort["escort"] == 0
        self.dc("ship:4")
        assert p.locator("#dcChoose").input_value() == "4"
        self.skip("part:boost")
        self.skip("drones")
        restored = self.value()
        assert restored["here"] == "luna" and not restored.get("damage")
        assert restored["yard"]["ships"]["4"]["engine"] == "boost"
        assert restored["hull"] == 4 and restored["escort"] == 0
        self.shot("ready")
        self.cmd("close")
        same(decode(self.exported()), portable(restored))
        p.reload()
        same(self.value(), restored)
        self.checks.update(
            {
                "roles": [restored["hull"], restored["escort"]],
                "shipyard": towed["here"],
                "towDays": towed["day"] - fleet["day"],
                "days": restored["day"] - fleet["day"],
            }
        )

    def defeat(self):
        # Use a synthetic, barely intact first-day carrier to force a real
        # defeat with no money, research, additional carriers or bases.
        p = self.p
        p.emulate_media(reduced_motion="reduce")
        self.go("campaign")
        fresh = json.loads(
            subprocess.check_output(
                [
                    "node",
                    "--input-type=module",
                    "-e",
                    "import {newCampaign} from './src/sol/campaign.js'; console.log(JSON.stringify(newCampaign()))",
                ]
            )
        )
        fresh["alloy"] = 0
        fresh["damage"] = {"0": [9000] + [1000000] * 5}
        self.transfer(code(fresh))
        self.cmd("fight")
        p.wait_for_selector("#solDialog[open]", timeout=90000)
        self.shot("down")
        assert "carrier disabled" in p.inner_text("#modalHeading").lower()
        self.cmd("repairs:0")
        self.ready()
        destroyed = self.value()
        self.checks["destroyed"] = destroyed["damage"]
        self.shot("derelict")
        assert destroyed["damage"] == {"0": [0] * 6} and destroyed["alloy"] == 0
        assert not p.locator("[data-dc=drones]:enabled").count()
        assert p.locator("[data-dc=reserve]:enabled").count()
        assert not p.locator("[data-dc=dock]:enabled").count()
        self.cmd("close")
        p.reload()
        same(self.value(), destroyed)
        p.keyboard.press("d")
        self.ready()
        self.skip("reserve")
        restored = self.value()
        assert not restored.get("damage") and restored["alloy"] == 0
        assert restored["day"] > destroyed["day"] and restored["battles"] == 0
        self.checks["rebuildDays"] = restored["day"] - destroyed["day"]
        self.shot("restored")
        self.cmd("close")
        self.cmd("fight")
        self.cmd("inspectSystems")
        self.click('[data-fc="ship"]')
        assert "1,200 / 1,200" in p.inner_text("#flightHp")
        self.shot("retry")
        self.checks["retryHP"] = p.inner_text("#flightHp")

    def campaign(self):
        # Start a real Earth engagement and control only on-screen orders.
        p = self.p
        p.emulate_media(reduced_motion="reduce")
        self.go("breach")
        self.click('[data-fc="go"]')
        for key in "512":
            p.keyboard.press(key)
        self.cmd("rate")
        p.wait_for_selector("#solDialog[open]", timeout=90000)
        self.shot("after-action")
        assert "orbit secured" in p.inner_text("#modalHeading").lower()
        won = self.value()
        assert won["battles"] == 1 and won["damage"]["0"][0] < 1000000 and won["wreck"]["earth"]
        self.checks["firstFight"] = {"day": won["day"], "damage": won["damage"], "cargo": won.get("crates")}
        self.cmd("repairs:0")
        self.ready()
        self.shot("wreck")
        self.dc("recover")
        flown = self.value()
        assert flown["damage"] == won["damage"] and not flown["wreck"]
        self.cmd("close")
        self.shot("alert")
        self.go("campaign")
        p.reload()
        same(self.value(), flown)
        self.cmd("fight")
        self.cmd("inspectSystems")
        self.click('[data-fc="ship"]')
        actual = p.inner_text("#flightHp").replace(",", "").replace(" ", "")
        previous = flown["damage"]["0"][0]
        expect = (previous * 1200 + 999999) // 1000000
        assert abs(int(actual.split("/")[0]) - expect) <= 1, (actual, expect)
        self.shot("patrol")
        self.click('[data-fc="go"]')
        self.cmd("interrupt")
        self.cmd("leave")
        self.cmd("withdraw")
        self.ready()
        back = self.value()
        assert back["day"] == flown["day"] + 1 and back["damage"] == flown["damage"] and not back["wreck"]
        self.checks["nextFightHP"] = actual
        self.cmd("close")
        self.cmd("fleet")
        self.shot("fleet")
        self.cmd("repairs:0")
        self.ready()
        self.skip("drones")
        if self.value().get("damage"):
            self.skip("dock")
        assert self.value().get("damage") is None
        self.shot("restored")
        self.cmd("close")
        self.transfer(code(portable(example("adrift"))))
        self.shot("adrift-map")
        self.cmd("yard")
        self.click("#snapApply")
        self.ready()
        self.skip("tow")
        assert self.value()["here"] == "earth"
        self.skip("part:boost")
        assert self.value()["yard"]["ships"]["4"]["engine"] == "boost"
        assert "damage" in self.value()
        self.skip("drones")
        assert "damage" not in self.value()
        self.cmd("close")
        self.shot("yard-map")
        self.checks["stayedDamagedDespiteWreckCollection"] = True
        self.checks["spareFittedBeforePatching"] = True


def main():
    with sync_playwright() as pw:
        for mode in sys.argv[1:] or [
            "drill",
            "drill-phone-lite",
            "layout-lite",
            "campaign-lite",
            "exchange-lite",
        ]:
            if "offline" in mode:
                runtime = pw.webkit if "webkit" in mode else pw.firefox
                browser = runtime.launch(executable_path=runtime.executable_path)
            else:
                browser = chrome(pw, ["--disable-webgl"] if "lite" in mode else [])
            try:
                Check(browser, mode).run()
            finally:
                browser.close()


if __name__ == "__main__":
    main()
