"""Regenerate the offline launch kit and the source release after verification."""

import json
import os
from pathlib import Path
import re
import sys
from archive_tools import archive, check_links, digest, included, names, read, release_info, root

folder = root / "game-dev/slices/freeform"
ev = folder / "evidence"
models = root / "models/foundry"
game = root / "dist/index.html"
page = root / "page/orbital-vanguard.html"
release = "Orbital-Vanguard-Foundry"
library = "Open Workshop.html"
roles = {
    "Kite": ("Escort", "Start with human equipment. Try adding a second turret to the top of the core."),
    "Harrier": (
        "Interceptor",
        "Twin drives bracket two launch bays. Move a drive off axis and check the thrust penalty.",
    ),
    "Prospect": (
        "Mining tender",
        "Two Prospector bays and three holds earn eleven extra alloy per deposit. Trace the cargo boom.",
    ),
    "Auriga": (
        "Assault carrier",
        "Combine a mass driver with a Prism lance and two flak batteries. Watch the heat gauge.",
    ),
    "Longbow": (
        "Heavy carrier",
        "Deploy sixteen fighters from six bays. Start with Swap or Move because the grid is full.",
    ),
    "Pathfinder": (
        "Clip design",
        "The two side bays carry paired drives. In the builder, choose <b>Plans → Open file</b> and select <b>Pathfinder.ovhull</b>.",
    ),
}
changes = [
    "Launch the first miner with a salvaged Vector drive.",
    "Fit the Swarm forge and add a flak battery.",
    "Replace the bow gun with a recovered Mass driver.",
    "Fit the Flux reactor and expand to three engines.",
]


def gallery():
    template = (root / "tools/foundry-gallery.html").read_text()
    data = {s["name"]: s for s in read(ev / "trials.json")["ships"]}
    assert set(data) == set(roles)
    cards = []
    for name, (role, line) in roles.items():
        item = data[name]
        key = name.lower()
        image = "gallery/assembly-" + key + "-"
        cost = str(item["price"]["alloy"]) + " alloy"
        cores = item["price"]["cores"]
        if cores:
            cost += " + " + str(cores) + (" core" if cores == 1 else " cores")
        action = "Open builder" if name == "Pathfinder" else "Edit " + name
        start = "build" if name == "Pathfinder" else key
        assert item["outcome"] == "victory"
        fields = [
            ("Hull", f"{item['hull']:,}"),
            ("Thrust", item["thrust"]),
            ("Fighters", item["fighters"]),
            ("Power", f"{item['draw']} / {item['supply']}"),
        ]
        stats = "".join(f"<div><dt>{label}</dt><dd>{val}</dd></div>" for label, val in fields)
        cards.append(f"""
<article>
<button class="open" aria-pressed="false" aria-label="Separate modules on {name}">
  <img src="{image}001.png" alt="{name} in flight configuration">
  <img src="{image}060.png" alt="Individual components of {name} at their attachment points">
  <span class="stamp">Separate modules</span>
</button>
<div class="shell">
  <div class="top"><div class="eyebrow">{role}</div><span class="hint">{item["count"]} parts · {item["length"]} m</span></div>
  <h3>{name}</h3><p>{line}</p>
  <dl>{stats}</dl>
  <div class="row"><a class="action" href="Play.html#workshop/{start}">{action} <i aria-hidden="true">→</i></a>
    <a href="{name}.ovhull" download aria-label="Save {name} blueprint">Blueprint ↓</a>
    <a href="{name}.glb" download aria-label="Save {name} 3D model">GLB ↓</a>
  </div>
  <div class="price"><span>First build</span><span>{cost}</span></div>
</div></article>""")
    stages = []
    for i, item in enumerate(s for s in read(ev / "career.json")["steps"] if s["type"] == "outfit"):
        name = item["arg"]["fit"]["name"]
        image = "gallery/kit-" + item["site"] + ".png"
        stem = "examples/pioneer/" + name.replace(" ", "-")
        stages.append(f"""
<div class="step">
  <a href="{image}"><img loading="lazy" src="{image}" alt="{name} in the hull builder"></a>
  <span class="hint">{item["site"].title()} · {item["parts"]} parts</span>
  <strong>{name}</strong><small>{changes[i]}</small>
  <a href="{stem}.ovhull" download>Save {name} ↓</a>
</div>""")
    return template.replace("<!-- SHIPS -->", "".join(cards)).replace("<!-- STAGES -->", "".join(stages))


def design_payload():
    payload = names(included(models), models)
    payload.update(names(included(root / "examples")))
    payload["Play.html"] = game
    payload["gallery/tandem-orbit.png"] = ev / "tandem-orbit.png"
    payload["assets/NOTICE.txt"] = root / "assets/NOTICE.txt"
    payload[library] = gallery()
    for scene in read(ev / "foundry-scenes.json")["ships"]:
        for image in scene["renders"]:
            payload["gallery/" + image] = ev / image
    for key in ["earth", "mars", "venus", "jupiter"]:
        path = ev / "pioneer" / ("kit-" + key + ".png")
        assert path.exists(), path
        payload["gallery/" + path.name] = path
    check_links(payload, library)
    assert sum(k.endswith(".glb") for k in payload) == 6
    assert sum(k.endswith(".ovhull") for k in payload) == 10
    return payload


def validate_proofs():
    checks = read(folder / "checks.json")["checks"]
    assert len(checks) >= 12
    for check in checks:
        assert check["status"] == ("pending" if check["id"] == "human" else "passed"), check["id"]
        assert check["evidence"] or check["id"] == "human"
        for key in check["evidence"]:
            assert (folder / key).is_file(), key
    sha = digest(game)
    assert read(ev / "gallery.json")["build"] == sha
    assert len(read(ev / "gallery.json")["plans"]) == 10
    assert read(ev / "gallery.json")["formation"]["flagship"] == "Auriga"
    assert read(ev / "gallery.json")["gallery"]["errors"] == []
    assert read(ev / "gallery.json")["gallery"]["outbound"] == []
    assert (ev / "formation.ov").read_text().strip() == (
        root / "examples/09-Formation.txt"
    ).read_text().strip()
    assert read(ev / "skirmish/browser.json")["defeat_and_retry"]
    assert digest(page) == read(ev / "page.json")["sha256"]
    for path in [
        *ev.glob("foundry-*.json"),
        ev / "browser.json",
        ev / "skirmish/browser.json",
        ev / "pioneer/browser.json",
        ev / "devices.json",
        ev / "firefox-offline.json",
        ev / "webkit-offline.json",
        *ev.glob("yard-*.json"),
    ]:
        if path.stem in {"foundry-blender", "foundry-scenes", "foundry-motion", "yard-bounds"}:
            continue
        data = read(path)
        assert data.get("build", data.get("sha256")) == sha, path
        assert not data.get("errors") and not data.get("outbound") and not data.get("external_requests"), (
            path
        )
    assert read(ev / "yard-bounds.json") == read(ev / "yard-layout.json")["results"]
    assert read(ev / "foundry-motion.json")["sha256"] == read(ev / "foundry-scenes.json")["sha256"]
    assert read(ev / "foundry-motion.json")["checked_frames_per_scene"] == 144
    assert read(ev / "film.json")["game"] == sha == read(ev / "trials.json")["source"]["sha256"]
    for path in read(ev / "rebuild.json")["bundles"].keys():
        assert read(ev / "rebuild.json")["bundles"][path]["sha256"] == digest(root / path)
    for p in read(folder / "parts.json")["parts"]:
        for source in [p["source"], p.get("blueprint"), *p["references"], *p.get("dependencies", [])]:
            if isinstance(source, dict):
                assert digest(root / source["path"]) == source["sha256"], source


def source_payload():
    files = {}
    files["dist/index.html"] = game
    for key in ["src", "tools", "tests", "models", "examples", "assets", "page"]:
        files.update(names(included(root / key)))
    for key in ["tools/review.py", "tools/package.py"]:
        files.pop(key, None)
    for key in ["README.md", "package.json", "package-lock.json", ".gitignore", ".prettierrc"]:
        files[key] = root / key
    previous = root / "game-dev/slices/sol"
    files.update(
        names(previous / p for p in ["earth-prompt.txt", "planet-inputs.sha256", "evidence/inputs.txt"])
    )
    files.update(names(p for p in folder.glob("*") if p.suffix in {".json", ".md", ".html"}))
    # Retain all observations plus the image evidence linked by the report and review board.
    files.update(names(p for p in included(ev) if p.suffix in {".json", ".ov", ".txt"}))
    linked = set(
        re.findall(
            r"evidence/[\w./-]+\.png",
            (folder / "review.html").read_text() + (folder / "report.md").read_text(),
        )
    )
    linked.update(k for c in read(folder / "checks.json")["checks"] for k in c["evidence"])
    linked.update("evidence/" + p for s in read(ev / "foundry-scenes.json")["ships"] for p in s["renders"])
    linked.update("evidence/pioneer/kit-" + k + ".png" for k in ["earth", "mars", "venus", "jupiter"])
    files.update(names(folder / p for p in linked))
    check_links(files, "game-dev/slices/freeform/review.html")
    for file, sha in read(ev / "rebuild.json")["files"].items():
        assert digest(files[file]) == sha, file
    for name, path in files.items():
        assert path.is_file() and not path.is_symlink(), name
        assert not any(
            word in name for word in ["failed-", ".env", "scratch/", "node_modules", "__pycache__"]
        ), name
    return files


def web_library(designs):
    """Serve the catalog alongside the game. Its links use the same browser save."""
    payload = dict(designs)
    payload.pop("Play.html")
    markup = payload.pop(library).replace('href="Play.html', 'href="../index.html')
    # The desktop player can also host a locally generated gameplay reel.
    movie = root / (release + "-Gameplay.mp4")
    if movie.exists() and digest(movie) == read(ev / "film.json")["sha256"]:
        payload["Gameplay.mp4"] = movie
        payload["gallery/build.png"] = ev / "orbit-mirror.png"
        markup = markup.replace(
            'href="../index.html">Defend Earth</a>',
            'href="../index.html">Defend Earth</a><a href="#film">Watch a build</a>',
        ).replace(
            "<ol>",
            """<figure id="film" style="margin:1.6rem 0 2.2rem">
            <video src="Gameplay.mp4" poster="gallery/build.png" style="display:block;width:100%;aspect-ratio:8/5"
              preload="none" controls playsinline aria-label="Build and fly Pathfinder over Neptune"></video>
            <figcaption>Pathfinder · 38 seconds of captioned gameplay · <a download href="Gameplay.mp4">Save clip ↓</a></figcaption>
            </figure><ol>""",
            1,
        )
    payload["index.html"] = markup
    site = {"library/" + path: data for path, data in payload.items()}
    site["index.html"] = game
    check_links(site, "library/index.html")
    return payload


def main():
    designs = design_payload()
    web = "--library" in sys.argv
    if "--preview" in sys.argv or web:
        destination = root / ("dist/library" if web else "scratch/freeform/gallery")
        if web:
            designs = web_library(designs)
        for name, source in designs.items():
            target = destination / name
            target.parent.mkdir(parents=True, exist_ok=True)
            if isinstance(source, Path):
                target.write_bytes(source.read_bytes())
            else:
                target.write_text(source)
        print("Gallery staged at", destination / ("index.html" if web else library))
        return
    validate_proofs()
    build = digest(game)
    standalone = root / (release + ".html")
    if not standalone.is_file() or digest(standalone) != build:
        staged = standalone.with_suffix(".tmp")
        staged.write_bytes(game.read_bytes())
        os.replace(staged, standalone)
    outputs = [release_info(standalone)]
    for label, assets in [("Designs", designs), ("Source", source_payload())]:
        output = root / f"{release}-{label}.zip"
        outputs.append(release_info(output, archive(output, assets)))
    film = root / f"{release}-Gameplay.mp4"
    if film.is_file():
        assert read(ev / "film.json")["sha256"] == digest(film)
        outputs.append(release_info(film))
    meta = {
        "name": "Orbital Vanguard · Foundry",
        "version": read(root / "package.json")["version"],
        "game": build,
        "page": digest(page),
        "artifacts": outputs,
    }
    (root / (release + "-Manifest.json")).write_text(json.dumps(meta, indent=2, ensure_ascii=False) + "\n")


if __name__ == "__main__":
    main()
