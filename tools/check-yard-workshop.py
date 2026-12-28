"""Reopen the shipyard, verify transforms, scale and motion and render the gallery."""

import bpy
import hashlib
import json
import sys
from pathlib import Path
from mathutils import Vector

root = Path(__file__).resolve().parent.parent
proof = "--proof" in sys.argv
folder = root / ("scratch/yard" if proof else "game-dev/slices/shipyard/evidence")
source = Path(bpy.data.filepath)
assert source.name == "Orbital-Vanguard-Shipyard.blend"
D, C = bpy.data, bpy.context
assert len(D.scenes) == (1 if proof else 8)
assert not any(t.use_module for t in D.texts)
images = []
for img in D.images:
    if img.source == "FILE":
        assert img.packed_file and img.size[0]
        images.append(img.name)
assert images
entries = {} if proof else {i["name"]: i for i in json.loads((folder / "blender.json").read_text())}
result = []


def geometry(scene, meshes, frame):
    scene.frame_set(frame)
    C.view_layer.update()
    graph = C.evaluated_depsgraph_get()
    graph.update()
    cam = scene.camera.evaluated_get(graph)
    transform = cam.matrix_world.inverted()
    width = cam.data.ortho_scale
    height = width * scene.render.resolution_y / scene.render.resolution_x
    edge = 0
    lo, hi = 1e6, -1e6
    for mesh in meshes:
        world = mesh.evaluated_get(graph).matrix_world
        projected = transform @ world
        for v in mesh.data.vertices:
            x, y, z = projected @ v.co
            edge = max(edge, abs(x / width), abs(y / height))
            assert -cam.data.clip_end < z < -cam.data.clip_start
            if frame in (1, 144):
                x = (world @ v.co).x
                lo, hi = min(lo, x), max(hi, x)
    margin = 0.5 - edge
    assert margin > 0.045, (scene.name, frame, margin)
    if frame in (1, 144):
        assert abs(hi - lo - scene["length_m"]) < 0.01, (scene.name, hi - lo)
    return round(margin, 4)


def render(scene, frame, name):
    scene.frame_set(frame)
    large = name.startswith("studio-asteria") and not proof
    scene.cycles.samples = 4 if proof else 20 if large else 10
    scene.render.resolution_percentage = 46 if proof else 100 if large else 55
    path = folder / (name + ".png")
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True, scene=scene.name)
    assert path.is_file()
    return path.name


for scene in sorted(D.scenes, key=lambda s: s.name):
    C.window.scene = scene
    C.view_layer.update()
    assert scene.camera.data.type == "ORTHO" and scene.frame_end == 144 and scene.render.fps == 24
    assert sum(o.type == "LIGHT" for o in scene.objects) == 3
    meshes = [o for o in scene.objects if o.type == "MESH"]
    groups = [o for o in scene.objects if o.type == "EMPTY" and o.animation_data]
    assert len(groups) == scene["animated_groups"] and len(groups) >= 8
    assert all(m.active_material for m in meshes)
    tri = sum(len(m.data.loop_triangles) for m in meshes)
    key = scene["variant"]
    if not proof:
        info = entries[key]
        assert len(meshes) == info["meshes"] and tri == info["triangles"]
    base = {o.name: Vector(o.location) for o in groups}
    margins = {}
    for f in [1, 36, 58, 108, 144]:
        margins[f] = geometry(scene, meshes, f)
        distances = [(o.location - base[o.name]).length for o in groups]
        if f in (1, 144):
            assert max(distances) < 0.0002
        else:
            assert min(distances) > 0.1, (key, f, distances)
    previews = [render(scene, 1, "studio-" + key.lower())]
    if key == "Asteria":
        previews.append(render(scene, 58, "studio-asteria-modules"))
    result.append(
        {
            "name": key,
            "scale_m": scene["length_m"],
            "meshes": len(meshes),
            "triangles": tri,
            "animated_groups": len(groups),
            "edge_clearance": margins,
            "images": previews,
        }
    )
    print("Checked", key, len(groups), "moving parts", margins, flush=True)
summary = {
    "version": bpy.app.version_string,
    "file": source.name,
    "sha256": hashlib.sha256(source.read_bytes()).hexdigest(),
    "frames": 144,
    "fps": 24,
    "packed_images": images,
    "ships": result,
}
(folder / "workshop.json").write_text(json.dumps(summary, indent=2, ensure_ascii=False) + "\n")
print("Verified", len(result), "assembly scenes", flush=True)
