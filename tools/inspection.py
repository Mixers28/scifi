"""Check the live renderer on all four ships, including fallback on non-WebGL devices."""

from browser import serve, chrome, sync_playwright
from pathlib import Path
import json

out = Path("game-dev/slices/sol/evidence/skirmish")
out.mkdir(parents=True, exist_ok=True)
errors = []
reports = []
with sync_playwright() as pw:
    url = serve()
    for fallback in (False, True):
        b = chrome(pw, ["--disable-webgl"] if fallback else [])
        p = b.new_page(viewport={"width": 1120, "height": 720})
        p.on("pageerror", lambda error: errors.append(str(error)))
        p.on("console", lambda msg: errors.append(msg.text) if msg.type == "error" else None)
        p.goto(url + "#skirmish")
        p.set_default_timeout(7200)
        if p.is_visible("#screen"):
            p.click("#screen")
            p.wait_for_function("()=>!!document.fullscreenElement")
            p.click("#screen")
            p.wait_for_function("()=>!document.fullscreenElement")
        for i in range(4):
            p.keyboard.press(str(i + 1))
            p.wait_for_timeout(400)
            p.click("#inspect")
            if fallback:
                p.wait_for_function("()=>document.querySelector('#hero').alt.includes('above')")
                assert p.is_visible("#hero")
                p.click("#inspect")
                assert "Earth" in p.get_attribute("#hero", "alt")
                continue
            p.wait_for_selector("#model")
            p.keyboard.press("ArrowRight")
            p.keyboard.press("ArrowUp")
            p.wait_for_timeout(520)
            # Read the visible drawing buffer and test for real geometry and silhouette.
            report = p.evaluate("""()=>{
              const el=document.getElementById('model'), gl=el.getContext('webgl2'), w=el.width,h=el.height
              const pixels=new Uint8Array(w*h*4)
              gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels)
              let solid=0,left=w,top=h,right=0,bottom=0
              for(let i=0;i<w*h;i++)if(pixels[4*i+3]>250){
                let x=i%w,y=Math.floor(i/w)
                solid++
                left=Math.min(left,x);right=Math.max(right,x)
                top=Math.min(top,y);bottom=Math.max(bottom,y)
              }
              return {model:document.querySelector('h1').textContent,solid,left,right,top,bottom,w,h,error:gl.getError()}
            }""")
            print(report, flush=True)
            assert report["solid"] > 12000 and report["error"] == 0
            assert 0 < report["left"] < report["right"] < report["w"] - 1
            assert 0 < report["top"] < report["bottom"] < report["h"] - 1
            reports.append(report)
            if i == 1:
                p.click("#launch")
                p.click("#pause")
                p.click("#back")
            else:
                p.keyboard.press("Escape")
            assert p.is_visible("#hero")
        p.click("#launch")
        p.keyboard.down("Space")
        p.wait_for_timeout(1900)
        p.keyboard.up("Space")
        assert int(p.inner_text("#points")) > 0
        b.close()
report = {"inspection": reports, "fallback": True, "errors": errors}
(out / "inspection.json").write_text(json.dumps(report, indent=2))
assert not errors, errors
print("All inspections passed")
