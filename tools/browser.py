"""Use installed Chromium and a temporary HTTP origin for reproducible local tests."""

from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import os
import threading
from playwright.sync_api import sync_playwright as sync_playwright


def chrome(pw, args=None):
    return pw.chromium.launch(
        executable_path=os.environ.get("CHROMIUM", "/usr/bin/chromium"),
        args=["--enable-unsafe-swiftshader", *(args or [])],
    )


def read_save(page, key="ov-sol-v1"):
    """Check the persistent record only after any pending browser write finishes."""
    page.locator('#saveWarning[aria-busy="true"]').wait_for(state="detached")
    return page.evaluate(
        "key => JSON.parse((key.includes('drill') ? sessionStorage : localStorage).getItem(key))", key
    )


def serve(folder="dist"):
    class Quiet(SimpleHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def copyfile(self, source, outputfile):
            # A browser may drop a partial video response when the test navigates away.
            try:
                return super().copyfile(source, outputfile)
            except (BrokenPipeError, ConnectionResetError):
                pass

    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Quiet, directory=folder))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return "http://127.0.0.1:" + str(server.server_port) + "/"


def game_browser(pw, lite=False):
    """Allow the same user journeys to run on any installed Playwright engine."""
    name = os.getenv("GAME_BROWSER", "chromium")
    if name == "chromium":
        return chrome(pw, ["--disable-webgl"] if lite else [])
    runtime = {"webkit": pw.webkit, "firefox": pw.firefox}[name]
    return runtime.launch(executable_path=runtime.executable_path)
