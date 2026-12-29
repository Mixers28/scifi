"""Build the Recovery game, flight deck and reproducible source download.

The standalone game does not depend on the library. Build the latter from
the same source tree and include local copies of all linked campaign files.
"""

from pathlib import Path
import json
import re
import shutil
import sys
from tempfile import TemporaryDirectory
from archive_tools import archive, check_links, digest, included, names, read, release_info, root
from breach_library import build, page, movie, new, earlier, career, old, ev as prev

record = root / "game-dev/slices/recovery"
ev = record / "evidence"
game = root / "dist/index.html"
widget = root / "page/orbital-vanguard.html"
release = "Orbital-Vanguard-Recovery"
offline = root / (release + ".html")
kit = root / (release + "-Designs.zip")
project = root / (release + "-Source.zip")
index = "Open Workshop.html"
stage = root / "scratch/recovery"
stage.mkdir(parents=True, exist_ok=True)


def package_designs():
    with TemporaryDirectory(prefix="gallery-", dir=stage) as path:
        destination = Path(path)
        build(destination)
        data = names(included(destination), destination)
        data.pop("index.html")
        data["Play.html"] = game
        data[index] = page("Play.html", movie.exists())
        data["Foundry.md"] = root / "models/foundry/README.md"
        data["examples/README.md"] = root / "examples/README.md"
        check_links(data, index)
        assert len([f for f in data if f.endswith(".ovhull")]) == 17
        assert len([f for f in data if f.endswith(".glb")]) >= 14
        return archive(kit, data)


def library_inputs():
    # Named assets used by the design library, the existing starter
    # strategy simulation and the legacy campaign compatibility tests.
    for key in ["first-salvo.json", "career.json", "pending-salvage.ov", "starter-clean.png"]:
        yield prev / key
    for group, ships in [(prev, [*new, "Magpie"]), (old, earlier)]:
        for ship in ships:
            for shot in ("001", "060"):
                yield group / f"assembly-{ship.lower()}-{shot}.png"
    for site, _, _ in career:
        yield prev / "pioneer" / f"kit-{site}.png"
    for f in ["earth-prompt.txt", "planet-inputs.sha256", "evidence/inputs.txt"]:
        yield root / "game-dev/slices/sol" / f


def package_source():
    data = {"dist/index.html": game}
    for directory in ["assets", "src", "tools", "tests", "models", "examples", "page", "cloud", "game-dev/slices/flightdeck"]:
        data.update(names(included(root / directory)))
    for name in ["README.md", "package.json", "package-lock.json", ".gitignore", ".prettierrc"]:
        data[name] = root / name
    data.update(names(library_inputs()))
    for key in ("brief.json", "report.md", "review.html", "checks.json", "parts.json"):
        data.update(names([record / key]))
    # Limit the flight report to referenced files from this release.
    checks = read(record / "checks.json")["checks"]
    assert checks and all(r["status"] == "pass" for r in checks if r["id"] not in {"human", "physical"})
    selected = {item for r in checks for item in r["evidence"]}
    selected.update(
        re.findall(
            r"evidence/[\w./-]+\.(?:png|json|txt|ov)",
            (record / "review.html").read_text() + (record / "report.md").read_text(),
        )
    )
    selected.add("evidence/drill-in-tow.png")
    data.update(names(record / path for path in sorted(selected)))
    for asset in read(record / "parts.json")["parts"]:
        source = asset["source"]
        assert digest(data[source["path"]]) == source["sha256"]
    for key, path in data.items():
        assert path.is_file() and not path.is_symlink(), key
        assert not any(
            x in key for x in ("failed.", ".env", "scratch/", "__pycache__", "node_modules/", "-failure.")
        ), key
    check_links(data, "game-dev/slices/recovery/review.html")
    return archive(project, data)


def main():
    rebuilt = read(ev / "rebuild.json")
    for path in (game, widget):
        b = rebuilt["bundles"][path.relative_to(root).as_posix()]
        assert digest(path) == b["sha256"] and b["repeats"] == [b["sha256"]] * 2
    assert digest(widget) == read(ev / "page.json")["sha256"]
    assert digest(game) == read(ev / "drill.json")["game"]
    if movie.exists():
        film = read(ev / "film.json")
        assert film["game"] == digest(game) and film["sha256"] == digest(movie)
    shutil.copyfile(game, offline)
    artifacts = [release_info(offline)]
    if movie.exists():
        artifacts.append(release_info(movie))
    artifacts.append(release_info(kit, package_designs()))
    if "--kit" in sys.argv:
        return
    artifacts.append(release_info(project, package_source()))
    manifest = {
        "edition": "Recovery",
        "version": read(root / "package.json")["version"],
        "page": {"sha256": digest(widget), "bytes": widget.stat().st_size},
        "artifacts": artifacts,
    }
    (root / (release + "-Manifest.json")).write_text(json.dumps(manifest, indent=2) + "\n")


if __name__ == "__main__":
    main()
