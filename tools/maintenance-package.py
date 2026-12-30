"""Assemble the offline game, optional walkthrough and tested fighter exports."""

from hashlib import sha256
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED
import json
import os

root = Path(__file__).resolve().parents[1]
board = root / "game-dev/slices/maintenance"
plans = root / "examples/wing"
models = Path(os.getenv("EVIDENCE", root / "scratch/wing/flights"))
name = "Orbital-Vanguard-Wing-Service"
files = {}
checks = json.loads((board / "checks.json").read_text())
readme = """ORBITAL VANGUARD   /   WING SERVICE   /   6.2

Extract the whole folder. Open Start here.html to play the Saturn drill or
open Orbital-Vanguard.html to start or continue a campaign. Both work offline.

In a campaign use A to design and assign fighters. In battle use 2 to launch,
K to select a craft and L to recall. After the fight, collect the wreck and
choose Wing service. Compare Carrier and Shipyard before confirming the job.
Recovery, repairs and replacements change the campaign clock.

The drill saves in this tab. Use Menu > Reset drill to try a different
approach. Exit drill returns to the campaign. For a campaign backup use
Menu > Export save. Moving the HTML file or changing browser can change
which local save opens. Importing a save replaces the current campaign.

Carrier plans contains three designs for Plans > Open file in the builder.
Craft models contains three editable GLB models. All are optional.
Example saves contains three Saturn campaigns. Before starts before the
fight. After opens after salvage. Restored starts after the repairs.
Use the drill for practice without importing anything.

Open https://mixers28.github.io/scifi/ for the latest public release.
"""
files["Read me.txt"] = readme.encode()
files["Credits.txt"] = (root / "assets/NOTICE.txt").read_bytes()
files["Orbital-Vanguard.html"] = (root / "dist/index.html").read_bytes()
assert sha256(files["Orbital-Vanguard.html"]).hexdigest() == checks["build"]
for spec in json.loads(
    (root / "game-dev/slices/wing/captures/models.json").read_text()
)["airframes"]:
    path = spec["name"] + ".glb"
    data = (models / path).read_bytes()
    assert sha256(data).hexdigest() == spec["sha256"]
    files["Craft models/" + path] = data
for plan in sorted(plans.glob("*.ovhull")):
    files["Carrier plans/" + plan.name] = plan.read_bytes()
for key in ("before", "after", "restored"):
    files["Example saves/" + key + ".json"] = (plans / (key + ".json")).read_bytes()
for key in ("report.md", "brief.json", "parts.json", "checks.json"):
    files["Review/" + key] = (board / key).read_bytes()
for key, digest in checks["evidenceSha256"].items():
    data = (board / "captures" / key).read_bytes()
    assert sha256(data).hexdigest() == digest
    files["Review/captures/" + key] = data
# Keep the playable drill in the same file as the local campaign. File URLs
# use a separate storage scope in some browsers.
page = (
    (board / "review.html")
    .read_text()
    .replace("https://mixers28.github.io/scifi/", "Orbital-Vanguard.html")
)
for link in ("captures/", "report.md", "parts.json", "checks.json"):
    page = page.replace('"' + link, '"Review/' + link)
movie = root / "scratch/maintenance/film"
clip = movie / (name + ".mp4")
if clip.exists():
    take = json.loads((movie / "take.json").read_text())
    assert take["game"] == checks["build"] and not take["errors"]
    files["Gameplay.mp4"] = clip.read_bytes()
    page = page.replace(
        "</header>", '<a class="action" href="Gameplay.mp4">Watch gameplay</a></header>'
    )
files["Start here.html"] = page.encode()
files["SHA256SUMS.txt"] = "".join(
    sha256(data).hexdigest() + "  " + key + "\n" for key, data in sorted(files.items())
).encode()

target = root / (name + ".zip")
tmp = target.with_suffix(".zip.tmp")
with ZipFile(tmp, "w") as out:
    for key, data in sorted(files.items()):
        item = ZipInfo(key)
        item.external_attr = 0o100644 << 16
        out.writestr(item, data, compress_type=ZIP_DEFLATED, compresslevel=9)
with ZipFile(tmp) as archive:
    assert archive.testzip() is None and len(archive.namelist()) == len(files)
    for key, data in files.items():
        assert archive.read(key) == data
tmp.replace(target)
print(f"{target.name} · {len(files)} files · {target.stat().st_size:,} bytes")
