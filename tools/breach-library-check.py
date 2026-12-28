"""Interactive damage preview, controls, first launch, and responsive library bounds."""

from pathlib import Path
import json
import sys
import os
from browser import chrome, serve, sync_playwright
from archive_tools import digest

base = Path(os.getenv("GAME_DIR", "dist")).resolve()
ev = Path(os.getenv("EVIDENCE", "game-dev/slices/recovery/evidence"))
ev.mkdir(parents=True, exist_ok=True)
offline = len(sys.argv) > 1
index = Path(sys.argv[1]) if offline else base / "library/index.html"
url = index.resolve().as_uri() if offline else serve(str(base)) + "library/"
name = "kit" if offline else "library"
report = {
    "sha256": digest(index),
    "checks": [],
    "errors": [],
    "assets": {k: digest(index.parent / "assets" / k) for k in ["dock.js", "library.css"]},
    "walkthrough": (index.parent / "Gameplay.mp4").is_file() and "Gameplay.mp4" in index.read_text(),
}


def run(b, phone):
    tag = name + ("-phone" if phone else "")
    page = b.new_context(
        # WebKit's offline setting also blocks local file URLs.
        offline=False,
        viewport={"width": 390, "height": 844} if phone else {"width": 1440, "height": 900},
        is_mobile=phone,
        has_touch=phone,
    ).new_page()
    if offline:
        page.route("http://**/*", lambda r: r.abort())
        page.route("https://**/*", lambda r: r.abort())
    page.set_default_timeout(32000)
    page.on("pageerror", lambda e: report["errors"].append(str(e.stack)[:500]))
    page.on("console", lambda e: report["errors"].append(e.text[:230]) if e.type == "error" else None)
    page.on(
        "response",
        lambda res: report["errors"].append(f"{res.url} {res.status}") if res.status >= 400 else None,
    )
    page.on(
        "request",
        lambda req: report["errors"].append(req.url[:100])
        if req.url.startswith("http") and (offline or not req.url.startswith(url.split("library/")[0]))
        else None,
    )

    def shot(tag2):
        page.wait_for_timeout(500)
        page.screenshot(path=ev / (tag + "-" + tag2 + ".png"))
        assert not report["errors"], report["errors"]
        print(tag, tag2, flush=True)

    try:
        page.goto(url, wait_until="domcontentloaded")
        page.wait_for_selector("#dock.ready canvas")
        page.evaluate("document.fonts.ready")
        assert page.locator("#shipName").text_content() == "Calypso"
        assert page.get_attribute(".hero .actions a.primary", "href").endswith("#recovery")
        assert page.locator("h1").text_content() == "Recovery"
        shot("open")

        def click(key):
            t = page.locator(key).first
            t.tap() if phone else t.click()

        page.goto(url + "#calypso")
        page.wait_for_function("()=>document.getElementById('shipName').textContent==='Calypso'")
        assert page.is_enabled("#testHit")
        for model in ("calypso", "breakwater", "javelin", "orrery"):
            click('[data-preview="' + model + '"]')
            assert page.inner_text("#shipName").lower() == model
            assert page.get_attribute("#editShip", "href").endswith("#workshop/" + model)
            assert not page.evaluate("()=>localStorage.length")
            if model == "calypso":
                opt = page.locator("#mount option").filter(has_text="1 / 0 / 0").all()
                choice = next(
                    e for e in opt if "Sphere" in e.text_content() and "-1 /" not in e.text_content()
                )
                page.select_option("#mount", choice.get_attribute("value"))
                assert "9 more" in page.inner_text("#dockStatus")
                page.locator("#dock").scroll_into_view_if_needed()
                shot("joint")
                assert not page.locator("#equipment .off").count()
                click("#testHit")
                shot("impact")
                assert "9 more detached" in page.inner_text("#dockStatus")
                assert "8 / 18" in page.inner_text("#partCount")
                assert page.locator("#equipment .off").count() >= 1
                if not phone:
                    page.wait_for_timeout(1950)
                    shot("after")
                click("#restoreHull")
                assert "18 / 18" in page.inner_text("#partCount")
                assert not page.locator("#equipment .off").count()
                click("#reinforce")
                assert "20 / 20" in page.inner_text("#partCount")
                assert page.get_attribute("#editShip", "href").endswith("#workshop/calypso-ii")
                assert page.get_attribute("#reinforce", "aria-pressed") == "true"
                assert "4 alloy" in page.inner_text("#dockStatus")
                click("#testHit")
                shot("braced")
                assert "19 / 20" in page.inner_text("#partCount")
                assert not page.locator("#equipment .off").count()
                click("#restoreHull")
                assert "20 / 20" in page.inner_text("#partCount")
                click("#reinforce")
                assert "18 / 18" in page.inner_text("#partCount")
                if not phone:
                    click("#separate")
                    assert page.get_attribute("#separate", "aria-pressed") == "true"
                    click("#separate")
        page.locator("#dock").scroll_into_view_if_needed()
        shot("halo")
        if not phone:
            page.locator("#ships").evaluate("e=>e.scrollIntoView()")
            shot("cards")
            assert page.locator("video").count() == int(report["walkthrough"])
            if report["walkthrough"]:
                page.locator("#film").evaluate("e=>e.scrollIntoView()")
                page.evaluate(
                    "()=>{const v=document.querySelector('video');v.muted=true;v.play().catch(e=>window.err=String(e))}"
                )
                page.wait_for_function("()=>document.querySelector('video').currentTime>.4||window.err")
                assert not page.evaluate("window.err"), page.evaluate("window.err")
                page.evaluate("document.querySelector('video').pause()")
                shot("video")
            click("#formation summary")
            assert page.locator("#formation .cards article").count() == 6
        if phone:
            page.locator(".launchRow").first.evaluate("e=>e.scrollIntoView({block:'center'})")
            shot("launch-row")
        rig = page.locator("#service")
        rig.evaluate("e=>e.scrollIntoView({block:'center'})")
        rig.locator("img").evaluate("e=>e.decode()")
        assert rig.locator("img").evaluate("i=>i.naturalWidth===1920 && i.naturalHeight===1080")
        files = rig.locator("a[download]").evaluate_all("as=>as.map(a=>a.getAttribute('href'))")
        assert len(files) == 5 and all((index.parent / path).is_file() for path in files)
        report.setdefault("service", []).append(files)
        shot("service")
        sizes = (
            [(320, 568), (360, 640), (430, 932), (540, 780), (768, 1024)]
            if phone
            else [(1280, 720), (1100, 660), (881, 690), (1920, 1080), (844, 390)]
        )
        page.locator("#salvo").evaluate("node=>node.open=true")
        for w, h in sizes:
            page.set_viewport_size({"width": w, "height": h})
            page.wait_for_timeout(185)
            extra = page.evaluate("document.documentElement.scrollWidth-innerWidth")
            assert extra <= 1, (w, h, extra)
            sectionOverflow = page.evaluate("""() => Array.from(document.querySelectorAll(
                '#service, #service .downloads, #first-wreck, #first-wreck table, #first-wreck .downloads, #first-wreck details'
            )).filter(el=>el.clientWidth>0&&el.scrollWidth>el.clientWidth+2).map(el=>el.className||el.tagName)""")
            assert not sectionOverflow, (w, h, sectionOverflow)
            links = page.evaluate("""() => [...document.querySelectorAll(
              '#service .launchRow a, #service .downloads a, #film .launchRow a, #film .downloads a'
            )].map(a => ({h:a.getBoundingClientRect().height, w:a.scrollWidth-a.clientWidth}))""")
            assert links and all(
                z["h"] >= (44 if w <= 600 or phone else 36) and z["w"] <= 1 for z in links
            ), (w, h, links)
            report["checks"].append([tag, w, h])
        page.locator("#salvo").evaluate("node=>node.open=false")
        page.evaluate("window.scrollTo(0,0)")
        assert not page.evaluate("()=>localStorage.length")
        if phone:
            click("#editShip")
            page.wait_for_selector("#snapName")
            assert page.input_value("#snapName") == "Orrery"
        else:
            click(".intro a.primary")
            page.wait_for_selector("#dcScene .scopeRender")
            assert "Mars orbit" in page.text_content("#dcLabel")
            assert "Drive offline" in page.inner_text("#dcIdentity")
            shot("drill")
            page.goto(url)
            page.wait_for_selector("#dock.ready canvas")
            click('.intro a[href$="#workshop/breach"]')
            page.wait_for_selector("#fireControl[open]")
            assert "spine" in page.inner_text(".fcRead").lower()
        shot("launch")
        # Exercise the file picker. The library can return a complete design
        # or just the surviving sections, without saving or spending anything.
        page.goto(url)
        page.wait_for_selector("#dock.ready canvas")
        page.set_viewport_size({"width": 390, "height": 844} if phone else {"width": 1280, "height": 720})
        start = page.evaluate("JSON.stringify(localStorage)")

        def choose(raw):
            with page.expect_file_chooser() as dialog:
                click("#loadHull")
            dialog.value.set_files(
                {"name": "My design.ovhull", "mimeType": "application/json", "buffer": raw}
            )

        selected_before = page.text_content("#shipName")
        choose(b"{}")
        page.wait_for_function("document.getElementById('dockStatus').textContent.includes('.ovhull')")
        assert page.text_content("#shipName") == selected_before == "Calypso"
        fit = json.loads((index.parent / "Calypso.ovhull").read_text())
        fit.update(name="Aster's Étoile", made={"boost": 55555})
        raw = json.dumps(fit).encode()
        choose(raw)
        page.wait_for_function("document.getElementById('shipName').textContent.includes('Étoile')")
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth+1")
        assert "18 / 18" in page.inner_text("#partCount")
        assert "9 more" in page.inner_text("#dockStatus")
        assert "#workshop/plan/" in page.get_attribute("#editShip", "href")
        assert "55555" not in page.get_attribute("#editShip", "href")
        assert page.is_hidden("#rebuildShip") and page.is_hidden("#reinforce")
        shot("imported")
        click("#testHit")
        assert page.is_visible("#rebuildShip")
        assert "8 / 18" in page.inner_text("#partCount")
        assert page.evaluate("JSON.stringify(localStorage)") == start
        shot("local-cut")
        click("#editShip" if phone else "#rebuildShip")
        page.wait_for_selector("#snapName")
        assert page.input_value("#snapName") == fit["name"]
        n = int(page.inner_text("#snapCount").split("/")[0])
        assert n == (18 if phone else 8)
        assert page.is_enabled("#snapTest") == phone
        assert page.evaluate("JSON.stringify(localStorage)") == start
        report.setdefault("imports", []).append({"touch": phone, "surviving_parts": n, "no_save": True})
        shot("returned")
        page.goto(url + "#first-wreck")
        page.wait_for_selector("#dock.ready canvas")
        page.locator("#first-wreck").evaluate("e=>e.scrollIntoView()")
        page.locator("#first-wreck img").evaluate("e=>e.decode()")
        shot("starter")
        click("#salvo summary")
        assert page.locator("#salvo tbody tr").count() == 6
        assert page.inner_text("#salvo tbody tr.ready th") == "Spine"
        assert page.inner_text("#salvo tbody tr.ready td:last-child") == "24 alloy"
        page.locator("#salvo").evaluate("e=>e.scrollIntoView({block:'center'})")
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth+1")
        shot("targets")
        click("#salvo summary")
        click('#first-wreck .downloads a[href="#magpie"]')
        page.wait_for_function("document.getElementById('shipName').textContent==='Magpie'")
        assert "8 / 8" in page.inner_text("#partCount")
        assert page.get_attribute("#editShip", "href") == page.get_attribute("#fitMagpie", "href")
        shot("magpie")
        click("#editShip" if phone else "#fitMagpie")
        page.wait_for_selector("#snapName")
        assert page.input_value("#snapName") == "Magpie"
        count = int(page.inner_text("#snapCount").split("/")[0])
        assert count == 8 and page.is_enabled("#snapTest")
        assert page.evaluate("JSON.stringify(localStorage)") == start
        report.setdefault("magpie", []).append(count)
    except Exception:
        print(report["errors"], page.url, flush=True)
        page.screenshot(path=ev / (tag + "-failed.png"))
        raise
    finally:
        page.close()


with sync_playwright() as pw:
    for phone in [False, True]:
        b = (
            pw.webkit.launch(executable_path=pw.webkit.executable_path)
            if offline
            else chrome(pw, ["--disable-webgl"] if phone else [])
        )
        report["browser"] = b.version
        try:
            run(b, phone)
        finally:
            b.close()
    assert not report["errors"]
    (ev / (name + "-player.json")).write_text(json.dumps(report, indent=2) + "\n")
