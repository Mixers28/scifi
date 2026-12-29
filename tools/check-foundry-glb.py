"""Round-trip the WebGL hull exports in Blender, then make an editable assembly study.
Run after the foundry browser models and journey tests. No external add-ons required.
"""

import bpy
import sys
import json
import hashlib
import math
import os
from pathlib import Path
from mathutils import Vector

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root / "tools"))
from orbital_studio import studio, setup, camera, extents, viewport, pack

series = os.getenv("ASSEMBLY", "foundry")
assert series in {"foundry", "breach", "magpie"}
breach = series in {"breach", "magpie"}
folder_name = "breach" if breach else "freeform"

src = Path(os.getenv("YARD_WORK", root / f"scratch/{folder_name}/exported"))
destination = root / "examples/breach" if series == "magpie" else root / f"models/{series}"
out = Path(os.getenv("FOUNDRY_MODELS", destination))
ev = Path(os.getenv("EVIDENCE", root / f"game-dev/slices/{folder_name}/evidence"))
for folder in (out, ev):
    folder.mkdir(parents=True, exist_ok=True)
vessels = (
    ["Calypso", "Breakwater", "Javelin", "Orrery"]
    if breach
    else ["Harrier", "Kite", "Pathfinder", "Prospect", "Auriga", "Longbow"]
)
if series == "magpie":
    vessels = ["Magpie"]
bpy.ops.wm.read_factory_settings(use_empty=True)
C, D = bpy.context, bpy.data
primary = C.scene
world, lights = studio(primary)
checks = []


def xyz(points):
    return [[round(fn(v[i] for v in points), 5) for fn in (min, max)] for i in range(3)]


def snap(p):
    return [round(x, 5) for x in p]


def key(obj, attribute, base, spread):
    for frame, val in ((1, base), (16, base), (60, spread), (86, spread), (130, base), (144, base)):
        setattr(obj, attribute, val)
        obj.keyframe_insert(data_path=attribute, frame=frame, group="Free hull assembly")
    for curve in obj.animation_data.action.fcurves:
        for point in curve.keyframe_points:
            point.interpolation = "BEZIER"
            point.handle_left_type = "AUTO_CLAMPED"
            point.handle_right_type = "AUTO_CLAMPED"


def verify(file, objects):
    plan = json.loads(file.with_suffix(".ovhull").read_text())
    v = next(m for m in objects if m.get("vessel"))
    assert not v.parent and v["vessel"] == plan["name"]
    assert v["origin"] == "Command core" and v["pitchMeters"] == 20
    assert all(v["kit"][k] == value for k, value in plan.items())
    groups = list(v.children)
    assert len(groups) == 1 + len(plan["grid"].partition(".")[0]) // 4
    assert all(m.type == "EMPTY" and "cellId" in m and m.children for m in groups)
    meshes = [o for o in objects if o.type == "MESH"]
    assert all(m.parent in groups for m in meshes)
    assert all(m.active_material and m.data.color_attributes for m in meshes)
    assert all(
        m.data.polygons and all(math.isfinite(x) for x in vtx.co) for m in meshes for vtx in m.data.vertices
    )
    positions = {n.name: n.matrix_world.copy() for n in objects}
    points = [m.matrix_world @ vert.co for m in meshes for vert in m.data.vertices]
    dims = xyz(points)
    pivots = []
    coordinates = set()
    for g in groups:
        x, y, z = g["cell"]
        assert (x, y, z) not in coordinates
        coordinates.add((x, y, z))
        pivot = g.matrix_world.translation.copy()
        target = Vector((x * 20, -z * 20, y * 20))
        assert (pivot - target).length < 0.0001, (g.name, pivot, target)
        assert g.get("item") == "bridge" if not (x or y or z) else g.get("item") != "bridge"
        pivots.append(dict(name=g.name, item=g["item"], cell=[x, y, z], center=snap(pivot), facing=g["d"]))
    assert (0, 0, 0) in coordinates
    size = [max(t[i] for t in coordinates) - min(t[i] for t in coordinates) + 1 for i in range(3)]
    assert v["lengthMeters"] == 20 * max(size)
    gun = next(g for g in groups if g.get("socket") == "gun")
    old = gun.matrix_world.copy()
    corner = next(iter(gun.children))

    def vertices():
        return [corner.matrix_world @ Vector(p) for p in corner.bound_box]

    before = vertices()
    gun.rotation_mode = "XYZ"
    gun.rotation_euler.z += math.pi / 4
    C.view_layer.update()
    displacement = max((a - b).length for a, b in zip(before, vertices()))
    assert displacement > 1 and (gun.matrix_world.translation - old.translation).length < 1e-4
    for obj in objects:
        if obj is gun or obj.parent == gun:
            continue
        assert obj.matrix_world == positions[obj.name], obj.name
    gun.matrix_world = old
    C.view_layer.update()
    assert max((a - b).length for a, b in zip(before, vertices())) < 0.0001
    report = dict(
        name=v["vessel"],
        file=file.name,
        sha256=hashlib.sha256(file.read_bytes()).hexdigest(),
        version=bpy.app.version_string,
        grid=size,
        nominal_m=v["lengthMeters"],
        bounds_m=dims,
        dimensions_m=[round(b - a, 5) for a, b in dims],
        parts=len(groups),
        materials=len(set(m.active_material for m in meshes)),
        triangles=sum(len(m.data.loop_triangles) for m in meshes),
        meshes=len(meshes),
        weapon_sweep_m=round(displacement, 3),
        other_groups_stationary=True,
        pivots=pivots,
    )
    checks.append(report)
    print(
        "Verified",
        file.name,
        len(groups),
        "modules",
        report["triangles"],
        "triangles",
        report["dimensions_m"],
        flush=True,
    )
    return v, groups


for i, name in enumerate(vessels):
    file = src / (name + ".glb")
    scene = primary if i == 0 else D.scenes.new(name)
    if scene != primary:
        scene.collection.children.link(lights)
    C.window.scene = scene
    scene.name = f"{i + 1:02d} · {name}"
    setup(scene, world)
    scene.frame_end = 144
    scene.render.fps = 24
    scene.frame_set(1)
    for title, frame in (
        ("Assembled", 1),
        ("Separate modules", 16),
        ("Exploded layout", 60),
        ("Snap together", 86),
        ("Ready to launch", 130),
    ):
        scene.timeline_markers.new(title, frame=frame)
    old = set(D.objects)
    assert bpy.ops.import_scene.gltf(filepath=str(file.resolve())) == {"FINISHED"}
    C.view_layer.update()
    batch = [obj for obj in D.objects if obj not in old]
    vessel, parts = verify(file, batch)
    collection = D.collections.new(name + " · Hull groups")
    scene.collection.children.link(collection)
    for obj in batch:
        for previous in list(obj.users_collection):
            previous.objects.unlink(obj)
        collection.objects.link(obj)
        obj.select_set(False)
        if obj.type == "EMPTY":
            obj.empty_display_type = "PLAIN_AXES"
            obj.empty_display_size = 2 if obj == vessel else 0.98
    C.view_layer.update()
    view = Vector((-0.63, -1, 0.63 if name not in ("Prospect", "Orrery", "Javelin") else 0.82)).normalized()
    focal, width, _ = extents(batch, view)
    cam = camera(scene, focal, view, width * 1.15)
    if series == "magpie":
        # Mark the actual two components earned at Earth in the outliner.
        loot = D.collections.new("Earth · Recovered intact")
        scene.collection.children.link(loot)
        for item in parts:
            if item["item"] not in {"boost", "strike"}:
                continue
            item["salvagedFrom"] = "Earth"
            for member in [item, *item.children]:
                collection.objects.unlink(member)
                loot.objects.link(member)
        assert sum("salvagedFrom" in item for item in parts) == 2
    for part in parts:
        if part["item"] != "bridge":
            rest = part.location.copy()
            key(part, "location", rest, rest * 1.62)
    scene.frame_set(60)
    C.view_layer.update()
    center, spread, _ = extents(batch, view)
    key(cam, "location", focal + view * 1310, center + view * 1310)
    key(cam.data, "ortho_scale", width * 1.15, spread * 1.15)
    scene.frame_set(1)
    scene["variant"] = name
    scene["parts"] = len(parts)
    scene["grid_pitch_m"] = 20
    for ext in (".glb", ".ovhull"):
        final = out / (name + ext)
        if ext == ".ovhull" and series == "magpie" and final.exists():
            assert json.loads(final.read_text()) == json.loads(file.with_suffix(ext).read_text())
        else:
            final.write_bytes(file.with_suffix(ext).read_bytes())
note = D.texts.new("START HERE")
note.write(f"""ORBITAL VANGUARD   /   {series.upper()}

{"Open the Earth collection in the Outliner to find the two recovered parts." if series == "magpie" else "Choose a ship in the Scene menu."} Play the timeline with Space.
1   Flight layout
60  Separated components
130 All connections seated
The camera tracks the full assembly. Press F12 for a Cycles render.

Open a hull collection in the Outliner to move a module parent, or import
any static GLB separately for an unkeyed rig. The command core anchors the
grid at the origin. Each step is 20 metres. Bow -X, up +Z in Blender.
Custom properties include module, face, roll and grid data.
The .ovhull files open in the game's Hull builder under Plans.

Designs were built with the game and the supplied carrier schematic.
Sky adapted from Solar System Scope under CC BY 4.0.
https://www.solarsystemscope.com/textures/
https://creativecommons.org/licenses/by/4.0/
""")
C.window.scene = primary
viewport(primary.camera.rotation_euler.to_quaternion())
pack()
bpy.ops.wm.save_as_mainfile(
    filepath=str((out / f"Orbital-Vanguard-{series.title()}.blend").resolve()), compress=True
)
(ev / f"{series}-blender.json").write_text(json.dumps(checks, indent=2) + "\n")
