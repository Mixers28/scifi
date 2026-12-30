"""Validate the exported rescue geometry and the actual arm pivots in Blender."""

import hashlib
import json
import math
import os
from pathlib import Path
import bpy

folder = Path(os.getenv("MODEL_DIR", "scratch/pilots/models"))
source = json.loads((folder / "models.json").read_text())
result = {"blender": bpy.app.version_string, "assets": []}
assert len(source["assets"]) == 3
for item in source["assets"]:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    name = item["name"]
    path = folder / (name + ".glb")
    assert hashlib.sha256(path.read_bytes()).hexdigest() == item["sha256"]
    bpy.ops.import_scene.gltf(filepath=str(path.resolve()))
    scene = bpy.context.scene
    (root,) = [o for o in scene.objects if not o.parent]
    assert root["up"] == "+Y" and root["bow"] == "-X"
    meshes = [o for o in scene.objects if o.type == "MESH"]
    assert len(meshes) == item["meshes"]
    assert all(o.data.color_attributes and o.active_material for o in meshes)
    triangles = [p for o in meshes for p in o.data.polygons]
    assert len(triangles) == item["triangles"]
    assert all(
        len(p.vertices) == 3 and p.area > 1e-12 and p.normal.length > 0.99
        for p in triangles
    )
    assert all(math.isfinite(c) for o in meshes for v in o.data.vertices for c in v.co)
    report = {"name": name, "triangles": len(triangles), "meshes": len(meshes)}
    if item["tracks"]:
        arms = [o for o in scene.objects if o.name.endswith("capture arm")]
        assert len(arms) == 2 and all(len(o.children) == 2 for o in arms)
        a, b = sorted(arms, key=lambda o: o.name)
        assert a.parent == b.parent
        scene.frame_set(0)
        start = [o.matrix_world.copy() for o in arms]
        before = (start[0].translation - start[1].translation).length
        assert abs(before - 2.51) < 1e-4
        if name == "Capture":
            kite = next(
                o
                for o in scene.objects
                if o.name.startswith("Kite") and o.type == "EMPTY"
            )
            gap = (
                kite.matrix_world.translation - a.parent.matrix_world.translation
            ).length
            assert gap > source["contact"] + 3
        scene.frame_set(4 * scene.render.fps)
        for o, prev in zip(arms, start):
            assert (o.matrix_world.translation - prev.translation).length < 1e-6
            angle = (
                prev.to_quaternion()
                .rotation_difference(o.matrix_world.to_quaternion())
                .angle
            )
            assert abs(angle - 0.299) < 1e-4, angle
        report.update(pivotSpan=round(before, 4), travelRadians=round(angle, 4))
        if name == "Capture":
            dock = (
                kite.matrix_world.translation - a.parent.matrix_world.translation
            ).length
            assert abs(dock - source["contact"]) < 1e-5
            report["coupledSpacing"] = round(dock, 5)
    result["assets"].append(report)
(folder / "validation.json").write_text(json.dumps(result, indent=2) + "\n")
print("Blender verified the Kite, Ibis and moving capture arms.", flush=True)
