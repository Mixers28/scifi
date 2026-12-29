"""Build the library and its offline twin. All simulations use local game code."""

import re
import json
from urllib.parse import quote
import shutil
import subprocess
import sys
from pathlib import Path
from archive_tools import root, read, digest, check_links, included, names

slice_dir = root / "game-dev/slices/breach"
ev = slice_dir / "evidence"
old = root / "game-dev/slices/freeform/evidence"
release = "Orbital-Vanguard-Breach"
recovery = root / "game-dev/slices/recovery/evidence"
movie = root / "Orbital-Vanguard-Recovery.mp4"
gallery = root / "tools/breach-library.html"
new = {
    "Calypso": (
        "Orbital",
        "Exposed trusses and pressure vessels. Test the sphere just aft of the command core. Its loss releases nine other modules.",
    ),
    "Breakwater": (
        "Rampart",
        "Drone foundry unlocks tapered prows and armored decks. Rampart adds 22% hull and 12% mass.",
    ),
    "Javelin": (
        "Delta",
        "Fusion drive unlocks swept wings. Delta cuts mass by 16% and hull strength by 10% for quicker turns.",
    ),
    "Orrery": (
        "Halo",
        "Inertial drive unlocks curved field shells. Halo adds 18% shielding and 12% turn speed.",
    ),
}
earlier = {
    "Kite": ("Patrol ship", "Try a second turret on the command core."),
    "Harrier": ("Interceptor", "Twin drives flank two independent launch bays."),
    "Prospect": ("Mining tender", "Two Prospector bays and three holds add eleven alloy per deposit."),
    "Auriga": ("Assault carrier", "A mass driver, a Prism lance and two flak batteries share the reactor."),
    "Longbow": ("Heavy carrier", "All 48 mounts are in use. Try swapping a bay."),
    "Pathfinder": ("Custom build", "Choose Plans → Open file and select Pathfinder.ovhull in the builder."),
}
career = [
    ("earth", "I", "Start with a mining rig and a salvaged Vector drive."),
    ("mars", "II", "Fit the Swarm forge and a flak battery."),
    ("venus", "III", "Replace the bow weapon with a recovered Mass driver."),
    ("jupiter", "IV", "Power three engines with a Flux reactor."),
]
fonts = {
    "oxanium": ("@fontsource-variable/oxanium", "oxanium-latin-wght-normal"),
    "space": ("@fontsource-variable/space-grotesk", "space-grotesk-latin-wght-normal"),
    "plex": ("@fontsource/ibm-plex-mono", "ibm-plex-mono-latin-500-normal"),
}


def page(game, video=True):
    template = gallery.read_text()

    def picker(name):
        key = name.lower()
        active = str(name == "Calypso").lower()
        return f'<button data-preview="{key}" aria-pressed="{active}"><img src="assets/{key}.webp" alt=""><span><span class="eyetag">{new[name][0]}</span><strong>{name}</strong></span></button>'

    def card(name, specs, folder):
        tier, desc = specs
        count = 1 + len(read(root / "models" / folder / f"{name}.ovhull")["grid"].partition(".")[0]) // 4
        file = f"gallery/assembly-{name.lower()}"
        target = name.lower() if name != "Pathfinder" else "build"
        edit = f"Edit {name} ↗" if target != "build" else "Open builder ↗"
        brace = (
            '<a href="PLAY#workshop/calypso-ii">Edit Calypso II ↗</a><a href="Calypso-II.ovhull" download>Braced plan ↓</a>'
            if name == "Calypso"
            else ""
        )
        return f"""<article><a href="{file}-001.png"><img loading="lazy" src="{file}-001.png" width="1536" height="864" alt="{name} assembled in orbit"></a>
        <div class="cardText">
        <div class="cardTitle"><h3>{name}</h3><small>{tier} · {count} parts</small></div>
        <p>{desc}</p>
        <div class="links"><a href="PLAY#workshop/{target}">{edit}</a><a href="{file}-060.png">Exploded view</a>
        <a href="{name}.ovhull" download>Blueprint ↓</a><a href="{name}.glb" download>GLB ↓</a>{brace}</div>
        </div></article>"""

    def stage(site, step, desc):
        save = "Pioneer-" + step
        row = read(root / "examples/breach" / f"{save}.ovhull")
        count = 1 + len(row["grid"].partition(".")[0]) // 4
        return f"""<article><a href="gallery/kit-{site}.png"><img loading="lazy" src="gallery/kit-{site}.png" alt="{save} in the yard at {site.title()}"></a>
        <div class="checkpoint"><small class="over">{site.title()} · {count} parts</small><h3>Pioneer {step}</h3><p>{desc}</p>
        <div class="downloads"><a href="examples/breach/{save}.ovhull" download>Plan ↓</a><a href="examples/breach/{save}.json" download>Save ↓</a><a href="examples/breach/{save}.txt">Code</a></div></div></article>"""

    html = template.replace("<!--PICKERS-->", "".join(picker(n) for n in new))
    html = html.replace("<!--SHIPS-->", "".join(card(k, v, "breach") for k, v in new.items()))
    html = html.replace("<!--EARLIER-->", "".join(card(k, v, "foundry") for k, v in earlier.items()))
    html = html.replace("<!--CAREER-->", "".join(stage(*t) for t in career))
    plan = read(root / "examples/breach/Magpie.ovhull")
    fragment = "#workshop/plan/" + quote(json.dumps(plan, separators=(",", ":")), safe="")
    html = html.replace("<!--MAGPIE-->", fragment)

    def outcome(run):
        parts = ", ".join(x["name"] for x in run["intact"]) or "None"
        return f"""<tr class="{"ready" if run["affordable"] else "costly"}"><th scope="row">{run["target"]}</th><td>{parts}</td><td>{run["cores"]}</td><td>{run["price"]} alloy</td></tr>"""

    html = html.replace(
        "<!--OPENING-->", "".join(outcome(r) for r in read(ev / "first-salvo.json")["shots"])
    )
    if not video:
        html = re.sub(
            "<video .*?</video>", '<img src="gallery/battle.webp" alt="Calypso in tow near Mars">', html
        )
        html = re.sub('<a class="build" href="Gameplay.mp4".*?</a>', "", html)
        html = html.replace("<!--RUNTIME-->", "").replace("Walkthrough", "Recovery drill")
    else:
        m, s = divmod(round(read(recovery / "film.json")["duration"]), 60)
        html = html.replace("<!--RUNTIME-->", f" &nbsp; / &nbsp; {m:02d}:{s:02d}")
    return html.replace("PLAY", game)


def build(destination):
    assets = destination / "assets"
    art = destination / "gallery"
    for p in [destination, assets, art]:
        p.mkdir(parents=True, exist_ok=True)

    def copy(src, dest):
        if not dest.is_file() or src.stat().st_size != dest.stat().st_size or digest(src) != digest(dest):
            shutil.copyfile(src, dest)

    for group, src, ls in [("foundry", old, earlier), ("breach", ev, new)]:
        for file in included(root / "models" / group):
            if file.suffix in [".blend", ".glb", ".ovhull"]:
                copy(file, destination / file.name)
        for name in ls:
            for frame in ["001", "060"]:
                fn = f"assembly-{name.lower()}-{frame}.png"
                copy(src / fn, art / fn)
    copy(root / "models/breach/README.md", destination / "README.md")
    service = destination / "service"
    service.mkdir(exist_ok=True)
    for file in included(root / "models/recovery"):
        copy(file, service / file.name)
    for frame in ("042", "136", "224", "264"):
        image = f"recovery-{frame}.png"
        copy(recovery / image, art / image)
    for frame in ["001", "060"]:
        fn = f"assembly-magpie-{frame}.png"
        copy(ev / fn, art / fn)
    for site, _, _ in career:
        fn = f"kit-{site}.png"
        copy(ev / "pioneer" / fn, art / fn)
    for name in new:
        fn = name.lower() + ".webp"
        copy(root / "assets/foundry" / fn, assets / fn)
    copy(root / "assets/worlds/galaxy.webp", assets / "galaxy.webp")
    icon = re.search(r"<svg .*?</svg>", gallery.read_text(), flags=re.S).group(0)
    (assets / "badge.svg").write_text(
        icon.replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" ').replace("currentColor", "#75e5ff")
    )
    notice = (root / "assets/NOTICE.txt").read_text() + "\n"
    for key, (package, stem) in fonts.items():
        package_path = root / "node_modules" / package
        copy(package_path / "files" / (stem + ".woff2"), assets / (key + ".woff2"))
        notice += "\n" + package + "\n" + (package_path / "LICENSE").read_text() + "\n"
    notice += "\nThree.js\n" + (root / "node_modules/three/LICENSE").read_text()
    (assets / "NOTICE.txt").write_text(notice)
    copy(root / "src/sol/library.css", assets / "library.css")
    subprocess.run(
        [
            str(root / "node_modules/.bin/esbuild"),
            "src/sol/library.js",
            "--bundle",
            "--minify",
            "--target=es2020",
            "--legal-comments=none",
            "--outfile=" + str(assets / "dock.js"),
        ],
        cwd=root,
        check=True,
    )
    for p in included(root / "examples/breach"):
        dst = destination / "examples/breach" / p.name
        dst.parent.mkdir(exist_ok=True, parents=True)
        copy(p, dst)
    for p in included(root / "examples/recovery"):
        dst = destination / "examples/recovery" / p.name
        dst.parent.mkdir(exist_ok=True, parents=True)
        copy(p, dst)
    subprocess.run(
        [
            "ffmpeg",
            "-loglevel",
            "error",
            "-y",
            "-i",
            str(recovery / "drill-in-tow.png"),
            "-frames:v",
            "1",
            "-c:v",
            "libwebp",
            "-quality",
            "89",
            str(art / "battle.webp"),
        ],
        check=True,
    )
    subprocess.run(
        [
            "ffmpeg",
            "-loglevel",
            "error",
            "-y",
            "-i",
            str(ev / "starter-clean.png"),
            "-frames:v",
            "1",
            "-c:v",
            "libwebp",
            "-quality",
            "91",
            str(art / "magpie.webp"),
        ],
        check=True,
    )
    video = movie
    if video.exists():
        copy(video, destination / "Gameplay.mp4")
    (destination / "index.html").write_text(page("../index.html", video.exists()), encoding="utf8")
    files = names(included(destination), destination)
    check_links(
        {"library/" + k: v for k, v in files.items()} | {"index.html": "game"}, "library/index.html"
    )
    print("Verified", len(files), "files at", destination, flush=True)


if __name__ == "__main__":
    build(Path(sys.argv[1]) if len(sys.argv) > 1 else root / "dist/library")
