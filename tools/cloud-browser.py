"""Two clean game clients use the real save handler with simulated gateway accounts."""

import base64
import hashlib
import json
import os
import re
import subprocess
import sys
from pathlib import Path

from browser import game_browser, sync_playwright
from links_battle import defend_luna

game = (Path(os.getenv("GAME_DIR", "dist")) / "index.html").read_text()
digest = hashlib.sha256(game.encode()).hexdigest()
game = re.sub(
    r"https://orbital-vanguard-save\.[a-z0-9-]+\.chatgpt\.site",
    "https://cloud.test",
    game,
).replace("https://mixers28.github.io", "https://local.test")
out = Path(os.environ.get("EVIDENCE", "scratch/ports/cloud"))
out.mkdir(exist_ok=True, parents=True)
node = subprocess.Popen(
    ["node", "tools/cloud-sim.js"],
    stdin=subprocess.PIPE,
    stdout=subprocess.PIPE,
    text=True,
)
policy = json.loads(node.stdout.readline())
assert "connect-src 'self'" in policy
errors = []
requests = []
writes = []
offline = False


def intercept(route, player):
    req = route.request
    if req.url.startswith("https://cloud.test/api/saves"):
        if offline:
            route.abort()
            return
        node.stdin.write(
            json.dumps(
                dict(
                    player=player,
                    method=req.method,
                    body=req.post_data,
                    source=req.headers.get("origin"),
                )
            )
            + "\n"
        )
        node.stdin.flush()
        status, response = json.loads(node.stdout.readline())
        if req.method == "POST":
            writes.append(
                [player, status, response.get("slot"), response.get("revision")]
            )
        route.fulfill(status=status, json=response)
    elif req.url.startswith(("https://cloud.test/", "https://local.test/")):
        requests.append(req.url)
        headers = (
            {"Content-Security-Policy": policy}
            if req.url.startswith("https://cloud.test/")
            else {}
        )
        route.fulfill(
            status=200,
            body=game,
            content_type="text/html; charset=utf-8",
            headers=headers,
        )
    else:
        errors.append(req.url[:120])
        route.abort()


def device(b, player="Ada", phone=False):
    c = b.new_context(
        viewport={"width": 390, "height": 844}
        if phone
        else {"width": 1440, "height": 900},
        is_mobile=phone and b.browser_type.name != "firefox",
        has_touch=phone,
        reduced_motion="reduce",
    )
    c.route("**/*", lambda r: intercept(r, player))
    c.on("page", lambda p: p.on("pageerror", lambda e: errors.append(str(e)[:240])))
    c.set_default_timeout(28000)
    return c


def go(c, url="https://cloud.test/"):
    p = c.new_page()
    p.goto(url)
    p.wait_for_selector("#sol")
    return p


def hit(p, key):
    area = "#solPanel " if p.locator("#solDialog[open]").count() else "#sol "
    p.locator(area + '[data-cmd="' + key + '"]:visible').first.click()


def sync(p):
    hit(p, "menu")
    hit(p, "cloud")
    p.wait_for_selector(".syncSlot")


def saved(p):
    p.wait_for_selector("[data-sync=ok]", state="attached")
    assert not errors, errors


def snap(p, name):
    p.screenshot(path=out / (name + ".png"))
    if p.locator(".syncPane").count():
        assert p.locator("#solPanel").evaluate("n=>n.scrollWidth<=n.clientWidth+1")
    print(name, flush=True)


def checkpoint(p):
    # Compare the actual player exports without reading internal game state.
    with p.expect_download() as dl:
        hit(p, "sync:backup")
    return json.loads(dl.value.path().read_text())["profiles"]["campaign"]


def link_exchange(b):
    # Use player-facing transfers throughout. Only the login and network origins
    # are simulated. Both clients run the built game against the real save handler.
    profiles = json.loads(
        subprocess.check_output(["node", "tools/linked-campaign.js", "--exchange"])
    )
    start, expected = profiles["damaged"], profiles["rebuilt"]

    def codes(p):
        hit(p, "menu")
        hit(p, "codes")
        return p.locator("#solCode")

    def load(p, code):
        codes(p).fill(code)
        hit(p, "reviewCode")
        hit(p, "confirmRestore")

    def encode(s):
        return "OV1." + base64.b64encode(json.dumps(s).encode()).decode()

    # A missing drive blocks the orbital approach, and fits alongside local
    # defense even on the smallest phone. Replacing it restores the action.
    small = device(b, "Patrol", phone=True)
    ready = go(small, "https://local.test/scifi/")
    ready.set_viewport_size({"width": 320, "height": 568})
    seed = json.loads(base64.b64decode(codes(ready).input_value()[4:]))
    hit(ready, "close")
    seed["damage"] = {"0": [1000000, 1000000, 1000000, 0, 1000000, 1000000]}
    load(ready, encode(seed))
    ready.wait_for_selector(".missionActions [data-cmd=fight]")
    assert not ready.locator(".missionActions [data-cmd=flank]").count()
    assert ready.locator(".missionActions button").evaluate_all(
        "bs=>bs.every(b=>b.scrollWidth<=b.clientWidth+1)"
    )
    snap(ready, "stranded")
    hit(ready, "repairs:0")
    ready.locator('[data-dc="part:main"]').click()
    ready.wait_for_selector("#dcProgress", state="hidden")
    hit(ready, "close")
    ready.wait_for_selector(".missionActions [data-cmd=flank]")
    small.close()

    desktop = device(b, "Wayfarer")
    local = go(desktop, "https://local.test/scifi/")
    load(local, encode(start))
    incoming = codes(local).input_value()
    (out / "incoming.ov").write_text(incoming)
    hit(local, "close")
    snap(local, "mars-local")
    local.keyboard.press("d")
    local.wait_for_selector(".dcModule")
    local.wait_for_timeout(400)
    snap(local, "mars-holes")
    hit(local, "close")
    sync(local)
    assert not writes
    with desktop.expect_page() as launch:
        hit(local, "sync:transfer")
    private = launch.value
    private.wait_for_selector(".syncImport")
    hit(private, "sync:apply")
    saved(private)
    assert checkpoint(private) == start
    assert len(writes) == 1
    snap(private, "mars-private")
    private.close()

    subprocess.run(
        [sys.executable, "tools/check-widget.py"],
        check=True,
        env={**os.environ, "LINKS_ONLY": "1", "EVIDENCE": str(out)},
    )
    phone = device(b, "Wayfarer", phone=True)
    mobile = go(phone, "https://cloud.test/#cloud")
    saved(mobile)
    assert checkpoint(mobile) == start
    hit(mobile, "close")
    load(mobile, (out / "outgoing.ov").read_text())
    saved(mobile)
    snap(mobile, "mars-phone")
    sync(mobile)
    assert checkpoint(mobile) == expected
    phone.close()

    resumed = go(desktop, "https://cloud.test/#cloud")
    saved(resumed)
    assert checkpoint(resumed) == expected
    assert checkpoint(local) == start
    assert [w[1:] for w in writes] == [[200, "campaign", 1], [200, "campaign", 2]], writes
    hit(resumed, "close")
    resumed.keyboard.press("d")
    resumed.wait_for_selector(".dcModule")
    resumed.wait_for_timeout(400)
    snap(resumed, "mars-return")
    hit(resumed, "close")
    resumed.keyboard.press("p")
    resumed.wait_for_selector(".prStep")
    assert "25 XP" in resumed.inner_text("#solPanel")
    snap(resumed, "mars-pilots")

    # Continue from the imported fleet. Repair both fighters on the carrier.
    resumed.locator('[data-pr="build"]').click()
    resumed.locator('[data-air="site:carrier"]').click()
    snap(resumed, "mars-wing")
    resumed.locator("#wbAll").click()
    resumed.locator("#awConfirm").click()
    resumed.wait_for_selector("#awSync[data-upload=ok]")
    other = device(b, "Wayfarer", phone=True)
    after = go(other, "https://cloud.test/#cloud")
    saved(after)
    serviced = checkpoint(after)
    assert "airDamage" not in serviced
    for k in ("pilots", "yard", "damage", "bases", "raiders", "tech", "hangar"):
        assert serviced[k] == expected[k], k
    assert serviced["day"] == expected["day"] + 1
    assert serviced["alloy"] == expected["alloy"] - 2
    assert [w[3] for w in writes] == [1, 2, 3], writes
    # Repair both hulls from the phone. Fly back to Luna before the raid.
    hit(after, "close")
    after.keyboard.press("d")
    for ship in [start["hull"], start["escort"]]:
        after.select_option("#dcChoose", str(ship))
        after.locator('[data-dc="drones"]').click()
        after.wait_for_selector("#dcProgress", state="hidden")
        saved(after)
    hit(after, "close")
    for key in ["atlas", "select:luna", "fly"]:
        hit(after, key)
    after.wait_for_selector("#flightInfo", state="hidden")
    after.wait_for_selector(".missionActions [data-cmd=flank]")
    saved(after)
    snap(after, "luna-return")
    sync(after)
    arrived = checkpoint(after)
    # The Page only keeps the latest fifteen log entries.
    arrived["log"] = arrived["log"][:15]
    assert arrived == profiles["approach"], [
        k for k in arrived if arrived[k] != profiles["approach"].get(k)
    ]
    other.close()
    assert not errors, errors
    desktop.close()
    (out / "links.json").write_text(
        json.dumps(
            dict(
                sha256=digest,
                writes=writes,
                browser=b.browser_type.name + " " + b.version,
                auth="simulated",
                database="SQLite",
                before=start["day"],
                after=expected["day"],
                serviced=serviced["day"],
                arrived=arrived["day"],
                errors=errors,
            ),
            indent=2,
        )
        + "\n"
    )
    print(
        "PASS Local desktop to cloud and Page, repairs to phone, desktop resume and local isolation",
        flush=True,
    )
    return arrived


def vector_exchange(b):
    desktop = device(b, "Patrol")
    page = go(desktop, "https://cloud.test/#cloud")
    seed = json.loads(
        subprocess.check_output(
            [
                "node",
                "--input-type=module",
                "-e",
                "import {newCampaign} from './src/sol/campaign.js';console.log(JSON.stringify(newCampaign()))",
            ]
        )
    )
    backup = out / "patrol.ovfleet"
    backup.write_text(
        json.dumps({"format": "ov-fleet-1", "profiles": {"campaign": seed}})
    )
    page.set_input_files("#fleetFile", backup)
    page.wait_for_selector(".syncImport")
    hit(page, "sync:apply")
    saved(page)
    start = checkpoint(page)
    hit(page, "close")
    initial = len(writes)

    def order(key):
        page.locator('[data-orbit="' + key + '"]:visible').first.click()

    def approach():
        page.locator('[data-choice=side][data-value="-1"]').click()
        for key in ["launch", "arm", "rate", "rate"]:
            order(key)
        page.wait_for_selector("#orbital[data-phase=arrived]", timeout=45000)
        assert "Behind the fleet" in page.text_content(".ov-report")
        assert len(writes) == initial

    hit(page, "menu")
    hit(page, "ambush")
    approach()
    order("exit")
    hit(page, "flank")
    approach()
    snap(page, "campaign-approach")
    order("engage")
    assert "Below" in page.text_content("#signal")
    page.keyboard.press("Space")
    for key in ["5", "1", "2"]:
        page.keyboard.press(key)
    page.wait_for_selector(".weapon.queued")
    page.keyboard.press("Space")
    hit(page, "rate")
    page.evaluate("""() => {
      const fire = () => {
        if(!document.querySelector('#timer') || document.querySelector('#solDialog').open)return
        for(const k of [0,1,2,4,6]){
          const w = document.getElementById('cmd'+k)
          if(w && /ready/i.test(w.textContent)) w.click()
        }
        setTimeout(fire,310)
      }
      fire()
    }""")
    page.wait_for_selector("#solDialog[open]", timeout=64000)
    assert "Orbit secured" in page.text_content("#solDialog"), page.text_content(
        "#solDialog"
    )[:156]
    saved(page)
    snap(page, "campaign-result")
    verify = go(desktop, "https://cloud.test/#cloud")
    verify.wait_for_selector(".syncSlot")
    saved(verify)
    after = checkpoint(verify)
    assert after["day"] > start["day"] and "earth" in after["cleared"]
    assert after["battles"] == start["battles"] + 1
    desktop.close()
    phone = device(b, "Patrol", phone=True)
    resume = go(phone, "https://cloud.test/#cloud")
    resume.wait_for_selector(".syncSlot")
    saved(resume)
    assert checkpoint(resume) == after
    assert len(writes) == initial + 1 and writes[-1] == [
        "Patrol",
        200,
        "campaign",
        2,
    ], writes
    assert not errors, errors
    snap(resume, "campaign-phone")
    phone.close()
    data=dict(sha256=digest,writes=writes[initial:],browser=b.version,auth="simulated",
       sameCheckpoint=True,battles=after["battles"],day=after["day"])
    (out/"fleet.json").write_text(json.dumps(data,indent=2)+"\n")
    print("PASS","Training and planning isolated, Earth battle persisted and opened on a clean phone",flush=True)


def orbit_exchange(b):
    # Dock a fitted ship in one client. A new client must see that exact
    # checkpoint, without intermediate saves for a launch or a missed turn.
    desktop = device(b, "Navigator")
    page = go(desktop, "https://cloud.test/#cloud")
    seed = json.loads(Path("examples/recovery/fixed.json").read_text())
    backup = out / "orbit.ovfleet"
    backup.write_text(json.dumps({"format": "ov-fleet-1", "profiles": {"campaign": seed}}))
    page.set_input_files("#fleetFile", backup)
    page.wait_for_selector(".syncImport")
    hit(page, "sync:apply")
    saved(page)

    before = checkpoint(page)
    hit(page, "close")
    initial = len(writes)
    assert before["here"] == "earth" and before["yard"] == seed["yard"]
    hit(page, "select:l1")
    page.keyboard.press("g")
    page.wait_for_selector('[data-course=via]')
    assert page.input_value("[data-course=via]") == "luna"

    def order(key):
        page.locator('[data-orbit="' + key + '"]:visible').first.click()

    order("launch")
    for _ in range(4):
        order("next")
    page.wait_for_selector('#orbital[data-phase="cue"]')
    order("cut")
    # Once the crew declines the turn, normal flight resumes. A real
    # animation frame can take the ship past ignition before the next tap.
    page.wait_for_selector('#orbital[data-phase="missed"]', timeout=55000)
    order("reset")
    order("launch")
    order("arm")
    order("rate")
    order("rate")
    page.wait_for_selector('#orbital[data-phase="arrived"]', timeout=55000)
    assert len(writes) == initial
    order("dock")
    sync(page)
    saved(page)
    after = checkpoint(page)
    assert after["here"] == "l1" and "via Luna" in after["log"][0]["text"]
    assert len(writes) == initial + 1 and writes[-1] == ["Navigator", 200, "campaign", 2]
    snap(page, "orbit-desktop")
    desktop.close()

    phone = device(b, "Navigator", phone=True)
    resume = go(phone, "https://cloud.test/#cloud")
    resume.wait_for_selector(".syncSlot")
    saved(resume)
    assert checkpoint(resume) == after
    assert len(writes) == initial + 1 and not errors, errors
    snap(resume, "orbit-phone")
    phone.close()
    record = dict(
        sha256=digest,
        day=after["day"],
        here=after["here"],
        writes=writes[initial:],
        sameCheckpoint=True,
        auth="simulated",
        browser=b.version,
    )
    (out / "orbit.json").write_text(json.dumps(record, indent=2) + "\n")
    print("PASS", "Desktop missed, retried, docked and synced one checkpoint to a clean phone", flush=True)


def run(b):
    global offline
    pc = device(b)
    a = go(pc, "https://local.test/scifi/")
    profile = json.loads(Path("examples/recovery/adrift.json").read_text())
    shop = json.loads(Path("examples/07-Shipyard.json").read_text())
    shop["yard"]["plans"] = shop["yard"]["plans"][:1]
    a.evaluate(
        '([s,w])=>{localStorage.setItem("ov-sol-v1",JSON.stringify(s));localStorage.setItem("ov-sol-workshop-v1",JSON.stringify(w))}',
        [profile, shop],
    )
    a.goto("https://local.test/scifi/?transfer#cloud")
    a.wait_for_selector(".syncSlot")
    snap(a, "local-saves")
    with a.expect_download() as dl:
        hit(a, "sync:backup")
    backup = out / "test.ovfleet"
    dl.value.save_as(backup)
    assert (
        json.loads(backup.read_text())["profiles"]["campaign"]["damage"]
        == profile["damage"]
    )
    assert not writes
    with pc.expect_page() as new:
        hit(a, "sync:transfer")
    c = new.value
    c.wait_for_selector(".syncImport")
    snap(c, "review")
    assert c.locator("input[name=bring]:checked").count() == 2
    hit(c, "sync:apply")
    saved(c)
    assert "Mars" in c.inner_text(".syncPane") and "Asteria" in c.inner_text(
        ".syncPane"
    )
    snap(c, "synced")
    assert (
        a.evaluate('JSON.parse(localStorage.getItem("ov-sol-v1")).day')
        == profile["day"]
    )
    a.close()
    phone = device(b, phone=True)
    idle = go(phone)
    m = go(phone)
    sync(m)
    assert "Mars" in m.inner_text(".syncPane") and "Asteria" in m.inner_text(
        ".syncPane"
    )
    snap(m, "phone")
    hit(m, "close")
    hit(m, "menu")
    hit(m, "repairs")
    m.wait_for_selector('[data-dc="drones"]')
    assert "Drive offline" in m.inner_text("#dcIdentity")
    m.locator('[data-dc="drones"]:visible').first.tap()
    saved(m)
    snap(m, "phone-patched")
    # A tab that stayed on an idle map adopts a new checkpoint on return.
    idle.bring_to_front()
    idle.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
    idle.wait_for_selector('#solToast:has-text("Latest cloud")', state="attached")
    hit(idle, "menu")
    hit(idle, "repairs")
    idle.wait_for_selector("#dcIdentity")
    assert "2119" in idle.inner_text("#dcReadout")
    idle.close()
    # The PC has an older checkpoint and attempts a different order.
    hit(c, "close")
    hit(c, "menu")
    hit(c, "repairs")
    c.locator('[data-dc="tow"]:visible').first.click()
    c.wait_for_selector("[data-sync=warn]", state="attached")
    c.wait_for_selector("#dcProgress[hidden]", state="attached")
    hit(c, "close")
    sync(c)
    snap(c, "conflict")
    hit(c, "sync:remote-campaign")
    hit(c, "sync:confirm")
    saved(c)
    hit(c, "close")
    hit(c, "menu")
    hit(c, "repairs")
    c.wait_for_selector("#dcIdentity")
    assert c.locator('[data-dc="drones"]').count() == 0
    assert "2119" in c.inner_text("#dcReadout")
    # Test an actual new plan on PC and a fresh copy of the workshop on phone.
    yard = go(pc, "https://cloud.test/#workshop/vigil")
    yard.wait_for_selector("#snapName")
    yard.click("#snapDeck")
    yard.select_option("#fdRole", "hospital")
    yard.click('[data-face="2"]')
    yard.click('[data-snap="confirm"]')
    yard.fill("#snapName", "Kite Seven")
    yard.locator("#snapName").blur()
    offline = True
    yard.locator("#snapSave").click()
    yard.wait_for_selector("#snapSave[data-upload=warn]", state="attached")
    assert "Sync paused" in yard.get_attribute("#snapSave", "title")
    offline = False
    yard.reload()
    yard.wait_for_selector("#snapName")
    saved(yard)
    yard.wait_for_selector("#snapSave[data-upload=ok]", state="attached")
    yard.locator('[data-snap="plans"]:visible').first.click()
    assert "Kite Seven" in yard.inner_text("#snapDialog")
    copy = go(phone, "https://cloud.test/#workshop/plans")
    copy.wait_for_selector('[data-snap="load:1"]')
    assert copy.locator('[data-snap="load:1"]').bounding_box()["y"] < 500
    assert "Kite Seven" in copy.inner_text("#snapDialog")
    snap(copy, "phone-plans")
    copy.locator('[data-snap="load:1"]').tap()
    assert copy.input_value("#snapName") == "Kite Seven"
    copy.locator("#snapDeck").tap()
    copy.select_option(
        "#fdHost",
        value=copy.locator(
            "#fdHost option", has_text="Top · Repair drones"
        ).get_attribute("value"),
    )
    assert copy.input_value("#fdRole") == "hospital"
    assert copy.locator('[data-face="2"]').get_attribute("aria-pressed") == "true"
    snap(copy, "phone-ports")
    # A clean PC designs and assigns two craft. Another browser downloads
    # their independent flight roster and library, then sends a change back.
    maker = device(b, "Pilot")
    hangar = go(maker, "https://cloud.test/#wing")
    hangar.wait_for_selector("#awAssign")
    hangar.fill("#awName", "Sea Knight")
    hangar.select_option('[data-part="2"]', "0")
    hangar.click('[data-air="paint:3"]')
    hangar.click("#awSave")
    hangar.click("#awAssign")
    hangar.select_option("#awPlans", "p2")
    hangar.click("#awAssign")
    hangar.wait_for_selector("#awSync[data-upload=ok]")
    assert hangar.text_content("#awCount").startswith("3 / 3")
    receiver = device(b, "Pilot", phone=True)
    wing = go(receiver, "https://cloud.test/#wing")
    wing.wait_for_selector("#awRoster .awRow")
    assert wing.input_value("#awName") == "Sea Knight"
    assert wing.input_value('[data-part="2"]') == "0"
    assert wing.get_attribute('[data-air="paint:3"]', "aria-pressed") == "true"
    assert "Sea Knight" in wing.text_content("#awPlans")
    assert wing.locator("#awRoster .awRow").count() == 2
    assert "Osprey" in wing.text_content("#awRoster")
    wing.locator('[data-air="minus:1"]').tap()
    wing.locator('[data-air="plus:0"]').tap()
    wing.wait_for_selector("#awSync[data-upload=ok]")
    snap(wing, "phone-wing")
    hangar.reload()
    hangar.wait_for_selector("#awRoster .awRow")
    assert "×2" in hangar.text_content("#awRoster")
    assert hangar.locator("#awRoster .awRow").count() == 1
    assert "Osprey" not in hangar.text_content("#awRoster")
    maker.close()
    receiver.close()

    # Transfer an earned post-battle checkpoint. Rebuild a lost craft on
    # the phone and verify the exact remaining HP and stores on the PC.
    pilot = device(b, "Air crew")
    desktop = go(pilot, "https://cloud.test/#cloud")
    wing_profile = json.loads(Path("examples/wing/after.json").read_text())
    wing_backup = out / "wing.ovfleet"
    wing_backup.write_text(
        json.dumps({"format": "ov-fleet-1", "profiles": {"campaign": wing_profile}})
    )
    desktop.set_input_files("#fleetFile", wing_backup)
    desktop.wait_for_selector(".syncImport")
    hit(desktop, "sync:apply")
    saved(desktop)
    handheld = device(b, "Air crew", phone=True)
    stand = go(handheld, "https://cloud.test/#wing-service")
    stand.wait_for_selector(".wbCraft")
    states = "els=>els.map(e=>e.dataset.state)"
    assert stand.locator(".wbCraft").evaluate_all(states) == [
        "damaged",
        "grounded",
        "lost",
    ]
    stand.locator('[data-air="inspect:2"]').tap()
    stand.locator('[data-air="site:carrier"]').tap()
    stand.locator("#wbKit").tap()
    stand.locator("#wbOne").tap()
    stand.locator("#awConfirm").tap()
    stand.wait_for_selector("#awSync[data-upload=ok]")
    assert stand.locator(".wbCraft").evaluate_all(states) == [
        "damaged",
        "grounded",
        "ready",
    ]
    snap(stand, "mobile-replacement")
    # The replacement is already flightworthy, but its original pilot is
    # still at Saturn. Rescue her on the phone and verify the PC's reserve.
    stand.locator("#awPilots").tap()
    stand.wait_for_selector(".prFeed")
    assert "Hana Sato" in stand.inner_text("#prRecord")
    stand.locator('[data-pr="send"]').tap()
    stand.wait_for_selector('[data-pr="assign"]')
    stand.wait_for_selector("#awSync[data-upload=ok]")
    assert stand.input_value("#prSeats") == "18"
    assert "20 XP" in stand.inner_text("#prRecord")
    snap(stand, "mobile-reserve")
    handheld.close()
    desktop.close()
    resume = go(pilot, "https://cloud.test/#wing-service")
    resume.wait_for_selector(".wbCraft")
    assert resume.locator(".wbCraft").evaluate_all(states) == [
        "damaged",
        "grounded",
        "ready",
    ]
    assert "77 / 92" in resume.inner_text("#wbList")
    snap(resume, "desktop-replacement")
    stock = resume.locator("#wbStock b").all_text_contents()
    assert stock == ["939", "2"], stock
    resume.locator("#awPilots").click()
    resume.wait_for_selector('[data-pr="assign"]')
    assert resume.input_value("#prSeats") == "18"
    assert "Hana Sato" in resume.inner_text("#prRecord")
    resume.locator('[data-pr="assign"]').click()
    resume.wait_for_selector("#awSync[data-upload=ok]")
    snap(resume, "pc-reassigned")
    handset = device(b, "Air crew", phone=True)
    records = go(handset, "https://cloud.test/#pilots")
    records.locator('[data-pr="pick:2"]').tap()
    assert records.input_value("#prSeats") == "18"
    assert "20 XP" in records.inner_text("#prRecord")
    assert "Shrike 02" in records.text_content(".prAssignHead")
    assert "Reserve" in records.text_content('[data-pr="pick:3"]')
    snap(records, "final-roster")
    handset.close()
    pilot.close()
    # A second identity sees no saves until it explicitly accepts a backup.
    outsider = device(b, "Grace")
    v = go(outsider)
    sync(v)
    assert v.inner_text(".syncPane").count("No checkpoint yet") == 2
    v.set_input_files("#fleetFile", backup)
    v.wait_for_selector(".syncImport")
    hit(v, "sync:apply")
    saved(v)
    assert "Mars" in v.inner_text(".syncPane")
    assert not errors, errors
    for ctx in [outsider, phone, pc]:
        ctx.close()
    print("PASS", writes, flush=True)
    (out / "test.json").write_text(
        json.dumps(
            dict(
                sha256=digest,
                writes=writes,
                errors=errors,
                browser=b.browser_type.name + " " + b.version,
                auth="simulated",
                database="SQLite",
            ),
            indent=2,
        )
        + "\n"
    )


try:
    with sync_playwright() as pw:
        b = game_browser(pw, lite=True)
        try:
            if os.environ.get("LINKS_ONLY"):
                defend_luna(pw, link_exchange(b), out)
            elif os.environ.get("VECTOR_ONLY"):
                vector_exchange(b)
            elif os.environ.get("ORBIT_ONLY"):
                orbit_exchange(b)
            else:
                run(b)
        finally:
            b.close()
finally:
    node.stdin.close()
    node.wait(timeout=5)
