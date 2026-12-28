"""Check the evidence and rebuild the illustrated flight and model review."""

from html import escape
import hashlib
import json
from pathlib import Path
import re

root = Path(__file__).resolve().parent.parent
folder = root / "game-dev/slices/shipyard"
ev = folder / "evidence"


def read(path):
    return json.loads(path.read_text())


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def check():
    game = digest(root / "dist/index.html")
    fragment = digest(root / "page/orbital-vanguard.html")
    engine = read(folder / "brief.json")
    assert engine["budget"]["authorized_spend"] == 0 and engine["fun_hypothesis"]
    assert (folder / "report.md").is_file()
    trials = {}
    for kind in (
        "layout plans launch portable touch journey artist shared models gallery workshop measure".split()
    ):
        report = read(ev / f"yard-{kind}.json")
        assert report["suite"] == kind and report["build"] == game and not report["errors"], kind
        trials[kind] = report["results"]
    passed = (ev / "tests.txt").read_text()
    assert re.search(r"\bpass 51\b", passed) and re.search(r"\bfail 0\b", passed)
    assert "fit every module" in passed and "spending cores" in passed
    assert len((ev / "checkpoints.txt").read_text().strip().splitlines()) == 8
    for path in sorted((root / "examples").glob("[0-9][0-9]-*.txt")):
        assert path.read_text().strip().startswith("OV1.") and path.with_suffix(".json").is_file()
    assert (root / "examples/06-Asteria.txt").read_text().strip() == (
        ev / "asteria.ov"
    ).read_text().strip()
    assert {
        "separate storage",
        "build ship",
        "persist",
        "reset workshop",
        "switch back",
        "campaign gates",
    }.issubset(trials["workshop"]["verified"])
    fit = read(ev / "combinations.json")
    assert fit["build"] == game and fit["powered"] == 5764 and fit["blocked"] == 4236
    assert sum(row["powered"] + row["overload"] for row in fit["frameReport"]) == 10000
    assert trials["layout"]["count"] == 84 and not trials["layout"]["failures"]
    assert trials["journey"]["alloyMined"] == 60 and trials["journey"]["freeDrive"] == "vector"
    assert trials["journey"]["refund"] == 10 and trials["journey"]["won"] >= 2
    assert trials["gallery"]["outcome"] == "sol liberated"
    assert trials["gallery"]["custom_berths"] == trials["gallery"]["blueprints"] == 8
    assert "skip" in trials["launch"]["checks"] and "reduced motion" in trials["launch"]["checks"]
    assert "refit" in trials["plans"]["checks"] and "copy" in trials["plans"]["checks"]
    for mode in ["portable", "touch"]:
        assert {"swap", "drag", "remove", "abort trial", "reload"}.issubset(trials[mode]["verified"])
    assert trials["shared"]["summary"]["outcome"] == "orbit secured"
    assert trials["measure"]["n"] >= 120 and trials["measure"]["start"] != trials["measure"]["end"]
    page = read(ev / "page.json")
    live = read(ev / "page-readback.json")
    assert not page["errors"] and page["sha256"] == fragment and page["bytes"] <= 256 * 1024
    assert max(page["write_sizes"]) < 16384 and "full custom fleet" in page["play"]
    assert live["sha256"] == fragment and all(
        live[k]
        for k in [
            "source_matches_local",
            "state_preserved",
            "file_matches_state",
            "other_blocks_preserved",
        ]
    )
    devices = read(ev / "devices.json")
    assert not devices["errors"] and not devices["outbound"] and devices["build"] == game
    assert (
        len(devices["viewports"]) == 100
        and devices["page_code_imported"]
        and "offline" in devices["tests"]
    )
    assert not any(v["issues"] for v in devices["viewports"])
    for name in ("firefox", "webkit"):
        direct = read(ev / (name + "-offline.json"))
        assert direct["engine"] == name and direct["build"] == game
        assert not direct["errors"] and not direct["outbound"]
        assert (
            direct["source"] == "file URL" and direct["storage"] and direct["verified_initial_checkpoint"]
        )
        assert len(direct["actions"]) == 8 and len(direct["widths"]) == 3
    flight = read(ev / "browser.json")
    assert not flight["errors"] and not flight["outbound"] and flight["build"] == game
    assert (
        len(flight["actions"]) == 69
        and len(set(flight["final"]["visited"])) == 21
        and flight["final"]["here"] == "pluto"
    )
    sources = read(folder / "parts.json")
    ids = {part["id"] for part in sources["parts"]}
    assert len(ids) == len(sources["parts"]) and sum(v.startswith("module-") for v in ids) == 24
    for part in sources["parts"]:
        assert part["parent"] in ids or part["parent"] is None
        assert part["motion"] and len(part["pivot"]) == 3
    for source in [p["source"] for p in sources["parts"]] + sources["inputs"]:
        assert source["status"] == "accepted" and digest(root / source["path"]) == source["sha256"], (
            source
        )
    rebuilt = read(ev / "rebuild.json")
    for path, bundle in rebuilt["bundles"].items():
        assert bundle["repeats"] == [digest(root / path)] * 2
        assert bundle["sha256"] == digest(root / path)
    for path, sha in rebuilt["files"].items():
        assert digest(root / path) == sha, path
    rigs = read(ev / "workshop.json")
    glbs = read(ev / "blender.json")
    assert len(rigs["ships"]) == len(glbs) == 8
    for ship in rigs["ships"]:
        assert ship["animated_groups"] > 7 and min(ship["edge_clearance"].values()) > 0.04
        assert len(ship["edge_clearance"]) == 5
    for g in glbs:
        assert g["other_parts_stationary"] and g["turret_travel_m"] > 0
    compare = read(ev / "comparisons.json")
    assert compare["build"] == game and compare["mine"]["drill"] - compare["mine"]["mixed"] == 12
    demo = read(ev / "gameplay.json")
    assert demo["build"] == game and len(demo["streams"]) == 2
    assert len(demo["chapters"]) == 18 and len({s[2] for s in demo["assembly_checkpoints"]}) == 5
    assert sum(q["capture"] == "fixed-step game render" for q in demo["chapters"]) == 10
    if (root / demo["filename"]).exists():
        assert digest(root / demo["filename"]) == demo["sha256"]
    return game, rigs, compare, trials, flight


def verification():
    checks = read(folder / "checks.json")
    evidence = {
        "legacy": ("simulation and browser", "tests.txt checkpoints.txt browser.json page-readback.json"),
        "salvage": ("playthrough", "yard-journey.json intact-drive.png first-fit.png first-ship.png"),
        "fleet": (
            "playthrough",
            "yard-gallery.json designer-roster.png designer-won.png yard-journey.json",
        ),
        "practice": (
            "browser",
            "yard-workshop.json workshop-ready.png workshop-gallery.png workshop-reset.png",
        ),
        "costs": (
            "simulation and browser",
            "tests.txt combinations.json asteria-overdraw.png asteria-review.png",
        ),
        "trial": ("playthrough", "yard-artist.json yard-plans.json asteria-score.png"),
        "tuning": ("controlled comparison", "comparisons.json tests.txt"),
        "mesh": (
            "reimport and visual inspection",
            "blender.json workshop.json yard-models.json yard-launch.json studio-asteria-modules.png kestrel-live.png",
        ),
        "devices": ("browser", "devices.json yard-layout.json yard-portable.json yard-touch.json"),
        "compact": (
            "sandbox and state readback",
            "page.json page-readback.json yard-shared.json page-shipyard.png",
        ),
        "timing": ("software renderer", "yard-measure.json timing-ship.png"),
        "release": (
            "build and browser",
            "rebuild.json preview.txt devices.json offline.png gameplay.json firefox-offline.json webkit-offline.json firefox-dock.png webkit-dock.png",
        ),
    }
    for entry in checks["checks"]:
        if entry["id"] == "human":
            entry.update(status="pending", type="human", evidence=[])
            continue
        kind, paths = evidence[entry["id"]]
        links = ["evidence/" + name for name in paths.split()]
        for link in links:
            assert (folder / link).is_file(), link
        entry.update(status="passed", type=kind, evidence=links)
    assert len(checks["checks"]) == len(evidence) + 1
    (folder / "checks.json").write_text(json.dumps(checks, indent=2) + "\n")
    return checks["checks"]


def image(path, caption, tag=""):
    assert (ev / path).stat().st_size > 2000
    return f'<figure class="{tag}"><a href="evidence/{path}"><img loading="lazy" alt="{escape(caption, quote=True)}" src="evidence/{path}"></a><figcaption>{escape(caption)}</figcaption></figure>'


def board():
    game, rigs, compare, trials, flight = check()
    checks = verification()
    m = compare["metrics"]
    t = trials["measure"]
    rows = []
    for line in checks:
        label = "Passed" if line["status"] == "passed" else "Awaiting a player"
        path = line["evidence"][0] if line["evidence"] else "report.md"
        rows.append(
            f'<li><a href="{path}">{escape(line["criterion"])}</a><span class="{line["status"]}">{label}</span></li>'
        )
    shots = [
        image(
            "workshop-ready.png",
            "Build Asteria in the separate practice save. All the parts are available at Neptune.",
        ),
        image(
            "workshop-gallery.png",
            "Open Plans and choose a working design. Each one can be edited before you build.",
        ),
        image("intact-drive.png", "Docking at Earth recovers the first intact Vector drive."),
        image("first-fit.png", "The first copy costs no cores or alloy. The refit takes two days."),
        image("asteria-keel.png", "Choose a frame and name the new carrier."),
        image("asteria-overdraw.png", "Asteria draws more power than the standard solar wings supply."),
        image(
            "asteria-separated.png",
            "Split arrays carry the extra load. Select a mount to change its equipment.",
        ),
        image("asteria-assembly.png", "Two maintenance drones weld the parts into position."),
        image(
            "kestrel-live.png",
            "Kestrel in combat. The Page save preserved the weapons and hardware when it moved to the full game.",
        ),
        image(
            "designer-roster.png",
            "A full roster at Neptune. Keep two carriers deployed and the rest in reserve.",
        ),
    ]
    table = ""
    for key, label in [
        ("stock", "Fleet engines"),
        ("vector", "Vector drive"),
        ("torch", "Torch cluster"),
        ("ion", "Ion array"),
    ]:
        values = m[key]
        table += f"<tr><th>{label}</th><td>{values['deltaV']:.2f}</td><td>{values['daysToEarth']} days</td></tr>"
    names = {p["name"]: p["frame"] for p in read(ev / "blender.json")}
    gallery = ""
    for row in rigs["ships"]:
        name = row["name"]
        detail = f"{name} · {names[name]} · {row['scale_m']} m"
        gallery += image(row["images"][0], detail)

    doc = f"""<!doctype html>
<html lang=en><meta charset="utf-8"><meta name=viewport content="width=device-width,initial-scale=1">
<title>Orbital Vanguard · Shipyard field report</title>
<style>
*{{box-sizing:border-box}}
html{{color-scheme:dark;background:#070f19;color:#f4f7fb;font:16px/1.62 system-ui,sans-serif}}
body{{max-width:1240px;margin:auto;padding:clamp(16px,4vw,64px)}}
a{{color:#a3dcfa;text-underline-offset:.2em}}a:hover{{color:#fff}}
h1,h2,h3{{font-weight:620;line-height:1.08;letter-spacing:-.04em;text-wrap:balance}}
h1{{font-size:clamp(40px,6vw,80px);margin:.28em 0 .25em}}
h2{{font-size:clamp(25px,4vw,44px);margin:1.5em 0 .55em}}
p{{max-width:72ch;color:#c8d8e9}}strong{{color:#fff}}
header,nav,footer{{display:flex;flex-wrap:wrap;gap:12px 22px;align-items:center}}
header,footer{{justify-content:space-between;border-bottom:1px solid #2d3c4f;padding:18px 0}}
header b,.stamp,.passed,.pending{{font:600 12px/1.5 ui-monospace,monospace;letter-spacing:.12em;color:#ff9e59;text-transform:uppercase}}
.stamp{{margin-top:38px}}nav{{margin:25px 0 28px}}nav a{{font-size:15px}}
.cta{{font-weight:700;color:#111822;border-radius:4px;padding:12px 17px;background:#ff9650;text-decoration:none}}
.cta:hover{{background:#ffbf83;color:#07101b}}
img{{width:100%;display:block;height:auto;margin:0}}
img:hover{{outline:2px solid #fba064}}
figure{{margin:0;min-width:0}}
figcaption{{color:#c3d3e5;font-size:14px;line-height:1.5;margin:9px 0}}
.flex{{display:grid;grid-template-columns:1fr 1fr;gap:14px 22px}}
.panel{{display:grid;grid-template-columns:1.14fr 1fr;gap:18px 32px;align-items:start}}
.panel p{{margin-top:0}}.profile figure{{border-top:1px solid #3e526a}}
table{{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums;font-size:15px}}
th,td{{text-align:right;border-bottom:1px solid #253d52;padding:10px}}
th:first-child{{text-align:left;padding-left:0}}thead th{{font-size:13px;color:#a6bcd3}}
td{{color:#dcf2ff}}
ul{{padding:0}}li{{display:flex;list-style:none;gap:8px;justify-content:space-between;align-items:baseline;border-top:1px solid #253d52;padding:10px 0}}
li a{{text-decoration:none}}li a:hover{{text-decoration:underline}}
.passed{{color:#70dec6}}.pending,.passed{{white-space:nowrap}}
footer{{font-size:14px;border-top:1px solid #2d3c4f;border-bottom:0;margin:44px 0 16px;color:#c7d6e6}}
@media(max-width:730px){{.flex,.panel{{grid-template-columns:minmax(0,1fr)}}li{{flex-direction:column}}table{{font-size:14px}}th,td{{padding:9px 4px}}}}
</style>
<header><b>Orbital Vanguard &nbsp;/&nbsp; Sol</b><a href="report.md">Development report</a></header>
<div class=stamp>Orbital shipyard &nbsp; / &nbsp; Flight 06</div>
<h1>Build Asteria in orbit</h1>
<p>Recover an engine at Earth. Combine it with a mass driver and a Swarm forge over Saturn. Check the power draw, run a test flight and decide when to commit the alloy.</p>
<nav><a class=cta href="../../../dist/index.html#workshop">Open the practice workshop</a><a href="../../../dist/index.html#workshop/new">Start with a bare frame</a><a href="../../../dist/index.html">Play from the chart</a><a href="#designs">See all eight ships</a><a href="../../../examples/README.md">Load a checkpoint</a></nav>
{image("asteria-ring.png", "Asteria on a 120 m Leviathan-L frame. Split solar arrays supply 15 power units. The fitted ship draws 14.")}
<h2>From salvage to launch</h2>
<p>Choose the practice workshop to experiment with recovered parts in a separate save. In a new Earth campaign, use the human equipment to defend orbit. Recover cores after a fight and open the yard with <strong>Y</strong>.</p>
<div class=flex>{"".join(shots)}</div>
<h2>Which drive should you fit?</h2>
<div class=panel>
<div><p>These runs use the same Leviathan-L over Neptune, with the same research and payload. Each burn lasts half a second. The Torch cluster wins the acceleration test. The Ion array gets the crew home soonest.</p>
<p>Fit a Swarm forge and each launch sends <strong>{m["swarm"]["drones"]} fighters</strong> instead of {m["stock"]["drones"]}. The reload falls from {m["stock"]["strikeCooldown"]:.2f} to {m["swarm"]["strikeCooldown"]:.2f} seconds. A Prospector bay brings back {compare["mine"]["drill"]} alloy from three ordinary lunar deposits, up from {compare["mine"]["mixed"]}.</p>
<a href="evidence/comparisons.json">Review the controlled runs</a></div>
<table><thead><tr><th>Engine</th><th>Speed gained<br>Game units/s</th><th>Flight to Earth</th></tr></thead><tbody>{table}</tbody></table></div>
<h2 id=designs>Eight working designs</h2>
<p>The gallery shows the actual models exported from the game and rendered in Blender. Each camera fits one ship. Open the project and scrub to frame 58 to see how the parts connect.</p>
<nav><a class=cta href="../../../models/shipyard/Orbital-Vanguard-Shipyard.blend">Blender workshop</a><a href="../../../models/shipyard/README.md">Equipment guide</a><a href="parts.json">Parts and pivots</a></nav>
<div class="flex profile">{gallery}</div>
{image("studio-asteria-modules.png", "Asteria at frame 58. The truss stays fixed while the separate assemblies move.")}
<h2>One miner in two browsers</h2>
<p>Each browser opened the downloaded HTML from disk. With web requests unavailable, both fitted the same miner, launched a free trial, built the ship for 34 alloy, exported a save and reopened the workshop. These captures show the rendering paths selected on this test machine.</p>
<div class=flex>
{image("webkit-ship.png", "WebKit 26.5 with WebGL. The Prospector bay is selected on Auriga.")}
{image("firefox-ship.png", "Firefox 153 with the lightweight renderer. It uses the same mounting rules and costs.")}
{image("webkit-trial.png", "WebKit trial above Neptune. The Flak battery replaces the railgun.")}
{image("firefox-trial.png", "Firefox trial in the same encounter. The lighter scene shows the same commands.")}
</div>
<h2>Flight checks</h2>
<p>Chromium {flight["browser"]} completed {len(flight["actions"])} orders across {len(flight["final"]["visited"])} locations. The fitted Kestrel and its escort averaged {t["mean_fps"]} fps over {t["n"]} active frames at 1280 × 720 using software rendering. A hardware GPU and physical phones still need testing.</p>
<p>The <a href="evidence/combinations.json">equipment sweep</a> tried all 10,000 combinations with the research complete. It found 5,764 powered designs that could launch. The yard rejected the other 4,236 without charging the player.</p>
<ul>{"".join(rows)}</ul>
<p>For a first playtest, try equipping a captured drive without consulting the guide. Find a way to power both the gun and the drone bay, then transfer the drive to a second ship. Note which choices need clearer feedback.</p>
<footer><span>Shipyard 3.0 &nbsp;·&nbsp; Build {game[:12]}</span><a href="../../../assets/NOTICE.txt">Planet and sky credits</a><a href="checks.json">Evidence index</a></footer></html>"""
    (folder / "review.html").write_text(doc + "\n")
    print("Verified", len(checks) - 1, "technical criteria. Human playtest pending.")


if __name__ == "__main__":
    board()
