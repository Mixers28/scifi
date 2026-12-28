"""Render the evidence of this slice as a self-contained local review page."""

from html import escape
import re

from archive_tools import read, digest, root

slice_dir = root / "game-dev/slices/freeform"
ev = slice_dir / "evidence"
brief = read(slice_dir / "brief.json")
checks = read(slice_dir / "checks.json")["checks"]
records = read(slice_dir / "parts.json")["parts"]
trials = read(ev / "trials.json")
observed = read(ev / "pioneer/browser.json")
meshes = {p["name"]: p for p in read(ev / "foundry-blender.json")}
hash_id = digest(root / "dist/index.html")
assert trials["source"]["sha256"] == observed["build"] == hash_id
assert len(records) == len({item["id"] for item in records})
assert all(not item["parent"] or any(p["id"] == item["parent"] for p in records) for item in records)
assert sum(p["status"] == "pending" for p in checks) == 1
assert checks[-1]["id"] == "human" and checks[-1]["status"] == "pending"
assert len(observed["hull_changes"]) == 4
assert (slice_dir / "report.md").is_file()
unit = (ev / "unit.txt").read_text()
count = int(re.search(r"pass +(\d+)", unit).group(1))
assert count > 0 and re.search(r"fail +0\b", unit)
assert re.search(r"skipped +0\b", unit)
assert all(check["type"] and check["outcome"] for check in checks)
for item in records:
    for source in [
        item["source"],
        item.get("blueprint"),
        *item.get("dependencies", []),
        *item["references"],
    ]:
        if isinstance(source, dict):
            assert source["sha256"] == digest(root / source["path"]), source


def img(name, caption, description, eager=False):
    key = "evidence/" + name + ".png"
    assert (slice_dir / key).stat().st_size > 1000, key
    loading = "eager" if eager else "lazy"
    return f"""<figure><a href="{key}"><img loading="{loading}" src="{key}" alt="{escape(description)}"></a>
    <figcaption>{caption}</figcaption></figure>"""


def measurements():
    old = read(ev / "initial-metrics.json")
    gl = read(ev / "foundry-metrics.json")
    canvas = read(ev / "foundry-software.json")
    assert gl["sha256"] == canvas["sha256"] == hash_id
    assert all(q["viewport"] == [1280, 720] for q in (old, gl, canvas))
    labels = ["Command core", "Harrier · 15 parts", "Longbow · 48 parts", "Longbow in flight"]
    rows = ""
    for i, key in enumerate(["core", "orbit-15", "orbit-48", "48-trial"]):
        cells = [q["timing"][key] for q in [old, gl, canvas]]
        assert all(c["frame_total"] == 72 for c in cells)
        values = "".join(f"<td>{item['mean_fps']:.1f}</td>" for item in cells)
        rows += f"<tr><th scope='row'>{labels[i]}</th>{values}</tr>"
    return rows


def loadouts():
    offers = sorted(trials["ships"], key=lambda kit: kit["count"])
    out = ""
    for item in offers:
        name = item["name"]
        price = item["price"]
        power = str(item["draw"]) + " / " + str(item["supply"])
        model = meshes[name]
        assert model["parts"] == item["count"] and model["other_groups_stationary"]
        slug = name.lower()
        img_id = f"evidence/assembly-{slug}-001.png"
        assert (slice_dir / img_id).is_file()
        note = (
            " + " + str(price["cores"]) + (" core" if price["cores"] == 1 else " cores")
            if price["cores"]
            else ""
        )
        fields = [
            ("Modules", item["count"]),
            ("Span", f"{item['length']} m"),
            ("Power", power),
            ("Fighters", item["fighters"]),
            ("Triangles", f"{model['triangles']:,}"),
            ("Test flight", f"{item['seconds']:.1f} s"),
        ]
        values = "".join(f"<div><dt>{l}</dt><dd>{v}</dd></div>" for l, v in fields)
        out += f"""
<article class="ship">
    <a href="{img_id}"><img src="{img_id}" alt="{name} as imported in Blender" loading="lazy"></a>
    <div class="pad"><h3>{name}</h3><p>{price["alloy"]} alloy{note} · {item["outcome"]}</p>
    <dl>{values}</dl>
    <nav><a href="../../../models/foundry/{name}.ovhull" download>Plan ↓</a>
    <a href="../../../models/foundry/{name}.glb" download>Model ↓</a>
    <a href="evidence/assembly-{slug}-060.png">Separate ↗</a></nav></div>
</article>"""
    return out


def ledger():
    links = []
    for i, item in enumerate(checks, 1):
        pending = item["status"] == "pending"
        assert pending or item["evidence"]
        class_name = "pending" if pending else "pass"
        refs = []
        for path in item["evidence"]:
            assert (slice_dir / path).is_file()
            refs.append(f'<a href="{path}">{escape(path[9:])}</a>')
        links.append(f"""<article class="test">
        <div class="line"><span class="tag">{i:02d} &nbsp; {escape(item["type"])}</span>
        <span class="{class_name}">{item["status"]}</span></div>
        <h3>{escape(item["criterion"])}</h3>
        <p>{escape(item["outcome"])}</p><nav>{"".join(refs)}</nav>
        </article>""")
    return "".join(links)


def career():
    captions = [
        "Install the recovered Vector drive and earn extra alloy with the Prospector bay.",
        "Add the Swarm forge, flak, a cooler and a second bay.",
        "Mount a recovered Mass driver, reinforce the hull and expand the solar array.",
        "Fit the Flux reactor, three engines and a habitat ring for repairs.",
    ]
    panels = ""
    for i, change in enumerate(observed["hull_changes"]):
        name = change["kit"]["name"]
        place = change["site"]
        cost = change["quote"].replace(" · 0 cores", "")
        panels += f"""<article class="stage">
        {
            img(
                "pioneer/kit-" + place,
                f"<b>{name} · {place.title()} · {change['parts']} parts</b><br>{captions[i]}",
                f"{name} in orbit over {place.title()}",
            )
        }
        <nav><a download href="../../../examples/pioneer/{name.replace(" ", "-")}.ovhull">Save design ↓</a>
        <span>{cost}</span></nav></article>"""
    return panels


def compare():
    ref, variant = trials["comparison"]
    assert ref["alloy"] == variant["alloy"] and ref["mass"] == variant["mass"]
    rate = 100 * (1 - variant["ahead"]["vx"] / ref["ahead"]["vx"])
    rows = ""
    for c in [ref, variant]:
        name = "Centered" if c == ref else "20 m to port"
        rows += f"""<tr><th scope="row">{name}</th><td>{c["trim_pct"]:.2f}%</td>
        <td>{c["ahead"]["vx"]:.3f}</td><td>{c["turn"]["angleDegrees"]:.2f}°</td></tr>"""
    return f"""<div class="two compare"><div><div class="tag">Controlled trial &nbsp; / &nbsp; 18 simulation steps</div>
    <h2>One change to the thrust line</h2>
    <p>Moving the main engine out by one grid cell cut forward speed by {rate:.1f}% after the same burn. The pilot used the same {ref["mass"]} units of mass and {ref["alloy"]} alloy in both tests.</p>
    <p>Each measurement started from rest. One run measured the velocity along the bow after 0.30 seconds of forward thrust. Another measured the turn after an equal sideways burn.</p></div>
    <div><table><caption>Response to an identical input</caption>
    <thead><tr><th>Engine</th><th>Trim loss</th><th>Speed</th><th>Turn</th></tr></thead>
    <tbody>{rows}</tbody></table><p>Speed is in simulation units per second. Attitude jets spend thrust to keep the ship on course. Hulls share a single damage pool and a collision radius.</p>
    <a href="evidence/trials.json">Read the measurements ↗</a></div></div>"""


css = """
:root { color-scheme:dark; --a:#ff9953; --b:#80e8ed; --muted:#a5b6c5; --line:#273847; --panel:#0e1a27 }
* { box-sizing:border-box; min-width:0 }
body { margin:0 auto; width:min(100% - 8vw,1420px); background:#060d16; color:#edf7ff; font:16px/1.56 system-ui,sans-serif; padding:0 0 64px }
img { display:block; width:100%; height:auto; border-radius:2px }
a { color:var(--b); text-underline-offset:4px; text-decoration-thickness:1px; overflow-wrap:anywhere }
a:hover { color:#fff }
a:focus-visible { outline:2px solid var(--a); outline-offset:4px }
nav,header,.line,.links { display:flex; align-items:center; gap:10px 24px; flex-wrap:wrap }
nav { font-size:.88rem }
header,.line,.stage nav { justify-content:space-between }
header { padding:20px 0; letter-spacing:.015em }
header strong { text-transform:uppercase; letter-spacing:.075em; font-size:.93rem }
header b { color:var(--a); font-size:1.2em }
section { border-top:1px solid var(--line); padding:clamp(38px,4vw,76px) 0 }
.intro,.two,.three,.pair,.steps { display:grid; gap:clamp(16px,1.9vw,28px) }
.intro { grid-template-columns: .8fr 1.45fr; align-items:center; gap:4vw }
.two,.steps { grid-template-columns:repeat(2,1fr) }
.three { grid-template-columns:repeat(3,1fr) }
.pair {grid-template-columns:1.45fr .55fr; align-items:start}
figure { margin:0 }
figure img {border:1px solid var(--line)}
figure a {display:block}
figcaption, .sub {font-size:.9rem; padding:10px 0 0; color:var(--muted)}
figcaption b {color:#e7f3fc}
figure a:hover img { border-color:var(--b) }
h1,h2,h3 { font-weight:640; margin:10px 0 16px; letter-spacing:-.045em; line-height:1.09; text-wrap:balance }
h1 {font-size:clamp(2.7rem,4.7vw,4.9rem)}
h2 {font-size:clamp(1.75rem,3.1vw,2.85rem)}
h3 {font-size:1.4rem; margin-top:0}
p {max-width:74ch; color:var(--muted); margin:0 0 1.3rem}
strong, b {color:#f4faff}
.tag,.pass,.pending { font:600 .78rem/1.6 ui-monospace,monospace; letter-spacing:.09em; text-transform:uppercase; color:var(--a) }
.pass {color:#80e0b2}
.pending {color:#ffce86}
.start {display:inline-block; padding:13px 18px; background:var(--a); color:#151413; font-weight:690; border-radius:3px; text-decoration:none}
.start:hover {background:#ffc498; color:#151413}
.ship,.test {background:var(--panel);border:1px solid var(--line)}
.pad,.test {padding:clamp(17px,2vw,26px)}
.stage nav {padding-top:.7rem;color:var(--muted)}
.ship nav,.test nav {gap:8px 18px;font-size:.86rem}
.ship h3 {margin-bottom:6px}
.ship p {font-size:.9rem; margin-bottom:0}
dl {display:grid; grid-template-columns:repeat(3,1fr); gap:18px 10px; margin:18px 0; padding:18px 0;border-block:1px solid var(--line)}
dt {font-size:.75rem; color:var(--muted)}
dd {font-weight:640; margin:0}
.test h3 {margin:14px 0; font-size:1.18rem; line-height:1.28; letter-spacing:-.017em}
.test p {font-size:.93rem}
.test nav {font-family:ui-monospace,monospace; font-size:.8rem}
.compare {margin-top:48px; gap:4vw}
table {width:100%; border-collapse:collapse;font-variant-numeric:tabular-nums;font-size:.91rem;margin-bottom:20px}
caption {font-weight:670; text-align:left; padding-bottom:10px}
th,td {border-bottom:1px solid var(--line); text-align:right; padding:11px 6px}
th {font-weight:540}
thead th {font-size:.86rem; color:var(--muted);background:var(--panel)}
tr th:first-of-type {text-align:left}
td:last-child {color:var(--b)}
.mobile {display:flex; gap:12px; align-items:start; justify-content:space-between}
.mobile figure:nth-child(1) {width:56%}
.mobile figure:nth-child(2) {width:42%}
.foot {padding-top:24px; border-top:1px solid var(--line); font-size:.9rem}
@media (max-width:1040px) {
.three {grid-template-columns:repeat(2,1fr)}
.intro {grid-template-columns:1fr 1.15fr; gap:2.6vw}
h1 {font-size:clamp(2.25rem,4.7vw,3.7rem)}
}
@media (max-width:820px){
.intro, .two,.pair {grid-template-columns:1fr}
.intro figure {grid-row:1}
.intro,.two,.compare {gap:26px}
.mobile {max-width:440px;gap:8px}
.steps {grid-template-columns:1fr}
}
@media (max-width:630px) {
.three {grid-template-columns:1fr}
header {padding:17px 0}
.links,header nav {gap:12px 15px}
header nav {font-size:.84rem}
dl {font-size:.95rem}
.intro {padding-top:26px}
th,td {padding:10px 3px}
table,thead th {font-size:clamp(12px,3.5vw,15px)}
.tag {letter-spacing:.057em}
}
"""

build = read(root / "package.json")["version"]
html = f"""<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Foundry · Orbital Vanguard flight tests</title>
<style>{css}</style></head>
<body><header><strong><b>⬡</b> &nbsp; Orbital Vanguard &nbsp; / &nbsp; {build}</strong>
<nav><a href="#ship">Assembly</a><a href="#campaign">Campaign</a><a href="#fleet">Models</a><a href="#results">Checks</a></nav></header>
<main>
<section class="intro">
<div>
<div class="tag">Foundry &nbsp; / &nbsp; Flight tests</div>
<h1>{escape(brief["name"])}</h1>
<p>Build a carrier around one command core. Choose where the engines push, where the guns fire and where the fighters launch. Test the design over Neptune.</p>
<div class="links"><a class="start" href="../../../dist/index.html#workshop/build">Build a ship &nbsp; →</a><a href="report.md">Read the report</a></div>
</div>
{img("orbit-action", "<b>Pathfinder in flight</b> · Nine modules in a workshop trial at Neptune.", "A carrier fires on an interceptor in an asteroid field above Neptune.", True)}
</section>
<section id="ship"><div class="tag">01 &nbsp; / &nbsp; Assembly</div>
<h2>From a truss to a carrier</h2>
<p>Pick a piece and choose a vacant face, or drag the piece to a socket. Each step adds 20 metres along a local axis. All parts must connect back to the command core.</p>
<div class="two">
{img("orbit-core", "<b>01 &nbsp; Extend.</b> Choose Truss and tap + Bow. The new truss becomes the active section.", "The command core with six labeled connection points.")}
{img("orbit-ghost", "<b>02 &nbsp; Aim.</b> The highlighted socket previews where the selected part will land.", "The selected mass driver over a free port at the bow.")}
{img("orbit-mirror", "<b>03 &nbsp; Mirror.</b> Add two bays in one move. Attach engines behind the bays.", "Cyan previews on either side of the core.")}
{img("orbit-trim", "<b>04 &nbsp; Balance.</b> Inspect the mass center and the colored flight paths. Check the nozzles, guns and hangar openings.", "Completed Pathfinder with the mass and direction overlay.")}
</div>
{compare()}
</section>
<section id="campaign"><div class="tag">02 &nbsp; / &nbsp; Campaign</div>
<h2>One flagship across the Solar System</h2>
<p>After defending Earth with a standard drone carrier, the test pilot recovered a Vector drive and built Pioneer. Three refits carried the same hull to Pluto. The original carrier flew as escort.</p>
<div class="two">{career()}</div>
<p class="sub">To build from one of these layouts, choose <b>Plans → Open file</b> in the full hull builder. The layout leaves your current resources and research intact. See the <a href="evidence/pioneer/browser.json">{len(observed["actions"])} campaign actions</a>.</p>
</section>
<section><div class="two">
{img("tandem-orbit", "<b>Guard.</b> Harrier escorts Auriga in the opening salvo above Neptune.", "Two player-built hulls enter combat with six hostile ships.")}
{img("tandem-tactical", "<b>Screen.</b> The escort advances as the flagship fights at range.", "A tactical overhead view showing the escort switching formation.")}
</div>
<p class="sub">Try <a href="../../../examples/09-Formation.json" download>the pre-battle checkpoint</a> from <b>Menu → Import save</b> in the practice workshop. Confirming the import replaces the active workshop save. Press G to change formation in flight.</p>
</section>
<section id="fleet"><div class="tag">03 &nbsp; / &nbsp; Models</div>
<h2>Six ships at the same proving ground</h2>
<p>An automated pilot flew each layout from the same fresh workshop with all nine technologies. Prices include the first recovered copies. Trial lengths measure simulated time against the same grade 3 attackers. Blender counted the triangles after import.</p>
<div class="three">{loadouts()}</div>
<p class="sub"><a href="../../../models/foundry/Orbital-Vanguard-Foundry.blend" download>Download the animated Blender scenes</a> · Press Space to separate the modules and bring them back together. Use the Scene menu to change ships.</p>
</section>
<section><div class="tag">04 &nbsp; / &nbsp; Display</div>
<h2>One layout across two editions</h2>
<div class="pair">
<div>
{img("page-to-webgl", "<b>Ardent in the full game.</b> A save code from the compact edition restored the seven-part refit of the original eight-part ship.", "Green Ardent imported from a Page test save.")}
<p class="sub">The Page build uses simpler models and a tap-to-place interface. The local sandbox ran with isolated test data. Save code exchange is manual.</p>
</div>
<div class="mobile">
{img("phone-touch3d-draft", "Full game · Touch", "The full touch editor with a six-piece hull and an open power palette.")}
{img("page-foundry-phone-dark", "Page · Before refit", "Ardent on a phone-sized Page with a drop-down equipment selector.")}
</div></div>
<div class="two compare">
<div><div class="tag">1280 × 720 &nbsp; / &nbsp; Headless Chromium</div>
<h2>What the camera can keep up with</h2>
<p>The editor simplifies lighting while the ship is moving. Full shading returns when the view settles. The largest 3D battle still runs slowly with CPU rendering. Press <b>V</b> to cycle to tactical view.</p>
<p>Each row uses 72 browser animation intervals after warm-up. Both WebGL columns used SwiftShader. The final column uses the Canvas fallback. Hardware graphics and real phone performance remain unmeasured.</p></div>
<div>
<table><caption>Average frames per second</caption>
<thead><tr><th>Scene</th><th>Initial 3D</th><th>Final 3D</th><th>Canvas</th></tr></thead>
<tbody>{measurements()}</tbody></table>
<nav><a href="evidence/initial-metrics.json">Initial 3D</a><a href="evidence/foundry-metrics.json">Final 3D</a><a href="evidence/foundry-software.json">Canvas</a></nav>
</div></div>
</section>
<section id="results"><div class="tag">05 &nbsp; / &nbsp; Evidence</div>
<h2>{count} automated tests and a first flight to observe</h2>
<p>The technical checks cover the editor, flight engine, models and delivery. We still need a first-time player to try the empty workshop. <b>What do they try to drag first?</b></p>
<div class="steps">{ledger()}</div>
</section>
</main>
<footer class="foot"><p><b>Orbital Vanguard · Foundry {build}</b> &nbsp; / &nbsp; Game {hash_id[:12]}</p>
<nav><a href="brief.json">Design brief</a><a href="parts.json">Parts and pivots</a><a href="checks.json">Checks</a><a href="../../../assets/NOTICE.txt">Credits</a><a href="../../../README.md">Project guide</a></nav></footer>
</body></html>"""
(slice_dir / "review.html").write_text(html + "\n", encoding="utf-8")
print("Rendered", len(records), "records,", len(checks), "checks,", html.count("<img "), "images")
