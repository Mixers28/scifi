"""Exercise the compiled flight loop in an isolated profile. No game-state hooks."""

from pathlib import Path
from datetime import datetime, timezone
import hashlib
import json
import os
import sys
from browser import game_browser, serve, sync_playwright

dest = Path(os.getenv("EVIDENCE", "scratch/vector/browser"))
dest.mkdir(parents=True, exist_ok=True)
game = Path(os.getenv("GAME_DIR", "dist"))
url = os.getenv("GAME_URL") or serve(str(game))
save = "ov-sol-v1"
sizes = [
    (1440, 900),
    (1280, 720),
    (1090, 700),
    (1024, 768),
    (820, 1180),
    (768, 1024),
    (755, 430),
    (844, 390),
    (667, 375),
    (568, 320),
    (430, 932),
    (390, 844),
    (375, 667),
    (360, 740),
    (320, 568),
]


def run(pw, case):
    lite = "lite" in case
    touch = "phone" in case
    browser = game_browser(pw, lite)
    engine = browser.browser_type.name
    w, h = (390, 844) if touch else (1440, 900)
    page = browser.new_page(
        viewport={"width": w, "height": h},
        is_mobile=touch and engine != "firefox",
        has_touch=touch,
        reduced_motion="reduce" if "reduced" in case else "no-preference",
    )
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.set_default_timeout(35000)
    # Observe only the text drawn on the tactical canvas, in screen space.
    # This catches a world-space label sitting on a button even though a
    # pointer-events:none canvas passes every DOM hit test.
    page.add_init_script("""{
      const proto=CanvasRenderingContext2D.prototype, fill=proto.fillText, clear=proto.clearRect
      window.bearings=[]
      proto.clearRect=function(...args){
        if(this.canvas.id==='battlePlane')window.bearings=[]
        return clear.apply(this,args)
      }
      proto.fillText=function(s,x,y,...rest){
        if(this.canvas.id==='battlePlane' && ['DERELICT','WRECK','ORE','FLAGSHIP','TARGET'].includes(s))
          window.bearings.push({s,x,y,w:this.measureText(s).width})
        return fill.call(this,s,x,y,...rest)
      }
    }""")
    page.clock.install()
    origin = (game / "index.html").resolve().as_uri() if "offline" in case else url
    report = dict(
        name=case,
        browser=engine,
        version=browser.version,
        viewport=[w, h],
        screens=[],
        checks={},
        errors=errors,
        steps=0,
    )
    if not os.getenv("GAME_URL"):
        report["game"] = hashlib.sha256((game / "index.html").read_bytes()).hexdigest()
    if "seed" in case:
        seed = Path("examples/recovery/adrift.json").read_text()
        page.add_init_script("localStorage.setItem('ov-sol-v1'," + json.dumps(seed) + ")")

    def item(css):
        return page.locator(css).first

    def read(css):
        el = item(css)
        return el.text_content().strip() if el.count() else ""

    def motion():
        return int(read("#vecSpeed").split()[0])

    def tick(count=1, step=92):
        for _ in range(count):
            page.clock.fast_forward(step)
        report["steps"] += count
        assert not errors, errors

    def until(css, part, n=350):
        for _ in range(n):
            if part in read(css):
                return
            tick()
        raise AssertionError((case, css, part, read(css)))

    def coord(css):
        btn = item(css)
        rect = btn.bounding_box()
        assert rect and btn.is_visible() and btn.is_enabled(), css
        return rect["x"] + rect["width"] / 2, rect["y"] + rect["height"] / 2

    def hit(css):
        x, y = coord(css)
        if touch:
            page.touchscreen.tap(x, y)
        else:
            page.mouse.click(x, y)
        tick(3)

    def cmd(k):
        hit('[data-cmd="' + k + '"]:visible')

    def press(k):
        page.keyboard.press(k)
        tick(2)

    def screen(tag):
        name = case + "-" + tag + ".png"
        page.screenshot(path=dest / name, timeout=55000)
        report["screens"].append(name)

    def checkpoint():
        return page.evaluate("k=>localStorage.getItem(k)", save)

    def layout():
        result = page.evaluate("""()=>{
          const rect=n=>n.getBoundingClientRect(), flag=[]
          const group=[...document.querySelectorAll('#navStrip button,#courseTask button,.weapon,#directHelm,#cutDrive')].filter(b=>b.offsetWidth>0)
          for(const e of group) {
            let r=rect(e), a=e.dataset.burn||e.id||e.textContent
            if(r.left<-.51||r.top<0||r.right>innerWidth+.51||r.bottom>innerHeight+.51||r.width<24||r.height<24)flag.push([a,'bounds',r.toJSON()])
            const hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)
            if(!e.contains(hit))flag.push([a,'covered',hit?.id])
          }
          const heat=document.querySelector('.thermal')
          if(heat?.offsetWidth){
            const r=rect(heat)
            for(const b of document.querySelectorAll('#flightBottom button')){
              const s=rect(b)
              if(s.width&&s.height&&s.right>r.left&&s.left<r.right&&s.top<r.bottom&&s.bottom>r.top)flag.push([b.dataset.cmd,'heat'])
            }
          }
          const panel=rect(document.getElementById('navStrip'))
          const header=rect(document.getElementById('flightHeader'))
          const clear=panel.top-header.bottom
          if(clear<70||document.documentElement.scrollWidth>innerWidth+1)flag.push(['flight',clear,innerWidth,document.documentElement.scrollWidth])
          const marks=window.bearings
          for(const {s,x,y,w} of marks) {
            for(const b of document.querySelectorAll('#flightHeader,#flightBottom,#viewModes,#levels,#damageBoard')){
              const r=rect(b)
              if(r.width && r.height && x+w/2>r.left && x-w/2<r.right && y+6>r.top && y-6<r.bottom)
                flag.push([s,b.id,x,y,r.toJSON()])
            }
          }
          return {w:innerWidth,h:innerHeight,clear,flag,count:group.length,marks}
        }""")
        report.setdefault("layout", []).append(result)
        if result["flag"]:
            screen("overlap-" + str(result["w"]))
        assert result["count"] >= 10, result
        if "layout" not in case:
            assert not result["flag"], result

    try:
        remote = origin.rstrip("#")
        path = "" if "combat" in case or "menu" in case else "#drift"
        r = page.goto(remote + path, wait_until="domcontentloaded", timeout=110000)
        if r:
            assert r.ok, r.status
        item("#solHead" if not path else "#navStrip").wait_for(state="visible")
        page.evaluate("document.fonts.ready")
        page.clock.pause_at(
            datetime.fromtimestamp(page.evaluate("Date.now()") / 1000 + 0.42, tz=timezone.utc)
        )
        tick(3)
        before = checkpoint()
        if "menu" in case:
            cmd("menu")
            cmd("drift")
        if "combat" in case:
            cmd("fight")
            assert item("#directHelm").get_attribute("aria-pressed") == "false"
            if touch:
                hit("#directHelm")
            else:
                press("y")
        assert item("#directHelm").get_attribute("aria-pressed") == "true"
        report["camera"] = read("#cameraSwitch")
        if engine == "chromium":
            assert ("lite" in report["camera"].lower()) == lite, report["camera"]
        if "layout" in case:
            for width, height in sizes:
                page.set_viewport_size(dict(width=width, height=height))
                tick(3)
                layout()
                if width in (1440, 820, 568, 390, 320):
                    screen(str(width))
            assert not any(row["flag"] for row in report["layout"]), [
                (row["w"], row["flag"][0]) for row in report["layout"] if row["flag"]
            ]
        elif "combat" in case:
            layout()
            screen("start")
            cmd("weapon:0")
            page.keyboard.down("w")
            tick(6)
            page.keyboard.up("w")
            press("n")
            v = motion()
            assert v > 4
            page.keyboard.down("a")
            tick(3)
            page.keyboard.up("a")
            assert motion() == v
            screen("coast")
            press("x")
            for _ in range(65):
                if not motion():
                    break
                tick()
            assert not motion()
            press("v")
            screen("follow")
            press("v")
            screen("overhead")
            press("y")
            assert item("#navPad").is_hidden()
            report["checks"].update(combat=True, coast=v)
        elif "input" in case:
            layout()
            screen("start")
            # A physical button hold followed by release and keyboard pitch.
            x, y = coord('[data-burn="burn"]')
            page.mouse.move(x, y)
            page.mouse.down()
            tick(5)
            page.mouse.up()
            tick(2)
            v = motion()
            assert 30 < v < 90, v
            page.keyboard.down("ArrowUp")
            page.keyboard.down("d")
            tick(4)
            page.keyboard.up("d")
            page.keyboard.up("ArrowUp")
            tick(6)
            assert motion() == v and "°" in read("#desiredHeight")
            screen("attitude")
            press("Space")
            assert item("#ordersPaused").is_visible()
            paused = read("#timer")
            tick(12)
            assert motion() == v and read("#timer") == paused
            press("Space")
            press("v")
            tick(2)
            screen("follow")
            press("v")
            screen("overhead")
            press("v")
            press("x")
            for _ in range(60):
                if not motion():
                    break
                tick()
            assert not motion(), motion()
            press("y")
            assert item("#navPad").is_hidden()
            press("y")
            press("Escape")
            cmd("leave")
            cmd("bridge")
            assert item("#solHead").is_visible()
            assert checkpoint() == before
            report["checks"].update(
                hold=v,
                pitch=True,
                pause=True,
                cameras=3,
                manualBrake=True,
                campaignUntouched=True,
            )
        else:
            layout()
            screen("start")
            assert motion() == 0
            hit("#approach")
            screen("burn")
            until("#courseTitle", "drift")
            tick(4)
            v = motion()
            screen("coast")
            until("#courseTitle", "Turn")
            assert motion() == v and v > 0
            if touch:
                hit("#approach")
            else:
                press("x")
            tick(5)
            screen("flip")
            layout()
            assert "Flipping" == read("#flightMotion") or "Braking" == read("#flightMotion"), read(
                "#flightMotion"
            )
            until("#courseTitle", "Match")
            assert motion() <= 2
            hit("#approach")
            tick(28)
            screen("approach")
            until("#approach", "Docking")
            screen("dock")
            until("#modalHeading", "Velocity matched")
            tick(3)
            screen("done")
            assert checkpoint() == before
            cmd("retry")
            assert motion() == 0 and "Burn to" in read("#courseTitle")
            cmd("interrupt")
            cmd("leave")
            cmd("bridge")
            assert item("#solHead").is_visible()
            assert checkpoint() == before
            report["checks"].update(coast=v, zero=True, matched=True, retry=True, campaignUntouched=True)
        assert not errors, errors
        print(
            case,
            engine,
            report["checks"],
            len(report.get("layout", [])),
            "layouts",
            flush=True,
        )
    except Exception:
        screen("failed")
        print(
            "Failure",
            case,
            errors,
            page.locator("body").inner_text()[-470:],
            flush=True,
        )
        raise
    finally:
        (dest / (case + ".json")).write_text(json.dumps(report, indent=2) + "\n")
        browser.close()


with sync_playwright() as pw:
    for case in sys.argv[1:] or [
        "drill",
        "drill-phone",
        "menu-lite",
        "input-lite",
        "combat-lite",
        "layout-lite",
        "layout-combat-lite",
    ]:
        run(pw, case)
