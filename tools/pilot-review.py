"""Verify the pilot release and assemble a self-contained review from game captures.

Run with --capture only after inspecting a new test pass. The default is
read-only for the acceptance evidence and only writes the HTML board.
"""

from pathlib import Path
from hashlib import sha256
from html import escape
import json
import os
import re
import subprocess
import sys

project = Path(__file__).resolve().parents[1]
folder = project / "game-dev/slices/pilots"
images = folder / "captures"
work = Path(os.environ.get("PILOT_EVIDENCE", project / "scratch/pilots"))
build = project / "dist/index.html"
page = project / "page/orbital-vanguard.html"


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def digest(path):
    return sha256(path.read_bytes()).hexdigest()


def store(path, value):
    path.write_text(
        json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )


def source_record():
    sources = [
        (
            "crew",
            None,
            "Service number",
            "The roster follows people through each battle. Pilot and hull records are independent.",
            "src/sol/pilots.js",
        ),
        (
            "portrait",
            "crew",
            "Cell by service number modulo 16",
            "One four-by-four sheet of original adult pilot portraits.",
            "assets/pilots/crew.webp",
        ),
        (
            "prompt",
            "portrait",
            "Static source",
            "Accepted generation directions.",
            "game-dev/slices/pilots/portrait-prompt.txt",
        ),
        (
            "record",
            "crew",
            "Selected pilot and cockpit",
            "Read the log, send drones, rebuild or reassign.",
            "src/sol/pilotRoom.js",
        ),
        (
            "sortie",
            "crew",
            "Occupied post",
            "Fire intervals use the pilot’s starting rank. A loss releases one capsule.",
            "src/sol/airOps.js",
        ),
        (
            "settlement",
            "sortie",
            "Battle receipt",
            "Reconcile pilot awards with surviving carriers and their damaged wings.",
            "src/sol/recovery.js",
        ),
        (
            "rendezvous",
            "sortie",
            "World position and velocity",
            "Inherit the launch vector, slow in the orbital frame, intercept and tow to a carrier port.",
            "src/sol/lifeboat.js",
        ),
        (
            "kite",
            "rendezvous",
            "Capsule center",
            "Independent drift. Orientation follows the arms after capture.",
            "src/sol/rescueModel.js",
        ),
        (
            "ibis",
            "rendezvous",
            "Drone center",
            "Steer to the capsule and reverse to tow. The two centers remain 2.185 model units apart.",
            "src/sol/rescueModel.js",
        ),
        (
            "dorsal",
            "ibis",
            [-0.315, 1.255, 0],
            "Local Z rotation from −0.299 radians to zero.",
            "src/sol/rescueModel.js",
        ),
        (
            "ventral",
            "ibis",
            [-0.315, -1.255, 0],
            "Local Z rotation from +0.299 radians to zero.",
            "src/sol/rescueModel.js",
        ),
        (
            "chase",
            "rendezvous",
            "Selected capsule and drone",
            "Follow interception, capture and tow. Cycle through active rescues.",
            "src/sol/airConsole.js",
        ),
        (
            "orbit",
            "record",
            "Local beacon",
            "Skippable pickup replay. The order settles before playback.",
            "src/sol/rescueFeed.js",
        ),
        (
            "orders",
            "sortie",
            "60 Hz instructor",
            "In the isolated Saturn drill, issue the same normal commands as the checkpoint generator.",
            "src/sol/rescueTraining.js",
        ),
        (
            "page",
            "crew",
            "Selected roster entry",
            "The compact edition shares the career, assignment and rescue simulation.",
            "src/sol/widget.js",
        ),
        (
            "export",
            "ibis",
            "Model origins",
            "Write static meshes and an inspection clip using the in-game hinge transforms.",
            "tools/pilot-models.js",
        ),
    ]
    return dict(
        schema_version=1,
        coordinates=read(folder / "brief.json")["axes"],
        provenance="The supplied modular carrier study and existing flight hardware inform both SAR vehicles. All geometry is procedural. OpenAI image generation produced the original crew sheet, encoded as WebP. The game crops the sheet in CSS. No portraits of real pilots were supplied.",
        references=[
            "assets/NOTICE.txt",
            "game-dev/slices/wing/parts.json",
            "game-dev/slices/maintenance/parts.json",
            "examples/pilots/trace.json",
        ],
        parts=[
            dict(
                id=k, parent=p, pivot=c, motion=m, source=f, sha256=digest(project / f)
            )
            for k, p, c, m, f in sources
        ],
    )


def verify(path, key):
    if digest(path) != key:
        raise ValueError(
            f"Changed input {path}. Review the new build and recapture before releasing it."
        )


def collect():
    game_id = digest(build)
    page_id = digest(page)
    tests = subprocess.run(
        ["npm", "test"], cwd=project, text=True, stdout=subprocess.PIPE, check=True
    ).stdout
    summary = {
        k: int(re.search(rf"\b{k} (\d+)\s*$", tests, re.M).group(1))
        for k in ("tests", "pass", "fail", "skipped", "cancelled", "todo")
    }
    assert summary["tests"] == summary["pass"] > 0
    hit = subprocess.run(
        ["node", "tools/pilot-sweep.js"],
        cwd=project,
        text=True,
        stdout=subprocess.PIPE,
        check=True,
    )
    sweep = json.loads(hit.stdout)
    subprocess.run(
        ["node", "tools/pilot-drill.js"],
        cwd=project,
        stdout=subprocess.DEVNULL,
        check=True,
    )
    runs = {}
    for group, names in [
        (
            "stable",
            [
                "drill",
                "drill-phone-lite",
                "guided",
                "guided-phone-lite",
                "career-lite",
                "career-phone-lite",
                "layout-lite",
            ],
        ),
        ("manual", ["flight", "flight-phone-lite", "flight-abandon-lite"]),
        ("double", ["pair-lite", "pair-phone-lite"]),
        ("webkit", ["drill-phone-offline", "drill-reduced-offline"]),
        ("firefox", ["drill-phone-offline", "drill-reduced-offline"]),
    ]:
        for name in names:
            r = read(work / group / (name + ".json"))
            assert r["ok"] and not r["errors"] and r["sha256"] == game_id, (group, name)
            if name.startswith(("guided", "drill")):
                assert r["campaignUnchanged"]
            if name.startswith("career"):
                assert (
                    r["legacy"]
                    and r["locateOnly"]
                    and r["veteran"] == [18, 258, 11, 25, 7, -1]
                )
            if name.startswith("pair"):
                assert r["cycled"]
            if name.startswith("layout"):
                assert not any(v[-1] for v in r["dimensions"])
                r["panels"] = sorted({v[0] for v in r["dimensions"]})
                r["viewports"] = [
                    list(k)
                    for k in sorted({tuple(v[1:3]) for v in r.pop("dimensions")})
                ]
            runs[r["engine"] + "/" + name] = {
                k: v
                for k, v in r.items()
                if k not in ("screens", "actions", "case", "engine", "sha256")
            }
    synced = read(work / "sync/test.json")
    assert synced["sha256"] == game_id and not synced["errors"]
    career_sync = [(x[1], x[3]) for x in synced["writes"] if x[0] == "Air crew"]
    assert career_sync == [(200, n) for n in range(1, 5)]
    take = read(work / "film/take.json")
    assert take["game"] == game_id and not take["errors"] and not take["proof"]
    movie = work / "film/Orbital-Vanguard-Pilot-Rescue.mp4"
    media = json.loads(
        subprocess.check_output(
            [
                "ffprobe",
                "-v",
                "error",
                "-show_entries",
                "stream=codec_name,width,height,nb_frames,duration",
                "-of",
                "json",
                str(movie),
            ]
        )
    )
    assert int(media["streams"][0]["nb_frames"]) == len(take["frames"])
    assert media["streams"][1]["codec_name"] == "aac"
    subprocess.run(
        [
            "ffmpeg",
            "-v",
            "error",
            "-xerror",
            "-threads",
            "2",
            "-i",
            str(movie),
            "-f",
            "null",
            "-",
        ],
        check=True,
    )
    page_log = (work / "pagefinal.log").read_text()
    assert (
        "restored via code and recovered a live ejection" in page_log
        and "Traceback" not in page_log
    )
    assert (project / "scratch/widget/index.html").exists()
    assert page.stat().st_size <= 262144
    exports = read(work / "models/models.json")
    validation = read(work / "models/validation.json")
    for row in exports["assets"]:
        verify(work / "models" / (row["name"] + ".glb"), row["sha256"])
    assert [a["triangles"] for a in exports["assets"]] == [
        b["triangles"] for b in validation["assets"]
    ]
    headers = read(work / "headers/sizes.json")
    assert len(headers) == 3 and all(
        not row["errors"] and row["n"] == 1275 for row in headers
    )
    record = dict(
        game=game_id,
        headers=headers,
        page={
            "sha256": page_id,
            "bytes": page.stat().st_size,
            "host": "Visualize sandbox preview",
            "pilotRoundTrip": True,
        },
        node={
            "version": subprocess.check_output(["node", "-v"], text=True).strip(),
            **summary,
        },
        browsers=runs,
        sync={
            "browser": synced["browser"],
            "database": synced["database"],
            "identity": synced["auth"],
            "pilotWrites": career_sync,
            "conflictDetected": any(x[1] == 409 for x in synced["writes"]),
        },
        flight={
            "sha256": digest(movie),
            "streams": media["streams"][:2],
            "duration": take["duration"],
            "chapters": take["chapters"],
            "crew": take["checks"],
        },
        models={"exports": exports, "validation": validation},
    )
    images.mkdir(exist_ok=True)
    store(images / "runs.json", record)
    store(images / "sweep.json", sweep)
    store(images / "career.json", read(project / "examples/pilots/trace.json"))
    store(folder / "parts.json", source_record())

    # Still frames come from the shipping game. No composited overlays.
    for key, path in {
        "beacon": "stable/drill-beacon.png",
        "ejection": "stable/guided-signal.png",
        "intercept": "film/f00264.jpg",
        "tow": "film/f00504.jpg",
        "debrief": "film/f00760.jpg",
        "reserve": "stable/drill-reserve.png",
        "order": "stable/drill-order.png",
        "return": "stable/drill-assigned.png",
        "captain": "stable/career-lite-captain.png",
        "touch": "stable/guided-phone-lite-signal.png",
        "dual": "double/pair-phone-lite-dual.png",
        "switch": "double/pair-phone-lite-switch.png",
        "assigned": "stable/guided-phone-lite-return.png",
        "page": "pagefinal/page-reassigned.png",
    }.items():
        subprocess.run(
            [
                "magick",
                str(work / path),
                "-strip",
                "-quality",
                "86",
                str(images / (key + ".webp")),
            ],
            check=True,
        )
    evidence = [
        (
            "career",
            "simulator",
            "Keep the same pilot through losses, promotions, rescue, repair and relaunch in 11 battles.",
            "captures/career.json",
            "captures/captain.webp",
        ),
        (
            "pickup",
            "physics",
            "Rendezvous and return despite inherited motion, disabled ports and multiple simultaneous ejections.",
            "captures/sweep.json",
            "captures/tow.webp",
        ),
        (
            "loss",
            "browser",
            "Keep a beacon through withdrawal and allow a later pickup. Keep the hardware lost until paid for.",
            "captures/runs.json",
            "captures/beacon.webp",
            "captures/order.webp",
        ),
        (
            "tracking",
            "browser",
            "Switch tracking between a safe returning pilot and a new emergency without losing either.",
            "captures/dual.webp",
            "captures/switch.webp",
            "captures/runs.json",
        ),
        (
            "roster",
            "browser",
            "Recruit, swap, rebuild, assign and reload without changing the other saves. Handle pre-career saves.",
            "captures/runs.json",
            "captures/return.webp",
        ),
        (
            "transfer",
            "integration",
            "Restore the same crew with a simulated account across desktop and phone clients, a local Worker and SQLite.",
            "captures/runs.json",
        ),
        (
            "page",
            "integration",
            "Rescue, reassign and round-trip the portable save in the sandbox preview.",
            "captures/runs.json",
            "captures/page.webp",
        ),
        (
            "headers",
            "layout",
            "Fit all hangar controls on narrow phones, during drills and with saved designs.",
            "captures/runs.json",
        ),
        (
            "projection",
            "visual",
            "Show the pilot, the drone and the capsule at useful scale with legible controls.",
            "captures/touch.webp",
            "captures/ejection.webp",
            "captures/reserve.webp",
        ),
        (
            "rig",
            "import",
            "Reopen all three GLBs, check geometry and measure moving arm pivots in Blender.",
            "captures/runs.json",
        ),
    ]
    accepted = [
        dict(id=k, type=t, condition=condition, status="passed", evidence=list(paths))
        for k, t, condition, *paths in evidence
    ]
    accepted.append(
        dict(
            id="player",
            type="human playtest",
            condition=read(folder / "brief.json")["hypothesis"],
            status="pending",
            evidence=[],
        )
    )
    hashes = {p.name: digest(p) for p in sorted(images.iterdir()) if p.is_file()}
    store(
        folder / "checks.json",
        dict(
            schema_version=1,
            build=game_id,
            page=page_id,
            checks=accepted,
            evidenceSha256=hashes,
        ),
    )


if "--capture" in sys.argv:
    collect()
brief = read(folder / "brief.json")
checks = read(folder / "checks.json")
parts = read(folder / "parts.json")
seen = set()
for node in parts["parts"]:
    assert node["id"] not in seen and (not node["parent"] or node["parent"] in seen)
    seen.add(node["id"])
    verify(project / node["source"], node["sha256"])
for source in parts["references"]:
    assert (project / source).is_file()
for name, sha in checks["evidenceSha256"].items():
    verify(images / name, sha)
for artifact, key in ((build, "build"), (page, "page")):
    if artifact.exists():
        verify(artifact, checks[key])
for check in checks["checks"]:
    assert (check["status"] == "pending" and check["type"] == "human playtest") or (
        check["status"] == "passed" and check["evidence"]
    )
    for item in check["evidence"]:
        assert (folder / item).is_file()

runs = read(images / "runs.json")
trace = read(images / "career.json")
sweep = read(images / "sweep.json")
assert runs["game"] == checks["build"] and runs["page"]["sha256"] == checks["page"]
assert runs["node"]["tests"] == runs["node"]["pass"] > 0
assert all(not r["errors"] and r["ok"] for r in runs["browsers"].values())
assert runs["sync"]["conflictDetected"] and len(runs["sync"]["pilotWrites"]) == 4
assert runs["flight"]["crew"][-1]["pilots"][2] == [18, 20, 1, 1, 1, -1]
assert trace == read(project / "examples/pilots/trace.json")
assert (
    trace["history"][-1]["rank"] == "Captain" and trace["history"][-1]["rescues"] == 7
)
assert (
    sweep["scenarios"] == 1104
    and sweep["recovered"] == 1848
    and sweep["largestGroup"] == 32
)
assert len(runs["browsers"]["chromium/layout-lite"]["viewports"]) == 17


def shot(key, caption):
    assert key + ".webp" in checks["evidenceSha256"]
    url = "captures/" + key + ".webp"
    return f'<figure><a href="{url}"><img src="{url}" alt="{escape(caption)}" loading="lazy"></a><figcaption>{escape(caption)}</figcaption></figure>'


rows = ""
previous = None
for record in trace["history"]:
    if record["rank"] == previous:
        continue
    previous = record["rank"]
    rows += f"<tr><td>{escape(previous)}</td><td>{record['battle']}</td><td>{record['xp']}</td><td>{record['rescues']}</td><td>+{record['bonus']}%</td></tr>"

home = "https://mixers28.github.io/scifi/"
board = f"""<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Orbital Vanguard · Rescue under fire</title>
<style>
*{{box-sizing:border-box}}html{{color-scheme:dark;background:#060e18;color:#f1f7fe;font:16px/1.53 system-ui,sans-serif}}body{{margin:0}}main,header,footer{{width:min(1160px,92vw);margin:auto}}header{{padding:36px 0 24px}}header>div{{display:flex;align-items:center;gap:12px;color:#b1d0e7;letter-spacing:.14em;font:600 .88rem ui-monospace,monospace;text-transform:uppercase}}
header svg{{height:32px;width:40px}}header span{{color:#82dcff}}a{{color:#88ddff;text-underline-offset:.2em}}a:hover{{color:white}}:focus-visible{{outline:3px solid #fff;outline-offset:3px}}
h1,h2,h3{{line-height:1.04;letter-spacing:-.03em}}h1{{font-size:clamp(2.42rem,6.1vw,4.7rem);margin:.46em 0 .24em}}h2{{font-size:clamp(1.6rem,3.8vw,2.52rem);margin:.29em 0 .64em}}p{{max-width:70ch;margin:0 0 1.15em;color:#c4d5e7}}strong{{color:#fff}}header p{{font-size:1.1rem}}
nav{{display:flex;flex-wrap:wrap;gap:.58em;margin:1.5em 0 0}}
nav a{{display:inline-flex;align-items:center;justify-content:center;text-decoration:none;padding:.75em 1.18em;background:#102338;border:1px solid #42627c;color:#ecf7ff;font-weight:650;font-size:.94rem;border-radius:4px}}nav a:first-child{{color:#160e0a;background:#ff9850;border-color:#ff9850}}nav a:hover{{filter:brightness(1.16)}}
.main{{display:grid;grid-template-columns: minmax(0,1.58fr) minmax(248px,1fr);gap:clamp(18px,3vw,42px);align-items:center}}.lead{{margin:12px 0 22px}}.lead img{{width:100%;display:block;border:1px solid #34516a}}.eyebrow{{font:bold .8rem/1.4 ui-monospace,monospace;letter-spacing:.085em;text-transform:uppercase;color:#ffad70}}section{{padding:32px 0;border-top:1px solid #28435a}}
.gallery,.phones{{display:grid;grid-template-columns:1fr 1fr;gap:20px}}.phones{{grid-template-columns:repeat(4,minmax(0,1fr))}}
figure{{margin:0;min-width:0}}figure a{{display:block}}figure img{{display:block;width:100%;height:auto;border:1px solid #325270}}figcaption{{margin-top:.7em;color:#bdd2e5;font-size:.95rem}}table{{border-collapse:collapse;font-variant-numeric:tabular-nums;width:100%;font-size:clamp(.77rem,1.1vw,.94rem)}}th,td{{border-bottom:1px solid #314555;text-align:right;padding:.64em .25em}}th{{color:#94dff8;font-weight:550}}th:first-child,td:first-child{{text-align:left}}td:last-child{{color:#69edce}}.career{{display:grid;grid-template-columns:1fr 1.23fr;align-items:center;gap:3vw}}footer{{border-top:1px solid #28435a;padding:25px 0 48px}}footer a{{margin-right:1em;line-height:2.4}}footer p{{font-size:.95rem}}
@media(max-width:850px){{.main,.career{{grid-template-columns:100%}}.phones{{grid-template-columns:1fr 1fr}}.lead{{margin-top:0}}.career table{{margin-bottom:20px}}}}
@media(max-width:640px){{.gallery{{grid-template-columns:100%}}.phones{{gap:12px}}figcaption{{font-size:.86rem}}nav a{{width:100%}}header>div{{letter-spacing:.04em;font-size:.75rem}}section{{padding:24px 0}}}}
</style></head>
<body><header><div><svg aria-hidden="true" viewBox="0 0 48 36" fill="none" stroke="#ff9952" stroke-width="3"><path d="M3 32 24 3l21 29-21-9Z"/><path d="M17 22 24 12l7 10M24 23v12"/></svg>Orbital Vanguard <span> / 6.3</span></div>
<h1>Rescue under fire</h1>
<p>Ensign Hana “Echo” Sato is flying Shrike 02 through Saturn’s rings. If her interceptor breaks up, send a drone to get her home.</p>
<nav><a id="flight" href="{home}#rescue-flight">Begin guided battle</a><a id="orbit" href="{home}#rescue-drill">Start after ejection</a><a id="campaign" href="{home}">Play campaign</a><a href="{home}#pilots">Open your roster</a></nav>
</header><main>
<div class="main">
<a class="lead" href="{home}#rescue-flight"><img alt="Echo in her orange escape capsule above the rings of Saturn" src="captures/ejection.webp"></a>
<div><div class="eyebrow">01 / Ring ambush</div><h2>Listen for the beacon</h2>
<p>Select <strong>Begin drill</strong>. The bridge crew runs the carrier. When the battle pauses, tap <strong>Rescue</strong> or press <strong>B</strong>. Watch the Ibis drone match the capsule’s motion.</p><p>Both drills share a practice save in this tab. Choose <strong>Exit drill</strong> to return to your campaign.</p></div>
</div>
<section><div class="eyebrow">02 / Flight deck</div><h2>Recover the pilot</h2>
<div class="gallery">
{shot("intercept", "Echo’s first pass. She fights in a custom interceptor launched from a hull port.")}
{shot("tow", "Once the two arms close around the capsule, Echo is safe even if you have to withdraw.")}
{shot("debrief", "Two pilots reach Lieutenant. Echo keeps 20 XP and heads to reserve. Choose Salvage drones to recover hull kits.")}
{shot("beacon", "If a drone misses the pickup, open Pilots at the beacon’s orbit. A one-day sweep retrieves every stranded pilot there.")}
</div></section>
<section><div class="eyebrow">03 / Replacements</div><h2>Put Echo back in the cockpit</h2>
<p>Open <strong>Pilots</strong> with <strong>P</strong> or from the menu. Choose Echo, then <strong>Rebuild Shrike 02</strong>. Confirm your work order, return to Pilots and choose <strong>Assign Echo</strong>.</p>
<div class="gallery">
{shot("order", "Rebuild aboard the carrier or at a shipyard. A salvaged kit saves two alloy.")}
{shot("return", "Echo is back on the flight line. Her replacement pilot, Rook, goes into reserve.")}
</div></section>
<section><div class="eyebrow">04 / Touch controls</div><h2>Two pilots need help</h2><p>The rescue controls stay visible even when the air wing list is closed. Use the crosshair to move between pickups.</p>
<div class="phones">
{shot("touch", "The amber SOS marks the latest emergency.")}
{shot("dual", "Atlas is safe. Echo has just ejected.")}
{shot("switch", "Tap the crosshair to follow Echo’s capsule.")}
{shot("assigned", "A recovered pilot keeps the same service number.")}
</div></section>
<section class="career"><div><div class="eyebrow">05 / Service record</div><h2>From Ensign to Captain</h2>
<p>These are the first battles at each rank in Echo’s simulator run. Each promotion adds 3% fire rate. The record survives every replacement.</p>
<table><thead><tr><th>Rank</th><th>Battle</th><th>XP</th><th>Rescues</th><th>Rate</th></tr></thead><tbody>{rows}</tbody></table></div>
{shot("captain", "After 11 battles and seven rescues, Echo still flies Shrike 02.")}
</section>
</main><footer><p>Automated gameplay captures in Chromium. Phone screens use touch emulation. Human playtesting is still open.</p><a href="report.md">Flight report</a><a href="captures/career.json">Career log</a><a href="parts.json">Model sources</a><a href="checks.json">Checks</a></footer>
</body></html>"""
(folder / "review.html").write_text(board + "\n", encoding="utf-8")
print(
    "Checked",
    len(seen),
    "sources and",
    len(checks["evidenceSha256"]),
    "evidence files. Wrote",
    folder / "review.html",
)
