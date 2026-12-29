"""Reproduce cross-tab, Page, fast-burn and overheating failures through the shipped controls."""

import base64
import json
import os
from pathlib import Path

from browser import chrome, read_save, serve, sync_playwright

output = Path(os.getenv("EVIDENCE", "scratch/evidence/regressions"))
output.mkdir(exist_ok=True, parents=True)
errors = []


def watch(page):
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.set_default_timeout(20000)
    return page


def click(page, key, attr="cmd"):
    scope = "#solPanel " if attr == "cmd" and page.locator("#solDialog[open]").count() else ""
    page.locator(f'{scope}[data-{attr}="{key}"]:visible').first.click()


def saved(page):
    return read_save(page)


def read_code(page, selector):
    raw = page.input_value(selector)
    assert raw.startswith("OV1.")
    return json.loads(base64.b64decode(raw[4:]))


def tabs(browser, url):
    with browser.new_context(viewport={"width": 1280, "height": 800}) as context:
        stale = watch(context.new_page())
        stale.goto(url)
        other = watch(context.new_page())
        other.goto(url + "#build")
        other.locator("#snapFit").click()
        other.locator("#snapSave").click()
        other.wait_for_function("localStorage.getItem('ov-sol-v1') !== null")
        first = saved(other)
        assert first["yard"]["plans"][0]["name"] == "Kestrel"
        stale.bring_to_front()
        stale.locator("#saveWarning").wait_for()
        assert "Another tab" in stale.inner_text("#saveWarning")
        click(stale, "menu")
        click(stale, "skirmish")
        assert saved(stale) == first
        stale.locator("#toSol").click()
        click(stale, "menu")
        click(stale, "free")
        assert saved(stale) == first
        click(stale, "leave")
        stale.keyboard.press("b")
        stale.locator("#snapName").fill("Alternate")
        stale.locator("#snapSave").click()
        click(stale, "exit", "snap")
        stale.locator("#saveWarning").wait_for()
        stale.screenshot(path=output / "conflict.png")
        click(stale, "menu")
        click(stale, "codes")
        assert read_code(stale, "#solCode")["yard"]["plans"][0]["name"] == "Alternate"
        assert saved(stale) == first
        stale.reload()
        stale.locator("#flagImage").wait_for()
        assert saved(stale) == first and stale.is_hidden("#saveWarning")
        print("Stale tab protected the newer save and kept its own draft exportable.", flush=True)


def fast_burn(browser, url):
    p = watch(browser.new_page(viewport={"width": 1280, "height": 800}))
    p.goto(url)
    click(p, "menu")
    click(p, "codes")
    p.fill("#solCode", Path("examples/breach/Magpie.txt").read_text().strip())
    click(p, "reviewCode")
    click(p, "confirmRestore")
    p.locator('#neighborhood [data-cmd="select:bennu"]').click()
    click(p, "travelMode")
    click(p, "fast")
    assert "fast" in p.inner_text("#briefing").lower()
    click(p, "yard")
    click(p, "plans", "yd")
    click(p, "load:0", "yd")
    for key in ["apply", "confirm"]:
        click(p, key, "snap")
    p.locator("#snapConstruction").wait_for(state="hidden")
    click(p, "exit", "snap")
    assert saved(p)["alloy"] == 2
    assert "fast" not in p.inner_text("#briefing").lower()
    p.screenshot(path=output / "standard-burn.png")
    click(p, "fly")
    p.wait_for_function("JSON.parse(localStorage.getItem('ov-sol-v1')).here === 'bennu'")
    assert saved(p)["day"] == 40
    p.close()
    print("Magpie reverted to an affordable 28-day transfer to Bennu.", flush=True)


def cooling(browser, url):
    p = watch(browser.new_page(viewport={"width": 1280, "height": 800}))
    p.goto(url + "#workshop/breach")
    p.locator('[data-fc="go"]').wait_for()
    # Issue both orders before the first tick so this matches the unit scenario.
    p.evaluate("""() => {
        for(const key of ['[data-fc="go"]', '#cmd7', '#cmd5', '#rate'])
            document.querySelector(key).click()
    }""")
    p.wait_for_function("""() => document.querySelector('#heatReadout').textContent === 'Cooling'
        && parseInt(document.querySelector('#flightHeat').textContent) <= 65""", timeout=45000)
    p.keyboard.press("Space")
    assert p.text_content("#cmd7 small") == "Hot"
    assert "waiting" in p.get_attribute("#cmd7", "class")
    p.keyboard.press("r")
    assert p.text_content("#cmd7 small") == "Hot"
    p.screenshot(path=output / "cooling.png")
    p.keyboard.press("Space")
    p.wait_for_function("document.querySelector('#cmd7 small').textContent === 'Ready'")
    p.keyboard.press("r")
    p.wait_for_function("document.querySelector('#cmd7 small').textContent.endsWith('s')")
    p.close()
    print("The railgun stayed Hot through lockout and accepted fire after cooling.", flush=True)


def page_echo(browser):
    p = watch(browser.new_page(viewport={"width": 1000, "height": 1100}))
    p.add_init_script("""window.writes = []
        window.openai = {setWidgetState(data) {window.writes.push(data);return Promise.resolve()}}""")
    p.goto(serve("page") + "orbital-vanguard.html")

    def cmd(key):
        click(p, key, "do")

    def echo(index):
        p.evaluate("""i => dispatchEvent(new CustomEvent('openai:set_globals', {
          detail:{globals:{widgetState:structuredClone(window.writes[i])}}
        }))""", index)

    for key in ["forge", "basics", "library", "writePlan", "keep"]:
        cmd(key)
    p.fill("#ov-name", "Kestrel B")
    for key in ["library", "writePlan", "keep", "trial"]:
        cmd(key)
    cmd("pause")
    assert p.evaluate("writes.map(w=>w.privateContent.campaign.yard.plans.length)") == [1, 2]
    for index in [0, 1, 1, 0]:
        echo(index)
        assert p.is_visible("#ov-hull")
    cmd("abort")
    cmd("log")
    cmd("codes")
    assert [f["name"] for f in read_code(p, "#ov-code")["yard"]["plans"]] == ["Kestrel", "Kestrel B"]
    p.evaluate("""campaign => dispatchEvent(new CustomEvent('openai:set_globals', {
        detail:{globals:{widgetState:{privateContent:{campaign}}}}
    }))""", json.loads(Path("examples/01-Luna.json").read_text()))
    assert "Luna" in p.inner_text("#ov-stock")
    assert p.evaluate("writes.length") == 2
    p.close()
    print("Page kept both plans and the trial through delayed echoes, then accepted an external save.")


with sync_playwright() as pw:
    game = serve("dist")
    browser = chrome(pw)
    try:
        tabs(browser, game)
        fast_burn(browser, game)
        cooling(browser, game)
        page_echo(browser)
        assert not errors, errors
    finally:
        browser.close()
