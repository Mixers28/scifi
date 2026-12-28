"""Package the Sol game, modular fleet, sample checkpoints and complete source."""

import shutil
import zipfile
import json
from hashlib import sha256
from review import root, board

name = "Orbital-Vanguard-Sol"
game = root / "dist/index.html"
manifest = []


def files_at(folder):
    return [
        p
        for p in (root / folder).rglob("*")
        if p.is_file()
        and p.stat().st_size
        and "__pycache__" not in p.parts
        and not p.name.startswith(".")
        and p.suffix not in (".pyc", ".tmp")
        and "-failed." not in p.name
    ]


def archive(file, paths, base, folder):
    output = root / (file + ".zip")
    unique = sorted(set(paths))
    with zipfile.ZipFile(output, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=6) as z:
        for path in unique:
            relative = path.relative_to(base).as_posix()
            header = zipfile.ZipInfo(folder + "/" + relative, (2026, 1, 1, 0, 0, 0))
            header.external_attr = 0o100644 << 16
            z.writestr(header, path.read_bytes(), compress_type=zipfile.ZIP_DEFLATED, compresslevel=6)
    with zipfile.ZipFile(output) as z:
        assert z.testzip() is None
        assert len(z.namelist()) == len(set(z.namelist())) == len(unique)
        for path in unique:
            assert z.read(folder + "/" + path.relative_to(base).as_posix()) == path.read_bytes()
    record(output, len(unique))


def record(path, count):
    manifest.append(
        dict(
            file=path.name,
            bytes=path.stat().st_size,
            sha256=sha256(path.read_bytes()).hexdigest(),
            entries=count,
        )
    )
    print(path.name, count, "files", path.stat().st_size, "bytes")


def main():
    board()
    output = root / (name + ".html")
    shutil.copyfile(game, output)
    record(output, 1)
    archive(
        "Orbital-Vanguard-3D-Models", files_at("models"), root / "models", "Orbital-Vanguard-3D-Models"
    )
    archive(name + "-Flights", files_at("examples"), root / "examples", name + "-Flights")
    inputs = [
        root / f for f in ["package.json", "package-lock.json", "README.md", ".gitignore", ".prettierrc"]
    ]
    for folder in [
        "dist",
        "assets",
        "models",
        "page",
        "examples",
        "src",
        "tools",
        "tests",
        "game-dev/slices/sol",
    ]:
        inputs.extend(files_at(folder))
    archive(name + "-Source", inputs, root, name)
    clip = root / (name + "-Gameplay.mp4")
    if clip.is_file():
        record(clip, 1)
        movie = json.loads((root / "game-dev/slices/sol/evidence/gameplay.json").read_text())
        assert movie["sha256"] == manifest[-1]["sha256"]
    (root / (name + "-Manifest.json")).write_text(json.dumps(manifest, indent=2) + "\n")


if __name__ == "__main__":
    main()
