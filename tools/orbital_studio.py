"""Reusable orbital lighting, cameras and metric scene settings for Blender imports."""

from pathlib import Path
import math
import bpy
from mathutils import Vector

D = bpy.data
C = bpy.context


def studio(master):
    root = Path(__file__).resolve().parent.parent
    C.preferences.filepaths.save_version = 0
    lights = D.collections.new("Lighting · solar orbit")
    master.collection.children.link(lights)
    world = D.worlds.new("Deep space")
    world.use_nodes = True
    nodes, links = world.node_tree.nodes, world.node_tree.links
    nodes.clear()

    def node(kind, x, y):
        n = nodes.new("ShaderNode" + kind)
        n.location = (x, y)
        return n

    # Keep the distant Milky Way out of the color of the surface illumination.
    out = node("OutputWorld", 670, 210)
    mix = node("MixShader", 480, 210)
    path = node("LightPath", 240, 615)
    links.new(path.outputs["Is Camera Ray"], mix.inputs[0])
    links.new(mix.outputs[0], out.inputs["Surface"])
    ambient = node("Background", 240, 254)
    ambient.inputs["Color"].default_value = (0.165, 0.235, 0.38, 1)
    ambient.inputs["Strength"].default_value = 0.71
    links.new(ambient.outputs[0], mix.inputs[1])
    space = node("Background", 243, 42)
    space.inputs["Strength"].default_value = 0.79
    links.new(space.outputs[0], mix.inputs[2])
    image = node("TexImage", -125, 47)
    image.image = D.images.load(str(root / "assets/worlds/galaxy.webp"))
    image.image.name = "Milky Way · Solar System Scope"
    image.image.pack()
    image.image.filepath_raw = "//galaxy.webp"
    links.new(image.outputs["Color"], space.inputs["Color"])
    coord = node("TexCoord", -387, 35)
    links.new(coord.outputs["Window"], image.inputs["Vector"])

    def sun(name, direction, color, intensity, softness):
        lamp = D.lights.new(name, type="SUN")
        lamp.energy = intensity
        lamp.color = color
        lamp.angle = math.radians(softness)
        obj = D.objects.new(name, lamp)
        lights.objects.link(obj)
        obj.location = Vector(direction).normalized() * 720
        obj.rotation_euler = (-obj.location).to_track_quat("-Z", "Y").to_euler()
        obj.hide_select = True

    sun("Sun · key", (-3.2, -1.7, 5.9), (1, 0.908, 0.78), 5.45, 2.1)
    sun("Earthshine · blue rim", (1.4, 4.2, 2.3), (0.46, 0.678, 1), 3.0, 4.2)
    sun("Bounce · radiator side", (1, -3, -1), (0.48, 0.62, 1), 0.66, 7.3)

    return world, lights


def setup(scene, world, draft=False):
    scene.world = world
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 4 if draft else 32
    scene.cycles.use_denoising = False
    scene.cycles.max_bounces = 4
    scene.cycles.diffuse_bounces = 2
    scene.cycles.glossy_bounces = 2
    scene.render.resolution_x = 1920
    scene.render.resolution_y = 1080
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = "//renders/" + scene.name.split(" · ")[-1] + "-"
    scene.render.film_transparent = False
    scene.frame_start = 1
    scene.frame_end = 120
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.length_unit = "METERS"
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
    scene.view_settings.exposure = -0.2
    scene.cycles.sample_clamp_indirect = 1.6
    scene.cycles.sample_clamp_direct = 8.5


def camera(scene, center, axis, width):
    data = D.cameras.new(scene.name + " · orthographic")
    obj = D.objects.new(data.name, data)
    scene.collection.objects.link(obj)
    scene.camera = obj
    data.type = "ORTHO"
    data.ortho_scale = width
    data.clip_start = 0.1
    data.clip_end = 4700
    data.passepartout_alpha = 0.94
    data.display_size = 12
    obj.location = Vector(center) + axis * 1310
    obj.rotation_euler = (-axis).to_track_quat("-Z", "Y").to_euler()
    return obj


def extents(objects, axis):
    rot = (-axis).to_track_quat("-Z", "Y").to_matrix()
    xs = []
    ys = []
    for o in objects:
        if o.type != "MESH":
            continue
        model = rot.transposed().to_4x4() @ o.matrix_world
        for v in o.data.vertices:
            p = model @ v.co
            xs.append(p.x)
            ys.append(p.y)
    left, right, bottom, top = min(xs), max(xs), min(ys), max(ys)
    c = rot @ Vector(((right + left) / 2, (top + bottom) / 2, 0))
    return (
        c,
        max(right - left, (top - bottom) * 16 / 9),
        [round(t, 1) for t in (left, right, bottom, top)],
    )


def pack():
    for img in D.images:
        if img.source == "FILE" and img.size[0] > 0:
            if not img.packed_file:
                img.pack()
            img.filepath_raw = "//" + Path(img.filepath_raw).name


def viewport(r):
    C.view_layer.objects.active = None
    for screen in D.screens:
        for area in screen.areas:
            if area.type != "VIEW_3D":
                continue
            space = area.spaces.active
            space.clip_end = 5500
            space.clip_start = 0.12
            space.overlay.show_overlays = False
            space.shading.type = "SOLID"
            space.shading.color_type = "VERTEX"
            space.shading.show_specular_highlight = True
            space.shading.show_cavity = True
            space.shading.cavity_type = "WORLD"
            space.region_3d.view_distance = 540
            space.region_3d.view_perspective = "CAMERA"
            space.region_3d.view_camera_zoom = 14
            space.region_3d.view_rotation = r
