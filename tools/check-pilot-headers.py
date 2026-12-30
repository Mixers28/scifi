"""Measure the hangar header over a matrix of CSS breakpoints. Only the detached header changes."""

import os
from browser import game_browser, serve, sync_playwright
from pathlib import Path
import json

with sync_playwright() as pw:
    b = game_browser(pw, lite=True)
    p = b.new_page(viewport={"width": 1366, "height": 768})
    p.goto(serve(os.getenv("GAME_DIR", "dist")) + "#wing-drill")
    p.wait_for_selector("#wbOne")

    def sweep(name):
        result = p.evaluate(
            """async (name)=>{
   const frame=document.createElement('iframe')
   frame.style.cssText='position:fixed;left:0;top:0;width:400px;height:880px;border:0;visibility:hidden'
   document.body.append(frame)
   const doc=frame.contentDocument
   doc.open()
   doc.write('<!DOCTYPE html><html><head></head><body></body></html>')
   doc.close()
   for (const style of document.querySelectorAll('style'))doc.head.append(style.cloneNode(true))
   const source=document.querySelector('#solDialog')
   const el=source.cloneNode(true)
   const parent=document.createElement('div')
   parent.id='sol'
   parent.append(el)
   doc.body.className=document.body.className
   doc.body.append(parent)
   el.removeAttribute('open')
   el.showModal()
   // Rendering the flight scene and cropping regions is covered by layout-lite.
   // Isolate only the header in the copied dialogue for this CSS sweep.
   el.querySelector('.awContent')?.replaceChildren()
   el.querySelector('.awFooter')?.replaceChildren()
   if(name==='saved')el.querySelector('#awDelete').hidden=false
   const head=el.querySelector('.awHeader'),tools=el.querySelector('.awTools')
   const measure=()=>[head.clientWidth,head.scrollWidth,tools.getBoundingClientRect().right]
   measure()
   await doc.fonts.ready
   const errors=[]
   let n=0
   for(const h of [375,820,1100]){
    frame.style.height=h+'px'
    for(let w=320;w<=1560;w+=w<540?1:5){
     frame.style.width=w+'px'
     const [a,b,c]=measure()
     if(b>a+2||c>w+1||!a)errors.push([w,h,a,b,c])
     n++
    }
   }
   frame.remove()
   return {name,n,errors}
  }""",
            name,
        )
        print(
            name,
            result["n"],
            len(result["errors"]),
            result["errors"][:3],
            result["errors"][-3:],
            flush=True,
        )
        return result

    results = [sweep("service")]
    p.locator("#awService").click()
    results.append(sweep("designer"))
    results.append(sweep("saved"))
    dest = Path(os.environ.get("EVIDENCE", "scratch/pilots/headers"))
    dest.mkdir(exist_ok=True, parents=True)
    (dest / "sizes.json").write_text(json.dumps(results))
    assert not any(r["errors"] for r in results)
    b.close()
