"""Validate the Sol release records and render the offline flight review."""

from pathlib import Path
import json
from hashlib import sha256
from html import escape

root = Path(__file__).resolve().parent.parent
folder = root / "game-dev/slices/sol"
evidence = folder / "evidence"


def read(path):
    return json.loads(path.read_text())


def digest(path):
    return sha256(path.read_bytes()).hexdigest()


def validate():
    brief = read(folder / "brief.json")
    assert brief["core_loop"] and brief["fun_hypothesis"]
    parts = read(folder / "parts.json")["parts"]
    ids = {p["id"] for p in parts}
    assert len(ids) == len(parts)
    for part in parts:
        assert part["parent"] is None or part["parent"] in ids
        source = part["source"]
        assert digest(root / source["path"]) == source["sha256"], source["path"]
    checks = read(folder / "checks.json")["checks"]
    for check in checks:
        assert check["criterion"]
        if check["status"] == "passed" or (
            check["status"] == "partial" and check["id"] == "target-performance"
        ):
            assert check["observer"] and check["evidence"]
            for path in check["evidence"]:
                assert (folder / path).stat().st_size > 0, path
        else:
            assert check["id"] == "human-playtest" and check["status"] == "pending"
    build = digest(root / "dist/index.html")
    page = digest(root / "page/orbital-vanguard.html")
    repeat = read(evidence / "rebuild.json")
    for f, r in repeat["bundles"].items():
        assert r["sha256"] == digest(root / f)
        assert r["repeats"] == [r["sha256"], r["sha256"]]
    for f, h in repeat["files"].items():
        assert h == digest(root / f), f
    for name in ["browser", "devices", "performance", "skirmish/browser", "gameplay"]:
        log = read(evidence / (name + ".json"))
        assert log["build"] == build, (name, log["build"], build)
        assert not log.get("outbound") and not log.get("errors") and not log.get("external_requests")
    for name in ["page", "page-readback"]:
        log = read(evidence / (name + ".json"))
        assert log["sha256"] == page and not log.get("errors")
    assert log["scope"] == "personal" and log["original_matches_readback"]
    for file in ["kinetic", "energy"]:
        run = read(evidence / (file + ".json"))
        assert len(run["steps"]) == 69
        assert run["finished"]["sites"] == 21 and run["finished"]["battles"] == 10
        assert len(run["finished"]["tech"]) == 9 and len(run["finished"]["hulls"]) == 4
    run = read(evidence / "browser.json")
    end = run["final"]
    assert end["battles"] == 10 and len(end["visited"]) == 21 and "pluto" in end["cleared"]
    assert len(end["tech"]) == 9 and len(end["owned"]) == 4 and not end["wreck"]
    device = read(evidence / "devices.json")
    assert not any(t["issues"] for t in device["viewports"]) and len(device["viewports"]) >= 100
    assert device["page_code_imported"]
    assert {"navigation", "assembly", "desktop", "mobile", "offline", "layouts"} <= set(device["tests"])
    for f in ["browser", "devices", "performance", "page", "skirmish/browser", "skirmish/devices"]:
        log = read(evidence / (f + ".json"))
        for k in ["captures", "screens", "results"]:
            if k in log:
                for img in log[k]:
                    assert (evidence / Path(f).parent / (img + ".png")).stat().st_size > 2000, img
    models = read(root / "models/fleet.json")
    measured = read(root / "models/import-check.json")
    assert len(models) == len(measured) == 4
    for m, b in zip(models, measured):
        assert m["file"] == b["file"] and m["sha256"] == digest(root / "models" / m["file"])
        assert abs(b["length"] - m["length"]) < 0.01 and b["triangles"] == m["tris"]
        assert b["meshes"] == m["meshes"] and b["materials"] > 0
    workshop = read(evidence / "workshop.json")
    assert workshop["sha256"] == digest(root / "models/Orbital-Vanguard.blend")
    assert len(workshop["scenes"]) == 5 and len(workshop["images"]) == 9
    for scene in workshop["scenes"]:
        assert scene["edge_clearance"] > 0.035
        assert (evidence / scene["preview"]).stat().st_size > 5000
    frames = read(evidence / "performance.json")["frames"]
    assert set(frames) == {"orbit", "follow", "tactical"}
    assert all(v["n"] >= 120 for v in frames.values())
    timing_check = next(item for item in checks if item["id"] == "target-performance")
    if any(v["median_ms"] >= 33.4 for v in frames.values()):
        assert timing_check["status"] == "partial"
    sk = read(evidence / "skirmish/browser.json")
    assert sk["defeat_and_retry"] and len(sk["waves"]) == 3
    assert sk["waves"][-1]["title"].upper() == "MISSION COMPLETE"
    renders = read(evidence / "skirmish/repeat-art.json")
    for name, test in renders.items():
        assert test["same_pixels_file"] and test["same_triangles"] and test["same_draw_calls"]
        assert test["sha256"] == digest(root / "assets" / (name + ".webp"))
    for d, filename in (("surfaces", "surfaces.txt"), ("worlds", "planets.txt")):
        for line in (evidence / filename).read_text().splitlines():
            name, n, h = line.split()
            f = root / "assets" / d / (name + ".webp")
            assert f.stat().st_size == int(n) and digest(f) == h
    print(
        len(parts),
        "recorded components,",
        len(checks),
        "checks,",
        len(device["viewports"]),
        "layout cases",
    )
    return build, checks, models, frames


def gallery(views, style=""):
    cards = []
    for file, caption in views:
        url = "evidence/" + file + ".png"
        assert (folder / url).stat().st_size > 10000, url
        cards.append(
            f'<figure><a href="{url}"><img width="1280" loading="lazy" src="{url}" alt="{escape(caption)}"></a><figcaption>{escape(caption)}</figcaption></figure>'
        )
    return f'<div class="gallery {style}">' + "".join(cards) + "</div>"


def board():
    build, checks, models, frames = validate()
    craft = "".join(
        f'<a href="../../../models/{m["file"]}"><b>{m["name"]}</b><img loading="lazy" src="../../../assets/hero{i}.webp" alt="The {m["name"]} carrier"><span>{m["length"]} m · {len(m["modules"])} modules · GLB ↓</span></a>'
        for i, m in enumerate(models)
    )
    rows = "".join(
        f'<li><span class="{e["status"]}">{escape(e["status"])}</span><div><strong>{escape(e["criterion"])}</strong><p>{escape(e["notes"])}</p></div></li>'
        for e in checks
    )
    timing = "".join(
        f"<tr><td>{key.capitalize()}</td><td>{item['n']}</td><td>{item['median_ms']:.1f} ms</td><td>{item['p95_ms']:.1f} ms</td></tr>"
        for key, item in frames.items()
    )
    path = gallery(
        [
            ("campaign", "Earth under attack · the first sortie"),
            ("orrery", "3D map · the opening positions"),
            ("jupiter-orbits", "Jupiter, Io and Europa · selected system"),
            ("orbit-transfer", "Luna to Bennu · chemical transfer"),
        ]
    )
    modelsGallery = gallery(
        [("module-1", "Phalanx · habitat ring selected"), ("ring-alone", "Habitat ring · isolated view")]
    )
    combat = gallery(
        [
            ("earth-orbit", "Earth · kinetic fire in orbit"),
            ("earth-follow", "Follow camera · point defense"),
            ("earth-tactical", "Overhead · the same battle"),
            ("earth-queue", "Tactical pause · weapons queued"),
            ("recovery", "After the attack · approach a derelict"),
            ("asteroid-mining", "Bennu · harvest three deposits"),
            ("relay-array", "L1 · listening array"),
            ("lunar-horizon", "Moon · Earth in the distance"),
        ]
    )
    end = gallery(
        [
            ("tech", "Research · equipment recovered from Jupiter"),
            ("saturn-battle", "Saturn · Phalanx and escort"),
            ("neptune-battle", "Neptune · invasion flagship"),
            ("neptune-won", "Main campaign · after the engagement"),
            ("pluto-battle", "Pluto · the remnant"),
            ("all-hulls", "Fleet · four commissioned carriers"),
        ]
    )
    small = gallery(
        [
            ("phone-orbits", "Orbital view"),
            ("phone-modules", "Module selection"),
            ("phone-flight", "Altitude controls"),
            ("page-phone", "Compact Page"),
        ],
        "phones",
    )
    backup = gallery(
        [
            ("page-combat", "Page · compact 3D flight"),
            ("transferred", "Full game · imported Page checkpoint"),
            ("skirmish/hangar", "Skirmish · fleet selection"),
            ("skirmish/after-wave-3", "Skirmish · victory"),
        ]
    )
    html = f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Orbital Vanguard · Sol flight review</title>
<style>
*{{box-sizing:border-box}}html{{color-scheme:dark}}
body{{margin:0 auto;width:min(92%,1330px);background:#040911;color:#e3edf8;font:clamp(14px,1.3vw,17px)/1.52 system-ui,sans-serif}}
header{{padding:54px 0 8px;border-top:4px solid #ff832d}} h1,h2,small,b,figcaption,.passed,.pending,.partial{{text-transform:uppercase;letter-spacing:.063em}}
h1{{line-height:1;font-size:clamp(34px,6.1vw,90px);letter-spacing:-.025em;margin:.16em 0 .4em}}
p{{color:#aabed2;margin:.4em 0 1.1em}}h2{{margin:0 0 18px;font-size:1.24em}}section{{padding:34px 0;border-top:1px solid #274056}}
header p{{max-width:73ch}}a{{color:#8fdbff;text-underline-offset:.24em}}a:hover,small,figcaption,.pending,.partial{{color:#ff964b}}a:focus-visible{{outline:2px solid #ff964b}}
nav{{display:flex;flex-wrap:wrap;gap:12px 26px;align-items:center;margin:24px 0}}
nav a:first-child{{background:#ff862d;color:#0b0c12;text-decoration:none;padding:12px 20px;font-weight:800}}
.gallery{{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px}}
.phones,.craft{{grid-template-columns:repeat(4,minmax(0,1fr))}}
figure,.craft a{{margin:0;background:#0a1321;overflow:hidden}}
img{{width:100%;display:block}}figcaption,b,.craft span{{font-size:.77em;display:block;padding:13px 15px}}
.craft a{{text-decoration:none}}.craft b{{color:white;font-size:1em}}.craft img{{aspect-ratio:1.95;object-fit:contain}}
li{{display:flex;align-items:baseline;gap:1em;margin:1.3em 0}}li span{{flex:0 0 7em;font-size:.81em}}li p{{margin:.2em 0}}ul{{list-style:none;padding:0}}.passed{{color:#65dfb9}}
table{{width:100%;border-collapse:collapse;max-width:700px}}th,td{{padding:.5em 0;text-align:right;border-bottom:1px solid #28394c}}th:first-child,td:first-child{{text-align:left}}td{{font-variant-numeric:tabular-nums}}
code{{overflow-wrap:anywhere}}footer{{padding-bottom:44px}}
@media(max-width:700px){{.gallery{{grid-template-columns:1fr}}.phones,.craft{{grid-template-columns:1fr 1fr}}li{{display:block}}li span{{display:block}}}}
</style></head>
<body><header><small>Mission records &nbsp; / &nbsp; Solar campaign</small><h1>Orbital Vanguard</h1>
<p>Earth has one carrier. Start with guided missiles and drone wings, recover enemy technology and build a route beyond Neptune. The playthrough images come from actual browser sessions. The model comparison was rendered in Blender.</p>
<nav><a href="../../../dist/index.html">Play the campaign</a><a href="../../../README.md">Controls</a><a href="report.md">Flight report</a><a href="checks.json">Checks</a><a href="parts.json">Model and art inventory</a></nav></header>
<main><section><h2>01 &nbsp; Navigation</h2>{path}</section>
<section><h2>02 &nbsp; Carrier designs</h2><p>The in-game inspector separates 56 assemblies across four carriers. <a href="../../../models/Orbital-Vanguard.blend">Open the Blender project</a> for the shared fleet scene and four individual cameras.</p><figure><a href="evidence/workshop-0.png"><img src="evidence/workshop-0.png" loading="lazy" alt="The four carriers in a Blender formation"></a><figcaption>Fleet at reference lengths · Blender render</figcaption></figure><br><div class="gallery craft">{craft}</div><br>{modelsGallery}<br>{gallery([("workshop-1", "Leviathan-L · 120 m"), ("workshop-2", "Phalanx · 250 m"), ("workshop-3", "Colossus · 500 m"), ("workshop-4", "Nomad · 200 m")], "craft")}</section>
<section><h2>03 &nbsp; Earth and near space</h2>{combat}</section>
<section><h2>04 &nbsp; Beyond the belt</h2>{end}</section>
<section><h2>05 &nbsp; Touch controls</h2>{small}</section>
<section><h2>06 &nbsp; Page and Skirmish</h2>{backup}</section>
<section><h2>07 &nbsp; Verification</h2><p>Active frame intervals at 1280 × 720, headless Chromium and SwiftShader. Smaller numbers mean more frequent frames.</p>
<table><thead><tr><th>View</th><th>Frames</th><th>Median</th><th>95th percentile</th></tr></thead><tbody>{timing}</tbody></table>
<ul>{rows}</ul></section></main>
<footer><p>Offline HTML SHA-256 &nbsp; <code>{build}</code></p><nav><a href="../../../dist/index.html">Launch game</a><a href="evidence/browser.json">Playthrough</a><a href="evidence/devices.json">Devices</a><a href="evidence/performance.json">Timing</a><a href="evidence/page.json">Page test</a><a href="../../../assets/NOTICE.txt">Texture credits</a></nav></footer></body></html>"""
    (folder / "review.html").write_text(html + "\n")
    print("Review board ready")


if __name__ == "__main__":
    board()
