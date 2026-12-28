"""Check the shipyard's real in-browser GLBs with Blender. Append individual paths after --."""

from pathlib import Path
from mathutils import Vector
import bpy, json, sys, math, hashlib, os

if "--" in sys.argv:
    files = [Path(p).resolve() for p in sys.argv[sys.argv.index("--") + 1 :]]
else:
    files = sorted(Path("scratch/yard/exported").glob("*.glb"))
assert files
out = Path(os.environ.get("YARD_CHECK", "game-dev/slices/shipyard/evidence/blender.json"))
out.parent.mkdir(parents=True, exist_ok=True)
results = []


def space(obj):
    return [obj.matrix_world @ Vector(v) for v in obj.bound_box]


def bounds(pts):
    return [[min(p[i] for p in pts), max(p[i] for p in pts)] for i in range(3)]


def pos(obj):
    return list(obj.matrix_world.translation)


def delta(before, after):
    return max((p - q).length for p, q in zip(before, after))


for file in files:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    state = bpy.ops.import_scene.gltf(filepath=str(file.resolve()))
    assert "FINISHED" in state, state
    bpy.context.view_layer.update()
    objects = list(bpy.context.scene.objects)
    root = next(m for m in objects if m.get("vessel"))
    meshes = [m for m in objects if m.type == "MESH"]
    dims = bounds([v for m in meshes for v in space(m)])
    length = dims[0][1] - dims[0][0]
    assert abs(length - root["lengthMeters"]) < 0.02, (dims, length)
    assert all(min(v) <= 0 <= max(v) and abs(sum(v)) < 0.04 for v in dims)
    assert all(m.active_material is not None for m in meshes)
    assert all(math.isfinite(coord) for m in meshes for p in space(m) for coord in p)
    groups = [o for o in objects if o.get("socket") is not None]
    kit = dict(root["kit"])
    expect = set(["gun", "engine", "power", "bay"])
    if kit["extra"] != "bare":
        expect.add("extra")
    assert set(o.get("socket") for o in groups) == expect
    assert all(o.type == "EMPTY" and o.parent == root for o in groups)
    assert all(
        m.data.color_attributes
        for m in meshes
        if "markings" not in m.name.lower() and not m.active_material.name.startswith("Hull markings")
    )
    # Rotate the gun 30 degrees, check that its child geometry is attached
    # to the bearing, and that the complete hull and other modules stay fixed.
    gun = next(o for o in groups if o["socket"] == "gun")
    pivot = pos(gun)
    nodes = list(gun.children_recursive)
    moved = [o for o in meshes if o in nodes]
    steady = [o for o in meshes if o not in nodes]

    def corners(items):
        return [v for m in items for v in space(m)]

    moving, still = corners(moved), corners(steady)
    assert moving and still
    box = bounds(moving)
    assert all(
        low - length * 0.025 <= a <= high + length * 0.025 for (low, high), a in zip(box, pivot)
    ), (box, pivot)
    gun.rotation_mode = "XYZ"
    gun.rotation_euler.z += math.pi / 6
    bpy.context.view_layer.update()
    excursion = delta(moving, corners(moved))
    assert excursion > length * 0.005 and delta(still, corners(steady)) < 1e-4
    assert pos(gun) == pivot
    result = dict(
        file=file.name,
        name=root["vessel"],
        frame=root["frame"],
        sha256=hashlib.sha256(file.read_bytes()).hexdigest(),
        version=bpy.app.version_string,
        dimensions=[round(b - a, 4) for a, b in dims],
        sockets=[o["socket"] for o in groups],
        trim=kit["paint"],
        triangles=sum(len(m.data.loop_triangles) for m in meshes),
        meshes=len(meshes),
        materials=len(bpy.data.materials),
        turret_travel_m=round(excursion, 2),
        other_parts_stationary=True,
    )
    print("Verified model", result)
    results.append(result)
out.write_text(json.dumps(results, indent=2) + "\n")
