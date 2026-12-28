"""Compare two independent bundles to the shipped game and Page fragment."""

from pathlib import Path
import hashlib, json, os, subprocess, tempfile

base = Path(__file__).resolve().parent.parent
tmp = base / "scratch"
tmp.mkdir(exist_ok=True)


def digest(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()


dest = base / os.environ.get("EVIDENCE", "game-dev/slices/recovery/evidence")
dest.mkdir(exist_ok=True, parents=True)
items = [("tools/build.js", "dist/index.html"), ("tools/build-widget.js", "page/orbital-vanguard.html")]
inputs = ["assets", "models"]
report = {
    "node": subprocess.check_output(["node", "--version"], text=True).strip(),
    "bundles": {},
    "files": {},
}
for tool, file in items:
    ref = base / file
    copies = []
    for i in [1, 2]:
        with tempfile.TemporaryDirectory(dir=tmp) as out:
            subprocess.run(["node", tool], env={**os.environ, "OUT": out}, check=True, cwd=base)
            p = Path(out) / ref.name
            copies.append(digest(p))
            assert ref.read_bytes() == p.read_bytes(), file
    report["bundles"][file] = {"sha256": digest(ref), "bytes": ref.stat().st_size, "repeats": copies}
for name in inputs:
    for p in sorted((base / name).rglob("*")):
        if p.is_file() and p.suffix != ".blend1":
            report["files"][str(p.relative_to(base))] = digest(p)
for entry in json.loads((base / "models/fleet.json").read_text()):
    assert entry["sha256"] == report["files"]["models/" + entry["file"]]
(dest / "rebuild.json").write_text(json.dumps(report, indent=2) + "\n")
print("Matched full game and Page builds. Recorded", len(report["files"]), "input files.")
