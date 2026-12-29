"""Recreate the flight report from the observed tests and linked source files.
No browser run, accepted asset, or human opinion is inferred from a build.
"""

import json
import re
from html import escape
from pathlib import Path
from archive_tools import root, read, digest

rec = root / "game-dev/slices/recovery"
ev = rec / "evidence"
game = root / "dist/index.html"
widget = root / "page/orbital-vanguard.html"
ship = read(root / "models/recovery/Calypso-Torch.ovhull")
sha = digest(game)
fragment = digest(widget)
checks = []
parts = []


def load(tag):
    return read(ev / (tag + ".json"))


def write(file, data):
    out = data if isinstance(data, str) else json.dumps(data, indent=2, ensure_ascii=False)
    (rec / file).write_text(out.strip() + "\n")


def part(key, parent, file, how, notes, pivot=(0, 0, 0), axis=None):
    assert not parent or any(o["id"] == parent for o in parts)
    assert not any(o["id"] == key for o in parts)
    parts.append(
        dict(
            id=key,
            parent=parent,
            pivot=pivot,
            axis=axis,
            motion=how,
            notes=notes,
            references=["User-supplied Drone Carrier diagram", "Orbital Vanguard flight models"],
            source=dict(path=file, sha256=digest(root / file), status="accepted"),
        )
    )


def check(key, name, kind, result, *files, status="pass"):
    assert not any(c["id"] == key for c in checks)
    assert status != "pass" or files
    for f in files:
        assert (ev / f).is_file() and (ev / f).stat().st_size > 0, f
    checks.append(
        dict(
            id=key,
            criterion=name,
            type=kind,
            status=status,
            result=result,
            evidence=["evidence/" + f for f in files],
        )
    )


def run(tag, key="game"):
    x = load(tag)
    assert x[key] == sha and not x["errors"], tag
    if key == "game":
        assert x["passed"], tag
    return x


def unit_count(tag):
    body = (ev / tag).read_text()
    passed = int(re.search(r"pass (\d+)", body)[1])
    assert passed and "fail 0" in body and "skipped 0" in body
    assert int(re.search(r"tests (\d+)", body)[1]) == passed
    return passed


def pair(name):
    for infix in ("", "-phone"):
        yield run(name + infix + "-lite")


brief = read(rec / "brief.json")
assert brief["acceptance"] and brief["budget"] == 0
base = unit_count("baseline.txt")
units = unit_count("tests.txt")
assert units > base
assert "withdraw" in (ev / "examples.txt").read_text()
check(
    "core",
    "Preserve existing flight rules and saves",
    "simulation",
    f"{units} tests passed, up from {base} before Recovery. Zero failed or skipped. The example replays include seven new recovery saves.",
    "baseline.txt",
    "tests.txt",
    "examples.txt",
)
build = load("rebuild")
for p in (game, widget):
    b = build["bundles"][p.relative_to(root).as_posix()]
    assert digest(p) == b["sha256"] and b["repeats"] == [b["sha256"]] * 2
    assert p.stat().st_size == b["bytes"]
for file, expected in build["files"].items():
    assert digest(root / file) == expected, file
check(
    "build",
    "Recreate both game files",
    "rebuild",
    f"Two fresh builds of each file matched the shipped bytes. {len(build['files'])} art and model inputs checked.",
    "rebuild.json",
    "rebuild.txt",
)

sweep = load("sweep")
assert len(sweep["plans"]) == 17 and sweep["cores"] == 17
for item in sweep["plans"]:
    count = len(read(root / item["file"])["grid"].partition(".")[0]) // 4 + 1
    assert len(item["holes"]) == count == item["sections"] == item["holes"][0]
    assert all(0 < k <= count for k in item["holes"])
assert sweep["cuts"] == sum(p["sections"] for p in sweep["plans"])
assert sweep["replaced"] == sum(sum(p["holes"]) for p in sweep["plans"])
assert sweep["cuts"] == sum(sweep[k] for k in ("isolated", "branches", "cores"))
check(
    "losses",
    "Restore every playable plan after a forced loss",
    "simulation",
    f"{sweep['cuts']} cuts across 17 plans, including {sweep['branches']} lost branches and 17 command cores. {sweep['replaced']} individual replacements and {sweep['checkpoints']:,} paired JSON and OV1 save checks.",
    "sweep.json",
)

gear = sweep["gear"]
counts = gear["accept"]
accepted = sum(counts.values())
assert gear["hulls"] == len(sweep["plans"]) + 4 and min(counts.values()) > 0
assert gear["total"] == accepted + gear["wrongSlot"] + gear["power"]
assert min(gear["wrongSlot"], gear["power"]) > 0
check(
    "spares",
    "Fit alternate weapons, drives and drone bays",
    "simulation",
    f"{gear['total']:,} attempts on {gear['hulls']} ships. The yard installed {counts['gun']} weapons, {counts['engine']} engines and {counts['bay']} bays. All rejected orders left inventory and health intact.",
    "sweep.json",
)

modes = ["drill", "drill-phone", "drill-phone-lite"] + [
    "drill-offline-" + tag for tag in ["firefox", "webkit", "phone-firefox", "phone-webkit"]
]
for tag in modes:
    x = run(tag)
    assert x["milestones"] == ["adrift", "patched", "berthed", "fixed", "relaunch", "reset", "exit"]
    if "offline" in tag:
        assert x["source"] == "file URL with HTTP(S) blocked"
assert load("drill")["renderer"] == load("drill-phone")["renderer"] == "webgl"
assert load("drill-phone-lite")["renderer"] == "canvas"
check(
    "drill",
    "Patch, tow, replace, fly and reset in a separate profile",
    "browser",
    "Followed Calypso in Chromium with WebGL and Canvas. The local file ran on Firefox and WebKit with web traffic blocked. Desktop and touch viewports both reached Mars again.",
    *[t + ".json" for t in modes],
    "drill-in-orbit.png",
    "drill-ready.png",
    "drill-redeployed.png",
)

for x in pair("campaign"):
    assert x["firstFight"]["damage"]["0"][0] < 1000000 and x["nextFightHP"] == "874/1200"
    assert x["stayedDamagedDespiteWreckCollection"] and x["spareFittedBeforePatching"]
check(
    "continued",
    "Enter the next fight with the same damage",
    "browser",
    "After the Earth victory, looting and reloading still left 874 of 1,200 hull points at the start of patrol. A separate refit tested replacing the engine before patching.",
    "campaign-lite.json",
    "campaign-phone-lite.json",
    "campaign-lite-after-action.png",
    "campaign-lite-patrol.png",
)
for x in pair("convoy"):
    assert x["roles"] == [4, 0] and x["shipyard"] == "luna" and x["towDays"] == 30
check(
    "convoy",
    "Move two damaged ships, then repair them independently",
    "browser",
    "A staged two-ship convoy chose the Luna outpost from two available ports. It retained both damage records during the tow. Servicing the escort left Calypso untouched.",
    "convoy-lite.json",
    "convoy-phone-lite.json",
    "convoy-phone-lite-luna.png",
)
for x in pair("defeat"):
    assert x["destroyed"] == {"0": [0] * 6} and x["rebuildDays"] == 18
check(
    "defeat",
    "Recover from a loss with no supplies",
    "browser",
    "A staged carrier starting at 0.9% hull and zero alloy lost the real Earth fight. The derelict survived reload. Reserve crews returned it to flight in 18 days.",
    "defeat-lite.json",
    "defeat-phone-lite.json",
    "defeat-lite-derelict.png",
    "defeat-lite-retry.png",
)

layout = run("layout-lite")["measurements"]
assert len(layout) == 51 and all(
    not stat["overflow"] and not stat["broken"] and min(stat["scene"]) >= 64 for w, h, phase, stat in layout
)
check(
    "layout",
    "Keep inspection and orders usable on narrow screens",
    "browser",
    "Checked 17 sizes at three stages, from 320 to 1,920 pixels wide. The measured panel bounds contained all controls and images.",
    "layout-lite.json",
    "drill-phone-in-orbit.png",
    "drill-phone-lite-ready.png",
)
exchange = run("exchange-lite")
host = load("page")
assert host["sha256"] == fragment == exchange["widget"] and not host["errors"]
assert host["bytes"] == widget.stat().st_size <= 262144 and len(host["play"]) > 20
assert exchange["drillIsolation"] and exchange["writeBytes"] and host["write_sizes"]
check(
    "page",
    "Move a damaged ship between both editions",
    "integration",
    "A full-game OV1 code loaded in the compact host. The drill made no profile writes. Campaign service survived reload and the return transfer.",
    "page.json",
    "exchange-lite.json",
    "exchange-lite-page-drill.png",
    "exchange-lite-roundtrip.png",
)

extras = [
    "combat-lite",
    "combat-phone-lite",
    "wounds-lite",
    "impact-phone-lite-bounds",
    "target-lite",
    "screens-lite",
    "starter-phone-lite",
]
for tag in extras:
    d = run(tag, "sha256")
    if tag.startswith("combat"):
        assert d["intact"] == {"boost": 1, "strike": 1} and d["first_ship"]["engine"] == "boost"
    if tag.startswith("impact"):
        assert d["branch"] == 9 and d["rebuilt"] == 8 and d["no_write"]
    if tag == "screens-lite":
        assert len(d["bounds"]) == 42 and not any(q["overlaps"] or q["clipped"] for q in d["bounds"])
check(
    "combat",
    "Target an enemy joint, salvage hardware and prioritize a repair",
    "browser",
    "A spine hit preserved a drive and strike deck. The drive worked on Leviathan-L. Calypso lost nine attached sections after a test cut. The test left the campaign alone.",
    *[t + ".json" for t in extras],
    "wounds-lite-priority.png",
    "combat-phone-lite-severed.png",
)
simrows = []
for tag in ["kinetic", "energy"]:
    test = load(tag)
    finish = test["finished"]
    assert finish["sites"] == 21 and finish["battles"] == 10 and len(finish["tech"]) == 9
    jobs = [r for r in test["steps"] if r["type"] == "service"]
    tows = len([r for r in test["steps"] if r["type"] == "tow"])
    assert jobs and tows and test["energy"] == (tag == "energy")
    simrows.append(
        f"| {tag.title()} | {finish['day']} | {len(jobs)} | {sum(j['spent'] for j in jobs)} | {tows} |"
    )
check(
    "routes",
    "Finish both research routes with service costs",
    "simulation",
    "The kinetic and energy routes each reached 21 locations, won ten battles and completed all nine projects. Each called two tugs.",
    "kinetic.json",
    "energy.json",
)

c1 = run("browser", "build")
c2 = run("pioneer/browser", "build")
for c in (c1, c2):
    final = c["final"]
    assert len(final["visited"]) == 21 and final["battles"] == 10 and len(final["tech"]) == 9
    assert final["here"] == "pluto" and "neptune" in final["cleared"] and not c["outbound"]
    assert len(c["actions"]) > 60 and c["service_orders"]
assert len(c2["hull_changes"]) == 4 and c2["final"]["yard"]["ships"]["4"]["name"] == "Pioneer IV"
check(
    "campaign",
    "Finish both continuous browser campaigns and reload",
    "browser",
    f"The classic fleet completed {len(c1['actions'])} route actions. Pioneer completed {len(c2['actions'])} with four construction stages. Both campaigns reached Pluto and reloaded with matching state.",
    "browser.json",
    "all-sites.ov",
    "pioneer/browser.json",
    "pioneer/all-sites.ov",
    "all-sites.png",
    "pioneer/all-hulls.png",
)
models = load("service-craft")
assert models["game"] == sha and set(models["meshes"]) == {"Calypso-Torch", "Vega", "Repair-Drone"}
for model, stats in models["meshes"].items():
    assert stats["meshes"] and stats["sha256"] == digest(root / "models/recovery" / (model + ".glb"))
assert (
    ship["engine"] == "boost"
    and ship["grid"] == read(root / "examples/recovery/fixed.json")["yard"]["ships"]["4"]["grid"]
)
rig = load("recovery-scene")
assert rig["reopened"] and rig["frames"] == 264 and rig["tests"] >= 16 and rig["maxErrorMeters"] < 0.0002
assert rig["sha256"] == digest(root / "models/recovery/Orbital-Vanguard-Recovery.blend")
assert len(rig["renders"]) == 4 and rig["sections"] == 18
check(
    "rig",
    "Reopen all service models and inspect their moving attachments",
    "3D",
    f"Reopened the 18-part refit in Blender {rig['version']}. The tool and tow lines followed their anchors at all {rig['tests']} sampled pairs. The recovered drive seats at x = 80 m.",
    "service-craft.json",
    "recovery-scene.json",
    *rig["renders"],
)

film = load("film")
assert not film["proof"] and not film["errors"] and film["game"] == sha
assert [r["stage"] for r in film["checks"]] == ["before", "adrift", "patched", "berthed", "fixed"]
for r in film["checks"]:
    save = read(root / "examples/recovery" / (r["stage"] + ".json"))
    assert save["day"] == r["day"] and save.get("damage") == r["damage"] and save["alloy"] == r["alloy"]
clip = root / "Orbital-Vanguard-Recovery.mp4"
if clip.is_file():
    assert digest(clip) == film["sha256"]
video = next(s for s in film["media"]["streams"] if s["codec_type"] == "video")
assert int(video["nb_frames"]) > 1000 and film["returnHP"].startswith("2,119")
check(
    "film",
    "Capture the actual recovery and return to combat",
    "recording",
    f"{video['nb_frames']} game frames with a stepped clock, {film['duration']:.3f} seconds at {film['fps']} fps. Five campaign states matched the saved drill. The new engagement started at full hull.",
    "film.json",
)

gallery = load("library-player")
assert not gallery["errors"] and gallery["walkthrough"] and len(gallery["checks"]) == 10
assert gallery["magpie"] == [8, 8] and all(q["no_save"] for q in gallery["imports"])
assert [len(v) for v in gallery["service"]] == [5, 5]
# The source package omits the movie. Its local gallery uses a still instead.
if clip.exists():
    assert gallery["sha256"] == digest(root / "dist/library/index.html")
for name, hashval in gallery["assets"].items():
    assert digest(root / "dist/library/assets" / name) == hashval
check(
    "workshop",
    "Launch from the model library and load the surviving layout",
    "browser",
    "Checked 10 viewport sizes, two local imports, the five recovery downloads, the captioned walkthrough and the direct game links.",
    "library-player.json",
    "library-open.png",
    "library-phone-service.png",
    "library-phone-launch-row.png",
    "library-phone-open.png",
    "library-service.png",
)

speed = []
for tag in ("measure", "measure-lite"):
    d = run(tag)
    assert d["clock"] == "realtime" and d["viewport"] == [1280, 720]
    for job, name in [("drones", "Drone flight"), ("tow", "Tow"), ("part:boost", "Engine fit")]:
        v = d["timing"][job]
        assert v["samples"] >= 3 and v["fps"] > 0
        if tag == "measure":
            assert v["drawCalls"] and v["triangles"]
        speed.append(
            f"""| {d["renderer"]} | {name} | {v["samples"]} | {v["medianMs"]} | {v["p95Ms"]} | {v["fps"]} | {v.get("drawCalls", "—")} | {v.get("triangles", "—")} |"""
        )
check(
    "timing",
    "Sample display intervals and WebGL draw workload",
    "profiling",
    "Measured three jobs with a live clock on this Cloud machine. Results describe this virtual graphics environment only.",
    "measure.json",
    "measure-lite.json",
)
check(
    "physical",
    "Check the game on a real phone and desktop GPU",
    "device",
    "Physical hardware has not been tested.",
    status="pending",
)
check(
    "human",
    "Check repair clarity and pacing with players",
    "playtest",
    "Player feedback is pending. Use the playtest in the report.",
    status="pending",
)

part(
    "calypso",
    None,
    "models/recovery/Calypso-Torch.glb",
    "rigid assembly",
    "The command core anchors 18 grid cells. The bow points towards −X. The GLB uses metres, Y up and +Z to port.",
)
part(
    "layout",
    "calypso",
    "models/recovery/Calypso-Torch.ovhull",
    "fixed grid",
    "Twenty metre pitch. This is the commissioned plan after the drill.",
)
part(
    "drive",
    "calypso",
    "src/sol/modules3d.js",
    "translation",
    "Torch cluster fitted to the original axial engine mount.",
    (80, 0, 0),
    [1, 0, 0],
)
part(
    "joints",
    "calypso",
    "src/sol/grid.js",
    "structural links",
    "Sections share a face on the assembly grid. Detached branches no longer have a path to the command core.",
)
part(
    "breach",
    "calypso",
    "src/sol/damage.js",
    "separation",
    "The shot disables a specific mounted part and releases any severed branch with a velocity.",
)
part(
    "condition",
    "calypso",
    "src/sol/integrity.js",
    "saved ratios",
    "Hull and canonical section health are recorded in millionths. Zero is missing.",
)
part(
    "work-orders",
    None,
    "src/sol/recovery.js",
    "simulation",
    "The yard quotes exact parts and materials before applying orders.",
)
part(
    "vega",
    None,
    "models/recovery/Vega.glb",
    "rigid translation",
    "The 30 m support craft has separate port and starboard winch pivots.",
)
part(
    "drone",
    None,
    "models/recovery/Repair-Drone.glb",
    "approach and tracking",
    "The 8 m support craft has one named tool origin. Two instances patch the damaged carrier.",
)
part(
    "service-lines",
    None,
    "src/sol/rescueRig.js",
    "follow attachment points",
    "Each line extends from a ship or tool origin and follows a target.",
)
part(
    "timeline",
    None,
    "models/recovery/Orbital-Vanguard-Recovery.blend",
    "keyframes and constraints",
    "Two patch arcs, two hawsers, one drive refit and two textured planet spheres. Distances and time compressed.",
)
part(
    "setup",
    "timeline",
    "tools/recovery-scene.py",
    "procedural rig",
    "Rebuilds the timeline from the three model exports and verifies the saved shot.",
)
write(
    "parts.json",
    dict(
        schema_version=1,
        provenance="Original local meshes and effects. Solar System Scope map adaptations are listed in assets/NOTICE.txt.",
        parts=parts,
    ),
)
write("checks.json", dict(schema_version=1, build=sha, page=fragment, checks=checks))

frames = [
    (
        "drill-in-orbit",
        "01 · Find the gap",
        "Calypso’s drive is missing. The red outline marks the empty socket at 18.",
    ),
    (
        "drill-separated",
        "02 · Inspect the branch",
        "Separate the model, rotate it and select sphere 17 to put it first.",
    ),
    (
        "drill-patching",
        "03 · Order the drones",
        "The reserve carrier lends its working deck. Spend one alloy and one day.",
    ),
    (
        "drill-patched",
        "04 · Recheck thrust",
        "Full hull points leave the drive offline. The main transfer remains grounded.",
    ),
    (
        "drill-in-tow",
        "05 · Call Vega",
        "Two lines lead to Earth. The ship keeps its damage for the whole trip.",
    ),
    (
        "drill-drydock",
        "06 · Choose a spare",
        "Select 18 to compare the salvaged engines with fabricating an ion drive.",
    ),
    (
        "drill-fitting",
        "07 · Fit one Torch cluster",
        "The existing socket accepts the stored engine for no extra alloy.",
    ),
    ("drill-ready", "08 · Clear the ship", "Check all 18 modules. Thrust has risen from 14 to 92."),
    (
        "drill-redeployed",
        "09 · Fly back to Mars",
        "The fitted drive appears on the same ship in the next live fight.",
    ),
    (
        "campaign-lite-patrol",
        "10 · Try going without repairs",
        "In the main campaign, a patrol begins with only 874 of 1,200 hull points.",
    ),
]
phone = [
    ("drill-phone-in-orbit", "Inspect", "Tap the missing section."),
    ("drill-phone-patching", "Patch", "Prioritize the sphere."),
    ("convoy-phone-lite-luna", "Tow", "A second port at Luna."),
    ("drill-phone-drydock", "Fit", "Select the stored engine."),
]
galleryFrames = [
    (
        "recovery-042",
        "42 · Service",
        "Separate repair beams terminate at the pressure sphere and solar array.",
    ),
    ("recovery-136", "136 · Tow", "The winch and hull anchor at either end of each line track the ships."),
    ("recovery-224", "224 · Approach", "The new drive moves towards the aft grid cell."),
    (
        "recovery-264",
        "264 · Refit",
        "The Torch cluster is seated. The scene uses the exact refitted layout.",
    ),
]


def card(triple):
    tag, name, caption = triple
    path = "evidence/" + tag + ".png"
    assert (rec / path).is_file()
    return f'<figure><a href="{path}"><img src="{path}" alt="{escape(caption)}" loading="lazy"></a><figcaption><b>{escape(name)}</b>{escape(caption)}</figcaption></figure>'


def flight_check(entry):
    heading = escape(entry["criterion"])
    state = entry["status"]
    proof = "".join(f'<a href="{path}">{escape(path[9:])}</a>' for path in entry["evidence"])
    return f'<details><summary><span class="{state}">{state}</span>{heading}</summary><p>{escape(entry["result"])}</p><nav>{proof}</nav></details>'


report_menu = """<nav><a href="../../../dist/index.html#recovery">Fly the recovery drill ↗</a><a href="../../../dist/index.html#damage">Service my fleet ↗</a><a href="report.md">Flight report</a><a href="checks.json">Checks</a><a href="parts.json">Components</a></nav>"""
theme = """
*{box-sizing:border-box}body{max-width:1300px;margin:auto;padding:48px clamp(16px,4vw,70px);background:#050d17;color:#f1f7ff;font:16px/1.55 system-ui,sans-serif}
header{padding-block:3vh 4vh;border-bottom:1px solid #24374a}small,summary span,em{font:600 13px/1.45 monospace;letter-spacing:.1em;text-transform:uppercase;color:#ff974f}
h1{margin:.08em 0 .18em;font-size:clamp(44px,8vw,84px);line-height:1.1;letter-spacing:-.045em}h2{font-size:clamp(24px,4vw,32px);margin:1.35em 0 .4em}
p{max-width:76ch;color:#bdd1e3}nav{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-top:18px}a{color:#9cd9fc;text-underline-offset:4px}
nav a{display:inline-block;padding:.62em 1em;border:1px solid #314762;background:#0d1d2f;text-decoration:none;overflow-wrap:anywhere}
header nav a:first-child{background:#ff974f;border-color:#ff974f;color:#06101d;font-weight:750}a:hover,summary:hover{filter:brightness(1.28)}
section{display:grid;gap:1.1rem;grid-template-columns:repeat(2,minmax(0,1fr))}figure{margin:0;overflow:hidden;background:#0c1826;border:1px solid #223852}
img{width:100%;display:block}figcaption{padding:1em;color:#b7cbdf}b{display:block;font-size:18px;color:white}#small{grid-template-columns:repeat(4,minmax(0,1fr))}
details{padding:1em 0;border-top:1px solid #2f455c}summary{cursor:pointer;font-weight:650}summary span{display:inline-block;width:6.5em}span.pass{color:#66eac1}
details nav a{font:13px monospace;padding:.4em .58em}footer{margin-top:56px;color:#98b0c7;overflow-wrap:anywhere}
@media(max-width:760px){body{padding-top:20px}section{grid-template-columns:1fr}#small{grid-template-columns:repeat(2,minmax(0,1fr))}#small figcaption{padding:.7em;font-size:14px}}
"""
write(
    "review.html",
    f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Orbital Vanguard · Recovery | Flight report</title><style>{theme}</style></head>
<body><header><small>Orbital Vanguard &nbsp; / &nbsp; 6.0 &nbsp; / &nbsp; Flight report</small>
<h1>Bring Calypso home</h1>
<p>Mars orbit, day 74. The last hit tore off the ion drive and cracked a pressure sphere. Leviathan-L still has working drones. A spare engine from the defense of Earth is waiting in storage.</p>
{report_menu}</header>
<main><h2>From damage to redeployment</h2><p>The first nine views follow the same ship. Click any image to open the original. Reset the separate drill to try a different drive.</p>
<section>{"".join(map(card, frames))}</section>
<h2>Touch controls</h2><p>Browser emulation at phone size, including a two-ship tow to Luna.</p>
<section id="small">{"".join(map(card, phone))}</section>
<h2>Recovery in Blender</h2><p>These are rendered frames from the <a href="../../../models/recovery/Orbital-Vanguard-Recovery.blend">editable scene</a>. Open at frame 136, press Space or scrub the timeline. The <a href="../../../models/recovery/README.md">model guide</a> lists the pivots and materials.</p>
<section>{"".join(map(card, galleryFrames))}</section>
<h2>Flight checks</h2><p>{units} tests passed. A separate sweep checked all {sweep["cuts"]} mounts across 17 plans. Expand a row for the conditions and evidence. Player feedback and physical-device checks remain open.</p>
{"".join(map(flight_check, checks))}</main><footer><em>Build</em> &nbsp; {sha}<p>Model credits are in <a href="../../../assets/NOTICE.txt">art and map attribution</a>. See <a href="../../../README.md">README</a> for the build and controls.</p></footer>
</body></html>""",
)

perftable = "\n".join(speed)
sims = "\n".join(simrows)
driver = load("measure")["graphics"]["driver"]
ships = "\n".join(
    f"| {Path(p['file']).stem} | {p['sections']} | {p['largestBranch']} |" for p in sweep["plans"]
)
write(
    "report.md",
    f"""# Orbital Vanguard · Recovery

[Fly the Mars drill](../../../dist/index.html#recovery) · [Open the flight board](review.html) · [Controls and rules](../../../README.md) · [Service models](../../../models/recovery/README.md)

## What changed

Campaign damage stays with each hull through victories, withdrawals, defeats, reassignment and saved games. The fitted blueprint retains the missing sockets. A surviving drone bay can service a different ship. Emergency towing moves the whole convoy to a reachable visited yard and advances the strategic clock. At the yard, select a connected gap and fit a stored module or fabricate the original. Replacing a propulsive or combat module changes what the next flight can do.

The drill starts on day 74 and uses a separate practice state. Select the damaged pressure sphere at section 17, then **Deploy drones → Tow to Earth → Fit Torch cluster → Return to Mars**. In a normal campaign, use **D** on the map, **I** for a combat repair priority and **3** to launch repair drones. A field order costs one alloy and one campaign day. A tow and a reserve rebuild take campaign time without charging alloy or cores. A reserve rebuild still uses available matching spares. Scheduled raid deadlines and production continue.

## Observed flights

- Withdrew from Mars with a damaged sphere and solar array, plus a missing drive at section 18. Drones brought Calypso from 1,889.32 to 2,119 hull points. Fractional health persists in the simulation. The HUD rounds current HP and gains up independently, so their displayed difference can be off by one.
- The drive stayed offline at full hull. The 30-day tow finished on day 105. One intact Torch cluster was fitted on day 106 at zero alloy cost. Thrust went from 14 to 92. The next Mars battle opened at 2,119 HP. The [seven checkpoints](../../../examples/recovery/README.md) include a victorious return with fresh damage.
- On an Earth patrol the carrier entered combat at 874 of 1,200 after wreck recovery and a reload. A separate forced defeat from 0.9% hull tested a cashless rebuild. A staged Luna outpost exercised a tow with two wounded ships.
- Two continuous browser campaigns finished with 21 sites, nine research projects and ten victories each. Classic ships took {len(c1["actions"])} route actions and {len(c1["service_orders"])} service or tow orders. Pioneer took {len(c2["actions"])} actions plus {len(c2["service_orders"])} orders. Its final hull carried 22 modules. The recorded saves use test profiles.
- Two further fixed-input simulations used the same game logic with different research priorities.

| Route | Final day | Service orders | Alloy spent on service | Tows |
|---|---:|---:|---:|---:|
{sims}

## Section-by-section recovery

Started from a research-complete checkpoint with extra supplies, placed each ship at Earth, bypassed shields and forced a direct hit on one module at a time. The command-core case caused a defeat. Each other hit was followed by withdrawal. One copy of each hurt ship was rebuilt by reserve crews with zero starting materials. On the second copy the yard restored one reachable section at a time and repaired remaining hull damage. Saved and restored both formats after each replacement. Each next flight had to match the same layout, health and thrust, without creating spare stock.

There were {sweep["cuts"]} hits, {sweep["replaced"]} individually fitted replacement sections and {sweep["checkpoints"]:,} save comparisons per format. Largest loss includes the piece hit and excludes total command-core destruction.

| Plan | Sections | Largest loss |
|---|---:|---:|
{ships}

## Interchangeable salvage

For an independent test, the same yard received a staged wreck containing one of each unlocked, nonstandard weapon, drive and drone bay. The test used normal recovery orders and repeated the experiment on all 17 custom plans and all four classic frames. It removed each piece of equipment in turn, tried every item in the crate and compared the result to the flight model. Every successful repair spent one compatible spare and zero extra alloy or cores. A second press could never fit a second copy to an occupied mount. All rejected jobs left the entire campaign unchanged.

| Outcome | Attempts |
|---|---:|
| Weapon fitted | {counts["gun"]} |
| Drive fitted | {counts["engine"]} |
| Drone bay fitted | {counts["bay"]} |
| Wrong mount | {gear["wrongSlot"]} |
| Insufficient power | {gear["power"]} |
| Total | {gear["total"]:,} |

## Test conditions

{units} automated tests passed with zero skipped. The working baseline had {base}. Chromium {host["browser"]} ran on the shared Linux Cloud computer. Firefox {load("drill-offline-firefox")["browser"]} and WebKit {load("drill-offline-webkit")["browser"]} loaded the standalone drill at file URLs with HTTP and HTTPS blocked. Phone sizes simulated touch. The compact fragment ran in a script-only local host. A saved OV1 profile crossed from the full game into the compact edition, was serviced, saved, reloaded and transferred back. The drill made no writes to the hosted campaign. Profile changes between editions require manual save codes.

The Page resolves service actions immediately. The full game animates jobs after committing the order. Use Skip to jump to the result. Reloading cannot charge a completed order again. Live battles save their outcome when resolved. Closing a tab during an unfinished fight restores the last checkpoint.

The captioned video is a {film["duration"]:.3f}-second browser capture. A stepped game clock and 24 fps encoding allow software rendering to finish. The Blender shot is a separate, editable illustration with a compressed timeline. The accompanying stills come from the reopened 264-frame scene in Blender {rig["version"]}.

### Timing

Measured at 1280 × 720 and device pixel ratio 1 in Chromium. WebGL reported `{driver}`. The fallback used Canvas 2D. Each row is one live-clock job. Timing measures intervals between requested display callbacks, excluding the click and return to inspection. Peak WebGL calls and triangles count the inspection canvas. Timing includes instrumentation overhead. The readings do not predict hardware-accelerated desktop or mobile performance.

| Renderer | Action | Intervals | Median ms | p95 ms | Mean fps | Peak draws | Peak triangles |
|---|---|---:|---:|---:|---:|---:|---:|
{perftable}

## Reproduce

Use Node {build["node"]}, Python 3.11 or newer, the locked npm dependencies and current Playwright browsers. Building the library also needs FFmpeg with libwebp. See the main [README](../../../README.md) for optional Blender, recording and compact host dependencies.

```sh
npm ci
npm run build
npm test
npm run test:examples
npm run test:recovery-sweep
node tools/sol-tour.js --recovery
node tools/sol-tour.js --recovery --energy
npm run test:recovery-browser
npm run test:recovery-offline
npm run test:page
npm run test:campaign
npm run test:career
npm run test:recovery-perf
npm run build:library
npm run test:library
npm run test:rebuild
npm run review
```

Use `npm run review` to check the included observations against the shipped files. When repeating tests without the optional walkthrough movie, keep the original release evidence and direct new runs to a different EVIDENCE directory. Rerendering Blender or recording a different playthrough changes those assets. Renew the matching evidence before packaging a different build.

- Full build SHA-256 `{sha}`
- Page SHA-256 `{fragment}` ({widget.stat().st_size:,} bytes)
- [Components and accepted sources](parts.json) · [Observed checks and evidence](checks.json)
- Additional paid asset, generation or API services used for Recovery cost $0. Cloud compute and subscription use were not separately metered. Map credits are in [NOTICE](../../../assets/NOTICE.txt).

## Player check still open

Try a fresh recovery drill with the sound on, then reset and try the other engine. See whether the color, shape and status text make it clear why a full hull still cannot fly. Check whether the repair order is readable and tappable on a physical phone. From the campaign, decide whether a 30-day tow is worth a looming raid. The next small experiment is to compare these choices with a saved alternate repair order. Pacing and enjoyment need player feedback.
""",
)
print(
    f"Recovery review verified {len(parts)} sources, {len(checks) - 2} passed checks and two pending playtest items."
)
