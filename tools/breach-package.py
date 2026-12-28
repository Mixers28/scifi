"""Package the verified game, offline workshop and reproducible project.

Use --kit for the standalone game and design download only.
A normal release also verifies board and evidence links before archiving.
"""

from pathlib import Path
import json
import os
import re
import sys
import shutil
import subprocess
import tempfile
from archive_tools import archive, check_links, digest, included, names, read, release_info, root
from breach_library import build, page, ev, old, slice_dir, release, new, earlier, career

game = root / "dist/index.html"
compact = root / "page/orbital-vanguard.html"
standalone = root / (release + ".html")
movie = root / (release + "-Gameplay.mp4")
kit = root / (release + "-Designs.zip")
project = root / (release + "-Source.zip")
index = "Open Workshop.html"
stage = root / "scratch/breach/kit-source"


def design_files():
    # A temporary directory excludes unrelated files from other previews.
    stage.parent.mkdir(exist_ok=True, parents=True)
    with tempfile.TemporaryDirectory(prefix="library-", dir=stage.parent) as tmp:
        folder = Path(tmp)
        build(folder)
        data = names(included(folder), folder)
        data.pop("index.html")
        data["Play.html"] = game
        data[index] = page("Play.html", movie.is_file())
        data["Foundry.md"] = root / "models/foundry/README.md"
        data["examples/README.md"] = root / "examples/README.md"
        check_links(data, index)
        for name in [*new, *earlier]:
            for ext in [".ovhull", ".glb"]:
                assert name + ext in data
        assert "Calypso-II.ovhull" in data
        if movie.is_file():
            assert digest(movie) == read(ev / "film.json")["sha256"]
        return archive(kit, data)


def ensure_proofs():
    # The film is a separate, optional download. A build without the movie
    # changes the HTML and kit, so exercise the new files before signing off.
    env = {
        k: v for k, v in os.environ.items() if k not in ("EVIDENCE", "GAME_DIR", "WIDGET_DIR", "YARD_WORK")
    }

    def check(script, *args):
        subprocess.run([sys.executable, "tools/" + script + ".py", *args], cwd=root, env=env, check=True)

    def changed(name, path):
        evidence = ev / (name + ".json")
        return not evidence.is_file() or read(evidence).get("sha256") != digest(path)

    if changed("library-player", root / "dist/library/index.html") or any(
        read(ev / "library-player.json").get("assets", {}).get(asset)
        != digest(root / "dist/library/assets" / asset)
        for asset in ["library.css", "dock.js"]
    ):
        check("breach-library-check")
    if changed("kit-release", kit) or not (ev / "kit-player.json").is_file():
        check("breach-verify", "--kit")
    subprocess.run(["node", "tools/breach-parts.js"], cwd=root, env=env, check=True)
    check("breach-review")
    poster = root / (release + "-Ships.png")
    if (
        changed("board", slice_dir / "review.html")
        or not poster.is_file()
        or read(ev / "board.json").get("poster") != digest(poster)
    ):
        check("breach-board")


def verify_results():
    hashes = read(ev / "rebuild.json")["bundles"]
    for path in [game, compact]:
        proof = hashes[path.relative_to(root).as_posix()]
        assert len(proof["repeats"]) == 2 and all(h == digest(path) for h in proof["repeats"])
    assert digest(compact) == read(ev / "page.json")["sha256"]
    for name in ["kit", "library"]:
        r = read(ev / (name + "-player.json"))
        assert not r["errors"] and len(r["checks"]) >= 10
    assert read(ev / "kit-release.json")["sha256"] == digest(kit)
    assert read(ev / "kit-release.json")["game"] == digest(game)
    assert read(ev / "library-player.json")["sha256"] == digest(root / "dist/library/index.html")
    checks = read(slice_dir / "checks.json")["checks"]
    for item in checks:
        if item["id"] == "human":
            continue
        assert item["status"] == "pass" and item["evidence"], item
        for path in item["evidence"]:
            assert (slice_dir / path).is_file(), path
    for part in read(slice_dir / "parts.json")["parts"]:
        for source in [
            part["source"],
            part.get("geometry"),
            *part.get("dependencies", []),
            *part["references"],
        ]:
            if isinstance(source, dict):
                assert source["sha256"] == digest(root / source["path"]), source
    for path in [root / "dist/library/assets/dock.js", root / "dist/library/assets/library.css"]:
        assert digest(path) == read(ev / "library-player.json")["assets"][path.name]
    assert (ev / "board.json").is_file() and read(ev / "board.json")["sha256"] == digest(
        slice_dir / "review.html"
    )
    return checks


def source_files(checks):
    data = {"dist/index.html": game}
    for directory in ["assets", "src", "tools", "tests", "models", "examples", "page"]:
        data.update(names(included(root / directory)))
    for name in ["README.md", "package.json", "package-lock.json", ".gitignore", ".prettierrc"]:
        data[name] = root / name
    prior = root / "game-dev/slices/sol"
    data.update(
        names(prior / k for k in ["earth-prompt.txt", "planet-inputs.sha256", "evidence/inputs.txt"])
    )
    data.update(names(p for p in slice_dir.glob("*") if p.suffix in [".md", ".html", ".json"]))
    data.update(
        names(
            p
            for p in included(ev)
            if p.suffix in [".json", ".ov", ".txt"]
            and not p.name.startswith("failed")
            and p.parent in [ev, ev / "pioneer", ev / "skirmish"]
        )
    )
    board = slice_dir / "review.html"
    linked = set(
        re.findall(r"evidence/[\w./-]+\.png", board.read_text() + (slice_dir / "report.md").read_text())
    )
    linked.update(s for item in checks for s in item["evidence"])
    linked.update(
        "evidence/" + name for ship in read(ev / "breach-scenes.json")["ships"] for name in ship["renders"]
    )
    linked.update("evidence/pioneer/kit-" + loc + ".png" for loc, _, _ in career)
    linked.add("evidence/target-pieces.png")
    data.update(names(slice_dir / k for k in linked))
    data.update(names(old / f"assembly-{k.lower()}-{n}.png" for n in ["001", "060"] for k in earlier))
    # These templates stay small. The library's larger resources are rebuilt
    # from project files by "npm run build:library".
    for path, identity in read(ev / "rebuild.json")["files"].items():
        assert digest(data[path]) == identity, (path, identity)
    for key, v in data.items():
        assert v.is_file() and not v.is_symlink(), key
        assert not any(
            t in key for t in ["failed-", "-failed.", ".env", "scratch/", "__pycache__", "node_modules/"]
        ), key
    check_links(data, "game-dev/slices/breach/review.html")
    return data


def main():
    if not standalone.exists() or digest(game) != digest(standalone):
        shutil.copyfile(game, standalone)
    products = [release_info(standalone), release_info(kit, design_files())]
    if "--kit" in sys.argv:
        return
    ensure_proofs()
    checks = verify_results()
    payload = source_files(checks)
    products.append(release_info(project, archive(project, payload)))
    if movie.is_file():
        products.append(release_info(movie))
    poster = root / (release + "-Ships.png")
    if poster.is_file():
        products.append(release_info(poster))
    manifest = dict(
        title="Orbital Vanguard · Breach",
        version=read(root / "package.json")["version"],
        artifacts=products,
    )
    (root / (release + "-Manifest.json")).write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n"
    )


if __name__ == "__main__":
    main()
