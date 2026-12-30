"""Rebuild the local flight comparison from the checked-in measurements.

Use --collect only after running the tests and recording described in report.md.
The collector rejects missing readings, mixed builds and incomplete recordings.
"""

from pathlib import Path
from html import escape
import base64
import hashlib
import json
import re
import subprocess
import sys

dest = Path("game-dev/slices/inertia")
scratch = Path("scratch/vector")
captures = dest / "captures"
brief = json.loads((dest / "brief.json").read_text())
game = Path("dist/index.html")
widget = Path("page/orbital-vanguard.html")
film = scratch / "film/Orbital-Vanguard-Drift-Run.mp4"
base = "https://mixers28.github.io/scifi/"
cases = {
    "final-3d": "drill-phone drill combat",
    "final-lite": "layout-lite layout-combat-lite drill-phone-lite input-lite input-phone-lite menu-lite seed-lite combat-phone-lite drill-reduced-lite",
    "firefox": "drill-phone-offline-lite input-lite",
    "webkit": "drill-phone-offline-lite input-lite",
}


def read(file):
    return json.loads(file.read_text())


def output(file, data):
    (dest / file).write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n")


def digest(file):
    return hashlib.sha256(file.read_bytes()).hexdigest()


def file_record(file):
    return dict(path=str(file), sha256=digest(file), bytes=file.stat().st_size)


def sources():
    entries = [
        (
            "carrier",
            None,
            "Model center",
            "Translate in X, Y and Z. Yaw and pitch in the encounter frame.",
            "model.js sol/stockArrays.js sol/fittings.js sol/bodies.js sol/modules3d.js sol/balance.js",
        ),
        (
            "drive",
            "carrier",
            "Surviving engine bells and fore and aft verniers",
            "Axial drive, trim and opposed jets. Halt angular motion with counter-thrust.",
            "sol/helm.js sol/inertialView.js sol/flight.js",
        ),
        (
            "contact",
            "carrier",
            "Section pivots and panel spans",
            "Rebuild the envelope when modules detach. Exchange a normal impulse with the other body.",
            "sol/contact.js sol/damage.js sol/lifeboat.js",
        ),
        (
            "scene",
            None,
            "Local encounter origin",
            "Rotate the wreck and translate the deposits. Follow the hull position through a flip.",
            "sol/volume.js sol/orbitSky.js sol/tactical.js sol/lite.js",
        ),
        (
            "instruments",
            "scene",
            "Camera projection and flight deck",
            "Mark the nose, coasting path, predicted stop and incoming contact.",
            "sol/navConsole.js sol/navConsole.css sol/edgeMarkers.js sol/sortie.js sol/sortieStyle.css sound.js",
        ),
        (
            "drill",
            "scene",
            "Encounter restart point",
            "Burn, coast, turn, rendezvous and reset using a clean copy of the flagship.",
            "sol/drift.js sol/index.js sol/panels.js sol/widget.js sol/widget.css",
        ),
    ]
    items = [
        dict(
            id=k,
            parent=parent,
            pivot=pivot,
            motion=motion,
            sources=[file_record(Path("src") / name) for name in files.split()],
        )
        for k, parent, pivot, motion, files in entries
    ]
    return dict(
        parts=items,
        coordinates=brief["axes"],
        references=brief["references"],
        provenance="Existing Orbital Vanguard meshes, materials, effects and audio plus procedural steering, collision and navigation graphics. No new external game assets.",
    )


def browser_runs(build):
    result = []
    for folder, names in cases.items():
        for name in names.split():
            f = scratch / folder / (name + ".json")
            record = read(f)
            assert record["game"] == build and record["name"] == name and not record["errors"], f
            checks = record["checks"]
            layout = record["layout"]
            assert layout and not any(row["flag"] for row in layout), f
            if name.startswith("layout"):
                assert len(layout) == 15
                if name == "layout-lite":
                    assert all([mark["s"] for mark in row["marks"]] == ["WRECK"] for row in layout)
            elif "combat" in name:
                assert checks["combat"] and checks["coast"] > 0
            elif "input" in name:
                assert (
                    checks["hold"] > 0
                    and all(checks[key] for key in ["pitch", "pause", "manualBrake", "campaignUntouched"])
                    and checks["cameras"] == 3
                )
            else:
                assert checks["coast"] > 0 and all(
                    checks[key] for key in ["zero", "matched", "retry", "campaignUntouched"]
                )
            assert (
                record["steps"] > 0
                and record["screens"]
                and all((f.parent / s).exists() for s in record["screens"])
            )
            data = {k: record[k] for k in ("browser", "version", "name", "camera", "checks", "steps")}
            data["viewports"] = [[d["w"], d["h"]] for d in layout]
            data["markers"] = sum(len(row.get("marks", [])) for row in layout)
            result.append(data)
    return result


def recording(build):
    take = read(scratch / "film/take.json")
    assert take["game"] == build and not take["errors"] and not take["proof"]
    frames = take.pop("frames")
    meta = read_media(film)
    assert len(meta["chapters"]) == len(take["chapters"]) == 8
    video, audio = meta["streams"][:2]
    assert video["codec_name"] == "h264" and audio["codec_name"] == "aac"
    assert int(video["nb_frames"]) == len(frames) > 500
    assert abs(float(video["duration"]) - take["duration"]) < 0.01
    assert any(row.get("value") == "Velocity matched" for row in take["checks"])
    assert "Impact at" in take["checks"][-1]["value"]
    take.update(
        file=file_record(film),
        frameCount=len(frames),
        size=[video["width"], video["height"]],
        audio=audio["codec_name"],
    )
    chapters = {c["label"]: c["frame"] for c in take["chapters"]}
    # Reference chapter boundaries so that a different recording can spend
    # longer at an approach waypoint without losing the collision frame.
    stills = {
        "burn": ("COAST", -6),
        "coast": ("COAST", 17),
        "flip": ("FLIP", 19),
        "retro": ("FLIP", 36),
        "dock": ("SECOND RUN", -69),
        "warning": ("CONTACT", -16),
        "impact": ("CONTACT", 1),
    }
    captures.mkdir(parents=True, exist_ok=True)
    images = {
        k: film.parent / frames[chapters[chapter] + offset - 1] for k, (chapter, offset) in stills.items()
    }
    images.update(
        phone=scratch / "final-3d/drill-phone-flip.png",
        combat=scratch / "final-3d/combat-coast.png",
        lite=scratch / "final-lite/drill-phone-lite-flip.png",
    )
    take["captures"] = {}
    for key, path in images.items():
        out = captures / (key + ".webp")
        subprocess.run(["magick", str(path), "-strip", "-quality", "87", str(out)], check=True)
        take["captures"][key] = dict(frame=path.name, **file_record(out))
    return take


def read_media(path):
    return json.loads(
        subprocess.check_output(
            ["ffprobe", "-v", "error", "-show_chapters", "-show_streams", "-of", "json", str(path)]
        )
    )


def render_overlay():
    from browser import chrome, sync_playwright

    path = scratch / "hull.js"
    subprocess.run(
        ["node_modules/.bin/esbuild", "tools/inertia-overlay.js", "--bundle", f"--outfile={path}"],
        check=True,
    )
    old = read(scratch / "prior-bounds.json")["hulls"][2]
    errors = []
    with sync_playwright() as pw:
        b = chrome(pw)
        p = b.new_page()
        p.on("pageerror", lambda err: errors.append(str(err)))
        p.add_script_tag(path=path)
        view = p.evaluate("(points)=>window.contactView(points)", old["points"])
        b.close()
    assert not errors and view["ship"] == old["name"] == "Colossus"
    url = view.pop("image")
    assert url.startswith("data:image/webp;base64,")
    binary = base64.b64decode(url.split(",")[1])
    assert len(binary) > 10000
    for x, y, r in view["previous"] + view["current"]:
        assert r < x < view["width"] - r and r < y < view["height"] - r, (x, y, r)
    (scratch / "colossus.webp").write_bytes(binary)
    view["game"] = digest(game)
    view["baseline"] = digest(scratch / "prior-bounds.json")
    (scratch / "overlay.json").write_text(json.dumps(view, indent=2))
    print(view["ship"], len(view["previous"]), len(view["current"]), len(binary))


def collect():
    test = (scratch / "finaltests.log").read_text()
    counts = {k: int(v) for k, v in re.findall(r"ℹ (tests|pass|fail|cancelled|skipped|todo) (\d+)", test)}
    assert counts["tests"] == counts["pass"] > 0 and not any(
        counts[k] for k in ("fail", "cancelled", "skipped", "todo")
    )
    examples = (scratch / "examples-final.log").read_text()
    assert "09-Formation" in examples and '"rank": "Captain"' in examples and '"end": 614' in examples
    after = read(scratch / "current.json")
    before = read(scratch / "old.json")
    assert after["dt"] == before["dt"] == 1 / 60 and after["coastSpeed"] == before["coastSpeed"] == 99
    assert after["coastDeltaV"] == before["coastDeltaV"] == 0
    assert after["bow"]["gap"] > after["beam"]["gap"] and after["bow"]["rock"] > 0
    sweep = read(scratch / "final-sweep.json")
    n = len(sweep["hulls"])
    assert n >= 16 and sweep["practice"] == sweep["work"] == 3 * n and sweep["contacts"] == 0
    assert sweep["stops"] == 11 * n and sweep["peakError"] < 0.001 and sweep["hz"] == 60
    assert all(
        h["geometry"]["surfaceError"] < 5 and max(r["slip"] for r in h["runs"]) <= 4 for h in sweep["hulls"]
    )
    rig = read(scratch / "prior-bounds.json")
    rig["commit"] = brief["contactBaseline"]
    assert rig["poses"] == sweep["poses"] and len(rig["poses"]) == 10
    assert sweep["poseCount"] == len(rig["poses"]) * n and len(rig["hulls"]) == 4
    for i, h in enumerate(sweep["hulls"]):
        geom = h["geometry"]
        assert len(geom["poseErrors"]) == len(rig["poses"]) and max(geom["poseErrors"]) == geom["peakError"]
        assert geom["peakError"] < (5 if i < 4 else 6.5)
        if i < 4:
            prior = rig["hulls"][i]
            assert prior["name"] == h["name"] and prior["peakError"] == max(prior["poseErrors"])
            assert geom["peakError"] < prior["peakError"]
    compact = read(scratch / "widget/page.json")
    assert compact["sha256"] == digest(widget) and compact["bytes"] <= 262144
    compact_log = (scratch / "widget.log").read_text()
    assert all(
        msg in compact_log
        for msg in ["Drift run, return to map", "Sol liberated", "recovered a live ejection"]
    )
    build = file_record(game)
    cloud = read(scratch / "cloud/test.json")
    assert cloud["sha256"] == build["sha256"] and cloud["writes"] and not cloud["errors"]
    assert "PASS [[" in (scratch / "cloud.log").read_text()
    assert digest(game) in (scratch / "release.sha").read_text()
    result = dict(
        build=build,
        compact=file_record(widget),
        sandbox=compact["host"],
        prior=brief["baseline"],
        priorBounds=rig,
        tests=counts,
        sync=dict(
            auth=cloud["auth"],
            database=cloud["database"],
            writes=len(cloud["writes"]),
            browser=cloud["browser"],
        ),
        checks=[
            dict(
                kind="fixed-step comparison",
                status="passed",
                runner="tools/motion-compare.js",
                evidence="before, after",
            ),
            dict(
                kind="mesh bounds, overlaid contact spheres, rendezvous, recovery and stopping",
                status="passed",
                runner="tools/inertia-sweep.js and tools/inertia-overlay.js",
                evidence="sweep, priorBounds, overlay",
            ),
            dict(
                kind="compiled controls, layout and save isolation",
                status="passed",
                runner="tools/inertia-browser.py",
                evidence="browsers",
            ),
            dict(
                kind="campaign fixtures, cloud simulation and compact edition",
                status="passed",
                runner="npm run test:examples, npm run test:cloud, tools/check-widget.py",
                evidence="examples, compact, sandbox, sync, tests",
            ),
            dict(
                kind="visual review",
                status="inspected",
                runner="tools/wing-record.py --drift",
                evidence="movie.captures",
            ),
            dict(
                kind="human playtesting",
                status="pending",
                evidence="Try a slow-turning hull with the same brake point.",
            ),
        ],
        before=before,
        after=after,
        sweep=sweep,
        examples="Replayed formation, salvage, repair, wing and pilot checkpoints through the captain promotion.",
        browsers=browser_runs(build["sha256"]),
        movie=recording(build["sha256"]),
        node=subprocess.check_output(["node", "--version"], text=True).strip(),
        three=read(Path("node_modules/three/package.json"))["version"],
        python=sys.version.split()[0],
        additionalSpendUSD=0,
    )
    view = read(scratch / "overlay.json")
    assert view["game"] == build["sha256"] and view["baseline"] == digest(scratch / "prior-bounds.json")
    assert len(view["current"]) == sweep["hulls"][2]["geometry"]["proxies"]
    assert len(view["previous"]) == len(rig["hulls"][2]["points"])
    path = captures / "colossus.webp"
    path.write_bytes((scratch / "colossus.webp").read_bytes())
    result["overlay"] = dict(**view, file=file_record(path))
    output("parts.json", sources())
    output("checks.json", result)


def comparison(data):
    a, b = data["before"], data["after"]
    rows = [
        ("Unpowered travel in 1 s at 99 u/s", "coastDistance", "u"),
        ("Speed lost in that second", "coastDeltaV", "u/s"),
        ("First lateral acceleration with boost held", "lateralFirstStep", "u/s²"),
        ("Boost spent on that first step", "boostCostTurning", "points"),
        ("Speed after a 2.2 s main burn", "speedAfter2p2s", "u/s"),
        ("Braking acceleration with the nose still forward", "reverseWhilePointingForward", "u/s²"),
        ("Time until main braking exceeds 70%", "secondsToMainBrake", "s"),
        ("Time to stop from 99 u/s", "secondsToStop", "s"),
        ("Travel during that stop", "stopRun", "u"),
    ]

    def value(v, unit):
        return f"{v:.2f}".rstrip("0").rstrip(".") + " " + unit

    table = [(title, value(a[k], unit), value(b[k], unit)) for title, k, unit in rows]
    for name, key in [("Bow first", "bow"), ("Broadside", "beam")]:
        table.append(
            (name + " · ship center to rock surface", value(a[key]["gap"], "u"), value(b[key]["gap"], "u"))
        )
        table.append(
            (
                name + " · rock velocity along the approach",
                value(a[key]["rock"], "u/s"),
                value(b[key]["rock"], "u/s"),
            )
        )
    return table


def report(data):
    sw = data["sweep"]
    hud = data["browsers"]
    film = data["movie"]
    tests = data["tests"]["pass"]
    versions = ", ".join(
        dict.fromkeys(
            ("WebKit" if b["browser"] == "webkit" else b["browser"].capitalize()) + " " + b["version"]
            for b in hud
        )
    )
    peak = max(h["geometry"]["surfaceError"] for h in sw["hulls"])
    rig = data["priorBounds"]
    source = rig["commit"]
    angled = max(h["geometry"]["peakError"] for h in sw["hulls"])
    previous = max(h["peakError"] for h in rig["hulls"])
    stock = max(h["geometry"]["peakError"] for h in sw["hulls"][:4])
    slips = max(r["slip"] for h in sw["hulls"] for r in h["runs"])
    table = "\n".join("| " + " | ".join(row) + " |" for row in comparison(data))
    fleet = "\n".join(
        f"| {h['name']} | {h['thrust']:g} | {h['standardStop']['turn']:.2f} | {h['standardStop']['seconds']:.2f} | {h['standardStop']['distance']:.1f} | {h['geometry']['surfaceError']:.2f} | {h['geometry']['peakError']:.2f} |"
        for h in sw["hulls"]
    )
    cases_script = "\n".join(
        f"{'GAME_BROWSER=' + folder + ' ' if folder in ['firefox', 'webkit'] else ''}EVIDENCE=scratch/vector/{folder} python3 tools/inertia-browser.py {names}"
        for folder, names in cases.items()
    )
    baseline = data["prior"]["commit"]
    return f"""# Orbital Vanguard · Drift run

[Fly the exercise]({base}#drift) · [View the sequence offline](review.html) · [Check the measurements](checks.json) · [Inspect the components](parts.json)

[![A turn through the pass with the main drive off](captures/coast.webp)]({base}#drift)

## Try the maneuver

Open **Menu → Drift run**. The exercise uses a pristine copy of your flagship. The 65-second clock starts on movement. Retry or return to the bridge without spending materials, changing crew or advancing the date.

1. Hold **W** to reach the indicated speed, then release. On touch, **Start burn** cuts thrust at the goal. **N** or **Cut** cancels the current order and altitude hold.
2. Turn with **A/D** as you coast for a second. The white chevron follows the nose. The blue dots mark half-second intervals along the flight path.
3. **X** or **Flip & burn** turns the bow against your velocity and fires the main drive. The cross marks the predicted stop in clear space.
4. Tap **Approach** or fly alongside the rotating wreck. Hold within 64 game units of its surface with a velocity difference of at most 4 u/s for 1.6 seconds. A stationary ship will slip away.
5. Choose **Fly again** and angle toward the near rock. The contact countdown shows how soon the current path will intersect it. The contact message names the struck section. Only combat applies collision damage.

Campaign sorties start with camera-relative steering. **Helm** or **Y** toggles direct control. **W/S** apply main or reverse thrust. **A/D** turn, **↑/↓** pitch and **←/→** slide. **Shift** boosts the main drive. **E/Q** change altitude and **Z** returns to the plane. **V** cycles the camera, **Space** pauses and **Esc** opens flight options.

## Identical inputs on Leviathan-L

The comparison runs the public Flight simulation at 60 Hz against commit [`{baseline[:8]}`](https://github.com/Mixers28/scifi/commit/{baseline}) and the updated build. A fresh carrier burns forward for 45 steps with no obstacles, coasts for 60 and brakes below 0.1 u/s. Independent runs sample the first boosted sideways order and 132 steps of forward thrust. For each contact, a carrier moving at 90 u/s approaches a stationary radius-45 rock on the X axis, first bow-on, then rotated 90°. Readings are from the first tick with an impulse.

| Measured quantity | Previous | Inertial flight |
|---|---:|---:|
{table}

The original carrier already coasted. The largest handling change is how far it travels while turning to brake. Side jets now have less authority than the drive. A body can pass closer to a panel than to the bow. A loose asteroid takes some momentum and can change the next firing lane.

## Ship measurements

[Compare the Colossus panels and contact spheres](review.html#contacts) in the offline guide. The diagram uses a single orthographic render of the flight model. Each ring projects a 3D contact sphere through that camera. Use **Ship only**, **Previous** and **Current** to switch views. Projected overlap alone does not prove contact because the screen hides depth.

Each stop starts at 99 u/s with the nose pointing along the velocity vector, no cargo, no extra boost and clear space. Turn is time spent aligning before braking. Stop time includes the turn. The game uses local units and game seconds.

| Ship | Thrust (u/s²) | Turn (s) | Stop (s) | Travel (u) | Level error (u) | Worst of 10 poses (u) |
|---|---:|---:|---:|---:|---:|---:|
{fleet}

The geometry check rotates the Three.js mesh, mounted guns and contact spheres into ten yaw and pitch combinations per ship. It compares the six faces of the axis-aligned boxes that enclose the model and the spheres. The columns show the largest face mismatch in level flight and across all ten poses. Light sprites and exhaust are excluded. Across {sw["poseCount"]} checks the worst error was {peak:.3f} u in level flight and {angled:.3f} u overall. This checks outer dimensions. A sphere can still extend into a gap between struts or miss a thin edge.

On the four stock carriers, the worst mismatch across the same poses fell from {previous:.3f} u on the [earlier contact model](https://github.com/Mixers28/scifi/commit/{source}) to {stock:.3f} u. A level check alone missed the tilted panel tips. The collision model now reads the same array positions and angles as the renderer. The Phalanx ring, Nomad side hulls and tapered bows have additional contact points. The measurements include every pose in degrees under `sweep.poses`, with corresponding errors under `sweep.hulls[].geometry.poseErrors` and `priorBounds.hulls[].poseErrors`.

## What ran

- **Simulation.** {tests} tests passed with zero failures and zero skipped. The earlier build passed {data["prior"]["tests"]}. The campaign replay reached the two-ship formation and the pilot replay reached Captain. Save formats stayed the same. Some earned outcomes changed because cover moves.
- **Course and work.** {sw["practice"]} guided runs on {len(sw["hulls"])} hulls with input delays of 0, 50 and 120 ticks. Worst final velocity difference was {slips:.3f} u/s. {sw["work"]} jobs included mining, stationary salvage and moving salvage. Together these posted {sw["contacts"]} impacts at or above 18 u/s. The separate contact exercises intentionally hit the rock.
- **Prediction.** {sw["stops"]} stops across the fleet, including pitch, spin, extra load and partial boost. Largest endpoint error was {sw["peakError"]:.4f} u. This measures agreement with the controller in unobstructed space. It does not validate a real spacecraft.
- **Browser.** {len(hud)} recorded control or layout cases in {versions}. Chromium exercised WebGL with SwiftShader and the software fallback. The two 15-size sweeps tested controls and projected labels from 320 × 568 through 1440 × 900. WebKit and Firefox opened the local HTML file. A separate test ran the compact edition in the {data["sandbox"]} and verified a return to the chart with the test campaign unchanged. The cloud test used the local worker and isolated profiles.
- **Visual inspection.** Checked the coast, retrograde burn, rendezvous, warning, contact and portrait controls. The recorded WebGL run used synthetic keyboard and pointer input at {film["fps"]} captured frames per second, {film["frameCount"]} frames in {film["duration"]:.2f} s, including the second pass. This is a capture setting. No hardware frame-rate claim is made.
- **Scope.** The local model integrates three axes of translation, yaw and pitch. Attitude stabilization is automatic. The camera can orbit freely. Roll is cosmetic. A powered return keeps the flagship in the mission area. AI vessels still use simpler guidance. Surface contact, spin, restitution and damage are approximations. The three-second warning assumes constant velocities and current attitudes. The strategic map retains its existing simplified orbits.
- **Playtest pending.** A person still needs to judge timing and readability on their own hardware. Try the same brake point with Leviathan-L and Breakwater. Can you tell when to turn without watching the speed number? Try the touch controls with two thumbs.
- **Cost.** No additional asset purchases or paid generation. Existing game art, procedural code, local simulation and recordings were used.

## Reproduce

Run from the repository root. The measured setup used Node {data["node"]}, Three.js {data["three"]}, Python {data["python"]}, Playwright, Chromium, Firefox, WebKit, FFmpeg and ImageMagick. Set `CHROMIUM` to the browser executable if it is outside `/usr/bin/chromium`. Browser checks use temporary profiles. Only run the archive comparison with the baseline commit available.

```sh
set -e
npm ci
mkdir -p scratch/vector/base
npm run build
sha256sum dist/index.html page/orbital-vanguard.html > scratch/vector/release.sha
npm run build
sha256sum --check scratch/vector/release.sha
npm test > scratch/vector/finaltests.log
npm run test:examples > scratch/vector/examples-final.log
git archive {baseline} src examples package.json | tar -xf - -C scratch/vector/base
node tools/motion-compare.js scratch/vector/base > scratch/vector/old.json
node tools/motion-compare.js > scratch/vector/current.json
mkdir -p scratch/vector/rig/tools
git archive {source} src examples package.json | tar -xf - -C scratch/vector/rig
cp tools/inertia-sweep.js scratch/vector/rig/tools/
node scratch/vector/rig/tools/inertia-sweep.js --stock-bounds > scratch/vector/prior-bounds.json
node tools/inertia-sweep.js > scratch/vector/final-sweep.json
npm run review:drift -- --overlay
{cases_script}
EVIDENCE=scratch/vector/cloud npm run test:cloud > scratch/vector/cloud.log
EVIDENCE=scratch/vector/widget python3 tools/check-widget.py > scratch/vector/widget.log
npm run record:drift
npm run review:drift -- --collect
```

`npm run review:drift` alone regenerates this report and the local review board from the retained measurements and stills. The full movie and generated game stay outside Git. A fresh recording may differ by a few frames as the browser presents the button presses.

| Output | Bytes | SHA-256 |
|---|---:|---|
| Offline game | {data["build"]["bytes"]} | `{data["build"]["sha256"]}` |
| Compact game | {data["compact"]["bytes"]} | `{data["compact"]["sha256"]}` |
| Flight recording | {film["file"]["bytes"]} | `{film["file"]["sha256"]}` |
"""


def board(data):
    sw = data["sweep"]
    view = data["overlay"]

    def rings(key):
        return "".join(f'<circle cx="{x}" cy="{y}" r="{r}"/>' for x, y, r in view[key])

    stills = [
        (
            "burn",
            "Burn",
            "The main engines fire along the nose. Release thrust as the carrier enters the pass.",
        ),
        (
            "coast",
            "Coast",
            f"The carrier rotates while its velocity stays at {escape(data['movie']['checks'][0]['speed'])}. The dotted line still follows the original path.",
        ),
        (
            "flip",
            "Flip",
            "The nose swings past the direction of travel. No main thrust is applied until the ship faces into the drift.",
        ),
        ("retro", "Brake", "The stern now points down the flight path. A main burn removes speed."),
        (
            "dock",
            "Match",
            "The wreck is moving. The green ring fills while both hulls stay within range and their velocity difference is at most 4 u/s.",
        ),
        (
            "warning",
            "Warning",
            "On the second run the current course intersects the rock. A countdown marks the predicted impact.",
        ),
        (
            "impact",
            "Contact",
            "The bow takes the first impulse at the autocannon. Momentum passes into the rock and the flagship changes course.",
        ),
    ]
    sequence = "".join(
        f"""<input type="radio" name="phase" id="{k}" {"checked" if k == "coast" else ""}>
<label for="{k}"><span>0{i + 1}</span>{title}</label>
<figure><img src="captures/{k}.webp" width="{data['movie']['size'][0]}" height="{data['movie']['size'][1]}" alt="{text}">
<figcaption>{text}</figcaption></figure>"""
        for i, (k, title, text) in enumerate(stills)
    )
    peak = max(h["standardStop"]["distance"] for h in sw["hulls"])
    rows = ""
    for hull in sorted(sw["hulls"], key=lambda h: h["standardStop"]["distance"]):
        rec = hull["standardStop"]
        rows += f"""<tr><th scope="row">{escape(hull["name"])}</th>
<td class="bar"><i style="width:{100 * rec["distance"] / peak:.1f}%"></i></td>
<td>{rec["distance"]:.1f} u</td><td>{rec["seconds"]:.2f} s</td></tr>"""
    comparison_rows = "".join(
        "<tr><th scope='row'>" + row + "</th><td>" + a + "</td><td>" + b + "</td></tr>"
        for row, a, b in comparison(data)
    )
    return f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Drift run · Orbital Vanguard</title>
<style>
*{{box-sizing:border-box}}
html{{background:#060e19;color:#eef5fa;font:16px/1.5 system-ui,sans-serif;--ice:#89e8fa;--warm:#ff954d;--line:#26394d;color-scheme:dark}}
body{{max-width:1170px;padding:24px clamp(16px,4vw,60px) 66px;margin:auto}}
header,footer,.split,.phones{{display:flex;align-items:center;justify-content:space-between;gap:18px;flex-wrap:wrap}}
header,footer{{padding:1em 0;border-block:1px solid var(--line)}}
.kicker,header,footer,label{{font:600 .79rem/1.5 ui-monospace,monospace;letter-spacing:.09em;text-transform:uppercase}}
header,.kicker,label span{{color:var(--warm)}}a{{color:var(--ice);text-underline-offset:4px}}
header a{{background:var(--warm);color:#070e17;padding:10px 17px;text-decoration:none}}
h1,h2{{line-height:1.08;letter-spacing:-.04em;margin:0}}
h1{{font-size:clamp(3.1rem,7.2vw,6.1rem);margin-top:.48em}}
h2{{font-size:clamp(1.65rem,3.3vw,2.35rem);margin-top:10px}}
p,figcaption{{color:#bbcadc;max-width:72ch}}.intro{{font-size:clamp(1rem,2vw,1.25rem);margin:1em 0 1.7em}}
section{{margin-top:3.25rem;padding:1.45rem 0;border-top:1px solid var(--line)}}
input{{position:absolute;opacity:0;pointer-events:none}}
.shots{{display:flex;gap:6px;flex-wrap:wrap}}
.drawing{{position:relative;flex:0 0 100%;background-color:#081525;background-image:linear-gradient(#13243a 1px,transparent 1px),linear-gradient(90deg,#13243a 1px,transparent 1px);background-size:6.944% 14.205%;overflow:hidden}}
.drawing svg{{position:absolute;inset:0;width:100%;height:100%}}
.drawing g{{display:none;stroke:currentColor;fill:currentColor;fill-opacity:.09}}
.drawing circle{{vector-effect:non-scaling-stroke;stroke-width:1.6px}}
#prior:checked~.drawing .prior{{display:block;color:#ffae53;stroke-dasharray:5 3}}
#present:checked~.drawing .present{{display:block;color:#68f5ff}}
#prior:checked+label{{background:#ffae53}}
#contacts .note{{margin-bottom:0}}
label{{cursor:pointer;flex:1 1 auto;padding:13px 10px;min-height:44px;letter-spacing:.03em;text-align:center;background:#112233}}label span{{margin-right:6px}}
input:checked+label{{background:#96e3f2;color:#062134}}input:checked+label span{{color:inherit}}
label:hover,input:focus-visible+label{{outline:2px solid var(--ice);outline-offset:1px}}
figure{{display:none;flex:0 0 100%;margin:0;order:1}}input:checked+label+figure{{display:block}}
img{{display:block;width:100%;height:auto;object-fit:contain}}figcaption{{margin-top:1em;min-height:3em}}
table{{border-collapse:collapse;width:100%;font-variant-numeric:tabular-nums;font-size:.93rem;margin-top:1.7em}}
th,td{{padding:10px 8px;text-align:right;border-bottom:1px solid var(--line)}}th{{font-weight:500}}th:first-child{{text-align:left;padding-left:0}}td:last-child{{padding-right:0}}
thead th{{color:var(--ice)}}td:last-child,td:nth-last-child(2){{white-space:nowrap}}
.bar{{width:50%}}.bar i{{display:block;height:8px;background:var(--ice)}}tr:hover .bar i{{background:var(--warm)}}tr:hover td,tr:hover th{{background:#102130}}
.split{{align-items:start;gap:clamp(20px,5vw,60px)}}.split>div{{flex:1 1 365px;min-width:0}}
.phones{{gap:12px;flex-wrap:nowrap;align-items:start}}.phones img{{width:calc(50% - 6px)}}.note{{font-size:.9em}}
footer{{margin-top:2.4em;letter-spacing:.03em}}
@media(max-width:650px){{label{{flex:1 1 22%;padding:.8em .35em;font-size:.71rem}}label span{{display:none}}.bar{{width:26%}}table{{font-size:.82rem}}th,td{{padding:9px 5px}}section{{margin-top:1.7rem}}}}
</style></head>
<body>
<header><span>Orbital Vanguard &nbsp; / &nbsp; Flight school</span><a href="{base}#drift">Fly the course</a></header>
<main><h1>Drift run</h1>
<p class="intro">Point the nose anywhere. Until you fire the engines, your ship keeps going the same way. Step through a rendezvous above Earth, then see what happens when the bow catches a rock.</p>
<div class="shots" role="group" aria-label="Flight moments">{sequence}</div>
<section id="contacts"><div class="kicker">01 / Colossus</div><h2>Where can a rock hit?</h2>
<p>Watch the panel tips as you switch views. The earlier collision model treated the arrays as flat. The new one follows both pairs of tilted panels. Only the contact shapes change in this view.</p>
<div class="shots" role="group" aria-label="Collision model">
<input type="radio" name="rig" id="bare"><label for="bare">Ship only</label>
<input type="radio" name="rig" id="prior"><label for="prior">Previous</label>
<input type="radio" name="rig" id="present" checked><label for="present">Current</label>
<div class="drawing"><img width="{view["width"]}" height="{view["height"]}" src="captures/colossus.webp" alt="Colossus with two slanted solar arrays on each side">
<svg viewBox="0 0 {view["width"]} {view["height"]}" aria-hidden="true">
<g class="prior">{rings("previous")}</g>
<g class="present">{rings("current")}</g>
</svg></div></div>
<p class="note">Each ring marks a 3D contact sphere. A small rock can still pass in front of or behind a sphere that looks in the way from this angle. One grid square spans 10 game units.</p></section>
<section><div class="kicker">02 / Braking distance</div><h2>Where should I start the flip?</h2>
<p>Each ship starts at 99 u/s with its nose pointing along the flight path. No cargo or boost. The distance includes the time the ship spends turning.</p>
<table aria-label="Travel and total time to stop"><thead><tr><th scope="col">Hull</th><th></th><th scope="col">Distance</th><th scope="col">Time</th></tr></thead>
<tbody>{rows}</tbody></table></section>
<section><div class="kicker">03 / Leviathan-L</div><h2>What changed in flight?</h2>
<p>The same inputs run on both versions at 60 simulation steps per second. In the contact runs, the ship approaches an identical stationary rock at 90 u/s. Its orientation changes the first point of contact.</p>
<table><thead><tr><th scope="col">Reading</th><th scope="col">Previous</th><th scope="col">Updated</th></tr></thead>
<tbody>{comparison_rows}</tbody></table>
<p class="note">Game units measure local distances. Each hull uses a set of contact spheres fitted to surviving sections. A tilted solar panel can catch a rock above the keel. Losing that panel opens a gap. Fine details such as antennae can extend beyond the envelope.</p></section>
<section class="split"><div><div class="kicker">04 / Controls</div><h2>Try the same flight</h2>
<p>On the chart, choose <b>Menu → Drift run</b>. Tap <b>Start burn</b>, wait for one second of coast, then choose <b>Flip &amp; burn</b> and <b>Approach</b>. The exercise uses a fresh copy of the flagship.</p>
<p>In combat, turn on <b>Helm</b> with <b>Y</b>. Hold <b>W</b> for main thrust, <b>S</b> for reverse and <b>A/D</b> to turn. Use the arrow keys for pitch and slide. <b>N</b> cuts the drive. <b>X</b> starts a flip and burn.</p>
<img loading="lazy" src="captures/combat.webp" alt="The helm in an Earth defense sortie">
<p class="note">A hard impact in combat can damage a section. The exercise carries no damage into your campaign.</p>
</div><div><div class="phones"><img loading="lazy" src="captures/phone.webp" alt="The WebGL view during the flip"><img loading="lazy" src="captures/lite.webp" alt="The software view during the flip"></div>
<p class="note">Portrait flight in WebGL and software 3D. Both use the same steering and contact calculations. Screens were captured in emulated viewports.</p></div></section>
<section><div class="kicker">05 / Verification</div><h2>{sw["stops"]} stops across {len(sw["hulls"])} ships</h2>
<p>Each unobstructed run finished within 0.001 units of the predicted point. All {sw["practice"]} guided rendezvous runs and {sw["work"]} mining and salvage runs finished without an impact of 18 u/s or more. The exercises use the campaign flight model.</p>
<p>We compared each ship’s outer dimensions with its collision model in {len(sw["poses"])} orientations. On the four stock carriers the largest mismatch fell from {max(h["peakError"] for h in data["priorBounds"]["hulls"]):.1f} to {max(h["geometry"]["peakError"] for h in sw["hulls"][:4]):.1f} units. Each is 133 units long.</p>
<p>Human playtesting is still open. Try Leviathan-L, then Breakwater. Watch how early you need to flip, and whether you can read the track during the turn.</p></section>
</main><footer><a href="report.md">Method and controls</a><a href="checks.json">Measurements</a><a href="parts.json">Model sources</a><a href="{base}">Play campaign</a></footer>
</body></html>
"""


if __name__ == "__main__":
    if "--overlay" in sys.argv:
        render_overlay()
        sys.exit(0)
    if "--collect" in sys.argv:
        collect()
    data = read(dest / "checks.json")
    for item in [*data["movie"]["captures"].values(), data["overlay"]["file"]]:
        assert digest(Path(item["path"])) == item["sha256"]
    (dest / "report.md").write_text(report(data))
    (dest / "review.html").write_text(board(data))
    print(
        f"{len(data['browsers'])} browser cases, {data['sweep']['stops']} stops, {data['tests']['pass']} tests"
    )
