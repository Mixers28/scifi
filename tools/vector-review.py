"""Compile measured 3D flight checks, build a board or bundle a standalone copy.

Run with no flags to rebuild the gallery and report using checked-in observations.
--collect reads fresh browser and physics results using the commands in report.md.
--package also requires the verified recording and built game.
"""

import argparse
from hashlib import sha256
from html import escape
from importlib.metadata import version
import json
from pathlib import Path
import platform
import re
from shutil import copyfile
import subprocess
from zipfile import ZIP_DEFLATED, ZipFile

root = Path("game-dev/slices/vector")
dist = Path("dist/index.html")
page = Path("page/orbital-vanguard.html")
stem = "Orbital-Vanguard-Fleet-Intercept"
live = "https://mixers28.github.io/scifi/"
captures = root / "captures"
art = "Solar System Scope • CC BY 4.0 • https://www.solarsystemscope.com/textures/"
parts = [
    (
        "space",
        None,
        "The primary at the origin, right-handed XYZ in km",
        "Inclined paths, signed periods, indirect acceleration, swept sphere tests",
        "gravity orbitAxes ephemeris orrery",
    ),
    (
        "port",
        "space",
        "Target orbit and departure port",
        "Solve for position and velocity at a moving mooring, rotate the assist plane, fly or replot",
        "intercept orbitRun orbitalDeck orbitControls orbitPlot",
    ),
    (
        "patrol",
        "space",
        "Primary centre and moving lead ship",
        "Predict the hostile formation, integrate a finite burn, measure line of sight",
        "encounterFrame formation fleetCourse",
    ),
    (
        "approach",
        "patrol",
        "Physical planet centre or midpoint of the two ships",
        "Scrub, orbit, tilt and frame the close pass, then match the battle lens",
        "fleetDeck fleetPlot navigationView",
    ),
    (
        "carrier",
        "approach",
        "Fitted hull centre and attachment sockets",
        "Reuse campaign meshes, silhouettes and engine direction on the chart",
        "approachModels orbitHull bodies",
    ),
    (
        "encounter",
        "patrol",
        "Freely falling reference at contact, axes fixed in inertial space",
        "Carry position, velocity and heading through the handoff. Integrate differential gravity on free bodies",
        "battleOrbit flight helm airOps",
    ),
    (
        "camera",
        "encounter",
        "Orbit centre, carrier or tracked object",
        "Project, unproject, roll for touch, predict short coasts and report physical units",
        "tactical volume orbitSky lite sortie navConsole flightUnits",
    ),
    (
        "campaign",
        "space",
        "Existing campaign clock and checkpoint",
        "Enter from the bridge, settle real encounters, keep practice separate",
        "index dashboard panels miniature",
    ),
    (
        "compact",
        "campaign",
        "Local chart and shared tactical frame",
        "Compact Page presentation of the same spatial simulation",
        "widget widgetOrbit widgetWorlds",
    ),
]
# The captions are deliberately attached to observed frames, in flight order.
shots = [
    (
        "orbit",
        "controls/desktop-layout-orbit",
        "Choose the intercept",
        "Compare two moving paths. The green segment is time behind the planet.",
    ),
    (
        "side",
        "controls/desktop-layout-side",
        "Read the plane",
        "The ribbon drops from the carrier path to the enemy orbital plane.",
    ),
    (
        "masked",
        "controls/desktop-layout-masked",
        "Coast in cover",
        "The planet obscures the carrier while the fleet keeps moving.",
    ),
    (
        "flip",
        "controls/desktop-layout-flip",
        "Turn before thrust",
        "The clock waits for the flip command. Velocity persists through the turn.",
    ),
    (
        "cutoff",
        "controls/desktop-layout-cutoff",
        "Choose a crossing speed",
        "Compare an early shutdown with the rest of the braking burn.",
    ),
    (
        "contact",
        "controls/desktop-layout-contact",
        "Check the separation",
        "Close view uses the same screen directions as the opening battle camera.",
    ),
    (
        "entry",
        "controls/desktop-layout-entry",
        "Enter behind the fleet",
        "Height and vertical speed are measured relative to the fleet plane at contact.",
    ),
    (
        "engaged",
        "controls/desktop-layout-engaged",
        "Commit the attack",
        "Direct a salvo and launch a strike while the formation closes.",
    ),
    (
        "result",
        "controls/desktop-layout-result",
        "Repeat the drill",
        "Retry preserves your approach choices. Practice leaves the campaign untouched.",
    ),
    (
        "return",
        "controls/campaign-layout-lite-result",
        "Fight for the campaign",
        "The bridge intercept ends in a persistent combat result.",
    ),
    (
        "phone",
        "controls/phone-side",
        "Pass underneath",
        "Preview a negative entry height in portrait.",
    ),
    (
        "lock",
        "controls/quick-touch-phone-lock",
        "Pick a ship",
        "A tap switches the lock from the lead interceptor to the missile boat.",
    ),
    (
        "lite",
        "controls/quick-touch-phone-lite-lock",
        "Lightweight renderer",
        "The same tap picks the same boat without WebGL.",
    ),
    (
        "compact",
        "compact/page-below",
        "Compact edition",
        "The Page flight school uses a smaller chart and the shared flight calculation.",
    ),
    (
        "saturn",
        "wells/quick-saturn-world",
        "Dive over Saturn",
        "A change of primary replots the trajectory and changes the braking speed.",
    ),
    (
        "io",
        "wells/quick-below-io-entry",
        "Rise toward the patrol",
        "A low arrival at Io starts below the fleet plane with an upward velocity.",
    ),
    (
        "bank",
        "controls/manual-cut-lite-flyby",
        "Bank around Luna",
        "An inclined gravity assist on the port route to L1.",
    ),
    (
        "miss",
        "controls/manual-cut-lite-miss",
        "Miss and retry",
        "A coast past the braking cue fails to match the fleet.",
    ),
]
controls = "quick-touch-phone-lite hud-layout-cut-lite quick-touch-phone manual-cut-lite manual-phone-lite campaign-layout-lite campaign-phone-lite desktop-layout phone"
wells = "hud-quick-bennu-lite quick-saturn quick-below-io"
ports = "desktop-layout-lite phone-lite manual-lite campaign-lite"
offline = "offline-webkit offline-phone-webkit offline-firefox offline-phone-firefox"


def read(path):
    return json.loads(path.read_text())


def write(name, data):
    (root / name).write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n")


def output(*args):
    return subprocess.check_output(args, text=True).strip()


def digest(path):
    return sha256(path.read_bytes()).hexdigest()


def record(path):
    return dict(bytes=path.stat().st_size, sha256=digest(path))


def sources():
    files = {}
    entries = []
    for key, parent, pivot, motion, names in parts:
        paths = ["src/sol/" + name + ".js" for name in names.split()]
        assert parent is None or parent in {p["id"] for p in entries}
        entries.append(
            dict(id=key, parent=parent, pivot=pivot, motion=motion, sources=paths)
        )
        files.update({s: digest(Path(s)) for s in paths})
    files.update(
        {
            s: digest(Path(s))
            for s in (
                "src/sol/orbital.css src/sol/fleetDeck.css tools/build.js tools/build-widget.js tools/widget-catalog.js "
                "tools/vector-sweep.js tools/orbit-sweep.js tests/vector.test.js tools/vector-browser.py "
                "tools/wing-record.py tools/check-widget.py tools/cloud-browser.py tools/sol-browser.py package-lock.json"
            ).split()
        }
    )
    return dict(
        parts=entries,
        sha256=files,
        provenance=[
            "Project art, fitted modular spacecraft and procedural geometry. No new texture or mesh service.",
            art,
            "See assets/NOTICE.txt and the repository credits for original assets.",
        ],
    )


def capture_frames(logs):
    images = []
    captures.mkdir(exist_ok=True)
    for key, source, title, note in shots:
        target = captures / (key + ".webp")
        output(
            "magick",
            str(logs / (source + ".png")),
            "-strip",
            "-thumbnail",
            "1440x1080>",
            "-quality",
            "87",
            str(target),
        )
        w, h = output("magick", "identify", "-format", "%w %h", str(target)).split()
        images.append(
            dict(
                name=key,
                title=title,
                note=note,
                source=source + ".png",
                path=str(target.relative_to(root)),
                width=int(w),
                height=int(h),
                **record(target),
            )
        )
    return images


def collect(logs, movie):
    game, compact = record(dist), record(page)
    tests = (logs / "tests.log").read_text()
    counts = {
        key: int(re.search(r"(?m)^.*?\b" + key + r" (\d+)\s*$", tests)[1])
        for key in ("tests", "pass", "fail", "cancelled", "skipped", "todo")
    }
    assert counts["tests"] == counts["pass"] > 0 and not any(
        counts[k] for k in ("fail", "cancelled", "skipped", "todo")
    )
    sweep, windows, epochs = [
        read(logs / (s + ".json")) for s in ("sweep", "windows", "epochs")
    ]
    assert sweep["approaches"] == sweep["cutoffs"] == 28 * sweep["sites"]
    assert len(sweep["battles"]) == 18 and len(sweep["examples"]) == 6
    assert len(sweep["crossings"]) == 4
    assert epochs["direct"] == windows["direct"] == 420
    assert len(windows["windows"]) == 3 and all(
        i["arrivals"] == i["attempts"] == 300 for i in windows["windows"]
    )
    assert epochs["assists"] == epochs["immediate"] + len(epochs["deferred"])
    runs = []
    for folder, names in (
        ("controls", controls),
        ("offline", offline + " " + ports),
        ("wells", wells),
    ):
        for name in names.split():
            row = read(logs / folder / (name + ".json"))
            assert (
                row["game"] == game["sha256"]
                and row["case"] == name
                and not row["errors"]
            ), name
            assert len(row["checks"]) >= 2 and (
                name.startswith(("offline", "quick")) or len(row["checks"]) >= 3
            ), name
            if folder == "controls":
                assert row["entry"]["rate"].startswith("↑" if "phone" in name else "↓")
                if not name.startswith("quick"):
                    assert row["result"]
            runs.append({k: v for k, v in row.items() if k not in ("captures", "game")})
    rebuild = read(logs / "rebuild.json")
    for filename, source in [
        ("dist/index.html", game),
        ("page/orbital-vanguard.html", compact),
    ]:
        copy = rebuild["bundles"][filename]
        assert copy["sha256"] == source["sha256"]
        assert copy["repeats"] == [source["sha256"]] * 2
    campaign = read(logs / "campaign/browser.json")
    assert (
        campaign["lunar_intercept"]
        and not campaign["outbound"]
        and not campaign["errors"]
    )
    assert campaign["build"] == game["sha256"]
    actions = len(campaign["actions"])
    visited = campaign["final"]["visited"]
    assert actions >= 69 and len(visited) == 21
    exchange = [read(logs / "exchange" / (f + ".json")) for f in ("fleet", "orbit")]
    for trial in exchange:
        assert (
            trial["sha256"] == game["sha256"]
            and trial["auth"] == "simulated"
            and trial["sameCheckpoint"]
            and trial["writes"]
        )
    widget = read(logs / "compact/page.json")
    assert (
        widget["sha256"] == compact["sha256"]
        and not widget["errors"]
        and compact["bytes"] < 262144
    )
    assert (logs / "compact.log").read_text().count(
        "Page flight plane, combat handoff and save isolation passed"
    ) == 2
    assert (logs / "compactCareer/page-ambush.png").exists()
    take = read(movie.parent / "take.json")
    assert take["game"] == game["sha256"] and not take["errors"] and not take["proof"]
    take["frames"] = len(take["frames"])
    assert round(take["duration"] * take["fps"]) == take["frames"]
    assert take["frames"] > 900 and take["chapters"][-1]["label"] == "DRILL COMPLETE"
    take["file"] = record(movie)
    versions = dict(
        node=output("node", "-v"),
        python=platform.python_version(),
        playwright=version("playwright"),
        chromium=campaign["browser"],
        **{
            package: read(Path("node_modules") / package / "package.json")["version"]
            for package in ("three", "esbuild")
        },
    )
    images = capture_frames(logs)
    write("parts.json", sources())
    write(
        "checks.json",
        dict(
            version=read(Path("package.json"))["version"],
            game=game,
            compact=compact,
            tools=versions,
            unit=counts,
            rebuilt=rebuild["bundles"],
            fleet=sweep,
            opening=windows,
            later=epochs,
            browsers=runs,
            campaign=dict(actions=actions, visited=visited, outbound=0, errors=0),
            exchange=exchange,
            page=dict(
                host=widget["host"],
                types=widget["play"],
                maxWriteBytes=max(widget["write_sizes"]),
                career=True,
            ),
            recording=take,
            captures=images,
            additionalSpend=0,
            humanPlaytest="pending",
            physicalDevices="pending",
        ),
    )


def report(d):
    f, w, e = d["fleet"], d["opening"], d["later"]
    demo = f["examples"][0]
    full, early = f["crossings"][:2]
    clock = round(demo["coverSeconds"])
    turns = sum(i["arrivals"] for i in w["windows"])
    engines = d["tools"]
    versions = ", ".join(f"{key} {v}" for key, v in engines.items())
    browser = {
        r.get("browser"): r.get("version") for r in d["browsers"] if r.get("browser")
    }
    film = d["recording"]
    guide = f"""# Orbital Vanguard {d["version"]} · Flight report

[Fly the Earth drill]({live}#ambush) · [Fly Earth to L1]({live}#orbit) · [Controls](../../../README.md#intercept-a-fleet) · [Measurements](checks.json)

![The approach plotted over Earth](captures/orbit.webp)

## Try this pass

Choose **Above**, **38°** and **Stern sweep**. Switch to **Edge on** to see height relative to the enemy plane. Launch and use **Next event** to reach the flip. Press **X** at the hold. Finish braking and engage. While you are hidden, press **Space** and queue a salvo and a strike. Repeat from **Below** with **Cut early**. Compare the direction and magnitude of the speed beside your altitude. The exercise leaves your career unchanged.

On the default Earth run, gravity turned the unpowered velocity vector by **{demo["bendDeg"]:.1f}°** before braking. Earth blocked the fleet's line of sight for **{clock // 60} min {clock % 60:02d} s** of simulated time. The two fully braked approaches reached **+{demo["heightKm"]:.1f} km** and **{f["examples"][1]["heightKm"]:.1f} km** relative to the enemy plane. Removing gravity during that coast put the ship **{demo["withoutGravityKm"]:,.0f} km** away from the burn point.

**Timing tip.** With no further orders in the default drill, cutting thrust at the first safe opportunity put the carrier across the plane after **{early["crossingSeconds"]:.2f} combat seconds**. The patrol still needed **{early["remainingCoverSeconds"]:.2f} seconds** to reacquire it. Completing the burn gave a slower crossing at **{full["crossingSeconds"]:.2f} seconds**, after detection. The sweep checks both directions. Boost and early hits can change that timing.

![Carrier and fleet at contact](captures/entry.webp)

The desktop captures below use a steeper 60° approach and a lower pass after showing the default plot. The recording keeps the 38° approach and completes the full burn.

## How the simulation works

- The orbit solver propagates three position and three velocity components in kilometres and seconds. The bodies follow inclined circular paths. Forces include the acceleration of the chosen origin. A swept surface test catches crossings between samples.
- For fleet approaches the planner chooses a staging orbit by reverse integration from the requested encounter. The carrier and patrol then fly forward. The ship turns without thrust, brakes over a finite interval and may shut down early. A missed crossing requires a new approach. A planet must physically block the sight line to provide cover.
- The battle frame translates with a freely falling reference. Its axes stay fixed at contact. Both the leader and the carrier convert into that frame. The simulation subtracts the reference acceleration, so free projectiles, ships, fighters, debris and ejection pods feel the difference in gravity across the formation.
- The dashed paths predict eight combat seconds of free fall. New thrust, guidance and impacts can take a ship off that forecast. An aft entry after cover delays detection for up to 5.8 combat seconds. A hit, proximity or boost can end that advantage.
- The game stages each intercept at a hostile site. It uses scripted celestial orbits, a compressed combat clock, enlarged ship models and a bounded tactical sector with automatic return thrust. The enemy formation is local to the encounter. Planetary atmospheres, mutual forces between massive bodies, finite propellant and uninterrupted interplanetary pursuit are outside this model. The compact Page uses the same integration and a smaller set of route controls.

## Measured checks

| Check | Observed result |
| --- | --- |
| Node | {d["unit"]["pass"]} passed, no failures or skips. Includes swept hits, orbit closure, tilted and retrograde motion, manual pitch and replanning, transfer and sensor timing. |
| Fleet planner | {f["approaches"]} combinations at {f["sites"]} gravity wells, each flown with a full burn and an early cutoff. {f["lateApproaches"]} later campaign entries, {len(f["hulls"])} hulls and {len(f["campaignFormations"])} hostile formations. |
| Independent comparison | A 4096-step Runge–Kutta integration independently sums the same attracting bodies in six cases. The Earth coast differed by {demo["referenceMissKm"] * 1e6:.3f} mm at brake ignition. |
| Coordinate conversion | Worst round trip for carrier or lead contact was {f["maxHandoffKm"]:.2e} km in position and {f["maxHandoffKmS"]:.2e} km/s in velocity. These measure conversion error only. |
| Combat | {len(f["battles"])} scripted victories in the gravity of Earth, Luna and Jupiter. Direct approaches and hidden stern entries exercise both signs of altitude and level flight. |
| Moving ports | {w["direct"]} ordered pairs on the opening date, {turns} additional departure windows, {f["bankedFlybys"]} banked assist checks. At later epochs {e["direct"]} direct plans and {e["assists"]} assists completed. {len(e["deferred"])} assists needed a later date. |
| Resolution | Halving the integration step changed the worst opening transfer by {w["worstRefinement"]["percent"]:.6f}% of its span. The 1 km and 1 m/s docking tolerances apply to the game's own integrator. |
| Units | A separate Bennu run checks speed below 1 cm/s and altitude in metres. Saturn and Io exercise the fully rendered approach and battle on larger bodies. |
| Desktop and touch | Chromium WebGL and Canvas runs. {len(d["browsers"])} browser scenarios including local-file launches in WebKit {browser["webkit"]} and Firefox {browser["firefox"]}. 14 viewport sizes include 320 × 568 and landscape. |
| Campaign | {d["campaign"]["actions"]} actions, {len(d["campaign"]["visited"])} locations, no outbound requests or recorded page errors. Separate career intercepts settle and persist through reload. |
| Save tests | A simulated account moved a fleet checkpoint and a port arrival to a fresh phone context. The {d["page"]["host"]} ran the compact flight exercise and a career encounter. No player account was used for these tests. |
| Build | Two fresh builds of each edition were byte-identical to their respective release files. |
| Recording | {film["frames"]} frames at {film["fps"]} fps, {film["duration"]:.1f} seconds. Browser input on a controlled clock with game audio and a caption strip. |

These are scripted checks on Linux with software rendering and emulated touch. The clip uses a controlled simulation clock. Physical device performance and human playtesting are pending. The next playtest is to ask a pilot to approach from below and choose the steeper crossing without advance instructions, then ask what told them they were behind the fleet.

## Build and reproduce

{versions}. The browser rig needs Python Playwright, Chromium at `/usr/bin/chromium` or `CHROMIUM`, and Playwright WebKit and Firefox. The gallery uses ImageMagick. Recording requires FFmpeg with drawtext. No new paid services or generation credits were used.

```sh
npm ci
npm run build
logs=scratch/vector/finalqa
mkdir -p "$logs"
npm test > "$logs/tests.log"
npm run test:inertia
npm run test:examples
node tools/vector-sweep.js > "$logs/sweep.json"
node tools/orbit-sweep.js --windows > "$logs/windows.json"
node tools/orbit-sweep.js --epochs > "$logs/epochs.json"
EVIDENCE="$logs" npm run test:rebuild
EVIDENCE="$logs/controls" python3 tools/vector-browser.py {controls}
EVIDENCE="$logs/wells" python3 tools/vector-browser.py {wells}
GAME_BROWSER=webkit EVIDENCE="$logs/offline" python3 tools/vector-browser.py offline-webkit offline-phone-webkit
GAME_BROWSER=firefox EVIDENCE="$logs/offline" python3 tools/vector-browser.py offline-firefox offline-phone-firefox
EVIDENCE="$logs/offline" python3 tools/orbit-browser.py {ports}
EVIDENCE="$logs/campaign" python3 tools/sol-browser.py --orbit
EVIDENCE="$logs/exchange" npm run test:vector-cloud
EVIDENCE="$logs/exchange" npm run test:orbit-cloud
EVIDENCE="$logs/compact" python3 tools/check-widget.py > "$logs/compact.log"
EVIDENCE="$logs/compactCareer" npm run test:vector-page >> "$logs/compact.log"
VECTOR_TAKE="$logs/movie" npm run record:vector
npm run review:vector -- --collect --package
```

Run `npm run review:vector` alone to regenerate this report and the local [review board](review.html) from the stored records. [Parts](parts.json) lists pivots, source files and hashes. [Brief](brief.json) records the starting version, hypothesis and acceptance criteria.

| Build | SHA-256 |
| --- | --- |
| Standalone | `{d["game"]["sha256"]}` |
| Compact | `{d["compact"]["sha256"]}` |
| Recording | `{film["file"]["sha256"]}` |

## Flight gallery

"""
    for image in d["captures"]:
        if image["name"] not in ("orbit", "entry"):
            guide += f"**{image['title']}** — {image['note']}\n\n![{image['title']}]({image['path']})\n\n"
    guide += f"{art}. Adapted sky and surface maps. [Art notices](../../../assets/NOTICE.txt).\n"
    (root / "report.md").write_text(guide)


def board(d, local=False):
    link = "index.html" if local else live
    items = []
    for i, row in enumerate(d["captures"], 1):
        path = row["path"]
        assert digest(root / path) == row["sha256"]
        label = escape(row["title"])
        layout = "portrait" if row["height"] > row["width"] else ""
        items.append(f"""<figure class="{layout}">
<a href="{path}"><img src="{path}" width="{row["width"]}" height="{row["height"]}" alt="{label}"></a>
<figcaption><h2><span>{i:02}</span>{label}</h2><p>{escape(row["note"])}</p></figcaption></figure>""")
    f = d["fleet"]
    link2 = (
        '<a href="Flight recording.mp4">Watch the flight</a>'
        if local
        else '<a href="report.md">Read the flight report</a>'
    )
    return (
        """<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Orbital Vanguard · Flight review</title>
<style>
*{box-sizing:border-box}body{margin:auto;max-width:1480px;padding:3.5vw;font:16px/1.5 system-ui,sans-serif;color:#e8f5ff;background:#030914}
header{padding:2vw 0 2.5rem}small,h2 span{font:600 .85rem ui-monospace,monospace;color:#76dffc;text-transform:uppercase;letter-spacing:.1em}
h1,h2,p,figure{margin:0}h1{font-size:clamp(2.1em,5vw,4.8em);letter-spacing:-.043em;line-height:1.15;margin:.22em 0}
header p{max-width:66ch;font-size:clamp(1em,1.45vw,1.28em)}p,footer{color:#b2c9df}
nav{display:flex;gap:12px;flex-wrap:wrap;margin:1.6rem 0 0}
nav a{padding:.68rem 1rem;color:#ccedff;border:1px solid #467590;border-radius:4px;text-decoration:none;font-weight:650}
nav a:first-child{color:#0a121b;background:#ff9c50;border-color:#ff9c50}a:focus-visible,a:hover{outline:2px solid #8ad9ff;outline-offset:4px}
main{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:1.5rem}
figure{grid-column:span 2;min-width:0}figure.portrait{grid-column:span 1}
img{display:block;width:100%;height:auto;border:1px solid #28455a;background:#030913}
figcaption{margin-top:.7em}h2{font-size:1.08rem}h2 span{margin-right:.72em}figcaption p{font-size:.94em}
footer{margin:3em 0 1.8em;padding-top:1.4em;border-top:1px solid #294359;font-size:.88em;overflow-wrap:anywhere}footer p{margin-bottom:1em}
@media(max-width:860px){main{grid-template-columns:1fr 1fr;gap:1.1rem}}
@media(max-width:500px){header{padding-top:24px}main{grid-template-columns:1fr}figure{grid-column:span 1}figure.portrait img{max-width:310px;margin:auto}}
</style>"""
        + f"""
<header><small>Orbital Vanguard &nbsp; / &nbsp; Flight school &nbsp; {d["version"]}</small>
<h1>Intercept a fleet</h1>
<p>Start above Earth. Let the planet turn your course, then flip and burn to arrive behind the fleet. Try again from below and cut thrust early to cross the plane faster.</p>
<nav><a href="{link}#ambush">Fly the intercept</a><a href="{link}#orbit">Practice a lunar flyby</a>{link2}</nav></header>
<main>{"".join(items)}</main>
<footer><p>{f["approaches"]} approach settings at {f["sites"]} gravity wells, each with two braking choices. These images come from scripted desktop and touch runs. Open an image to see the full frame.</p>
<p>Build SHA-256 &nbsp; {d["game"]["sha256"]}</p>{art} · Adapted sky and surface maps.</footer></html>
"""
    )


def package(d, movie):
    assert record(dist) == d["game"] and record(movie) == d["recording"]["file"]
    copyfile(dist, stem + ".html")
    copyfile(movie, stem + ".mp4")
    with ZipFile(stem + ".zip", "w", compression=ZIP_DEFLATED, compresslevel=6) as z:
        z.write(dist, "index.html")
        z.write(movie, "Flight recording.mp4")
        z.write("assets/NOTICE.txt", "Credits.txt")
        z.writestr("Flight guide.html", board(d, True))
        z.writestr(
            "Launch drill.html",
            '<!doctype html><meta charset="utf-8"><title>Fleet intercept</title><meta http-equiv="refresh" content="0;url=index.html#ambush"><a href="index.html#ambush">Launch the fleet drill</a>',
        )
        for image in d["captures"]:
            z.write(root / image["path"], image["path"])
        z.writestr(
            "Read me.txt",
            """Orbital Vanguard · 3D fleet intercepts

Extract this folder before playing. Open Launch drill.html for training, index.html for the campaign or Flight guide.html for the gallery and flight recording.

Choose Above or Below and Stern sweep. Use Next event until the clock holds.
Press X or tap Flip & burn. Try Cut early for a faster crossing.
Engage fleet. Pause with Space and queue a salvo and a strike before the enemy detects you. Resume with Space.
For a silent crossing, fly the 38° Earth exercise, cut at the first opportunity and hold fire. At 1× speed the plane crossing takes about five seconds. Try it again with a full burn.
Compare Head-on to see what happens without planetary cover.

In the campaign press I at a hostile site to plot an intercept.
Press G on a selected route to open the orbital transfer planner.

This offline copy stores progress in your browser. A different file or device may use a separate save. Use Menu and Cloud saves to export a backup or import an existing campaign. Flight school never changes your campaign.
""",
        )
    with ZipFile(stem + ".zip") as z:
        assert z.testzip() is None
        assert sha256(z.read("index.html")).hexdigest() == d["game"]["sha256"]
        assert (
            sha256(z.read("Flight recording.mp4")).hexdigest()
            == d["recording"]["file"]["sha256"]
        )


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--collect", action="store_true")
    p.add_argument("--package", action="store_true")
    p.add_argument("--logs", type=Path, default=Path("scratch/vector/finalqa"))
    args = p.parse_args()
    movie = args.logs / "movie/film" / (stem + ".mp4")
    if args.collect:
        collect(args.logs, movie)
    data = read(root / "checks.json")
    if sources() != read(root / "parts.json"):
        print(
            "Source files changed since capture. See parts.json for the reviewed versions."
        )
    report(data)
    (root / "review.html").write_text(board(data))
    if args.package:
        package(data, movie)
    print("Reviewed", data["version"], data["game"]["sha256"])


if __name__ == "__main__":
    main()
