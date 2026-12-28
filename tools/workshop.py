"""Create the self-contained Blender fleet workshop from the exported hulls.

blender --background --factory-startup --threads 2 --python-exit-code 1 --python tools/workshop.py
Use -- --preview to make a local draft without replacing the .blend file.
"""

import json
import sys
import bpy
from mathutils import Vector
from pathlib import Path

root = Path(__file__).resolve().parent.parent
models = root / "models"
scratch = root / "scratch/workshop"
scratch.mkdir(parents=True, exist_ok=True)
manifest = json.loads((models / "fleet.json").read_text())
draft = "--preview" in sys.argv
bpy.ops.wm.read_factory_settings(use_empty=True)
C = bpy.context
D = bpy.data
master = C.scene
master.name = "00 · Orbital Vanguard"

sys.path.insert(0, str(root / "tools"))
from orbital_studio import studio, setup, camera, extents, pack, viewport

world, lights = studio(master)
setup(master, world, draft)
axis = Vector((-0.63, -1, 0.53)).normalized()
r = (-axis).to_track_quat("-Z", "Y")
# The plane coordinates below are in metres, relative to the orthographic
# fleet camera. Every ship retains its real reference length.
position = [(-218, 104, 57), (-205, -80, 105), (86, 65, -145), (179, -98, 34)]
art = []
totals = []
for i, item in enumerate(manifest):
    collection = D.collections.new("%02d · " % (i + 1) + item["name"])
    master.collection.children.link(collection)
    previous = set(D.objects)
    bpy.ops.import_scene.gltf(filepath=str(models / item["file"]))
    batch = [o for o in D.objects if o not in previous]
    assert len([o for o in batch if not o.parent]) == 1
    pivot = next(o for o in batch if not o.parent)
    for o in batch:
        for old in list(o.users_collection):
            old.objects.unlink(o)
        collection.objects.link(o)
        if o.type == "EMPTY":
            o.empty_display_type = "PLAIN_AXES"
            o.empty_display_size = 1.6 if o == pivot else 0.29
    pivot.location = r @ Vector(position[i])
    C.view_layer.update()
    art.extend(batch)
    print(item["name"], "screen bounds", extents(batch, axis)[2], flush=True)
    solo = D.scenes.new(collection.name)
    setup(solo, world, draft)
    solo.collection.children.link(collection)
    solo.collection.children.link(lights)
    view = Vector((-0.83 if i == 1 else -0.57, -1, 0.69 if i != 3 else 0.91)).normalized()
    focus, width, box = extents(batch, view)
    # Retain depth to the ship along its individual camera ray.
    focus += view * pivot.location.dot(view)
    camera(solo, focus, view, width * 1.14)
    totals.append(
        dict(
            ship=item["name"],
            meshes=sum(o.type == "MESH" for o in batch),
            modules=len(item["modules"]),
            scene=solo.name,
        )
    )
    for obj in batch:
        obj.select_set(False)

center, width, box = extents(art, axis)
print("Fleet", box, "width", width, flush=True)
camera(master, center, axis, width * 1.09)
pack()

note = D.texts.new("START HERE")
note.write("""ORBITAL VANGUARD  /  THE SOL FLEET

Use the scene menu to switch between the fleet and four individual cameras.
The five scenes share geometry. Changes to a module appear in both views.
For the lit image press F12. The scene uses Cycles at 32 samples.
Numpad 0 switches between the camera and a free view. Use the middle mouse
button to orbit. Select a module parent in the Outliner before transforming it.

One Blender unit equals one metre. The bow points along -X. The deck faces +Z.
The solar arrays and pressure modules follow the supplied carrier diagrams.
Names, basic proportions and capacities follow the player's reference.
The ship meshes and surface markings were made for this game.

The background is an adapted Solar System Scope sky texture with procedural stars.
https://www.solarsystemscope.com/textures/  (CC BY 4.0)
https://creativecommons.org/licenses/by/4.0/
All images are packed. The file contains no executable scripts.
""")
C.window.scene = master
viewport(r)
if draft:
    master.render.resolution_percentage = 53
    master.render.filepath = str(scratch / "fleet.png")
    bpy.ops.render.render(write_still=True, scene=master.name)
else:
    bpy.ops.wm.save_as_mainfile(
        filepath=str(models / "Orbital-Vanguard.blend"), compress=True, relative_remap=False
    )
    print("Saved five scenes", totals, flush=True)
