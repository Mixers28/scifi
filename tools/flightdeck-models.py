"""Check the browser's 3D exports in Blender after flightdeck-gallery.py."""

import json
import math
import os
from pathlib import Path

import bpy

plans = Path(__file__).resolve().parents[1] / "examples" / "flightdeck"
folder = Path(os.getenv("EVIDENCE", "scratch/ports/gallery")).resolve()
reports = []
for name in ("Wayfarer", "Shearwater", "Vigil"):
    plan = json.loads((plans / (name + ".ovhull")).read_text())
    grid, _, ports = plan["grid"].partition(".")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(folder / (name + ".glb")))
    root = next(o for o in bpy.context.scene.objects if o.get("vessel") == name)
    assert all(root["kit"][key] == value for key, value in plan.items())
    assert len(root.children) == len(grid) // 4 + 1 and root["pitchMeters"] == 20
    fitted = []
    triangles = 0
    for part in root.children:
        assert part.type == "EMPTY" and "cellId" in part and part.children
        if "launchPort" in part:
            port = part["launchPort"]
            direction = list(port["direction"])
            assert (
                port["inset"]
                and len(direction) == 3
                and sum(n * n for n in direction) == 1
            )
            assert port["equipment"] in ("mixed", "strike")
            fitted.append([port["equipment"], direction])
        for obj in part.children:
            assert obj.type == "MESH" and len(obj.data.polygons) and obj.active_material
            assert obj.data.color_attributes
            assert all(math.isfinite(n) for v in obj.data.vertices for n in v.co)
            triangles += len(obj.data.loop_triangles)
    assert len(fitted) == len(ports) // 2
    reports.append(
        dict(
            ship=name,
            sections=len(root.children),
            launchPorts=fitted,
            triangles=triangles,
        )
    )
    print(
        "PASS",
        name,
        len(root.children),
        "sections",
        len(fitted),
        "ports",
        triangles,
        "triangles",
        flush=True,
    )
(folder / "blender.json").write_text(
    json.dumps({"blender": bpy.app.version_string, "reports": reports}, indent=2) + "\n"
)
