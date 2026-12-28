"""Build and verify the editable service shot with Blender 4.3 in background mode."""

from pathlib import Path
import bpy
import sys
import os
import json
from mathutils import Vector as V

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root / "tools"))
from orbital_studio import studio, setup, camera, pack, viewport  # noqa: E402
from archive_tools import digest  # noqa: E402

folder = root / "models/recovery"
work = root / "scratch/recovery"
evidence = Path(os.getenv("EVIDENCE", root / "game-dev/slices/recovery/evidence"))
preview = bool(os.getenv("DRAFT"))
target = work if preview else folder
art = work if preview else evidence
verify = bool(os.getenv("VERIFY"))
D, C = bpy.data, bpy.context
file = target / "Orbital-Vanguard-Recovery.blend"
for path in (work, art):
    path.mkdir(parents=True, exist_ok=True)


def collection(name):
    c = D.collections.new(name)
    scene.collection.children.link(c)
    return c


def put(obj, c):
    for previous in list(obj.users_collection):
        previous.objects.unlink(obj)
    c.objects.link(obj)
    return obj


def load(c, name, prefix=""):
    bpy.ops.object.select_all(action="DESELECT")
    bpy.ops.import_scene.gltf(filepath=str(folder / (name + ".glb")))
    objs = list(C.selected_objects)
    for obj in objs:
        put(obj, c)
        if prefix:
            obj.name = prefix + " · " + obj.name
        if obj.type == "EMPTY":
            obj.empty_display_size = 0.47
    C.view_layer.update()
    return next(o for o in objs if o.parent is None)


def set_keys(obj, prop, pairs):
    for t, value in pairs:
        setattr(obj, prop, value)
        obj.keyframe_insert(data_path=prop, frame=t)


def motion(obj, pairs):
    set_keys(obj, "location", pairs)


def anchor(c, name, point, parent=None):
    obj = D.objects.new(name, None)
    c.objects.link(obj)
    obj.empty_display_size = 0.5
    if parent:
        obj.parent = parent
        obj.matrix_parent_inverse = parent.matrix_world.inverted()
    obj.location = point
    return obj


def material(name, color, strength):
    mat = D.materials.new(name)
    mat.diffuse_color = (*color, 1)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*color, 1)
    shader.inputs["Emission Color"].default_value = (*color, 1)
    shader.inputs["Emission Strength"].default_value = strength
    return mat


def attached_line(c, key, start, end, mat, r, frames):
    # A tube aligned with local Y follows two editable anchors, even after
    # moving the ships. The hook has its own extension and retrieval keys.
    hook = anchor(c, key + " · hook", (0, 0, 0))
    src = hook.constraints.new("COPY_LOCATION")
    src.target = start
    dst = hook.constraints.new("COPY_LOCATION")
    dst.target = end
    a, b, k, z = frames
    set_keys(dst, "influence", [(1, 0), (a, 0), (b, 1), (k, 1), (z, 0), (264, 0)])
    bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=r, depth=1)
    line = put(C.object, c)
    line.name = key
    for vert in line.data.vertices:
        x, y, w = vert.co
        vert.co = (x, w + 0.5, -y)
    line.data.materials.append(mat)
    frm = line.constraints.new("COPY_LOCATION")
    frm.target = start
    aim = line.constraints.new("STRETCH_TO")
    aim.target = hook
    aim.rest_length = 1
    aim.volume = "NO_VOLUME"
    keys = [(1, True), (a + 1, False), (z, True)]
    for prop in ["hide_render", "hide_viewport"]:
        set_keys(line, prop, keys)
    line["from_anchor"] = start.name
    line["to_anchor"] = end.name
    return line


def worldbody(name, planet, tint, size, turn, travel):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=160, ring_count=84, radius=size)
    obj = put(C.object, orbital)
    obj.name = name + " · distant limb"
    for p in obj.data.polygons:
        p.use_smooth = True
    mat = D.materials.new(name + " · atmosphere")
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    shader = nodes.get("Principled BSDF")
    shader.inputs["Roughness"].default_value = 0.86
    texture = nodes.new("ShaderNodeTexImage")
    texture.image = D.images.load(str(root / "assets/surfaces" / (planet + ".webp")))
    texture.location = (-600, 300)
    links.new(texture.outputs["Color"], shader.inputs["Base Color"])
    fog = nodes.new("ShaderNodeLayerWeight")
    fog.location = (-650, -170)
    ramp = nodes.new("ShaderNodeValToRGB")
    ramp.location = (-400, -160)
    ramp.color_ramp.elements[0].position = 0.67
    ramp.color_ramp.elements[1].position = 0.99
    ramp.color_ramp.elements[1].color = (*tint, 1)
    links.new(fog.outputs["Facing"], ramp.inputs[0])
    links.new(ramp.outputs["Color"], shader.inputs["Emission Color"])
    shader.inputs["Emission Strength"].default_value = 1.25
    obj.data.materials.append(mat)
    obj.rotation_euler = (0.3, 0.68, turn)
    obj.visible_shadow = False
    motion(obj, [(t, axis * -700 + right * x - up * (size + y)) for t, x, y in travel])
    obj["note"] = "Distant backdrop. Distances and body sizes compressed."
    return obj


def name_roles():
    for i in range(2):
        item = D.objects["Repair craft " + str(i + 1)]
        assert item and len(item.children) > 0


if not verify:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = C.scene
    scene.name = "Recovery · Calypso"
    world, lights = studio(scene)
    setup(scene, world, preview)
    scene.render.fps = 24
    scene.frame_end = 264
    scene.render.resolution_percentage = 50 if preview else 100
    scene.cycles.samples = 2 if preview else 48
    main = collection("01   Calypso   /   18 sections")
    bots = collection("02   Repair drones   /   patch tools")
    rig = collection("03   Vega   /   winches and tow lines")
    orbital = collection("04   Orbital backgrounds")
    ship = load(main, "Calypso-Torch")
    assert len(ship.children) == 18
    drive = next(q for q in ship.children if q.get("item") == "boost")
    dock = drive.location.copy()
    assert (drive.matrix_world.translation - V((80, 0, 0))).length < 0.001
    drive.name = "18 · Torch cluster"
    drive["source"] = "Captured in Earth orbit"
    tug = load(rig, "Vega")
    bots_ = []
    for i in (1, 2):
        drone = load(bots, "Repair-Drone", "Crew " + str(i))
        drone.name = "Repair craft " + str(i)
        bots_.append(drone)
    blue = material("Patch arc", (0.056, 0.98, 0.72), 4.0)
    gold = material("Tension line", (1, 0.52, 0.095), 0.7)
    for n, (drone, section, goal, path) in enumerate(
        [
            (
                bots_[0],
                "Sphere 3",
                (62.5, -23, 7.8),
                [
                    (1, (100, -57, 65)),
                    (22, (82, -36, 23)),
                    (41, (77, -26, 21)),
                    (56, (73, -18, 23)),
                    (74, (79, -12, 29)),
                    (106, (102, 22, 198)),
                ],
            ),
            (
                bots_[1],
                "Solar wings 4",
                (39.65, -42, 6.8),
                [
                    (1, (2, -105, 44)),
                    (26, (13, -74, 17)),
                    (42, (16, -63, 16)),
                    (60, (18, -58, 13)),
                    (78, (13, -68, 29)),
                    (110, (-78, -90, 195)),
                ],
            ),
        ]
    ):
        target_pin = anchor(bots, "Weld · " + section, goal, D.objects[section])
        motion(drone, path)
        align = drone.constraints.new("DAMPED_TRACK")
        align.target = target_pin
        align.track_axis = "TRACK_NEGATIVE_X"
        tool = next(q for q in drone.children if q.get("anchor") == "Patch tool")
        attached_line(
            bots,
            "Repair arc " + str(n + 1),
            tool,
            target_pin,
            blue,
            0.179,
            (23 + n * 2, 29 + n * 2, 64, 70),
        )
        lamp = D.lights.new("Service glow " + str(n + 1), type="POINT")
        lamp.color = (0.06, 0.98, 0.72)
        lamp.shadow_soft_size = 2.0
        obj = D.objects.new(lamp.name, lamp)
        bots.objects.link(obj)
        obj.parent = target_pin
        obj.location = (0, 0, 1.5)
        set_keys(
            lamp,
            "energy",
            [(1, 0), (27, 0), (32, 4800), (41, 3150), (47, 6100), (56, 4100), (63, 5650), (70, 0)],
        )
    for sign, side in ((1, "starboard"), (-1, "port")):
        reel = D.objects["Winch " + side]
        lug = anchor(rig, "Clasp " + side, (-63, sign * 8.35, 0.4), D.objects["Pressure drum 1"])
        attached_line(rig, "Hawser " + side, reel, lug, gold, 0.196, (93, 109, 171, 186))
    # Keep a constant displacement while the lines are taut.
    motion(
        tug,
        [
            (1, (-380, 0, 35)),
            (69, (-274, 0, 15)),
            (93, (-164, 0, 6)),
            (109, (-164, 0, 6)),
            (171, (-200, 0, 6)),
            (186, (-205, 0, 6)),
            (224, (-410, 0, 25)),
        ],
    )
    motion(
        ship, [(1, (0, 0, 0)), (109, (0, 0, 0)), (171, (-36, 0, 0)), (186, (-41, 0, 0)), (225, (-44, 0, 0))]
    )
    motion(
        drive,
        [
            (1, dock * 4),
            (164, dock * 4),
            (200, dock * 1.86 + V((0, 0, 13))),
            (219, dock * 1.32),
            (243, dock),
            (264, dock),
        ],
    )
    for obj in drive.children_recursive:
        if obj.type == "MESH":
            for k in ("hide_render", "hide_viewport"):
                set_keys(obj, k, [(1, True), (183, False)])
    # Extend the existing shot into an orbital study. The camera and
    # background positions are presentation choices, not orbital dynamics.
    axis = V((-0.59, -1.30, 0.90)).normalized()
    cam = camera(scene, (0, 0, 0), axis, 280)
    up = cam.rotation_euler.to_matrix() @ V((0, 1, 0))
    right = cam.rotation_euler.to_matrix() @ V((1, 0, 0))
    framing = [
        (1, (0, -6, 4), 245),
        (33, (36, -13, 6), 177),
        (55, (43, -18, 8), 163),
        (96, (-47, 0, 2), 334),
        (109, (-47, 0, 2), 335),
        (171, (-83, 0, 2), 335),
        (190, (-54, 0, 2), 309),
        (223, (11, -2, 0), 154),
        (238, (10, -2, 0), 159),
        (264, (-44, 0, 0), 236),
    ]
    motion(cam, [(t, V(mid) + axis * 1310) for t, mid, w in framing])
    set_keys(cam.data, "ortho_scale", [(t, w) for t, mid, w in framing])
    worldbody(
        "Mars",
        "mars",
        (1, 0.43, 0.22),
        325,
        2.1,
        [(1, 65, 17), (63, 48, 22), (127, 94, 24), (155, 95, 191)],
    )
    worldbody(
        "Earth",
        "earth",
        (0.21, 0.59, 1),
        415,
        -1.56,
        [(1, -95, 240), (153, -95, 192), (198, -98, 48), (248, 65, 34), (264, 89, 35)],
    )
    for t, desc in [
        (1, "Aft drive missing"),
        (28, "Patch sections 14 and 17"),
        (93, "Deploy hawsers"),
        (110, "Tow to Earth"),
        (171, "Reel in"),
        (196, "Bring up the spare"),
        (243, "Torch cluster seated"),
    ]:
        scene.timeline_markers.new(desc, frame=t)
    for a in D.actions:
        for f in a.fcurves:
            for p in f.keyframe_points:
                if "hide_" in f.data_path:
                    continue
                p.interpolation = "BEZIER"
                p.handle_left_type = p.handle_right_type = "AUTO_CLAMPED"
    D.texts.new("Read me · Recovery").write("""Recovery · Orbital Vanguard

Press Space to play. The scene opens under tow.
Frame 42 shows both repair tools. At frame 136 select either hawser to inspect its winch and clasp constraints. At 243 the recovered Torch cluster reaches its original grid mount.
Ship and service meshes come from the game. The ship uses a 20 m construction grid. The support craft have presentation lengths of 30 m and 8 m. The orbital backgrounds compress geography and time. Solar System Scope texture maps (CC BY 4.0), www.solarsystemscope.com/textures/.
""")
    viewport(cam.rotation_euler.to_quaternion())
    pack()
    scene.frame_set(136)
    C.view_layer.update()
    bpy.ops.object.select_all(action="DESELECT")
    bpy.ops.wm.save_as_mainfile(filepath=str(file), compress=True)
else:
    assert Path(D.filepath) == file
    scene = C.scene
    drive = D.objects["18 · Torch cluster"]
    ship = D.objects["Calypso"]

name_roles()
assert ship and len(ship.children) == 18
assert all(img.packed_file for img in D.images if img.source == "FILE" and img.size[0] > 0)
errors = []
for frame in (34, 42, 61, 110, 126, 136, 154, 168):
    scene.frame_set(frame)
    view = C.evaluated_depsgraph_get()
    for key in ["Repair arc 1", "Repair arc 2"] if frame < 100 else ["Hawser starboard", "Hawser port"]:
        tube = D.objects[key]
        start, end = (
            D.objects[tube[k]].evaluated_get(view).matrix_world.translation
            for k in ("from_anchor", "to_anchor")
        )
        mat = tube.evaluated_get(view).matrix_world
        errors.append(max((mat @ V((0, 0, 0)) - start).length, (mat @ V((0, 1, 0)) - end).length))
assert max(errors) < 0.0002, max(errors)
scene.frame_set(243)
assert (drive.matrix_world.translation - ship.matrix_world.translation - V((80, 0, 0))).length < 0.001
assert drive.get("item") == "boost"
facts = {
    "version": bpy.app.version_string,
    "sha256": digest(file),
    "reopened": verify,
    "fps": 24,
    "frames": 264,
    "sections": 18,
    "tests": len(errors),
    "maxErrorMeters": max(errors),
    "renders": [],
}
if verify or preview:
    for frame in [42, 136, 224, 264]:
        scene.frame_set(frame)
        name = "recovery-%03d.png" % frame
        scene.render.filepath = str(art / name)
        bpy.ops.render.render(write_still=True)
        facts["renders"].append(name)
    (art / "recovery-scene.json").write_text(json.dumps(facts, indent=2) + "\n")
print("Verified service rig", facts, flush=True)
