"""Capture the actual rendered board and inspect its layout on small and large screens."""

import json
from browser import sync_playwright, chrome, serve
from archive_tools import root, digest
from breach_library import release, slice_dir, ev

index = slice_dir / "review.html"
poster = root / (release + "-Ships.png")
status = {"sha256": digest(index), "checks": [], "errors": []}
with sync_playwright() as pw:
    b = chrome(pw)
    url = serve(str(slice_dir))
    p = b.new_page(viewport=dict(width=1620, height=1190))
    p.set_default_timeout(35000)
    p.on("pageerror", lambda e: status["errors"].append(str(e)))
    p.on("response", lambda r: status["errors"].append(r.url[:160]) if r.status >= 400 else None)
    p.on(
        "request",
        lambda r: status["errors"].append(r.url[:160])
        if not r.url.startswith(url) and r.url.startswith("http")
        else None,
    )
    p.goto(url + "review.html")
    p.evaluate("document.fonts.ready")
    p.evaluate("Promise.all([...document.images].map(i=>i.decode()))")
    status["images"] = p.locator("img").count()
    assert status["images"] == 18
    p.locator("#poster").screenshot(path=poster)
    for w, h in [
        (320, 568),
        (390, 844),
        (768, 1024),
        (844, 390),
        (1024, 720),
        (1280, 800),
        (1440, 900),
        (1920, 1080),
    ]:
        p.set_viewport_size(dict(width=w, height=h))
        p.wait_for_timeout(130)
        problem = p.evaluate("""()=>[document.documentElement.scrollWidth-innerWidth,
            [...document.querySelectorAll('section,header,footer,figcaption,article,.check,.data,.facts,p')].filter(e=>e.offsetWidth && e.scrollWidth>e.clientWidth+2).map(e=>[e.tagName,e.className,e.scrollWidth,e.clientWidth])]""")
        assert problem == [0, []], (w, h, problem)
        status["checks"].append([w, h])
        if w in [390, 1440]:
            p.locator("#tests").evaluate("e=>e.scrollIntoView()")
            p.screenshot(path=ev / f"board-{w}.png")
    status.update(poster=digest(poster), engine=b.version)
    b.close()
assert not status["errors"], status
(ev / "board.json").write_text(json.dumps(status, indent=2) + "\n")
print("Board rendered at", len(status["checks"]), "sizes with", status["images"], "images.")
