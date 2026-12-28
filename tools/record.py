"""Capture a standard run with Chromium screencast frames and the game's own sound."""

from browser import serve
from playwright.async_api import async_playwright
from pathlib import Path
import os
import json
import time
import base64
import asyncio

folder = Path("scratch/record")
folder.mkdir(exist_ok=True, parents=True)
markers = {}
stamps = []


def mark(action):
    markers[action] = time.time()
    print(action, round(markers[action] - markers["start"], 2), flush=True)


# Mirror the browser's output to a recording stream, leaving the live audio route intact.
tap_audio = """
{
  const connect = AudioNode.prototype.connect
  AudioNode.prototype.connect = function(dest,...ports){
    if(dest === this.context.destination && !window.audioCapture){
      const sink = this.context.createMediaStreamDestination()
      const chunks=[]
      const capture = new MediaRecorder(sink.stream,{mimeType:'audio/webm;codecs=opus'})
      capture.ondataavailable=e=>{ if(e.data.size)chunks.push(e.data) }
      window.audioFile=new Promise(resolve=>{
        capture.onstop=()=>{
          const reader=new FileReader()
          reader.onloadend=()=>resolve(reader.result)
          reader.readAsDataURL(new Blob(chunks,{type:'audio/webm'}))
        }
      })
      connect.call(this,sink)
      window.audioCapture=capture
      window.audioStart=Date.now()/1000
      capture.start(500)
    }
    return connect.call(this,dest,...ports)
  }
}
"""


async def run():
    async with async_playwright() as pw:
        b = await pw.chromium.launch(
            executable_path=os.environ.get("CHROMIUM", "/usr/bin/chromium"),
            args=["--enable-unsafe-swiftshader"],
        )
        p = await b.new_page(viewport={"width": 1280, "height": 720}, device_scale_factor=1)
        await p.add_init_script(tap_audio)
        p.on("pageerror", lambda error: print(error, flush=True))
        await p.goto(serve() + "#skirmish")
        await p.evaluate("document.fonts.ready")
        await p.wait_for_timeout(250)
        client = await p.context.new_cdp_session(p)

        async def got_frame(f):
            stamp = f["metadata"]["timestamp"]
            name = folder / ("f%06d.jpg" % len(stamps))
            stamps.append(stamp)
            name.write_bytes(base64.b64decode(f["data"]))
            await client.send("Page.screencastFrameAck", {"sessionId": f["sessionId"]})

        client.on("Page.screencastFrame", got_frame)
        await client.send(
            "Page.startScreencast",
            {"format": "jpeg", "quality": 93, "everyNthFrame": 1, "maxWidth": 1280, "maxHeight": 720},
        )
        mark("start")
        await p.mouse.click(14, 203)
        await p.wait_for_timeout(1750)
        assert await p.evaluate("Boolean(window.audioCapture)")
        for n in ("2", "3", "4", "1"):
            await p.keyboard.press(n)
            mark("ship" + n)
            await p.wait_for_timeout(1175)
        await p.click("#launch")
        for wave in range(1, 4):
            mark("wave" + str(wave))
            if wave == 1:
                await p.wait_for_timeout(1560)
            await p.keyboard.down("Space")
            keys = [
                [(3.4, "1"), (7.3, "4"), (10, "3"), (19.8, "1")],
                [(2.5, "1"), (4.6, "4"), (8.8, "3"), (18.9, "1"), (20.9, "4")],
                [(1.8, "1"), (3, "4"), (17.6, "3"), (18.3, "1"), (19.3, "4")],
            ][wave - 1]
            for due, key in keys:
                gap = due - (time.time() - markers["wave" + str(wave)])
                if gap > 0:
                    await asyncio.sleep(gap)
                await p.keyboard.press(key)
                mark("drone-" + str(wave) + "-" + key + "-" + str(due))
            await p.wait_for_selector("dialog[open]", timeout=50000)
            await p.keyboard.up("Space")
            mark("end" + str(wave))
            status = await p.inner_text("#dialogTitle")
            print("result", status, flush=True)
            if status != "CHOOSE AN UPGRADE":
                break
            await p.wait_for_timeout(1950)
            await p.click("#upgrade-" + ["burst", "arc"][wave - 1])
        await p.wait_for_timeout(2850)
        await client.send("Page.stopScreencast")
        markers["audio"] = await p.evaluate("window.audioStart")
        raw = await p.evaluate("async()=>{window.audioCapture.stop();return await window.audioFile}")
        (folder / "take.webm").write_bytes(base64.b64decode(raw.split(",")[1]))
        (folder / "take.json").write_text(json.dumps({"frames": stamps, "markers": markers}))
        print(len(stamps), "frames", stamps[-1] - stamps[0], "seconds", flush=True)
        await b.close()


if __name__ == "__main__":
    asyncio.run(run())
