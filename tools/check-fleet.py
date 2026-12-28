"""Verify the binary glTF deliveries inside a factory-empty Blender process."""

import bpy, json
from pathlib import Path
from mathutils import Vector

base = Path(__file__).resolve().parent.parent / "models"
results = []
for item in json.loads((base / "fleet.json").read_text()):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    file = base / item["file"]
    status = bpy.ops.import_scene.gltf(filepath=str(file))
    assert "FINISHED" in status, status
    bpy.context.view_layer.update()
    mesh = [m for m in bpy.context.scene.objects if m.type == "MESH"]
    pts = [m.matrix_world @ Vector(v) for m in mesh for v in m.bound_box]
    length = max(p.x for p in pts) - min(p.x for p in pts)
    tris = sum(len(m.data.loop_triangles) for m in mesh)
    assert tris == item["tris"], (tris, item["tris"])
    assert abs(length - item["length"]) < 0.01, (length, item["length"])
    assert len(mesh) == item["meshes"]
    assert all(m.active_material is not None for m in mesh)
    assert all(o.name in bpy.context.scene.objects for o in mesh)
    results.append(
        dict(
            file=item["file"],
            length=length,
            materials=len(bpy.data.materials),
            meshes=len(mesh),
            triangles=tris,
            version=bpy.app.version_string,
        )
    )
print(json.dumps(results, indent=2))
(base / "import-check.json").write_text(json.dumps(results, indent=2) + "\n")
