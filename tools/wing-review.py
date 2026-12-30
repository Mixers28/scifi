"""Rebuild the offline review board from checked-in Air Wing evidence."""

import hashlib
import json
from html import escape
from pathlib import Path
from urllib.parse import quote

root = Path(__file__).resolve().parents[1]
folder = root / "game-dev/slices/wing"
records = folder / "captures"


def read(path):
    return json.loads(path.read_text())


checks = read(folder / "checks.json")
brief = read(folder / "brief.json")
parts = read(folder / "parts.json")
models = read(records / "models.json")["airframes"]
trace = read(records / "traces.json")["desktop"]
sweep = read(records / "sweep.json")
for part in parts["parts"]:
    assert (
        hashlib.sha256((root / part["source"]).read_bytes()).hexdigest()
        == part["sha256"]
    )
assert all(
    (folder / item).is_file() for c in checks["checks"] for item in c["evidence"]
)
assert sweep["count"] == sweep["relaunch"] == 1458 and not sweep["failed"]


def shot(key, label):
    src = "captures/" + key + ".webp"
    assert (folder / src).is_file()
    return f'<figure><a href="{src}"><img src="{src}" alt="{escape(label)}" loading="lazy"></a><figcaption>{escape(label)}</figcaption></figure>'


def sample(name):
    plan = read(root / "examples/wing" / (name + ".ovhull"))
    route = "https://mixers28.github.io/scifi/#workshop/plan/" + quote(
        json.dumps(plan, separators=(",", ":")), safe=""
    )
    assert len(route) < 4096
    n = sum(row["n"] for row in plan["wing"])
    return f'<a class="action" href="{route}">{escape(plan["name"])} · {n} craft ↗</a>'


cards = "".join(
    shot(key, f"{o['name']} · {o['size_m'][0]} m · {o['triangles']:,} triangles")
    for key, o in zip(["interceptor", "fighter", "gunship"], models, strict=True)
)
steps = "".join(
    shot(k, t)
    for k, t in [
        (
            "launch",
            "01   Launch from a hull port. The fighters inherit carrier motion.",
        ),
        ("attack", "02   Follow a railgun fighter on its attack run."),
        ("docking", "03   Line up on a live port as the carrier moves."),
        ("service", "04   Watch repairs and rearming progress side by side."),
    ]
)
rows = "".join(
    f"<tr><th>{escape(c['criterion'])}</th><td>{escape(c['result'])}</td></tr>"
    for c in checks["checks"]
)
states = []
previous = None
for time, craft in trace:
    state, label = craft[0]
    if state == previous:
        continue
    previous = state
    states.append(f"<li><time>{escape(time)}</time>{escape(label)}</li>")
    if state == "launch" and len(states) > 5:
        break
actions = "".join(map(sample, ["Wayfarer-Pair", "Shearwater-Lance", "Vigil-Wing"]))
page = f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Air Wing · Orbital Vanguard</title>
<style>
*{{box-sizing:border-box}}body{{margin:0;background:#060e18;color:#e9f5ff;font:16px/1.55 system-ui,sans-serif}}
main{{width:min(1180px,92vw);margin:0 auto;padding:6vh 0 8vh}}header{{padding:22px 0 30px;border-top:2px solid #4fe4ff}}
h1,h2{{line-height:1.06;margin:.25em 0 .52em;letter-spacing:-.035em}}h1{{font-size:clamp(52px,7vw,98px)}}h2{{font-size:clamp(24px,3.6vw,39px);margin-top:1.4em}}
p{{max-width:77ch;margin:0 0 1em;color:#bbd1e5}}small,time{{font:600 14px/1.5 ui-monospace,monospace;color:#61e3f9;letter-spacing:.07em}}
strong{{color:#fff}}a{{color:#6de4fb;text-underline-offset:4px}}a:hover{{color:white}}a:focus-visible{{outline:2px solid #ff9a54}}
.action{{display:inline-block;color:#ffe1c0;background:#281e1a;padding:12px 16px;border:1px solid #805031;margin:3px 10px 5px 0;font-weight:650;text-decoration:none}}
.primary{{background:#fe904d;color:#0f131a;border:0}}.primary:hover{{background:#ffa76b;color:#141517}}
.grid{{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:18px}}.pair{{grid-template-columns:repeat(2,minmax(0,1fr))}}
figure{{margin:0;min-width:0;background:#101c2b}}figure a{{display:block}}img{{width:100%;display:block}}figcaption{{font-size:.92rem;color:#d5ecfa;padding:13px 16px}}.phone img{{max-height:540px;object-fit:contain;background:#020711}}
ol{{padding:0;list-style:none;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:2px}}li{{padding:10px;background:#102236;font-variant-numeric:tabular-nums}}time{{margin-right:1.4em}}
table{{width:100%;border-collapse:collapse}}th,td{{padding:16px 6px;border-top:1px solid #273b53;text-align:left;vertical-align:top}}th{{width:31%;color:#70def4}}td{{color:#bfd5e7}}
footer{{margin:30px 0;overflow-wrap:anywhere}}code{{color:#bad6eb}}@media(max-width:760px){{.grid,ol{{grid-template-columns:1fr}}.action{{font-size:.9em}}.phone img{{max-height:470px}}td,th{{display:block;width:auto;padding:10px 1px}}td{{border:0;padding-top:0}}}}
</style></head><body><main>
<header><small>ORBITAL VANGUARD &nbsp; / &nbsp; 6.1</small><h1>Air Wing</h1>
<p>Build an interceptor, fighter or gunship. Give it a carrier and fly a trial over Earth. A spent magazine or low hull brings the craft back through a working port. It can fly again when both bars fill.</p>
<a class="action primary" href="https://mixers28.github.io/scifi/#wing">Design a craft ↗</a>
<a class="action" href="https://mixers28.github.io/scifi/#workshop/wing">Open the workshop ↗</a></header>
<div class="grid">{cards}</div>
<h2>From the flight deck</h2>
<p>Use <strong>2</strong> to launch the flagship wing. Tap a row, then <strong>Follow</strong> to see a specific ship. <strong>L</strong> recalls the selection. <strong>Auto</strong> repeats the cycle.</p>
<div class="grid pair">{steps}</div>
<h2>One fighter, two launches</h2>
<p>Observed in the desktop trial. The clock is the simulation timer, rounded to seconds. Each line shows the phase, remaining hull and rounds.</p><ol>{"".join(states)}</ol>
<h2>Try a carrier</h2>
<p>Open any of these fleet plans in the workshop. Choose <strong>Air wing</strong> and then <strong>Test wing</strong>. The campaign stays separate.</p>{actions}
<h2>On a phone</h2>
<div class="grid phone">{shot("assignment", "Change an assigned wing after syncing a PC save.")}{shot("mobile", "Watch the flight while the orders stay within reach.")}{shot("recall", "Recall one damaged craft in the Earth campaign.")}</div>
<h2>Design changes</h2>
<div class="grid pair">{shot("prototype", "Early fit check with the first orbit camera.")}{shot("fighter", "Final workbench with a clearer horizon and independent flight controls.")}</div>
<p>The early carrier study guided the proportions. Swept wings, separate drives and a glazed cabin keep the small craft distinct from the carrier. Wings retract for the last part of the approach.</p>
<h2>Verification</h2><table><tbody>{rows}</tbody></table>
<footer><p><a href="captures/sweep.json">Simulation sweep</a> · <a href="captures/models.json">Blender imports</a> · <a href="captures/traces.json">Flight traces</a> · <a href="report.md">Run notes</a></p>
<small>BUILD SHA-256</small><br><code>{checks["build"]}</code></footer>
</main></body></html>"""
(folder / "review.html").write_text(page + "\n")
print(
    "Air Wing board verified",
    len(parts["parts"]),
    "sources and",
    len(checks["checks"]),
    "checks",
)
