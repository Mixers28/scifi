"""Build the orbital flight gallery from the measurements saved with this slice.

Use --collect after running the suites in report.md. Keep the checked-in
readings separate from local reruns and reject stale game binaries.
"""

from base64 import b64encode
from hashlib import sha256
from html import escape
from importlib.metadata import version
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile
import json
import re
import subprocess
import sys

root = Path("game-dev/slices/orbit")
cache = Path("scratch/orbit")
dist = Path("dist/index.html")
embed = Path("page/orbital-vanguard.html")
film = cache / "film/Orbital-Vanguard-Orbital-Flight.mp4"
cases = {
    "final": "phone desktop-layout manual campaign",
    "final-touch": "campaign-phone manual-phone-lite phone-lite",
    "final-gecko": "desktop-layout manual",
    "final-webkit": "phone-offline campaign-phone manual-phone",
    "blocked": "obstructed obstructed-phone-lite",
}
pictures = {
    "course": "desktop-layout-plan",
    "luna": "desktop-layout-luna",
    "cue": "desktop-layout-flip",
    "turn": "desktop-layout-rotation",
    "match": "desktop-layout-arrived",
    "io": "desktop-layout-io",
    "venus": "desktop-layout-venus",
    "dates": "manual-scan",
    "miss": "manual-miss",
    "replot": "manual-replot",
    "campaign": "campaign-match",
    "phone": "phone-plan",
    "mobile-turn": "phone-rotation",
    "compact": "page-orbit",
}


def read(file):
    return json.loads(file.read_text())


def write(name, obj):
    (root / name).write_text(json.dumps(obj, indent=2, ensure_ascii=False) + "\n")


def digest(file):
    return sha256(file.read_bytes()).hexdigest()


def record(file):
    return dict(path=str(file), bytes=file.stat().st_size, sha256=digest(file))


def process(*args):
    return subprocess.check_output(args, text=True).strip()


def assembly():
    parts = [
        (
            "frame",
            None,
            "Primary centre",
            "Coplanar km and km/s. Transfer time in seconds.",
            "src/sol/gravity.js src/sol/ephemeris.js src/sol/atlas.js src/sol/campaign.js",
        ),
        (
            "bodies",
            "frame",
            "Mean orbital centre",
            "Prescribed circular position and velocity. Swept surface contact at physical radius.",
            "src/sol/orbitSky.js src/sol/media.js tools/orbit-globes.js tools/orbit-globes.py assets/NOTICE.txt",
        ),
        (
            "transfer",
            "frame",
            "Initial state at the launch gate",
            "Time-sampled acceleration. Engine-off passes. Position and velocity tolerances at capture.",
            "src/sol/intercept.js src/sol/orbitRun.js",
        ),
        (
            "hull",
            "transfer",
            "Centre of the fitted hull",
            "Inertial facing in radians. Display rotation around model Y. Fitted guns share the grid.",
            "src/sol/orbitHull.js src/sol/bodies.js src/sol/forge3d.js src/sol/modules3d.js src/sol/damage.js src/sol/blueprint.js",
        ),
        (
            "plot",
            "frame",
            "Course, moving body or carrier",
            "Rigid projection. Dynamic screen scale. Icons are enlarged in course view.",
            "src/sol/orbitPlot.js src/sol/orbitalDeck.js src/sol/orbital.css src/sol/index.js src/sol/panels.js src/sol/dashboard.js",
        ),
        (
            "compact",
            "frame",
            "Primary centre",
            "Same integrator and capture check, fitted portrait and software chart.",
            "src/sol/widgetOrbit.js src/sol/widgetWorlds.js src/sol/widget.js tools/build-widget.js",
        ),
        (
            "checks",
            "frame",
            "Starting date or named save",
            "Independent RK4 encounters, browser controls and rendered film.",
            "tools/build.js tools/orbit-browser.py tools/orbit-sweep.js tests/orbit.test.js tools/wing-record.py tools/check-widget.py tools/cloud-browser.py tools/sol-browser.py",
        ),
    ]
    data = []
    for key, parent, pivot, motion, names in parts:
        assert parent is None or any(p["id"] == parent for p in data)
        files = [Path(n) for n in names.split()]
        if key == "bodies":
            files += [Path("assets/surfaces", n + ".webp") for n in ("luna", "venus", "ceres")]
            files += sorted(Path("assets/worlds").glob("*.webp"))
        data.append(
            dict(id=key, parent=parent, pivot=pivot, motion=motion, files=[record(n) for n in files])
        )
    return {
        "parts": data,
        "art": "Existing original Orbital Vanguard models and shader variants. Chart disks are baked from Three.js at 448 px. Surface and sky textures by Solar System Scope, CC BY 4.0. See assets/NOTICE.txt.",
        "rebake": "python3 tools/orbit-globes.py --verify",
        "newDisks": ["io", "europa", "miranda", "titan", "triton", "pluto"],
    }


def collect():
    game = record(dist)
    page = record(embed)
    assert page["bytes"] <= 256 * 1024
    for f in (dist, embed):
        assert digest(f) == digest(cache / "reproduce" / f.name)
    units = (cache / "units.log").read_text()

    def count(key):
        return int(re.search(r"\b" + key + r" (\d+)\s*$", units, re.M)[1])

    assert count("tests") == count("pass") > 202
    assert not any(count(key) for key in ("fail", "cancelled", "skipped", "todo"))
    sweep = read(cache / "sweep.json")
    assert sweep == read(cache / "sweep-repeat.json")
    extended = read(cache / "windows.json")
    assert all(extended[k] == sweep[k] for k in ("direct", "tests", "circle", "hulls"))
    sweep["windows"] = extended["windows"]
    later = read(cache / "epochs.json")
    assert later["direct"] == sweep["direct"] and later["assists"] == 406
    assert later["immediate"] + len(later["deferred"]) == later["assists"]
    assert all(0 < step["wait"] <= 60 for step in later["deferred"])
    assert later["largestErrorKm"] < 1 and later["largestSlip"] < 0.001
    sweep["later"] = later
    assert len(sweep["windows"]) == 3
    assert all(r["attempts"] == r["arrivals"] == 300 for r in sweep["windows"])
    assert sweep["direct"] == 420 and len(sweep["tests"]) == 6 and len(sweep["hulls"]) == 16
    assert sweep["largestErrorKm"] < 1 and sweep["largestSlip"] < 0.001
    assert sweep["worstRefinement"]["percent"] < 0.001
    assert sweep["circle"]["maxRadiusFraction"] < 0.001 and sweep["circle"]["maxSpeedFraction"] < 0.001
    for flyby in sweep["tests"]:
        assert abs(flyby["gain"] - flyby["referenceGain"]) < 0.001
        assert (flyby["gain"] - flyby["gainWithoutBody"]) * flyby["side"] > 0
    results = []
    for folder, journeys in cases.items():
        for case in journeys.split():
            result = read(cache / folder / (case + ".json"))
            assert result["game"] == game["sha256"] and not result["errors"]
            assert len(result["checks"]) >= 4 and result["case"] == case
            assert all((cache / folder / f).exists() for f in result["captures"])
            results.append({k: v for k, v in result.items() if k not in ("game", "captures")})
    assert {r["engine"] for r in results} == {"chromium", "webkit", "firefox"}
    cloud = read(cache / "cloudtest/test.json")
    assert cloud["sha256"] == game["sha256"] and not cloud["errors"] and cloud["writes"]
    handoff = read(cache / "exchange/orbit.json")
    assert handoff["sha256"] == game["sha256"] and handoff["sameCheckpoint"]
    assert handoff["here"] == "l1" and len(handoff["writes"]) == 1
    career = read(cache / "solcheck/browser.json")
    assert career["lunar_intercept"] and {"lunar-flip", "lunar-arrival", "pluto-won"} <= set(
        career["screens"]
    )
    assert career["build"] == game["sha256"] and not career["errors"] and not career["outbound"]
    assert len(career["final"]["visited"]) == 21 and "neptune" in career["final"]["cleared"]
    widget = read(cache / "compact/page.json")
    assert (
        widget["sha256"] == page["sha256"] and not widget["errors"] and max(widget["write_sizes"]) < 16384
    )
    assert "page-orbit-cue" in widget["captures"] and "page-pickup" in widget["captures"]
    take = read(cache / "film/take.json")
    assert take["game"] == game["sha256"] and not take["proof"] and not take["errors"]
    streams = json.loads(
        process(
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "stream=codec_name,width,height,duration,avg_frame_rate,nb_frames",
            "-of",
            "json",
            str(film),
        )
    )["streams"]
    assert {s["codec_name"] for s in streams} >= {"h264", "aac"}
    video = next(s for s in streams if s["codec_name"] == "h264")
    assert abs(take["duration"] - float(video["duration"])) < 0.05 and take["fps"] == 24
    assert len(take["chapters"]) >= 10 and "Velocity matched" in take["checks"][-1]["value"]
    frames = take.pop("frames")
    assert len(frames) == int(video["nb_frames"])
    assert all((film.parent / name).is_file() for name in set(frames))
    take["frameCount"] = len(frames)
    take["capturedImages"] = len(set(frames))
    shot_dir = root / "captures"
    shot_dir.mkdir(parents=True, exist_ok=True)
    captures = {}
    for slug, name in pictures.items():
        folder = "compact" if name.startswith("page-") else "final"
        src = cache / folder / (name + ".png")
        out = shot_dir / (slug + ".webp")
        process("magick", str(src), "-thumbnail", "1248x960>", "-quality", "88", str(out))
        captures[slug] = dict(source=name, sourceSha256=digest(src), export=record(out))
    parts = assembly()
    art_log = (cache / "art2.log").read_text()
    assert all(digest(Path("assets/worlds", n + ".webp")) in art_log for n in parts["newDisks"])
    write("parts.json", parts)
    write(
        "checks.json",
        dict(
            version=read(Path("package.json"))["version"],
            baseline=read(root / "brief.json")["baseline"],
            game=game,
            compact=page,
            reproduced=True,
            tools=dict(
                node=process("node", "--version"),
                python=sys.version.split()[0],
                playwright=version("playwright"),
                ffmpeg=process("ffmpeg", "-version").splitlines()[0],
                magick=process("magick", "-version").splitlines()[0],
            ),
            unitTests=count("pass"),
            physics=sweep,
            browsers=results,
            cloud=dict(auth=cloud["auth"], database=cloud["database"], writes=len(cloud["writes"])),
            handoff=dict(
                sameCheckpoint=handoff["sameCheckpoint"],
                day=handoff["day"],
                here=handoff["here"],
                writes=len(handoff["writes"]),
            ),
            campaign=dict(
                actions=len(career["actions"]),
                flown=career["lunar_intercept"],
                sequence=[(s["day"], s["action"], s["here"]) for s in career["actions"]],
                outcomes=[c for c in career["screens"] if c.endswith("-disabled") or c.endswith("-won")],
                visited=len(career["final"]["visited"]),
                unlocked=len(career["final"]["tech"]),
            ),
            page=dict(
                host=widget["host"],
                browser=widget["browser"],
                checks=widget["play"],
                maxWriteBytes=max(widget["write_sizes"]),
            ),
            film=dict(file=record(film), take=take, streams=streams),
            captures=captures,
            pending=["Physical phones", "Player feedback on cue timing and zoom"],
            extraPaidServicesUSD=0,
        ),
    )


if "--collect" in sys.argv:
    collect()


data = read(root / "checks.json")
sweep = data["physics"]
luna, leading, io, _, venus, _ = sweep["tests"]
base = "https://mixers28.github.io/scifi/#orbit"


def shot(key, alt):
    image = root / "captures" / (key + ".webp")
    assert digest(image) == data["captures"][key]["export"]["sha256"]
    return f'<img src="captures/{key}.webp" alt="{escape(alt)}">'


def moment(key, title, note):
    return f"<figure>{shot(key, title)}<figcaption><strong>{title}</strong>{note}</figcaption></figure>"


def gain(x):
    return f"{x:+.2f}".replace("-", "−")


def reading(r):
    name = {"luna": "Luna", "io": "Io", "venus": "Venus"}[r["via"]]
    side = "Trailing" if r["side"] > 0 else "Leading"
    return (
        f"<tr><th>{name}</th><td>{side}</td><td>{r['speedIn']:.2f}</td><td>{r['speedOut']:.2f}</td>"
        f'<td class="{"plus" if r["gain"] > 0 else "minus"}">{gain(r["gain"])}</td>'
        f"<td>{gain(r['gainWithoutBody'])}</td></tr>"
    )


def turn_time(t):
    sec = round(t)
    return f"{sec // 86400}d {sec // 3600 % 24:02}:{sec // 60 % 60:02}:{sec % 60:02}"


style = """
*{box-sizing:border-box}body{color:#ebf5ff;background:#060e1a;margin:0;font:16px/1.58 system-ui,sans-serif}
main{width:min(1096px,92vw);margin:auto;padding:30px 0 68px}header{display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;padding-bottom:23px;border-bottom:1px solid #2a4358}
.eyebrow,small,td,kbd{font:600 13px/1.35 ui-monospace,monospace}.eyebrow{color:#83dff8;letter-spacing:.14em}small{color:#98adc3}
a{color:#9be9ff;text-underline-offset:4px}header a{display:inline-block;text-decoration:none;color:#101825;background:#ff9857;border-radius:7px;padding:10px 18px;font-weight:750}
h1,h2{letter-spacing:-.045em;line-height:1.06;margin:28px 0 14px;text-wrap:balance}h1{font-size:clamp(38px,6vw,73px)}h2{font-size:clamp(25px,4vw,40px);margin-top:52px}
p{max-width:80ch;color:#c2d1e2;margin:0 0 22px}p.lead{font-size:clamp(17px,2vw,21px);max-width:66ch}
img{display:block;width:100%;height:auto}figure,.table{border:1px solid #294154;background:#0b1929;border-radius:10px;overflow:hidden;margin:0}
figcaption{padding:15px 18px;color:#b7cde0}strong{color:#f4f8ff}figcaption strong{display:block;font-size:18px;line-height:1.4;margin-bottom:4px}
.pair,.trio,.readings{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:17px;margin:17px 0}.trio{grid-template-columns:repeat(3,minmax(0,1fr))}
.readings{grid-template-columns:repeat(4,minmax(0,1fr));gap:1px;background:#284254;border:1px solid #284254;border-radius:10px;overflow:hidden}
.readings div{background:#0c1d30;padding:18px}.readings b{color:#9de8ff;display:block;font-size:clamp(17px,2.4vw,26px);letter-spacing:-.04em}
.readings div:nth-child(3) b,.minus{color:#ffae71}.readings div:nth-child(2) b,.plus{color:#79edc0}
.table{overflow:auto;margin:18px 0}table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}
td,th{padding:13px 20px;text-align:right;white-space:nowrap;font-size:15px;border-bottom:1px solid #203b54}
th:first-child,td:nth-child(2),th:nth-child(2){text-align:left}thead{background:#11293e;color:#b3d9ee}
kbd{background:#182e47;color:#fff;padding:3px 7px;border-radius:4px}.trio img{height:clamp(320px,53vw,600px);object-fit:contain;background:#08101a}
footer{margin-top:34px;border-top:1px solid #263d55;padding-top:16px;color:#92a9bf;overflow-wrap:anywhere}
@media(max-width:740px){.readings{grid-template-columns:1fr 1fr}.pair,.trio{grid-template-columns:1fr}.trio img{height:auto;max-height:620px}td,th{padding:9px 12px}figcaption{font-size:15px}}
@media(max-width:560px){th,td{font-size:clamp(11px,3.25vw,14px);padding:10px 3px}thead th:last-child{max-width:4.9em;white-space:normal}}
"""
gallery = f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Orbital Vanguard · Lunar flight review</title><style>{style}</style></head><body><main>
<header><span class="eyebrow">ORBITAL VANGUARD &nbsp; / &nbsp; {data["version"]}</span><a href="{base}">Fly the lunar route ↗</a></header>
<h1>A turn around the Moon</h1>
<p class="lead">Meet the L1 Array as it moves around Earth. Fly behind Luna, cut the drive and watch gravity bend the course. Then flip the carrier in time to brake.</p>
{moment("course", "Earth → Luna → L1 Array", "The green diamond follows the port. The cross marks where to meet it. The purple dashes predict free fall, and the amber diamond marks the turn.")}
<div class="readings">
<div><small>Flyby altitude</small><b>{luna["altKm"]:,.0f} km</b></div>
<div><small>Speed change</small><b>{gain(luna["gain"])} km/s</b></div>
<div><small>Flip at T+</small><b>{turn_time(luna["flip"])}</b></div>
<div><small>Turn before ignition</small><b>{luna["yawDeg"]:.0f}° · {luna["turnS"]:.0f} s</b></div></div>
<h2>Watch the bow and the velocity marker</h2>
<p>Select <strong>Launch flight</strong>. Tap <strong>Next event</strong> to step through the pass. When time holds, press <kbd>X</kbd> or choose <strong>Flip &amp; burn</strong>. The hull turns while the carrier keeps moving.</p>
<div class="pair">
{moment("luna", "01 &nbsp; Closest approach", "The tracking view follows Luna. The drive stays off through the pass.")}
{moment("cue", "02 &nbsp; Flip cue", "The braking direction is amber. Start the turn 135 seconds before ignition.")}
{moment("turn", "03 &nbsp; Rotation", "The blue bow marker swings away from the white velocity vector.")}
{moment("match", "04 &nbsp; Rendezvous", "Reach the port within 1 km and 1 m/s. The practice flight leaves saves untouched.")}
</div>
<h2>What if you miss the turn?</h2>
<p>Choose <strong>Coast instead</strong> at the cue. The port keeps moving. On the opening route, skipping the burn misses by {luna["coastingMissKm"]:,.0f} km. Retry and press <kbd>R</kbd> soon after cutting guidance to solve a new intercept from your current position and speed.</p>
<div class="pair">
{moment("miss", "Missed intercept", "The range at the end of the coast agrees with the free-fall forecast.")}
{moment("replot", "Course correction", "Realign the hull, then follow the new flip cue. Late corrections may exceed available thrust.")}
</div>
<h2>Gain speed or shed it</h2>
<p>At the same altitude, a trailing pass picks up speed and a leading pass sheds it in these six flights. The reference frame is Earth for Luna, Jupiter for Io and the Sun for Venus. All speeds below are in km/s.</p>
<div class="table" role="region" aria-label="Unpowered flyby measurements" tabindex="0"><table><thead><tr><th>Body</th><th>Pass</th><th>Entry</th><th>Exit</th><th>Change</th><th>Without body</th></tr></thead><tbody>
{"".join(map(reading, sweep["tests"]))}</tbody></table></div>
<p>The last column repeats the same starting state for the same time with that body's pull removed. The rest of the gravity field remains active. A separate 8,000-step calculation checked the speed changes to within 1 m/s.</p>
<div class="pair">
{moment("io", "Jupiter → Europa via Io", f"The carrier gains {io['gain']:.2f} km/s during the unpowered trailing pass.")}
{moment("venus", "Earth → Saturn via Venus", f"This route takes {venus['days'] - venus['directDays']} extra days and uses {venus['directDv'] - venus['dv']:.2f} km/s less engine Δv than its direct alternative.")}
</div>
<h2>Choose a launch window</h2>
<p>Open <strong>Launch delay → Compare dates…</strong>. Compare the arrival day and total engine Δv across 15 dates. A speed gain during a flyby can cost more thrust elsewhere in the trip. Check the full route before choosing.</p>
<p>If the plot says <strong>Course obstructed</strong>, compare dates or switch the pass side. In a later campaign sample, {sweep["later"]["immediate"]} of {sweep["later"]["assists"]} flybys worked at once. All {len(sweep["later"]["deferred"])} others worked on another listed date.</p>
<div class="pair">
{moment("dates", "Departure comparison", "The highlighted option has the lowest engine Δv among the available dates checked.")}
{moment("campaign", "Dock in the campaign", "Only Dock commits the journey. Flight time, staging, launch delay and any booster charge settle together.")}
</div>
<h2>At the helm on a phone</h2>
<div class="trio">
{moment("phone", "Course", "Pinch to zoom. Tap Course to reset.")}
{moment("mobile-turn", "Braking alignment", "The drive lights after the turn.")}
{moment("compact", "Compact Page", "The same flight solver with simpler controls and art.")}
</div>
<h2>What was checked</h2>
<p>{data["unitTests"]} automated tests passed. The flight solver reached all {sweep["direct"]} ordered pairs across {sweep["sites"]} sites on the opening date, with progression locks set aside. A further 900 flyby combinations reached their targets. The lunar route also worked with {len(sweep["hulls"])} hulls. The campaign check visited {data["campaign"]["visited"]} locations. In a simulated account, a missed approach made no save. After a retry, the desktop wrote one docking checkpoint and a clean phone profile downloaded the identical campaign.</p>
<p>This is a planar game model. Circular orbits, high ports, simplified drives and compressed travel times keep flights playable. Local combat stays in its own frame. Automated browser checks used Chromium, Firefox and WebKit. Physical phones and player feedback remain untested.</p>
<footer><small>Standalone build SHA-256 &nbsp; {data["game"]["sha256"]}</small><br>Sky and surface maps from <a href="https://www.solarsystemscope.com/textures/">Solar System Scope</a> under <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>, shaded and adapted for Orbital Vanguard.</footer>
</main></body></html>"""
(root / "review.html").write_text(gallery + "\n")
if "--offline" in sys.argv or "--package" in sys.argv:
    for key in pictures:
        path = "captures/" + key + ".webp"
        dataurl = "data:image/webp;base64," + b64encode((root / path).read_bytes()).decode()
        gallery = gallery.replace(path, dataurl)
    Path("Orbital-Vanguard-Orbit-Checks.html").write_text(gallery + "\n")
if "--package" in sys.argv:
    stem = "Orbital-Vanguard-Orbital-Flight"
    assert digest(dist) == data["game"]["sha256"] and digest(film) == data["film"]["file"]["sha256"]
    Path(stem + ".html").write_bytes(dist.read_bytes())
    Path(stem + ".mp4").write_bytes(film.read_bytes())
    with ZipFile(stem + ".zip", "w", compression=ZIP_DEFLATED, compresslevel=6) as archive:
        archive.write(dist, "index.html")
        archive.writestr("Flight guide.html", gallery.replace(base, "index.html#orbit") + "\n")
        archive.write(film, "Lunar flight.mp4")
        archive.write("assets/NOTICE.txt", "Credits.txt")
        archive.writestr(
            "Read me.txt",
            """Orbital Vanguard · Orbital flight

Extract the entire folder.
Open Flight guide.html and click Fly the lunar route to start practice.
Open index.html for the campaign. Press G on the chart after selecting a reachable destination.
Play Lunar flight.mp4 for the 43-second walkthrough.

This copy saves locally in your browser. A separate file can have its own save.
To move an existing campaign, export it in Menu and import the file in the other copy.
You can also transfer progress with a save code. The private cloud edition is separate.
""",
        )
    with ZipFile(stem + ".zip") as archive:
        assert (
            archive.testzip() is None
            and sha256(archive.read("index.html")).hexdigest() == data["game"]["sha256"]
        )
print(
    "Reviewed",
    len(data["browsers"]),
    "journeys and",
    sweep["direct"],
    "direct routes for",
    data["game"]["sha256"][:12],
)
