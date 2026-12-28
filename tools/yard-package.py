"""Assemble the playable design pack and a reproducible source archive.

No network access or local campaign state is needed. Only the named source
directories and audited game records are copied into the archives.
"""

from html import escape
import json, os, re
from archive_tools import archive, check_links, digest, included, names, read, release_info, root

folder = root / "game-dev/slices/shipyard"
evidence = folder / "evidence"
designs = root / "models/shipyard"
release = "Orbital-Vanguard-Shipyard"
game = root / "dist/index.html"


def gallery():
    parts = read(folder / "parts.json")["parts"]
    equipment = {p["item"]: p["definition"]["name"] for p in parts if "item" in p}
    ships = {p["id"][5:]: p for p in parts if p["id"].startswith("ship-")}
    models = {p["name"]: p for p in read(evidence / "blender.json")}
    roles = {
        "Asteria": (
            "Fleet command",
            "Lead with a rail strike. Launch the swarm while the gun reloads.",
        ),
        "Meridian": (
            "Armed prospector",
            "Burst through a missile screen with flak. Recover four extra alloy from each deposit.",
        ),
        "Kestrel": (
            "Heavy strike",
            "Trade the solar wings for a compact reactor. Keep the big gun and the full drone wing.",
        ),
        "Tethys": (
            "Fire support",
            "Cooling fins shed heat 50% faster. Keep pressure on fast targets between rail shots.",
        ),
        "Umbra": (
            "Beam attack",
            "Trade the railgun for a focused lance. Leave the collar open to save power and mass.",
        ),
        "Halcyon": (
            "Rapid response",
            "Close the gap with the Inertial core. Use the Tender bay for repairs and jamming.",
        ),
        "Rook": (
            "Light patrol",
            "Keep the standard armament and save mass with folding panels. All seven power units are in use.",
        ),
        "Peregrine": (
            "Long range",
            "Run an expanded strike wing behind regenerating shields. The Ion array shortens transfers.",
        ),
    }
    nav = ""
    cards = ""
    for i, kit in enumerate(read(root / "examples/ships.json"), 1):
        name = kit["name"]
        key = name.lower()
        ship = ships[key]
        meta = models[name]
        assert digest(designs / meta["file"]) == meta["sha256"] == ship["source"]["sha256"]
        role, desc = roles[name]
        length = round(meta["dimensions"][0])
        cost = str(ship["alloy_first_build"]) + " alloy"
        if ship["cores_first_build"]:
            cost += f" + {ship['cores_first_build']} cores"
        fields = "".join(
            f"<div><dt>{label}</dt><dd>{escape(equipment[kit[k]])}</dd></div>"
            for label, k in [
                ("Weapons", "gun"),
                ("Engines", "engine"),
                ("Drone bay", "bay"),
                ("Power", "power"),
                ("Utility", "extra"),
            ]
        )
        nav += f'<a href="#{key}">{name}</a>'
        cards += f"""
<article id="{key}">
<a class=picture href="gallery/studio-{key}.png"><img loading="lazy" src="gallery/studio-{key}.png" alt="{name} on the {meta["frame"]} frame"><span>{i:02d} / {role}</span></a>
<section>
<div class=eyebrow>{meta["frame"]} &nbsp; / &nbsp; {length} m</div><h3>{name}</h3>
<p class=use>{desc}</p><dl>{fields}</dl>
<div class=bar><a class=action href="Play.html#workshop/{key}">Fit {name} <b aria-hidden="true">→</b></a><a class=glb href="{meta["file"]}" download>{name}.glb ↓</a></div>
<p class=price>First build &nbsp;·&nbsp; {cost}</p></section></article>"""
    return (
        """<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Orbital Vanguard · Carrier designs</title>
<style>
*{box-sizing:border-box}
html{background:#060d17;color-scheme:dark;color:#f3f6fc;font:16px/1.54 system-ui,sans-serif}
body{margin:0 auto;padding:0 clamp(16px,4vw,65px);max-width:1400px}
a{color:#a4dbf8;text-underline-offset:.22em}
a:hover{color:white}
a:focus-visible{outline:3px solid #70eed7;outline-offset:3px}
header,.bar,nav,footer{display:flex;align-items:center;justify-content:space-between;gap:14px 22px;flex-wrap:wrap}
header{border-bottom:1px solid #32425a;padding:23px 0;gap:8px}
header strong,.eyebrow,nav,.picture span,.price{font:600 12px/1.54 ui-monospace,monospace;text-transform:uppercase;letter-spacing:.11em}
header strong{color:white;font-size:14px}
header i{display:inline-block;color:#ff9c5a;font-style:normal;margin-right:10px}
header a{font-size:14px}
.hero,.grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));align-items:stretch;gap:clamp(18px,2.6vw,38px)}
.hero{margin:clamp(28px,4vw,74px) 0;align-items:center;grid-template-columns:.85fr 1.15fr}
h1,h2,h3{line-height:1.04;letter-spacing:-.04em;margin:.26em 0;font-weight:680;text-wrap:balance}
h1{font-size:clamp(42px,5.4vw,78px)}
h2{font-size:clamp(28px,3.6vw,54px)}
h3{font-size:clamp(30px,3.7vw,46px)}
p{margin:14px 0;color:#c4d5e8;max-width:68ch;text-wrap:pretty}strong{color:white}
.eyebrow{color:#ffa060}
img{object-fit:cover;width:100%;display:block;aspect-ratio:16/9}
figure{margin:0;min-width:0}figure img{border:1px solid #20334a}
figcaption{font-size:13px;color:#a4bbd7;margin-top:9px}
.action{display:inline-block;background:#ff9852;color:#0b1320;padding:12px 17px;font-size:15px;font-weight:720;text-decoration:none;border-radius:3px}
.action:hover{background:#ffbf93;color:#000}
.action b{display:inline-block;margin-left:7px;transform:rotate(-38deg);font-weight:700}
.hero .bar{margin-top:23px;justify-content:flex-start}
nav{justify-content:flex-start;margin:22px 0;gap:6px 22px;letter-spacing:.08em}
nav a{padding:7px 0}article{min-width:0;border:1px solid #293d56;background:#0c1827;scroll-margin-top:14px;display:flex;flex-direction:column}
article:target{border-color:#ff9852}
.picture{display:block;position:relative}
.picture span{position:absolute;bottom:12px;left:14px;color:#f6f9ff;background:#0c1c2de0;padding:5px 10px;border:1px solid #3a4f65}
section{padding:clamp(18px,2.45vw,32px);display:flex;flex:1;flex-direction:column}
.use{margin:0 0 18px}
dl{margin:auto 0 21px}dl div{display:flex;justify-content:space-between;align-items:baseline;padding:8px 0;gap:8px;border-bottom:1px solid #293b52}
dt{font-size:14px;color:#9db6d2}dd{margin:0;text-align:right;font-weight:540}
.price{letter-spacing:.05em;color:#a9c0da;margin:15px 0 0}
.glb{font-size:14px}.manual h2:not(:first-child){margin-top:1.1em}.manual{margin-top:50px;padding-top:26px;border-top:1px solid #30425d}
footer{border-top:1px solid #30425d;margin:36px 0 22px;padding:18px 0 28px;font-size:14px;color:#beccdf}
@media(max-width:850px){.hero{grid-template-columns:minmax(0,1fr)}h1{font-size:clamp(44px,8.6vw,66px)}}
@media(max-width:740px){.grid{grid-template-columns:minmax(0,1fr)}.bar{justify-content:flex-start}.picture span{font-size:11px}}
@media(max-width:420px){dd{font-size:14px}.bar{gap:12px}.price{font-size:11px}.glb{font-size:13px}}
</style></head>
<body>
<header id="start"><strong><i>◈</i> Orbital Vanguard</strong><a href="Play.html">Earth campaign →</a></header>
<main>
<div class=hero>
<div><div class=eyebrow>Orbital shipyard &nbsp; / &nbsp; Neptune</div>
<h1>Build your carrier</h1>
<p>Start with an empty frame or take one of eight ships apart. Swap the engines, weapons and drone bay. Balance the power draw and run a free test flight before committing your alloy.</p>
<div class=bar><a class=action href="Play.html#workshop/new">New ship <b aria-hidden="true">→</b></a><a href="#designs">Browse designs ↓</a></div></div>
<figure><a href="gallery/studio-asteria-modules.png"><img src="gallery/studio-asteria-modules.png" alt="Asteria with its arrays, bays, drive and turret separated from its truss"></a><figcaption>Asteria · Leviathan-L frame · Blender assembly at frame 58</figcaption></figure></div>
<div class=eyebrow>Design library</div>
<h2 id="designs">Choose a starting point</h2>
<p>The workshop has its own save and all research unlocked. Each price assumes a fresh workshop with the original recovered parts still in storage. Fitting the same part twice may require fabricating a second copy.</p>
<nav aria-label="Jump to a design">"""
        + nav
        + """</nav><div class=grid>"""
        + cards
        + """</div>
<div class=manual><h2>On the flight deck</h2>
<p>Drag to rotate the ship. Click a module or press <strong>1–5</strong> to choose a mount. Use <strong>Explode</strong> to see the truss and <strong>Plans</strong> to save a draft. When ready, choose <strong>Build ship</strong> and confirm. Close the yard to fly.</p>
<p>In combat press <strong>Space</strong> to pause. Select a target, order a <strong>Strike</strong> and hit <strong>Space</strong> again to launch. Press <strong>V</strong> to change cameras. Select <strong>Menu → Return to campaign</strong> from the chart when you’re done.</p>
<h2>Back at Earth</h2>
<p>In the <a href="Play.html">Earth campaign</a>, secure orbit and recover two alien cores. The first Vector drive arrives intact. Equip it under <strong>Shipyard → Engines</strong> or keep it for a mining ship.</p>
<p>For an early miner choose <strong>New ship → Fit basics</strong> on a Leviathan-L. Select the Flak battery, Vector drive and Prospector bay. Keep the solar wings and leave the collar open. If the recovered drive is still in storage, the build takes 34 alloy and eight days.</p>
<p>Recover six cores in total for the Swarm forge, twelve for the Mass driver and twenty for the Flux reactor. Cores spent on research still count. To move a module, fit a replacement on its current ship first.</p>
<h2>Open the 3D models</h2>
<p>For the moving assemblies, open the <a href="Orbital-Vanguard-Shipyard.blend">Blender project</a> in Blender 4.3 or later. Change scenes to switch vessels. Scrub the timeline to separate the parts. The individual GLBs are static exports. Use <strong>GLB</strong> in the game to export your own design.</p>
</div></main>
<footer><a href="#start">Back to top ↑</a><a href="README.md">Model notes</a><a href="examples/README.md">Save files</a><a href="assets/NOTICE.txt">Planet and sky credits</a></footer>
</body></html>
"""
    )


def design_payload():
    pack = names(included(designs), designs)
    pack.update(names(included(root / "examples")))
    pack["Play.html"] = game
    pack["assets/NOTICE.txt"] = root / "assets/NOTICE.txt"
    pack["Open Workshop.html"] = gallery()
    pack.update(names(evidence.glob("studio-*.png"), evidence))
    for key in list(pack):
        if key.startswith("studio-"):
            pack["gallery/" + key] = pack.pop(key)
    check_links(pack, "Open Workshop.html")
    assert len([k for k in pack if k.endswith(".glb")]) == 8
    return pack


def source_payload():
    files = {}
    for name in ["src", "tools", "tests", "assets", "models", "examples", "page", "dist"]:
        files.update(names(included(root / name)))
    for key in ["tools/review.py", "tools/package.py"]:
        files.pop(key, None)
    for key in ["README.md", "package.json", "package-lock.json", ".gitignore", ".prettierrc"]:
        files[key] = root / key
    sol = root / "game-dev/slices/sol"
    files.update(
        names([sol / p for p in ("earth-prompt.txt", "planet-inputs.sha256", "evidence/inputs.txt")])
    )
    files.update(
        names(p for p in folder.glob("*") if p.is_file() and p.suffix in {".json", ".md", ".html"})
    )
    for p in evidence.glob("*"):
        if p.is_file() and p.suffix in {".json", ".ov", ".txt"}:
            files[p.relative_to(root).as_posix()] = p
    checks = read(folder / "checks.json")["checks"]
    assert all(c["status"] == ("pending" if c["id"] == "human" else "passed") for c in checks)
    captures = set(re.findall(r"evidence/[a-zA-Z0-9_.-]+\.png", (folder / "review.html").read_text()))
    captures.update(key for c in checks for key in c["evidence"])
    files.update(names((folder / p for p in captures)))
    check_links(files, "game-dev/slices/shipyard/review.html")
    for f in read(evidence / "rebuild.json")["files"]:
        assert f in files, f
    return files


def main():
    import subprocess
    import sys

    subprocess.run([sys.executable, "tools/yard-review.py"], cwd=root, check=True)
    build = digest(game)
    assert build == read(evidence / "gameplay.json")["build"]
    standalone = root / f"{release}.html"
    if not standalone.exists() or digest(standalone) != build:
        temporary = standalone.with_suffix(".tmp")
        temporary.write_bytes(game.read_bytes())
        os.replace(temporary, standalone)
    artifacts = [release_info(standalone)]
    for label, members in [("Designs", design_payload()), ("Source", source_payload())]:
        output = root / f"{release}-{label}.zip"
        artifacts.append(release_info(output, archive(output, members)))
    film = root / f"{release}-Gameplay.mp4"
    if film.is_file():
        assert digest(film) == read(evidence / "gameplay.json")["sha256"]
        artifacts.append(release_info(film))
    summary = {
        "name": "Orbital Vanguard · Shipyard",
        "version": read(root / "package.json")["version"],
        "build": build,
        "page": digest(root / "page/orbital-vanguard.html"),
        "artifacts": artifacts,
    }
    (root / f"{release}-Manifest.json").write_text(json.dumps(summary, indent=2, ensure_ascii=False) + "\n")


if __name__ == "__main__":
    main()
