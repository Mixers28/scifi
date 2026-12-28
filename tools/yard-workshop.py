"""Build the editable, self-contained shipyard from real GLB exports.

blender -b --factory-startup --python-exit-code 1 -P tools/yard-workshop.py
Use -- --proof to build only Asteria in the scratch directory.
"""

import bpy
import sys
import math
from pathlib import Path
from mathutils import Vector

root = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(root / "tools"))
from orbital_studio import studio, setup, camera, extents, pack, viewport

proof = "--proof" in sys.argv
models = root / ("scratch/yard/exported" if proof else "models/shipyard")
names = ["Asteria", "Meridian", "Kestrel", "Tethys", "Umbra", "Halcyon", "Rook", "Peregrine"]
if proof:
    names = names[:1]
bpy.ops.wm.read_factory_settings(use_empty=True)
C, D = bpy.context, bpy.data
first = C.scene
world, lights = studio(first)


def motion(node):
    # GLTF is Y up. Blender imports the same local coordinates with Z up.
    # Use a shared fractional displacement so the ortho frame stays valid
    # for all intermediate frames as well as the end poses.
    x, y, _ = node.location
    side = math.copysign(1, y)
    kind = node.get("socket")
    if kind == "gun":
        return (-13, 0, 24)
    if kind == "extra":
        return (x * 0.38, 0, -24)
    if kind == "engine" or "Engine cluster" in node.name:
        return (38, side * 17 if abs(y) > 5 else 0, 1)
    if kind == "power" or "Photovoltaic wings" in node.name:
        return (0.36 * x, 0, -18)
    if "Forward sensors" in node.name:
        return (-37, 0, 0)
    if "Pressure module" in node.name:
        return (0.4 * x, side * 16, 4) if abs(y) > 6 else (0.55 * x, 0, 12)
    if "Docking collar" in node.name:
        return (0.49 * x, 0, -5)
    if "Command deck" in node.name:
        return (x * 0.56, 0, 22)
    return None


def animate(obj, path, a, b):
    for frame, value in [(1, a), (15, a), (58, b), (86, b), (129, a), (144, a)]:
        setattr(obj, path, value)
        obj.keyframe_insert(data_path=path, frame=frame, group="Assembly")
    # Tangents are clamped at both ends of each move. Every channel and
    # the framing camera follow the same smooth, monotonic interpolation.
    for curve in obj.animation_data.action.fcurves:
        for key in curve.keyframe_points:
            key.interpolation = "BEZIER"
            key.handle_left_type = key.handle_right_type = "AUTO_CLAMPED"
    setattr(obj, path, a)


for i, name in enumerate(names):
    scene = first if i == 0 else D.scenes.new(name)
    if i:
        scene.collection.children.link(lights)
    C.window.scene = scene
    scene.name = "%02d · %s" % (i + 1, name)
    setup(scene, world)
    scene.frame_end = 144
    scene.render.fps = 24
    for f, label in [
        (1, "In service"),
        (15, "Release locks"),
        (58, "Modules"),
        (86, "Assemble"),
        (129, "Flight ready"),
    ]:
        scene.timeline_markers.new(label, frame=f)
    scene.frame_set(1)
    previous = set(D.objects)
    path = models / (name + ".glb")
    assert bpy.ops.import_scene.gltf(filepath=str(path)) == {"FINISHED"}
    batch = [o for o in D.objects if o not in previous]
    vessel = next(o for o in batch if o.get("vessel") == name)
    assert not vessel.parent
    collection = D.collections.new(scene.name + " · Hull")
    scene.collection.children.link(collection)
    moving = []
    for obj in batch:
        for old in list(obj.users_collection):
            old.objects.unlink(obj)
        collection.objects.link(obj)
        obj.select_set(False)
        if obj.type == "EMPTY":
            obj.empty_display_type = "PLAIN_AXES"
            obj.empty_display_size = 2 if obj == vessel else 0.75
        if obj.parent == vessel and obj.type == "EMPTY":
            offset = motion(obj)
            if offset is not None:
                moving.append((obj, Vector(offset)))
    C.view_layer.update()
    # Separate the front sensors, engine pods, deck gun and berth groups.
    # The inertial spine remains at the origin. Nested meshes keep their
    # original pivot and base rotation; only location is keyed.
    view = Vector(
        [(-0.66, -1, 0.64), (-0.7, -1, 0.67), (-0.68, -1, 0.65), (-0.56, -1, 0.86)][
            vessel["kit"]["frame"]
        ]
    ).normalized()
    focal, width, _ = extents(batch, view)
    cam = camera(scene, focal, view, width * 1.15)
    for obj, offset in moving:
        animate(obj, "location", obj.location.copy(), obj.location + offset)
    scene.frame_set(58)
    C.view_layer.update()
    center, spread, _ = extents(batch, view)
    animate(cam, "location", focal + view * 1310, center + view * 1310)
    animate(cam.data, "ortho_scale", width * 1.15, spread * 1.15)
    scene.frame_set(1)
    scene["variant"] = name
    scene["parent_frame"] = vessel["frame"]
    scene["length_m"] = vessel["lengthMeters"]
    scene["animated_groups"] = len(moving)
    print("Staged", name, len(moving), round(width, 2), round(spread, 2), flush=True)

note = D.texts.new("START HERE")
note.write("""ORBITAL VANGUARD   /   SHIPYARD

Choose a ship from the Scene menu. Play the timeline with Space.
Frame 1 shows the ship ready to fly. Frame 58 separates its modules.
Frame 129 seats every module back on its mounts.
The keyed camera keeps the full assembly in view.

Press Numpad 0 for a free view. Select a module parent in the Outliner.
Make a copy before adjusting keyed locations. The battery pivots about
its bearing. Kit IDs are custom properties on the ship's root object.
Use the static GLB files if you prefer an unkeyed rig.
Each ship is centered on the origin. One Blender unit equals one metre.
Bow −X, deck +Z. Press F12 for a lit Cycles render.
The materials, markings and sky image are packed. No embedded scripts run.

The ship designs come from the game and the supplied carrier schematic.
Sky adapted from Solar System Scope under CC BY 4.0.
https://www.solarsystemscope.com/textures/
https://creativecommons.org/licenses/by/4.0/
""")
pack()
C.window.scene = first
viewport(first.camera.rotation_euler.to_quaternion())
bpy.ops.wm.save_as_mainfile(
    filepath=str(models / "Orbital-Vanguard-Shipyard.blend"), compress=True, relative_remap=False
)
print("Shipyard ready.", len(D.scenes), "scenes.", flush=True)
