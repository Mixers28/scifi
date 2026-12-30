"""Verify the Wing Service evidence and render the local review board."""

from hashlib import sha256
from html import escape
import json
from pathlib import Path

root = Path(__file__).resolve().parents[1]
board = root / "game-dev/slices/maintenance"
captures = board / "captures"


def load(path):
    return json.loads(path.read_text(encoding="utf-8"))


def verify(path, digest):
    if sha256(path.read_bytes()).hexdigest() != digest:
        raise ValueError(
            f"Review this changed input before rebuilding the board — {path}"
        )


checks = load(board / "checks.json")
brief = load(board / "brief.json")
parts = load(board / "parts.json")
runs = load(captures / "runs.json")
sweep = load(captures / "sweep.json")
scene = load(captures / "saturn.json")
for part in parts["parts"]:
    verify(root / part["source"], part["sha256"])
for name, digest in checks["evidenceSha256"].items():
    verify(captures / name, digest)
for artifact, key in [
    ("dist/index.html", "build"),
    ("page/orbital-vanguard.html", "page"),
]:
    if (root / artifact).exists():
        verify(root / artifact, checks[key])
for check in checks["checks"]:
    assert all((board / name).is_file() for name in check["evidence"])
assert scene == load(root / "examples/wing/trace.json")
assert runs["game"] == checks["build"] and runs["page"]["sha256"] == checks["page"]
assert runs["node"]["tests"] == runs["node"]["pass"] > 0
assert sweep["kits"] == sweep["liveDamaged"] == sweep["service"] == 1458
assert sweep["rebuilt"] == sweep["kitDiscounts"] == 2 * sweep["kits"]
assert (
    sweep["after"]["returned"]
    == sweep["after"]["next"]
    == [r["hp"] for r in scene["roster"]]
)
assert all(not row["errors"] for row in runs["browsers"].values())


def shot(name, caption):
    src = f"captures/{name}.webp"
    assert Path(src).name in checks["evidenceSha256"]
    return f'<figure><a href="{src}"><img loading="lazy" src="{src}" alt="{escape(caption)}"></a><figcaption>{escape(caption)}</figcaption></figure>'


def price(key, name):
    job = scene[key]
    kit = f" + {job['frames']} kit" if job["frames"] else ""
    return f"<tr><th>{name}</th><td>{job['alloy']} alloy{kit}</td><td>{job['days']} days</td></tr>"


rows = "".join(
    f'<tr><th>{escape(c["criterion"])}<small>{escape(c["kind"])}</small></th><td>{escape(c["result"])} <a href="{c["evidence"][0]}">Record</a></td></tr>'
    for c in checks["checks"]
)
roster = "".join(
    f'<li class="{d["status"].lower()}"><b>{escape(d["tail"])}</b><span>{d["hp"]} / {d["max"]} HP</span><strong>{d["status"]}</strong></li>'
    for d in scene["roster"]
)
old = sweep["before"]
new = sweep["after"]
game = "https://mixers28.github.io/scifi/"
html = f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Orbital Vanguard · {escape(brief["name"])}</title>
<style>
*{{box-sizing:border-box}}body{{margin:0;background:#050f1b;color:#ebf6ff;font:16px/1.52 system-ui,sans-serif}}main{{width:min(1170px,94%);margin:2.8rem auto}}
header{{border-top:2px solid #ff8b4d;padding-top:20px}}small,strong{{display:block;font:600 .82rem/1.5 ui-monospace,monospace;text-transform:uppercase;letter-spacing:.09em;color:#ffa672}}
h1,h2,p,figure{{margin:0}}h1{{font-size:clamp(2.45rem,7vw,5rem);letter-spacing:-.052em;line-height:1.18}}h2{{font-size:clamp(1.55rem,4vw,2.1rem);letter-spacing:-.03em;line-height:1.15;margin-bottom:1rem}}
p,figcaption{{color:#c1d2e6}}p{{max-width:78ch;margin:.8em 0}}a{{color:#80e8ff}}a:hover{{color:#ffc394}}a:focus-visible{{outline:3px solid #61d2ff;outline-offset:4px}}
.action{{display:inline-block;margin:.55rem .4rem .45rem 0;padding:.72rem 1.1rem;text-decoration:none;border:1px solid #36556e;font-weight:650}}.primary,.primary:hover{{background:#ff8949;border-color:transparent;color:#190d07}}.primary:hover{{background:#ffbd90}}
.grid,ul{{display:grid;gap:16px;grid-template-columns:repeat(2,minmax(0,1fr))}}.hero{{grid-template-columns:minmax(0,1.68fr) minmax(340px,1fr);margin-top:1.35rem;align-items:center;gap:2rem}}
figure a{{display:block}}img{{width:100%;display:block}}figcaption{{margin-top:.7rem;font-size:.9375rem}}ul{{list-style:none;padding:0;margin:0;gap:0;grid-template-columns:1fr}}
li{{display:grid;grid-template-columns:1fr auto;gap:4px 14px;padding:.8rem 0;border-bottom:1px solid #24415d}}li span{{font:1rem/1.5 monospace}}li strong{{grid-column:1/-1;color:#ffcb6b}}.lost strong{{color:#ff9289}}
section,footer{{margin-top:2.45rem;padding-top:2rem;border-top:1px solid #2a4862}}
.phone{{grid-template-columns:repeat(4,minmax(0,1fr))}}.phone img{{max-height:560px;object-fit:contain}}
table{{width:100%;border-collapse:collapse;text-align:left}}td,th{{padding:.72em .55em;vertical-align:top;border-bottom:1px solid #28445e}}th{{color:#9ce5fc}}th small{{color:#a8bed1;font-size:.71em;margin-top:.3em}}td{{color:#d3e4f5}}.results th{{width:29%}}code{{overflow-wrap:anywhere;color:#99bfd2}}footer{{line-height:1.9}}.wide{{margin-top:1.6em}}
@media(max-width:920px){{.grid{{grid-template-columns:1fr}}.phone{{grid-template-columns:1fr 1fr}}.hero{{gap:1rem}}}}
@media(max-width:550px){{main{{margin:1.35rem auto}}.phone{{grid-template-columns:1fr}}.results td,.results th{{display:block;width:100%;padding:.6em .15em}}.results th{{border:0}}.prices{{font-size:.89rem}}.prices td,.prices th{{padding:.7em .15em}}}}
</style></head><body><main>
<header><small>Orbital Vanguard &nbsp; / &nbsp; 6.2 &nbsp; / &nbsp; Day {scene["campaignDay"]}</small>
<h1>Wing service</h1>
<p>Phalanx has just won at Saturn. The recovery team brought back {scene["salvage"]["alloy"]} alloy and {scene["salvage"]["kits"]} hull kits. Only one craft can launch again. Who gets the first repair?</p>
<a class="action primary" href="{game}#wing-drill">Play the Saturn drill</a><a class="action" href="{game}#wing-service">Open your campaign</a></header>
<div class="grid hero">{shot("damage", "Peregrine 01 can fly with a damaged hull. Drag to inspect the impact marks.")}
<div><h2>After the battle</h2><ul>{roster}</ul>
<p>The wing drill has a separate checkpoint. Choose <b>Menu → Reset drill</b> to repeat the exercise.</p></div></div>
<section><h2>Rebuild Shrike 02</h2>
<div class="grid">{shot("blueprint", "An empty berth keeps the lost interceptor’s original design. Compare carrier and shipyard prices.")}{shot("rebuilt", "The crew has installed the original drive, autocannon and repair rig. Shrike 02 is ready to fly.")}</div>
<div class="grid wide"><div><h2>Restore all three</h2><p>The onboard crew can work away from port. A yard can work in parallel and service fighters even if the flight deck is disabled. Take a hull kit from inventory to save two alloy on a replacement.</p></div>
<table class="prices"><thead><tr><th>Work site</th><th>Materials</th><th>Time</th></tr></thead><tbody>{price("onboard", "Carrier")}{price("dock", "Shipyard")}{price("dockWithKit", "Shipyard with kit")}</tbody></table></div>
</section>
<section><h2>Continue on a phone</h2>
<div class="grid phone">{shot("phone", "Select a lost craft and compare work sites.")}{shot("mobile", "In the sync test, the phone rebuilt one craft and kept the other two as they were.")}{shot("before", "Without service, only one craft can launch in the next battle.")}{shot("after", "After restoring the wing, all three launch together.")}</div></section>
<section><h2>Back on patrol</h2><div class="grid">
{shot("earth", "At Earth, an after-action report directs you to wreck recovery and wing service.")}{shot("patrol", "At Saturn, follow the new interceptor through a flight port and back into action.")}</div>
<p>In combat, <b>2</b> launches the flagship wing and <b>K</b> opens individual flight controls. Press <b>L</b> to recall. Automatic returns start with an empty magazine or at 35% hull. The crew can patch new hits during combat. Structural damage stays with the craft.</p></section>
<section><h2>Measured results</h2>
<p>With the same orders over Saturn, the previous release made {old["ready"]} craft available for the next fight. Here, {new["ready"]} of 3 could fly before repairs. These are automated runs with disposable saves and emulated viewports.</p>
<table class="results"><tbody>{rows}</tbody></table></section>
<footer><a href="report.md">Run notes</a> · <a href="captures/page.webp">Compact controls</a> · <a href="parts.json">3D components</a> · <a href="checks.json">Checks</a><br><code>Game SHA-256 &nbsp;{checks["build"]}</code></footer>
</main></body></html>"""
(board / "review.html").write_text(html + "\n", encoding="utf-8")
print(
    f"Verified {len(parts['parts'])} parts and {len(checks['evidenceSha256'])} records."
)
