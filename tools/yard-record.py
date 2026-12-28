"""Film real recovery, fitting, assembly and combat using the shipped game."""

from browser import serve
from record import tap_audio
from playwright.async_api import async_playwright
from pathlib import Path
import os, json, time, base64, asyncio, hashlib, subprocess, math

folder = Path("scratch/yard-film")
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
        p = await b.new_page(viewport=dict(width=1440, height=900), device_scale_factor=1)
        p.set_default_timeout(30000)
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
                fire(4);fire(1);fire(0);fire(7);fire(5)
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

        async def yard(action):
            await p.locator('[data-yd="' + action + '"]:visible').first.click()

        async def ready():
            await p.wait_for_selector('#dockCanvas[data-ready="true"]', timeout=22000)
            await pause(140)

        async def slot(key, choice):
            await yard("slot:" + key)
            await pause(165)
            mark("start-" + key)
            await yard("equip:" + choice)
            await ready()
            mark("finish-" + key)
            await pause(960)

        async def film():
            await p.mouse.click(15, 204)
            await checkpoint("earth-wreck")
            await command("salvage")
            await command("approach")
            await view("follow")
            await pause(380)
            mark("dock")
            await pause(3120)
            await view("orbit")
            assert "recovered" in await result()
            mark("loot")
            await pause(1980)
            await command("yard:fit-vector")
            await ready()
            mark("drive")
            await pause(1890)
            await yard("exit")
            await yard("confirm")
            # Return later on the same earned route, still carrying the
            # Vector drive from Earth. Build a new ship with it.
            await checkpoint("saturn")
            await command("yard")
            await ready()
            await yard("plans")
            await p.wait_for_function(
                "Array.from(document.querySelectorAll('.shopLibrary img')).filter(im=>im.naturalWidth>0).length===8"
            )
            await pause(160)
            mark("gallery")
            await pause(2260)
            await yard("back")
            await yard("new")
            name = p.locator("#yardName")
            await name.fill("Asteria")
            await name.blur()
            await yard("paint:4")
            await ready()
            mark("blank")
            await pause(1270)
            await slot("gun", "spinal")
            await slot("engine", "vector")
            await slot("bay", "hive")
            await slot("power", "double")
            await slot("extra", "ring")
            mark("rig")
            await yard("split")
            await ready()
            mark("parts")
            await pause(1340)
            await yard("apply")
            mark("manifest")
            await pause(1340)
            mark("begin")
            await yard("confirm")
            await p.wait_for_selector("#buildStrip", state="hidden")
            await ready()
            mark("built")
            await pause(890)
            box = await p.locator("#dockCanvas").bounding_box()
            x = box["x"] + box["width"] * 0.48
            y = box["y"] + box["height"] * 0.48
            await p.mouse.move(x, y)
            await p.mouse.down()
            mark("pan")
            for k in range(1, 31):
                # Orbit the real ship with the same drag gesture as the player.
                u = 0.5 - 0.5 * math.cos(math.pi * k / 30)
                await p.mouse.move(x + box["width"] * 0.234 * u, y + box["height"] * 0.085 * u)
                await pause(22)
            await p.mouse.up()
            mark("broadside")
            await pause(850)
            await yard("exit")
            assert (
                await p.evaluate("JSON.parse(localStorage.getItem('ov-sol-v1')).yard.ships[4].name")
            ) == "Asteria"
            await command("fight")
            await view("follow")
            await pause(420)
            mark("saturn")
            await pause(770)
            await press("5", "1", "2", "r")
            await pause(1840)
            await press("h")
            await pause(940)
            mark("pass")
            await p.keyboard.down("e")
            await pause(870)
            await p.keyboard.up("e")
            await pause(510)
            await press("f")
            await pause(1750)
            await press("h")
            await view("orbit")
            await pause(370)
            mark("orbit")
            await pilot()
            await pause(3450)
            await view("follow")
            mark("gunfight")
            await pause(3050)
            await view("orbit")
            await command("rate")
            assert "secured" in await result()
            mark("victory")
            await pause(2570)
            mark("out")

        await client.send(
            "Page.startScreencast",
            {"format": "jpeg", "quality": 94, "everyNthFrame": 1, "maxWidth": 1440, "maxHeight": 900},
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
