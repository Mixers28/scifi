"""Check the actual downloads from wing-browser.py models in Blender."""

import hashlib
import json
import math
import os
from pathlib import Path
import bpy

folder = Path(os.getenv("EVIDENCE", "scratch/wing/flights"))
exports = json.loads((folder / "models.json").read_text())["models"]
report = {"blender": bpy.app.version_string, "airframes": []}
assert len(exports) == 3
for item, length in zip(exports, [7.2, 8.8, 12.6], strict=True):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    path = folder / (item["name"] + ".glb")
    assert hashlib.sha256(path.read_bytes()).hexdigest() == item["sha256"]
    bpy.ops.import_scene.gltf(filepath=str(path))
    scene = bpy.context.scene
    objects = list(scene.objects)
    (top,) = [o for o in objects if o.parent is None]
    assert top["kit"] == item["kit"] and top.name == item["name"]
    assert top["bow"] == "-X" and top["up"] == "+Y"
    assert math.isclose(top["lengthMeters"], length, abs_tol=1e-5)
    parts = list(top.children)
    assert len(parts) == 9 and sorted(o.name for o in parts) == sorted(item["parts"])
    assert all(o.children and o.type == "EMPTY" for o in parts)

    def xyz(v):
        return [round(c, 5) for c in v]

    pivots = {o.name: xyz(o.matrix_world.translation) for o in parts}
    assert len(set(map(tuple, pivots.values()))) == 9, pivots
    assert len([o for o in parts if o.get("slide")]) == 2
    meshes = [o for o in objects if o.type == "MESH"]
    assert all(
        m.parent in parts and m.data.color_attributes and m.active_material
        for m in meshes
    )
    materials = sorted({m.active_material.name for m in meshes})
    assert materials == ["Alloy", "Glass", "Lights"], materials
    points = [m.matrix_world @ v.co for m in meshes for v in m.data.vertices]
    assert all(math.isfinite(c) for v in points for c in v)
    dims = [round(max(v) - min(v), 5) for v in zip(*points)]
    assert abs(dims[0] - length) < 0.0001, dims
    polygons = [face for m in meshes for face in m.data.polygons]
    bad = sum(1 for f in polygons if f.normal.length < 0.99 or f.area <= 1e-12)
    assert not bad, (bad, len(polygons))
    assert all(len(face.vertices) == 3 for face in polygons)
    # Moving one hardpoint must leave every other mesh and mounting position alone.
    wing = next(o for o in parts if o.get("slide") == 1)
    before = {m.name: m.matrix_world.translation.copy() for m in meshes}
    wing.location.y += 0.6
    bpy.context.view_layer.update()
    assert all(
        ((m.matrix_world.translation - before[m.name]).length > 0.001)
        == (m.parent == wing)
        for m in meshes
    )
    report["airframes"].append(
        dict(
            name=top.name,
            kit=item["kit"],
            sha256=item["sha256"],
            size_m=dims,
            triangles=len(polygons),
            bad_faces=bad,
            meshes=len(meshes),
            materials=materials,
            pivots_m=pivots,
        )
    )
    print("PASS", top.name, dims, len(polygons), "triangles")
(folder / "blender.json").write_text(json.dumps(report, indent=2) + "\n")
