"""Launch the extracted offline campaign from the packaged start screen."""

from browser import game_browser, serve, sync_playwright
from pathlib import Path
from zipfile import ZipFile
from hashlib import sha256
from urllib.parse import urlparse, unquote
from tempfile import TemporaryDirectory
import os

output = Path(os.environ.get("EVIDENCE", "scratch/pilots/package"))
output.mkdir(parents=True, exist_ok=True)
with (
    TemporaryDirectory(dir=output) as temp,
    ZipFile("Orbital-Vanguard-Pilot-Rescue.zip") as archive,
    sync_playwright() as pw,
):
    root = Path(temp).resolve()
    for path in archive.namelist():
        assert (root / path).resolve().is_relative_to(root)
    archive.extractall(root)
    for line in (root / "SHA256SUMS.txt").read_text().splitlines():
        digest, name = line.split("  ", 1)
        assert sha256((root / name).read_bytes()).hexdigest() == digest
    assert (root / "Orbital-Vanguard.html").read_bytes() == Path(
        "dist/index.html"
    ).read_bytes()
    browser = game_browser(pw)
    # Managed Chromium can disable file: URLs. Serve only the extracted files
    # on loopback there. Firefox and WebKit follow the actual disk links.
    local = browser.browser_type.name == "chromium"
    base = serve(root) if local else root.as_uri() + "/"
    start = base + "Start%20here.html"
    try:
        for touch in (True, False):
            label = "phone" if touch else "desktop"
            context = browser.new_context(
                viewport={"width": 390, "height": 844}
                if touch
                else {"width": 1366, "height": 768},
                has_touch=touch,
                is_mobile=touch and browser.browser_type.name != "firefox",
                reduced_motion="reduce",
                # WebKit's offline flag also blocks local file: navigations.
                offline=browser.browser_type.name == "firefox",
            )
            context.route(
                "http*://**",
                lambda route: route.continue_()
                if local and route.request.url.startswith(base)
                else route.abort(),
            )
            p = context.new_page()
            p.set_default_timeout(39000)
            errors = []
            p.on("pageerror", lambda e: errors.append(str(e)))
            p.on(
                "request",
                lambda r: errors.append(r.url[:120])
                if r.url.startswith("http") and not r.url.startswith(base)
                else None,
            )

            def hit(sel):
                item = p.locator(sel + ":visible").first
                if touch:
                    item.tap()
                else:
                    item.click()

            p.goto(start)
            assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")
            for link in p.locator("a[href],img").evaluate_all(
                "els=>els.map(e=>e.href||e.src)"
            ):
                assert link.startswith(base), link
                path = (root / unquote(urlparse(link[len(base) :]).path)).resolve()
                assert path.is_relative_to(root) and path.is_file(), link
            p.locator("img").evaluate_all(
                "els=>Promise.all(els.map(e=>{e.loading='eager';return e.decode()}))"
            )
            p.screenshot(path=output / (label + "-start.png"))
            hit("#flight")
            p.wait_for_selector('[data-cmd="pilotFlight"]')
            assert p.url.endswith("#rescue-flight")
            hit('#solPanel footer [data-cmd="pilots"]')
            p.wait_for_selector('[data-pr="send"]')
            hit('[data-pr="send"]')
            hit('[data-pr="build"]')
            hit("#wbKit")
            hit("#wbOne")
            hit("#awConfirm")
            hit("#wbDone")
            hit('[data-pr="assign"]')
            assert p.evaluate(
                "JSON.parse(sessionStorage.getItem('ov-sol-pilot-drill-v1')).pilots[2]"
            ) == [18, 20, 1, 1, 1, -1]
            p.screenshot(path=output / (label + "-duty.png"))
            hit('[data-cmd="exitDrill"]')
            p.wait_for_selector("#strategy")
            assert not errors, errors[:2]
            print(
                "Extracted package verified",
                "loopback" if local else "file",
                label,
                browser.browser_type.name,
                browser.version,
                flush=True,
            )
            context.close()
    finally:
        browser.close()
