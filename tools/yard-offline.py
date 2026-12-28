"""Play from a standalone file URL with the network disabled.

Use with the standard Playwright Firefox and WebKit runtimes for Python.
Pass the offline HTML path as GAME_FILE to check a separate copy.
"""

from pathlib import Path
from playwright.sync_api import sync_playwright
import json, os, hashlib, sys

asset = Path(os.environ.get("GAME_FILE", "dist/index.html")).resolve()
ev = Path(os.environ.get("EVIDENCE", "game-dev/slices/shipyard/evidence"))
ev.mkdir(parents=True, exist_ok=True)


def session(pw, engine):
    runtime = getattr(pw, engine)
    b = runtime.launch(executable_path=runtime.executable_path)
    # WebKit's simulated offline switch also blocks file: URLs, including a
    # one-line HTML file. Keep the local navigation and reject network URLs.
    p = b.new_context(offline=engine != "webkit", viewport=dict(width=1440, height=900)).new_page()
    if engine == "webkit":
        p.route("http**", lambda route: route.abort())
    p.set_default_timeout(24000)
    errors = []
    outbound = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.on(
        "request",
        lambda req: outbound.append(req.url[:72]) if req.url.startswith(("http:", "https:")) else None,
    )
    report = dict(
        engine=engine,
        version=b.version,
        build=hashlib.sha256(asset.read_bytes()).hexdigest(),
        source="file URL",
        network="offline" if engine != "webkit" else "HTTP and HTTPS blocked at request time",
        actions=[],
        errors=errors,
        outbound=outbound,
    )

    def action(label):
        print(engine, b.version, label, flush=True)
        assert not errors and not outbound, (errors, outbound)
        report["actions"].append(label)

    def y(key):
        p.locator('[data-yd="' + key + '"]:visible').first.click()

    def c(key):
        prefix = "#solPanel " if p.locator("#solDialog[open]").count() else "#sol "
        p.locator(prefix + '[data-cmd="' + key + '"]:visible').first.click()

    def snap(key):
        p.wait_for_timeout(860)
        p.screenshot(path=ev / (engine + "-" + key + ".png"))

    def profile():
        return p.evaluate(
            """() => {try{return JSON.parse(localStorage.getItem('ov-sol-workshop-v1'))}catch{return null}}"""
        )

    try:
        p.goto(asset.as_uri() + "#workshop/new")
        p.wait_for_selector("#yardName")
        p.evaluate("document.fonts.ready")
        assert p.url.startswith("file:") and p.is_disabled("#yardTrial")
        action("Open the bare frame")
        p.locator("#yardName").fill("Auriga")
        p.locator("#yardName").blur()
        y("stock")
        for slot, equip in [("gun", "bastion"), ("engine", "vector"), ("bay", "drill")]:
            y("slot:" + slot)
            y("equip:" + equip)
        report["view"] = p.inner_text("#dockNote")
        snap("ship")
        assert p.is_enabled("#yardTrial") and p.is_enabled("#yardApply")
        action("Fit Flak battery, Vector drive and Prospector bay")
        prev = profile()
        y("test")
        p.wait_for_selector("#timer:visible")
        p.keyboard.press("2")
        snap("trial")
        c("interrupt")
        c("backYard")
        p.wait_for_selector("#yardName:visible")
        assert p.input_value("#yardName") == "Auriga", p.input_value("#yardName")
        # Launching the first sortie writes a checkpoint. A brand-new workshop
        # has no stored file until then. Check its entire state against the seed.
        current = profile()
        if current is not None and prev is None:
            prev = json.loads(Path("examples/07-Shipyard.json").read_text())
            del prev["yard"]
        assert current == prev, "Trial changed the workshop"
        report["verified_initial_checkpoint"] = current is not None
        action("Test flight and return to the draft")
        y("apply")
        assert "34" in p.inner_text("#yardConfirm")
        y("confirm")
        p.wait_for_selector("#buildStrip", state="hidden")
        assert p.input_value("#yardName") == "Auriga"
        actual = profile()
        report["storage"] = actual is not None
        if actual:
            fit = actual["yard"]["ships"][str(actual["hull"])]
            assert fit["engine"] == "vector" and fit["bay"] == "drill" and fit["gun"] == "bastion"
        action("Build Auriga")
        y("exit")
        assert "auriga" in p.inner_text("#flagName").lower()
        snap("dock")
        c("menu")
        c("codes")
        code = p.input_value("#solCode")
        assert code.startswith("OV1.")
        action("Export save code")
        if actual:
            p.reload()
            p.wait_for_selector("#yardName")
            assert profile() == actual
            action("Reload persisted workshop")
            y("exit")
        else:
            p.keyboard.press("Escape")
            if p.locator("#solDialog[open]").count():
                p.keyboard.press("Escape")
        c("menu")
        c("switchProfile")
        p.wait_for_selector("#flagName:visible")
        assert "auriga" not in p.inner_text("#flagName").lower()
        action("Return to Earth campaign")
        report["widths"] = []
        c("yard")
        for w, h in [(390, 844), (844, 390), (1280, 720)]:
            p.set_viewport_size(dict(width=w, height=h))
            p.wait_for_timeout(480)
            assert p.is_visible("#yardName") and p.evaluate("document.documentElement.scrollWidth") <= w
            report["widths"].append([w, h])
        action("Open yard at three additional sizes")
        (ev / (engine + "-offline.json")).write_text(
            json.dumps(report, indent=2, ensure_ascii=False) + "\n"
        )
        print(engine, "PASS", report["view"], "storage", report["storage"], flush=True)
    except Exception:
        print(engine, p.url.split("/")[-1][:75], errors[:2], outbound[:2], flush=True)
        p.screenshot(path=Path("scratch/yard") / (engine + "-failure.png"))
        raise
    finally:
        b.close()


if __name__ == "__main__":
    with sync_playwright() as pw:
        for browser in sys.argv[1:] or ["firefox", "webkit"]:
            session(pw, browser)
