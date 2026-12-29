"""Play from a standalone file URL with the network disabled.

Use with the standard Playwright Firefox and WebKit runtimes for Python.
Pass the offline HTML path as GAME_FILE to check a separate copy.
"""

from pathlib import Path
from playwright.sync_api import sync_playwright
import json, os, hashlib, sys

asset = Path(os.environ.get("GAME_FILE", "dist/index.html")).resolve()
ev = Path(os.environ.get("EVIDENCE", "game-dev/slices/breach/evidence"))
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

    def s(key):
        p.locator('[data-snap="' + key + '"]:visible').first.click()

    def c(key):
        prefix = "#solPanel " if p.locator("#solDialog[open]").count() else "#sol "
        p.locator(prefix + '[data-cmd="' + key + '"]:visible').first.click()

    def snap(key):
        p.wait_for_timeout(860)
        p.screenshot(path=ev / (engine + "-" + key + ".png"))

    def profile():
        p.locator('#saveWarning[aria-busy="true"]').wait_for(state="detached")
        return p.evaluate(
            """() => {try{return JSON.parse(localStorage.getItem('ov-sol-workshop-v1'))}catch{return null}}"""
        )

    try:
        p.goto(asset.as_uri() + "#workshop/build")
        p.wait_for_selector("#snapScene[data-renderer]")
        p.evaluate("document.fonts.ready")
        assert p.url.startswith("file:") and p.is_disabled("#snapTest")
        report["view"] = p.get_attribute("#snapScene", "data-renderer")
        action("New command core")
        p.fill("#snapName", "Anvil")
        p.locator("#snapName").blur()
        s("step:1")
        s("step:0")
        s("cat:gun")
        s("tool:bastion")
        s("step:0")
        s("fit")
        assert p.is_enabled("#snapTest") and p.is_enabled("#snapApply")
        s("save")
        before = profile()
        snap("draft")
        action("Snap the truss and forward flak battery, complete and save")
        s("test")
        p.wait_for_selector("#timer:visible")
        p.keyboard.press("2")
        snap("trial")
        c("interrupt")
        c("backYard")
        p.wait_for_selector("#snapName:visible")
        assert p.input_value("#snapName") == "Anvil" and profile() == before
        action("Trial without changes")
        s("apply")
        s("confirm")
        p.wait_for_selector("#snapConstruction", state="hidden")
        after = profile()
        report["storage"] = after is not None
        if after:
            assert after["day"] == before["day"] + 8
            fit = after["yard"]["ships"][str(after["hull"])]
            assert fit["gun"] == "bastion" and fit["grid"] and before["yard"]["plans"][0] == fit
        s("exit")
        assert "anvil" in p.inner_text("#flagName").lower()
        c("menu")
        c("codes")
        code = p.input_value("#solCode")
        assert code.startswith("OV1.")
        action("Commission as flagship and export save code")
        if after:
            p.reload()
            p.wait_for_selector("#snapName")
            assert profile() == after
            s("exit")
            c("yard")
            p.wait_for_selector("#snapName")
            assert p.input_value("#snapName") == "Anvil"
            action("Reload and reopen the exact hull")
            s("exit")
        else:
            p.keyboard.press("Escape")
            if p.locator("#solDialog[open]").count():
                p.keyboard.press("Escape")
        c("menu")
        c("switchProfile")
        p.wait_for_selector("#flagName:visible")
        assert "anvil" not in p.inner_text("#flagName").lower()
        action("Return to Earth")
        c("fleet")
        c("foundry")
        p.wait_for_selector("#snapScene[data-renderer]")
        s("plans")
        s("sample:4")
        assert p.input_value("#snapName") == "Longbow"
        assert p.is_enabled("#snapTest") and p.is_disabled("#snapApply")
        report["widths"] = []
        for w, h in [(390, 844), (844, 390), (1280, 720)]:
            p.set_viewport_size(dict(width=w, height=h))
            p.wait_for_timeout(455)
            assert p.is_visible("#snapName") and p.evaluate("document.documentElement.scrollWidth") <= w
            report["widths"].append([w, h])
        snap("longbow")
        action("View a 48-module ship at three additional sizes")
        (ev / (engine + "-offline.json")).write_text(
            json.dumps(report, indent=2, ensure_ascii=False) + "\n"
        )
        print(engine, "PASS", report["view"], "storage", report["storage"], flush=True)
    except Exception:
        print(engine, p.url.split("/")[-1][:75], errors[:2], outbound[:2], flush=True)
        p.screenshot(path=ev / (engine + "-failure.png"))
        raise
    finally:
        b.close()


if __name__ == "__main__":
    with sync_playwright() as pw:
        for browser in sys.argv[1:] or ["firefox", "webkit"]:
            session(pw, browser)
