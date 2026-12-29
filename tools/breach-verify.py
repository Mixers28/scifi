"""Check the release in a blank directory with no application state.

Use --kit to test the design archive before sealing a source package.
Use --offline-ci when scratch/npm-cache has the complete npm lockfile.
"""

import json
import os
import sys
import subprocess
import tempfile
import re
from pathlib import Path
from zipfile import ZipFile
from archive_tools import digest, read, root, included, names, check_links
from breach_library import release, ev, new, earlier
from browser import sync_playwright

recovery = "--recovery" in sys.argv
if recovery:
    release = "Orbital-Vanguard-Recovery"
    ev = root / "game-dev/slices/recovery/evidence"
stage = root / ("scratch/recovery" if recovery else "scratch/breach")
stage.mkdir(exist_ok=True, parents=True)
index = "Open Workshop.html"
kit = root / (release + "-Designs.zip")
project = root / (release + "-Source.zip")
out = root / (release + "-Verification.json")
ignore = {
    "GAME_DIR",
    "GAME_FILE",
    "WIDGET_DIR",
    "OUT",
    "EVIDENCE",
    "PYTHONPATH",
    "NODE_PATH",
    "YARD_WORK",
    "CAREER_DIR",
    "EXAMPLES",
}
normal = {k: v for k, v in os.environ.items() if k not in ignore}


def unpack(source, dest):
    with ZipFile(source) as z:
        assert z.testzip() is None
        files = z.namelist()
        assert len(files) == len(set(files))
        assert all(not Path(k).is_absolute() and ".." not in Path(k).parts for k in files)
        z.extractall(dest)
        print("Extracted", source.name, len(files), "files", flush=True)
    return {
        "file": source.name,
        "sha256": digest(source),
        "entries": len(files),
        "bytes": source.stat().st_size,
    }


def run(path, *cmd):
    print("Checking", " ".join(cmd[:4]), flush=True)
    proc = subprocess.run(cmd, cwd=path, capture_output=True, env=normal, text=True)
    if proc.returncode:
        print(proc.stdout[-1400:], proc.stderr[-900:], flush=True)
        proc.check_returncode()
    return proc.stdout


def blueprints(directory):
    errors = []
    with sync_playwright() as pw:
        b = pw.firefox.launch(executable_path=pw.firefox.executable_path)
        context = b.new_context(offline=True, viewport={"width": 1280, "height": 768})
        page = context.new_page()
        page.set_default_timeout(32000)
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("request", lambda r: errors.append(r.url[:123]) if r.url.startswith("http") else None)
        page.on("console", lambda m: errors.append(m.text[:140]) if m.type == "error" else None)
        page.goto((directory / "Play.html").as_uri() + "#workshop/build")
        page.wait_for_selector("#snapName")
        initial = page.evaluate("JSON.stringify(localStorage)")
        plans = sorted(directory.rglob("*.ovhull"))
        assert len(plans) == (17 if recovery else 16), plans
        saved = []
        for i, file in enumerate(plans):
            if i:
                page.reload()
                page.wait_for_selector("#snapName")
            page.locator('[data-snap="plans"]:visible').first.click()
            page.locator('input[type="file"][accept*="ovhull"]').first.set_input_files(file)
            plan = read(file)
            page.wait_for_function("n=>document.getElementById('snapName')?.value===n", arg=plan["name"])
            page.wait_for_selector("#snapDialog", state="hidden")
            assert page.is_enabled("#snapTest")
            count = int(page.inner_text("#snapCount").split("/")[0])
            assert count == len(plan["grid"].partition(".")[0]) // 4 + 1
            assert page.evaluate("JSON.stringify(localStorage)") == initial
            saved.append({"file": file.name, "parts": count})
            print("Blueprint", file.name, count, flush=True)
        assert not errors, errors
        b.close()
        return saved


def designs(folder, log):
    item = unpack(kit, folder)
    content = names(included(folder), folder)
    check_links(content, index)
    item["game"] = digest(folder / "Play.html")
    assert item["game"] == digest(root / "dist/index.html") == digest(root / (release + ".html"))
    for group, items in [("foundry", earlier), ("breach", new)]:
        for name in items:
            for ext in ["glb", "ovhull"]:
                k = f"{name}.{ext}"
                assert digest(content[k]) == digest(root / "models" / group / k)
        k = f"Orbital-Vanguard-{group.title()}.blend"
        assert digest(content[k]) == digest(root / "models" / group / k)
    for k in ["Magpie.ovhull", "Magpie.txt", "Magpie.json", "Magpie.glb", "Orbital-Vanguard-Magpie.blend"]:
        path = "examples/breach/" + k
        assert digest(content[path]) == digest(root / path)
    if "Gameplay.mp4" in content:
        assert digest(content["Gameplay.mp4"]) == read(ev / "film.json")["sha256"]
    if recovery:
        for p in included(root / "examples/recovery"):
            path = p.relative_to(root).as_posix()
            assert digest(content[path]) == digest(p)
        item["checkpoints"] = 7
        for p in included(root / "models/recovery"):
            assert digest(content["service/" + p.name]) == digest(p)
        for still in read(ev / "recovery-scene.json")["renders"]:
            assert digest(content["gallery/" + still]) == digest(ev / still)
        item["service_rig"] = digest(content["service/Orbital-Vanguard-Recovery.blend"])
    item["paths"] = True
    item["blueprints"] = blueprints(folder)
    env = {**normal, "EVIDENCE": str(log)}
    subprocess.run(
        [sys.executable, "-u", "tools/breach-library-check.py", str(folder / index)],
        check=True,
        cwd=root,
        env=env,
    )
    item["player"] = read(log / "kit-player.json")
    assert not item["player"]["errors"] and len(item["player"]["checks"]) >= 10
    return item


def source(folder):
    item = unpack(project, folder)
    record = "game-dev/slices/recovery" if recovery else "game-dev/slices/breach"
    check_links(names(included(folder), folder), record + "/review.html")
    cache = root / "scratch/npm-cache"
    extra = ["--offline", "--cache=" + str(cache)] if "--offline-ci" in sys.argv else []
    run(folder, "npm", "ci", "--no-audit", "--no-fund", *extra)
    original = {}
    for key in ["dist/index.html", "page/orbital-vanguard.html"]:
        file = folder / key
        original[key] = digest(file)
        assert original[key] == digest(root / key)
        file.rename(folder.parent / (file.name + ".before"))
    run(folder, "npm", "run", "build")
    assert all(digest(folder / k) == h for k, h in original.items())
    item["recreated"] = original
    units = run(folder, "npm", "test")
    checks = re.search(r"pass (\d+)", units)
    assert checks and int(checks.group(1)) > 0 and "fail 0" in units, units[-300:]
    item["tests"] = int(checks.group(1))
    run(folder, "npm", "run", "test:examples")
    if not recovery:
        run(folder, "node", "tools/breach-parts.js")
    else:
        for variant in ["--kinetic", "--energy"]:
            sim = json.loads(run(folder, "node", "tools/sol-tour.js", "--recovery", variant))
            assert sim["finished"]["sites"] == 21 and sim["finished"]["battles"] == 10
            assert sim == read(folder / record / "evidence" / (variant[2:] + ".json"))
        item["campaign_sims"] = 2
        rebuilt = json.loads(run(folder, "node", "tools/recovery-sweep.js"))
        assert rebuilt == read(folder / record / "evidence/sweep.json")
        item["module_losses"] = rebuilt["cuts"]
        item["equipment_trials"] = rebuilt["gear"]["total"]
    run(folder, "npm", "run", "build:library")
    item["library"] = digest(folder / "dist/library/assets/dock.js")
    assert item["library"] == digest(root / "dist/library/assets/dock.js")
    run(folder, "npm", "run", "review")
    report = read(folder / record / "checks.json")["checks"]
    assert len(report) > 0
    assert all(c["status"] == "pass" for c in report if c["id"] not in ("human", "physical"))
    item["checks"] = len(report)
    return item


def main():
    preflight = "--kit" in sys.argv
    result = {}
    if not preflight:
        manifest = read(root / (release + "-Manifest.json"))
        for f in manifest["artifacts"]:
            p = root / f["filename"]
            assert p.stat().st_size == f["bytes"] and digest(p) == f["sha256"]
        result["verified"] = [f["filename"] for f in manifest["artifacts"]]
    with tempfile.TemporaryDirectory(prefix="unpacked-", dir=stage) as tmp:
        temp = Path(tmp)
        if preflight:
            item = designs(temp / "Designs", ev)
            (ev / "kit-release.json").write_text(json.dumps(item, indent=2) + "\n")
        else:
            result["kit"] = designs(temp / "Designs", temp / "log")
            if (ev / "kit-release.json").is_file():
                assert result["kit"] == read(ev / "kit-release.json")
            result["project"] = source(temp / "Source")
            out.write_text(json.dumps(result, indent=2) + "\n")
    print("All checks passed.", flush=True)


if __name__ == "__main__":
    main()
