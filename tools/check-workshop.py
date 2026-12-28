"""Reopen the packed project and check mesh counts, framing and renderability."""

import bpy
import json
import hashlib
from pathlib import Path

root = Path(__file__).resolve().parent.parent
models = root / "models"
evidence = root / "game-dev/slices/sol/evidence"
source = models / "Orbital-Vanguard.blend"
D = bpy.data
C = bpy.context
assert Path(D.filepath).resolve() == source
ships = json.loads((models / "fleet.json").read_text())
assert len(D.scenes) == 5
assert len([a for a in D.texts if a.use_module]) == 0
images = []
for im in D.images:
    if im.source != "FILE":
        continue
    print(im.name, im.filepath, im.size[0], bool(im.packed_file), flush=True)
    assert im.packed_file and im.size[0] > 0
    images.append(im.name)
assert len(images) >= 5
frames = []
for i, scene in enumerate(sorted(D.scenes, key=lambda x: x.name)):
    C.window.scene = scene
    C.view_layer.update()
    assert scene.camera and scene.camera.data.type == "ORTHO"
    objects = [o for o in scene.objects if o.type == "MESH"]
    assert sum(o.type == "LIGHT" for o in scene.objects) == 3
    expected = [ships[i - 1]] if i else ships
    assert len(objects) == sum(item["meshes"] for item in expected)
    tris = sum(len(o.data.loop_triangles) for o in objects)
    assert tris == sum(item["tris"] for item in expected)
    assert all(o.active_material is not None for o in objects)
    # Orthographic projection is affine, so this is also a full vertex check.
    # The saved matrix of a camera in an inactive scene can be stale.
    # Measure the transforms that the dependency graph sends to the renderer.
    graph = C.evaluated_depsgraph_get()
    graph.update()
    cam = scene.camera.evaluated_get(graph)
    matrix = cam.matrix_world.inverted()
    w = cam.data.ortho_scale
    h = w * scene.render.resolution_y / scene.render.resolution_x
    xlo = 1
    ylo = 1
    xhi = 0
    yhi = 0
    lengthlo = 1e5
    lengthhi = -1e5
    for o in objects:
        local = o.evaluated_get(graph).matrix_world
        model = matrix @ local
        for v in o.data.vertices:
            p = model @ v.co
            x = 0.5 + p.x / w
            y = 0.5 + p.y / h
            assert -cam.data.clip_end < p.z < -cam.data.clip_start
            xlo = min(xlo, x)
            ylo = min(ylo, y)
            xhi = max(xhi, x)
            yhi = max(yhi, y)
            if i:
                u = (local @ v.co).x
                lengthlo = min(u, lengthlo)
                lengthhi = max(u, lengthhi)
    margin = min(xlo, 1 - xhi, ylo, 1 - yhi)
    assert margin > 0.035, (scene.name, margin)
    if i:
        assert abs(lengthhi - lengthlo - expected[0]["length"]) < 0.01
    print(scene.name, tris, "triangles, frame margin", margin, flush=True)
    scene.cycles.samples = 6 if i else 24
    scene.render.resolution_percentage = 33 if i else 84
    scene.render.filepath = str(evidence / ("workshop-" + str(i) + ".png"))
    bpy.ops.render.render(write_still=True, scene=scene.name)
    frames.append(
        dict(
            scene=scene.name,
            meshes=len(objects),
            triangles=tris,
            edge_clearance=round(margin, 5),
            preview=Path(scene.render.filepath).name,
        )
    )
record = dict(
    version=bpy.app.version_string,
    sha256=hashlib.sha256(source.read_bytes()).hexdigest(),
    images=images,
    scenes=frames,
)
(evidence / "workshop.json").write_text(json.dumps(record, indent=2, ensure_ascii=False) + "\n")
print("All five cameras checked", flush=True)
