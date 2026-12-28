"""Capture the Sol campaign, using in-game controls and earned progress.

Stores timestamped Chromium screencast frames and a tap of the original
Web Audio output. Pass the take to sol-highlights.py for a real-time edit.
"""

from browser import serve
from record import tap_audio
from playwright.async_api import async_playwright
from pathlib import Path
import os, json, time, base64, asyncio, hashlib, subprocess

folder = Path("scratch/sol-film")
source = Path("dist/index.html")
save = folder / "saves"
save.mkdir(parents=True, exist_ok=True)
subprocess.run(
    ["node", "tools/sol-tour.js"],
    stdout=subprocess.DEVNULL,
    check=True,
    env={**os.environ, "CHECKPOINTS": str(save)},
)
markers = {}
stamps = []
errors = []


def mark(action):
    markers[action] = time.time()
    print(action, round(markers[action] - markers["start"], 2), flush=True)


async def run():
    async with async_playwright() as pw:
        b = await pw.chromium.launch(
            executable_path=os.environ.get("CHROMIUM", "/usr/bin/chromium"),
            args=["--enable-unsafe-swiftshader"],
        )
        p = await b.new_page(viewport=dict(width=1280, height=720), device_scale_factor=1)
        p.set_default_timeout(14500)
        await p.add_init_script(tap_audio)
        p.on("pageerror", lambda e: errors.append(str(e)))
        await p.goto(serve())
        await p.evaluate("document.fonts.ready")
        await p.wait_for_timeout(680)
        client = await p.context.new_cdp_session(p)

        async def frame(f):
            stamp = f["metadata"]["timestamp"]
            name = folder / ("f%06d.jpg" % len(stamps))
            stamps.append(stamp)
            name.write_bytes(base64.b64decode(f["data"]))
            await client.send("Page.screencastFrameAck", {"sessionId": f["sessionId"]})

        client.on("Page.screencastFrame", frame)

        async def command(s):
            opened = await p.locator("#solDialog[open]").count()
            prefix = "#solPanel " if opened else "#sol "
            await p.locator(prefix + '[data-cmd="' + s + '"]:visible').first.click()

        async def checkpoint(s):
            await command("menu")
            async with p.expect_file_chooser() as picker:
                await command("import")
            files = await picker.value
            await files.set_files(save / (s + ".json"))
            await command("confirmRestore")
            await pause(450)

        async def pause(ms):
            await p.wait_for_timeout(ms)

        async def press(*keys):
            for key in keys:
                await p.keyboard.press(key)

        async def view(name):
            for i in range(3):
                if name in (await p.inner_text("#cameraSwitch")).lower():
                    return
                await press("v")

        async def pilot():
            # Only use the same commands and the warnings that appear on screen.
            await p.evaluate("""() => {
              const get=id=>document.getElementById(id)
              const fire=i=>{const el=get('cmd'+i);if(el&&!el.classList.contains('waiting'))el.click()}
              const tick=()=>{
                if(!get('timer')||get('solDialog').open){clearInterval(interval);return}
                fire(4);fire(1);fire(0);fire(7)
                const [hp,max]=get('flightHp').textContent.replaceAll(',','').split('/').map(Number)
                if(hp<max*.8)fire(2)
                if(get('signal').textContent.includes('Beam lock'))fire(3)
                if(get('cmd6')?.classList.contains('urgent'))fire(6)
              }
              const interval=setInterval(tick,315)
              tick()
            }""")

        async def result():
            await p.wait_for_selector("#solDialog[open]", timeout=78000)
            title = await p.inner_text("#modalHeading")
            print(title, flush=True)
            return title.lower()

        async def film():
            await p.mouse.click(15, 204)
            await pause(550)
            mark("chart")
            await pause(1900)
            await press("o")
            await p.wait_for_selector("#solToast", state="hidden")
            mark("orrery")
            await pause(580)
            await p.mouse.move(421, 217)
            await p.mouse.down()
            await p.mouse.move(607, 261, steps=30)
            await p.mouse.up()
            await pause(1200)
            mark("orbits-end")
            await press("o")
            await pause(450)
            await press("v")
            await p.wait_for_selector("#viewPort canvas:visible")
            await pause(720)
            mark("ship")
            await pause(810)
            await command("inspect:1")
            await p.wait_for_selector("#viewPort canvas:visible")
            await pause(590)
            mark("phalanx")
            await pause(1080)
            await command("model:split")
            mark("assembly")
            await pause(1680)
            await command("model:focus")
            await pause(1220)
            mark("ring")
            await press("Escape")
            await pause(220)
            await command("fight")
            await p.wait_for_selector("#depthView:visible")
            await pause(490)
            mark("earth")
            await press("5", "1", "2")
            await pause(1850)
            await view("follow")
            mark("follow")
            await pause(1880)
            await p.wait_for_function(
                "document.getElementById('cmd6').classList.contains('urgent')", timeout=12500
            )
            await press("f")
            mark("flak")
            await pause(1960)
            await press("e")
            await pilot()
            await pause(1030)
            await command("rate")
            assert "secured" in await result()
            mark("secured")
            await pause(1480)
            await command("salvage")
            await pause(635)
            await command("approach")
            mark("dock")
            await pause(3700)
            await view("orbit")
            assert "recovered" in await result()
            mark("recovered")
            await command("bridge")
            await command("atlas")
            await command("select:bennu")
            await pause(500)
            mark("bennu")
            await pause(780)
            await command("fly")
            mark("fly")
            await p.wait_for_selector("#flightInfo", state="hidden")
            await pause(450)
            mark("arrival")
            await command("extract")
            await pause(495)
            mark("mine")
            await command("approach")
            await pause(2830)
            await view("follow")
            await pause(1950)
            mark("drill")
            await command("interrupt")
            await command("leave")
            await command("bridge")
            await checkpoint("jupiter")
            await command("lab")
            await pause(380)
            mark("research")
            await pause(1420)
            await command("close")
            await checkpoint("saturn")
            await command("fight")
            await view("follow")
            await press("h")
            await pause(1980)
            mark("saturn")
            await press("5", "1", "2", "r")
            await pause(1560)
            await press("e")
            await pause(1870)
            mark("pass")
            await press("f")
            await pause(1640)
            await press("h")
            await view("orbit")
            mark("orbit")
            await pause(1470)
            await command("interrupt")
            await command("leave")
            await command("bridge")
            await checkpoint("neptune")
            await command("fight")
            await view("orbit")
            await pause(500)
            mark("neptune")
            await pilot()
            await pause(2450)
            await view("follow")
            await press("h")
            await pause(1960)
            mark("neptune-close")
            await pause(4600)
            await press("h")
            await view("orbit")
            mark("neptune-orders")
            await command("rate")
            assert "liberated" in await result()
            mark("victory")
            await pause(2520)
            mark("out")

        await client.send(
            "Page.startScreencast",
            {"format": "jpeg", "quality": 94, "everyNthFrame": 1, "maxWidth": 1280, "maxHeight": 720},
        )
        mark("start")
        try:
            await film()
        finally:
            await client.send("Page.stopScreencast")
            markers["audio"] = await p.evaluate("window.audioStart")
            raw = await p.evaluate("async()=>{window.audioCapture.stop();return await window.audioFile}")
            (folder / "take.webm").write_bytes(base64.b64decode(raw.split(",")[1]))
            data = {
                "build": hashlib.sha256(source.read_bytes()).hexdigest(),
                "frames": stamps,
                "markers": markers,
                "errors": errors,
            }
            (folder / "take.json").write_text(json.dumps(data))
            print(len(stamps), "frames", round(stamps[-1] - stamps[0], 1), "seconds", errors, flush=True)
            await b.close()
        assert not errors, errors


if __name__ == "__main__":
    asyncio.run(run())
