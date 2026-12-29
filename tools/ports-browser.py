"""Launch ports, mobile fitting, stored plans and GLB metadata in the real game."""

import json
import os
import struct
import sys
from pathlib import Path

from browser import game_browser, serve, sync_playwright

folder = Path(os.getenv("EVIDENCE", "scratch/ports/flights"))
folder.mkdir(exist_ok=True, parents=True)
url = os.getenv("GAME_URL") or serve(os.getenv("GAME_DIR", "dist"))


def check(pw, case):
    lite = "lite" in case
    mobile = "phone" in case
    browser = game_browser(pw, lite)
    runtime = browser.browser_type.name
    p = browser.new_page(
        viewport=dict(width=390, height=844)
        if mobile
        else dict(width=1440, height=900),
        is_mobile=mobile and runtime != "firefox",
        has_touch=mobile,
        accept_downloads=True,
    )
    p.set_default_timeout(32000)
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e) + str(e.stack)[:370]))

    def hit(css):
        button = p.locator(css).first
        if mobile:
            button.tap()
        else:
            button.click()
        assert not errors, errors

    def snap(op):
        hit('[data-snap="' + op + '"]')

    def shot(suffix):
        p.wait_for_timeout(240)
        p.screenshot(path=folder / (case + "-" + suffix + ".png"))
        assert not errors, errors

    def count():
        return int(p.text_content("#snapCount").split("/")[0])

    def bounding():
        return p.locator("#snapDialog>section").evaluate(
            "(e)=>[e.clientWidth,e.scrollWidth,e.clientHeight,e.scrollHeight]"
        )

    try:
        if "portable" in case:
            for i, name in enumerate(("Vigil", "Shearwater", "Wayfarer")):
                # Navigate into the campaign library with no research grants.
                p.goto(url + "#plans")
                if i:
                    p.reload()
                p.wait_for_selector("#snapDialog:visible")
                file = Path("examples/flightdeck") / (name + ".ovhull")
                p.set_input_files("#snapInput", file)
                p.wait_for_selector("#snapDialog", state="hidden")
                assert p.input_value("#snapName") == name
                assert (
                    count()
                    == 1 + len(json.loads(file.read_text())["grid"].split(".")[0]) // 4
                )
                snap("save")
                assert p.locator("#snapSave").is_disabled()
                snap("deck")
                assert p.input_value("#fdRole") == (
                    "mixed" if name == "Wayfarer" else "strike"
                )
                snap("back")
            p.reload()
            p.wait_for_selector("#snapDialog:visible")
            assert p.locator("#snapDialog .ydRecord").count() == 3
            assert "Open plan" in p.text_content("#snapDialog")
            shot("plans")
            # The public game keeps its own storage and offers a transfer.
            p.goto(url + "#cloud")
            p.reload()
            p.wait_for_selector(".syncPane")
            assert "3 plans" in p.inner_text(".syncPane")
            shot("cloud")
            print(
                "PASS",
                case,
                "three imported campaign hulls and local cloud menu",
                flush=True,
            )
            return
        if "builder" in case:
            p.goto(url + "#workshop/build")
            p.wait_for_selector("#snapScene[data-renderer]")
            assert count() == 1
            snap("deck")
            snap("pressure:drum")
            snap("step:1")
            assert count() == 2
            if mobile:
                snap("deck")
            else:
                p.keyboard.press("l")
            p.select_option("#fdRole", "strike")
            hit('[data-face="4"]')
            assert p.is_disabled('[data-face="0"]')
            shot("new-port")
            snap("confirm")
            assert count() == 2
            snap("fit")
            assert count() == 5
            snap("clean")
            shot("new-hull")
            snap("test")
            p.wait_for_selector("#cmd1")
            assert "fighters" in p.get_attribute("#cmd1", "aria-label").lower()
            if mobile:
                hit("#cmd1")
            else:
                p.keyboard.press("2")
            p.get_by_text("5 fighters launching", exact=True).first.wait_for(
                state="attached"
            )
            shot("fighter-launch")
            print("PASS", case, "one pressure drum, five fighters", flush=True)
            return
        p.goto(url + "#workshop/vigil")
        p.wait_for_selector("#snapScene[data-renderer]")
        backend = p.get_attribute("#snapScene", "data-renderer")
        assert backend in ("canvas", "webgl")
        if runtime == "chromium":
            assert backend == ("canvas" if lite else "webgl")
        print(runtime, browser.version, backend, flush=True)
        assert p.input_value("#snapName") == "Vigil"
        snap("clean")
        shot("hull")
        initial = count()
        snap("deck")
        print(case, bounding(), p.inner_text("#fdCost"), flush=True)
        shot("deck")
        assert p.is_disabled("[data-snap=confirm]")
        assert p.input_value("#fdRole") == "strike"
        assert p.is_disabled('[data-face="0"]')
        hit("#fdPlay")
        p.wait_for_function('document.querySelector("#fdStage").dataset.departed>=1')
        hit("#fdPlay")
        shot("launch")
        if (
            "Pause" not in p.inner_text("#fdPlay")
            and "clear" in p.inner_text("#fdStatus").lower()
            and "all" not in p.inner_text("#fdStatus").lower()
        ):
            hit("#fdPlay")
        p.wait_for_function(
            'document.querySelector("#fdStatus").textContent==="All craft clear"'
        )
        hit('[data-face="2"]')
        p.select_option("#fdRole", "hospital")
        hit("#fdMirror")
        assert "two ports" in p.inner_text("#fdCost").lower()
        shot("refit")
        snap("confirm")
        assert count() == initial
        snap("deck")
        assert p.input_value("#fdRole") == "hospital"
        assert p.locator('[data-face="2"]').get_attribute("aria-pressed") == "true"
        hit("#fdRemove")
        assert count() == initial
        snap("undo")
        p.fill("#snapName", "Winter Vigil")
        p.locator("#snapName").blur()
        snap("save")
        snap("plans")
        shot("plans")
        assert "Winter Vigil" in p.inner_text("#snapDialog")
        snap("back")
        if not mobile:
            with p.expect_download(timeout=38000) as download:
                snap("export")
            data = download.value.path().read_bytes()
            magic, v, size, j, kind = struct.unpack_from("<4sIII4s", data)
            assert magic == b"glTF" and size == len(data) and kind == b"JSON"
            model = json.loads(data[20 : 20 + j])
            hatches = [
                node["extras"]["launchPort"]
                for node in model["nodes"]
                if "launchPort" in node.get("extras", {})
            ]
            assert (
                len(hatches) == 4
                and sum(
                    q["equipment"] == "hospital" and q["bearing"] == 2 for q in hatches
                )
                == 2
            ), hatches
        p.reload()
        p.wait_for_selector("#snapScene[data-renderer]")
        snap("plans")
        snap("load:0")
        assert p.input_value("#snapName") == "Winter Vigil"
        assert count() == initial
        snap("plans")
        snap("carrier:2")
        assert p.input_value("#snapName") == "Wayfarer"
        snap("deck")
        shot("drum")
        snap("back")
        snap("test")
        p.wait_for_selector("#cmd1")
        hit("#cmd1")
        p.get_by_text("3 strike drones launching", exact=True).first.wait_for(
            state="attached"
        )
        shot("combat")
        print("PASS", case, flush=True)
    except Exception:
        print(case, errors, p.locator("body").inner_text()[-680:], flush=True)
        p.screenshot(path=folder / (case + "-failure.png"))
        raise
    finally:
        browser.close()


with sync_playwright() as pw:
    for case in sys.argv[1:] or ["desktop", "phone-lite", "phone"]:
        check(pw, case)
