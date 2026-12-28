"""Record actual test results and build the illustrated review board."""

from base64 import b64encode
from html import escape
import json
import re
import sys
from archive_tools import read, digest, root
from breach_library import slice_dir, ev, fonts

proof = "--proof" in sys.argv


def load(name):
    return read(ev / (name + ".json"))


def save(path, v):
    path.write_text(json.dumps(v, ensure_ascii=False, indent=2) + "\n")


def clean(name):
    data = load(name)
    assert not data.get("errors") and not data.get("outbound") and not data.get("external_requests"), name
    return data


checks = read(slice_dir / "checks.json")
test = load("trials")
main_id = digest(root / "dist/index.html")
ctrl = {c["id"]: c for c in checks["checks"]}


def log(key, text, *proofs):
    evidence = []
    for path in proofs:
        assert (ev / path).is_file(), path
        evidence.append("evidence/" + path)
    ctrl[key].update(status="pass", evidence=evidence, result=text)


def evaluate():
    unit = (ev / "tests.txt").read_text()
    assert "1312 direct hits, 1275 unsupported modules" in unit
    assert re.search(r"pass 98\b", unit) and all(
        flag + " 0" in unit for flag in ["fail", "cancelled", "skipped", "todo"]
    )
    assert len(ctrl) == len(checks["checks"])
    for field in ["engine", "platform", "core_loop", "fun_hypothesis", "units", "coordinates", "style"]:
        assert read(slice_dir / "brief.json")[field]
    known = set()
    for part in read(slice_dir / "parts.json")["parts"]:
        assert part["id"] not in known and (part["parent"] is None or part["parent"] in known)
        assert len(part["pivot"]) == 3 and part["motion"] and part["source"]["status"] == "accepted"
        known.add(part["id"])
    for k in [
        "combat",
        "combat-phone-lite",
        "target",
        "clicks",
        "clicks-phone",
        "style",
        "wounds",
        "stress",
        "brace",
        "brace-lite",
        "foundry-layout",
        "foundry-touch3d",
    ]:
        assert clean(k)["sha256"] == main_id, k
    for k in [
        "target-lite",
        "clicks-phone-lite",
        "wounds-lite",
        "stress-phone-lite",
        "style-phone-lite",
        "screens-lite",
    ]:
        assert clean(k)["captures"] and clean(k)["sha256"] == main_id
    assert clean("skirmish/browser")["defeat_and_retry"] and clean("skirmish/browser")["build"] == main_id
    for key in ["impact", "impact-phone", "impact-phone-lite-bounds"]:
        report = clean(key)
        assert report["sha256"] == main_id
        assert report["no_write"] and report["undo"] and report["closed"]
        assert report["branch"] == 9 and report["rebuilt"] == 8
    placement = clean("impact-phone-lite-bounds")["layouts"]
    assert len(placement) == 11 and all(
        not case[2]["overflow"] and not case[2]["scroll"] for case in placement
    )
    log(
        "impact",
        "A direct hit broke the joint. The editor retained eight modules and Undo restored the complete design. Two more cuts left the save unchanged.",
        "impact.json",
        "impact-phone.json",
        "impact-phone-lite-bounds.json",
        "impact-break.png",
        "impact-rebuild.png",
    )
    assert [m["main_drives"] for m in test["comparison"]] == [0, 1]
    assert [m["additional_detached"] for m in test["comparison"]] == [9, 0]
    assert all(s["outcome"] == "victory" for s in test["ships"]) and len(test["ships"]) == 5
    log(
        "section",
        "The same hit cut off nine neighbors on Calypso and none on Calypso II. Another 1,312 cuts on 96 generated layouts agreed with independent face connectivity.",
        "tests.txt",
        "trials.json",
        "brace.json",
        "brace-reinforced.png",
    )
    for name in ["clicks", "clicks-phone", "clicks-phone-lite"]:
        assert clean(name)["picks"] == ["pick:1", "pick:2", "pick:4", "pick:5"]
    log(
        "target",
        "Pointer and touch tests selected guns, engines, bay and spine on actual projected geometry. Radar was checked in the selector.",
        "clicks.json",
        "clicks-phone.json",
        "clicks-phone-lite.json",
        "combat.json",
    )
    assert clean("target")["captures"]
    log(
        "debris",
        "The same cut was inspected in tracking, close and tactical views. Software 3D also showed separation.",
        "target.json",
        "target-lite.json",
        "target-pieces.png",
        "target-tactical.png",
    )
    for n in ["combat", "combat-phone-lite"]:
        play = clean(n)
        assert play["intact"] == {"boost": 1, "strike": 1} and play["first_ship"]["engine"] == "boost"
    assert [case["price"] for case in load("first-salvo")["shots"]] == [39, 39, 31, 39, 39, 24]
    for item in ["starter", "starter-phone-lite"]:
        built = clean(item)
        assert built["sha256"] == main_id and built["parts"] == 8
        assert built["ship"] == read(root / "examples/breach/Magpie.ovhull")
        assert built["quote"] == "8 days · 24 alloy · 0 cores" and built["preserved"] == 3
    log(
        "cargo",
        "Both recovery routes yielded a Torch cluster and a Strike deck. The drive fitted an existing ship for free. Building Magpie with both parts cost 24 alloy and no cores.",
        "first-salvo.json",
        "starter.json",
        "starter-phone-lite.json",
        "starter-draft.png",
        "starter-clean.png",
        "starter-price.png",
        "combat.json",
        "combat-phone-lite.json",
        "combat-recovered.png",
        "combat-refitted.png",
    )
    assert clean("wounds")["mount"] and clean("wounds-lite")["mount"]
    log(
        "repair",
        "Tracked a damaged pressure drum, queued priority repair, opened the report and returned to the same part in the builder.",
        "wounds.json",
        "wounds-lite.json",
        "wounds-return.png",
    )
    assert clean("style")["captures"] and clean("style-phone-lite")["captures"]
    log(
        "styles",
        "Tested rotating a drum and sphere, research gates, undo, commissioning and reload. All four designs flew.",
        "style.json",
        "style-phone-lite.json",
        "trials.json",
        "style-picker.png",
    )
    a = load("breach-blender")
    b = load("breach-motion")
    assert len(a) == 4 and b["checked_frames_per_scene"] == 144
    assert clean("models")["sha256"] == main_id
    assert b["sha256"] == digest(root / "models/breach" / b["file"])
    log(
        "models",
        f"Blender {b['version']} imported {sum(h['parts'] for h in a)} module pivots across four ships. Checked all 144 frames in each assembly.",
        "models.json",
        "breach-blender.json",
        "breach-motion.json",
        "breach-scenes.json",
        "magpie-motion.json",
        "magpie-scenes.json",
        "magpie-blender.json",
        "assembly-magpie-001.png",
        "assembly-magpie-060.png",
    )
    first = load("magpie-blender")[0]
    assert first["parts"] == 8 and first["sha256"] == load("starter")["model"] == digest(
        root / "examples/breach/Magpie.glb"
    )
    animation = load("magpie-motion")
    assert animation["checked_frames_per_scene"] == 144 and animation["sha256"] == digest(
        root / "examples/breach/Orbital-Vanguard-Magpie.blend"
    )
    assert load("magpie-scenes")["sha256"] == animation["sha256"]
    for k, count in [("browser", 69), ("pioneer/browser", 67)]:
        item = clean(k)
        assert item["build"] == main_id
        assert len(item["actions"]) == count and len(item["final"]["visited"]) == 21
        assert item["final"]["here"] == "pluto" and "neptune" in item["final"]["cleared"]
    assert clean("foundry-formation")["campaign_unchanged"]
    for name in ["formation", "journey", "exchange", "edit", "touch", "gestures", "models"]:
        assert clean("foundry-" + name)["sha256"] == main_id, name
    log(
        "player",
        "Two Chromium runs reached Pluto and all 21 destinations. Pioneer kept one hull across three refits. The practice fleet and Skirmish passed separately.",
        "browser.json",
        "pioneer/browser.json",
        "foundry-formation.json",
        "skirmish/browser.json",
    )
    widget = clean("page")
    assert widget["sha256"] == digest(root / "page/orbital-vanguard.html") and widget["bytes"] <= 256 * 1024
    assert widget["write_sizes"] and max(widget["write_sizes"]) < 16384
    assert clean("foundry-exchange")["save_unchanged"] and load("page-readback")["verified"]
    assert (
        load("page-readback")["sha256"] == widget["sha256"]
        and load("page-readback")["saved_state_preserved"]
    )
    compact = clean("starter-page")
    assert compact["ship"] == read(root / "examples/breach/Magpie.ovhull")
    assert (
        compact["sha256"] == widget["sha256"] and compact["save_code_round_trip"] and compact["days"] == 8
    )
    assert "page-cut" in widget["captures"] or "page-cut.png" in widget["captures"]
    log(
        "page",
        "The compact host completed combat, a wreck transfer, refit and blueprint round trip. The replacement Page file matched the tested build and kept its saved state.",
        "page.json",
        "page-readback.json",
        "foundry-exchange.json",
        "page-cross-recovery.png",
        "page-cut.png",
        "starter-page.json",
        "page-magpie-order.png",
    )
    layouts = clean("foundry-layout")
    hud = clean("screens-lite")
    fleet = clean("devices")
    assert len(fleet["viewports"]) == 100 and all(not q["issues"] for q in fleet["viewports"])
    assert fleet["build"] == clean("performance")["build"] == main_id
    assert layouts["count"] == 128 and not layouts["failures"] and len(hud["bounds"]) == 42
    for name in ["foundry-metrics", "foundry-software"]:
        stat = clean(name)
        assert stat["sha256"] == main_id
        assert stat["timing"]["48-trial"]["frame_total"] == 72
    log(
        "touch",
        "128 editor, 100 campaign, 42 flight and 11 impact test layouts passed. The performance sample covers a 48-module trial at 1280 × 720.",
        "foundry-layout.json",
        "devices.json",
        "screens-lite.json",
        "foundry-metrics.json",
        "foundry-software.json",
    )
    for k in ["dist/index.html", "page/orbital-vanguard.html"]:
        entry = load("rebuild")["bundles"][k]
        assert entry["repeats"] == [digest(root / k)] * 2
    assert len(load("kit-release")["blueprints"]) == 16
    for item in ["library-player", "kit-player", "firefox-offline", "webkit-offline"]:
        clean(item)
    for mode in ["firefox", "webkit"]:
        assert clean(mode + "-offline")["build"] == main_id
    for name in ["library-player", "kit-player"]:
        view = clean(name)
        assert view["magpie"] == [8, 8]
        assert [t["surviving_parts"] for t in view["imports"]] == [8, 18] and all(
            t["no_save"] for t in view["imports"]
        )
    if (root / "Orbital-Vanguard-Breach-Gameplay.mp4").is_file():
        record = clean("film")
        assert record["game"] == main_id and record["cut"]["drives"] == [0, 1]
        assert digest(root / "Orbital-Vanguard-Breach-Gameplay.mp4") == record["sha256"]
    log(
        "release",
        "The two builds reproduced byte for byte. Sixteen extracted blueprints opened in Firefox. The offline library and its launch links ran in WebKit.",
        "rebuild.json",
        "kit-release.json",
        "library-player.json",
        "firefox-offline.json",
        "webkit-offline.json",
    )
    assert ctrl["human"]["status"] == "pending"
    save(slice_dir / "checks.json", checks)


if not proof:
    evaluate()

file = (root / "tools/breach-review.html").read_text()
css = ""
notices = ""
for key, (package, stem) in fonts.items():
    p = root / "node_modules" / package
    data = b64encode((p / "files" / (stem + ".woff2")).read_bytes()).decode()
    family = {"oxanium": "Oxanium", "plex": "Plex", "space": "Space"}[key]
    css += (
        f"@font-face{{font-family:{family};font-weight:200 800;src:url('data:font/woff2;base64,{data}')}}\n"
    )
    notices += "\n" + package + "\n" + (p / "LICENSE").read_text() + "\n"
file = file.replace("/*FONTS*/", css).replace(
    "<!--NOTICES-->", '<script type="text/plain" id="licenses">' + escape(notices) + "</script>"
)
cards = []
for i, ship in enumerate(test["ships"][:4]):
    name = ship["name"]
    tech = ["Starting hardware", "Drone foundry", "Fusion drive", "Inertial drive"][i]
    skin = ["Pressure vessels", "Armored decks", "Swept wings", "Field shells"][i]
    cards.append(f"""<article><a href="evidence/assembly-{name.lower()}-060.png" title="See {name} separated">
      <img src="evidence/assembly-{name.lower()}-001.png" alt="Assembled {name}"><span class="index">0{i + 1} &nbsp; {ship["style"]}</span></a>
      <div class="facts"><div><h3>{name}</h3><div class="kicker">{tech}</div></div>
      <div><div class="data"><b>{ship["count"]}</b> modules &nbsp; / &nbsp; <b>{ship["nominal_m"]}</b> m</div><div class="spec">{skin}</div></div></div></article>""")


def figure(name, label, body, link=None):
    title = f'<a href="../../../dist/index.html#workshop/{link}">{label} ↗</a>' if link else label
    return f'<figure><a href="evidence/{name}.png"><img src="evidence/{name}.png" alt="{escape(label)}"></a><figcaption><h3>{title}</h3><p>{body}</p></figcaption></figure>'


cut = figure(
    "stress-nine",
    "Calypso · 18 parts",
    "The central sphere is the only path aft. The hit removes that sphere and releases nine intact neighbors. Eight parts remain. Only the maneuvering jets still provide thrust.",
    "calypso",
) + figure(
    "brace-reinforced",
    "Calypso II · 20 parts",
    "Select Truss and start at the core. Snap one truss to Port, then one Aft of it. The same hit now leaves 19 modules attached and the main drive online.",
    "calypso-ii",
)
cut += figure(
    "impact-break",
    "Simulate the hit",
    "Select the sphere and press K in the editor. Test hit makes a direct cut with shields down. Select another module to test a second hit, or Reset to try a different sequence.",
) + figure(
    "impact-rebuild",
    "Keep the survivors",
    "Rebuild hull turns the survivors into an editable draft. Snap on a replacement drive, or press Undo to return to the original hull. Only a confirmed order changes the fleet.",
)
shots = [
    (
        "combat-fire-control",
        "1. Inspect the target",
        "Press I to pause. Choose the hostile spine to release two systems together. Switch on Track target to follow it.",
    ),
    (
        "target-pieces",
        "2. Cut the spine",
        "Detached parts keep moving and spinning. The enemy loses propulsion and cannot launch new drones.",
    ),
    (
        "combat-victory",
        "3. Check the wreck",
        "This Earth victory preserved a Torch cluster and a Strike deck. Capturing a surviving hull also awards a core.",
    ),
    (
        "combat-recovered",
        "4. Collect the cargo",
        "Pilot the recovery and dock for extra resources, or send drones. Equipment is added once.",
    ),
    (
        "combat-storage",
        "5. Open Storage",
        "Select a compatible engine for a fixed frame, or use a spare in a custom build.",
    ),
    (
        "combat-refitted",
        "6. Fit the engine",
        "Swapping the recovered drive into an existing socket costs no alloy or cores. Building an additional socket costs two alloy.",
    ),
]
repair = figure(
    "wounds-priority",
    "Choose a repair priority",
    "Inspect Flagship or Escort and select a damaged module. Repair first directs the next repair drones to it.",
) + figure(
    "wounds-report",
    "Read the damage report",
    "Choose an affected part on a custom ship to return to that joint in the builder. Try a second support path or an additional drive.",
)
rows = []
for row in checks["checks"]:
    links = "".join(f'<a href="{ref}">Evidence {i + 1} ↗</a>' for i, ref in enumerate(row["evidence"]))
    rows.append(
        f'<div class="check"><span class="mark {row["status"]}">{row["status"]}</span><div>{escape(row["criterion"])}<br><small>{escape(row.get("result", "No observed human play session."))}</small></div><span>{links}</span></div>'
    )
for k, v in {
    "SHIPS": "".join(cards),
    "CUT": cut,
    "SORTIE": "".join(figure(*item) for item in shots),
    "STARTER": figure(
        "starter-draft",
        "Magpie · 8 modules",
        "A standard battery sits on the bow drum. Fit the captured Torch cluster aft of the sphere and mount the Strike deck beside it. With both spares this costs 24 alloy, saving 15.",
    )
    + figure(
        "assembly-magpie-060",
        "Find the two captured parts",
        "The Earth collection in the Blender scene contains those same two groups. Play the timeline to separate all eight sections. The GLB keeps individual pivots for editing.",
    ),
    "REPAIR": repair,
    "CHECKS": "".join(rows),
}.items():
    file = file.replace("<!--" + k + "-->", v)
output = slice_dir / "review.html"
output.write_text(file)
print("Wrote", output)
