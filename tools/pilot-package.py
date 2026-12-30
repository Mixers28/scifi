"""Create an offline copy, Saturn scenario files and the inspected GLBs."""

from pathlib import Path
from hashlib import sha256
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED
import json
import os

root = Path(__file__).resolve().parents[1]
folder = root / "game-dev/slices/pilots"
work = Path(os.environ.get("PILOT_EVIDENCE", root / "scratch/pilots"))
craft = Path(os.environ.get("EVIDENCE", root / "scratch/wing/flights"))
name = "Orbital-Vanguard-Pilot-Rescue"
checks = json.loads((folder / "checks.json").read_text())
runs = json.loads((folder / "captures/runs.json").read_text())
entries = {}


def take(dest, path, digest=None):
    data = path.read_bytes()
    if digest and sha256(data).hexdigest() != digest:
        raise ValueError(f"{path} differs from the verified release")
    entries[dest] = data
    return data


game = take("Orbital-Vanguard.html", root / "dist/index.html", checks["build"])
(root / (name + ".html")).write_bytes(game)
take("Credits.txt", root / "assets/NOTICE.txt")
entries["Read me.txt"] = """ORBITAL VANGUARD   /   PILOT RESCUE   /   6.3

Extract the whole folder, then open Start here.html. Choose Begin guided
battle for the Saturn encounter or Start after ejection for a one-day
orbital rescue. Both drills share a save in this tab. Choose Exit drill
to go back to your campaign. The game and models work offline.

Open Orbital-Vanguard.html directly to play a regular campaign.
Press A to assign a fighter. Press P on the map or open Fleet > Pilots to
see your roster. In battle launch with 2. Fighters earn XP for engaging
in combat, firing their weapons and returning safely. Each promotion
adds 3% fire rate. A new ensign takes an empty cockpit.

If a pilot ejects, tap Rescue or press B. The drone has to reach the
capsule before the mission ends. Once the arms lock, the pilot is safe.
Still a beacon after the battle? Return to that orbit, select the pilot
and choose Send rescue drones to recover all local survivors in one day.

Use Salvage drones on a wreck to recover alloy and hull kits. In Pilots,
choose a survivor, rebuild a lost craft in Wing service, return to Pilots
and assign the pilot. Or swap pilots across two working ships.

The local game saves in this browser when file storage is permitted.
Use Menu > Export save to keep a copy before moving or renaming the game.
Import replaces the current campaign. The Example saves folder contains
campaigns from before and after the ambush, after the rescue, after
reassignment, and after the same pilot makes Captain.

Models holds the three fighters, the capsule, the drone and a capture
animation. Import a GLB in Blender to inspect the moving arms. Carrier
plans holds three files for Hull builder > Plans > Open file. Review
contains game captures, simulator results, source hashes and test notes.

Latest public release   https://mixers28.github.io/scifi/
Source and credits      https://github.com/Mixers28/scifi
""".encode()
for row in json.loads((root / "game-dev/slices/wing/captures/models.json").read_text())[
    "airframes"
]:
    fn = row["name"] + ".glb"
    take("Models/" + fn, craft / fn, row["sha256"])
for row in runs["models"]["exports"]["assets"]:
    fn = row["name"] + ".glb"
    take("Models/" + fn, work / "models" / fn, row["sha256"])
for item in sorted((root / "examples/wing").glob("*.ovhull")):
    take("Carrier plans/" + item.name, item)
for i, path in enumerate(
    (
        "wing/before",
        "wing/after",
        "pilots/recovered",
        "pilots/assigned",
        "pilots/captain",
    ),
    1,
):
    take(
        f"Example saves/{i:02} {path.split('/')[-1]}.json",
        root / ("examples/" + path + ".json"),
    )
for fn in (
    "report.md",
    "parts.json",
    "checks.json",
    "brief.json",
    "portrait-prompt.txt",
):
    take("Review/" + fn, folder / fn)
entries["Review/report.md"] = (
    entries["Review/report.md"]
    .replace(b"](review.html)", b"](../Start%20here.html)")
    .replace(b"](https://mixers28.github.io/scifi/", b"](../Orbital-Vanguard.html")
)
for fn, digest in checks["evidenceSha256"].items():
    take("Review/captures/" + fn, folder / "captures" / fn, digest)
index = (
    (folder / "review.html")
    .read_text()
    .replace("https://mixers28.github.io/scifi/", "Orbital-Vanguard.html")
)
for fn in ("captures/", "checks.json", "report.md", "parts.json"):
    index = index.replace('"' + fn, '"Review/' + fn)
video = work / "film" / (name + ".mp4")
if video.is_file():
    movie = take("Gameplay.mp4", video, runs["flight"]["sha256"])
    (root / (name + ".mp4")).write_bytes(movie)
    index = index.replace("</nav>", '<a href="Gameplay.mp4">Watch gameplay</a></nav>')
entries["Start here.html"] = index.encode()
entries["SHA256SUMS.txt"] = "".join(
    sha256(data).hexdigest() + "  " + key + "\n"
    for key, data in sorted(entries.items())
).encode()
target = root / (name + ".zip")
tmp = target.with_suffix(".zip.tmp")
with ZipFile(tmp, "w") as archive:
    for key, data in sorted(entries.items()):
        info = ZipInfo(key)
        info.external_attr = 0o100644 << 16
        archive.writestr(info, data, compress_type=ZIP_DEFLATED, compresslevel=8)
with ZipFile(tmp) as archive:
    assert archive.testzip() is None and len(archive.namelist()) == len(entries)
    for key, data in entries.items():
        assert archive.read(key) == data
tmp.replace(target)
print(f"{target.name} · {len(entries)} files · {target.stat().st_size:,} bytes")
