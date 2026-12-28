"""Reopen all scenes, sample motion and render real geometry at rest and in separation."""

import bpy
import hashlib
import json
import os
from pathlib import Path
from mathutils import Vector

root = Path(__file__).resolve().parents[1]
series = os.getenv("ASSEMBLY", "foundry")
assert series in {"foundry", "breach", "magpie"}
breach = series in {"breach", "magpie"}
folder_name = "breach" if breach else "freeform"
ev = Path(os.getenv("EVIDENCE", root / f"game-dev/slices/{folder_name}/evidence")).resolve()
source = Path(bpy.data.filepath)
assert source.name == f"Orbital-Vanguard-{series.title()}.blend"
data, ctx = bpy.data, bpy.context
ledger = {s["name"]: s for s in json.loads((ev / f"{series}-blender.json").read_text())}
assert len(data.scenes) == len(ledger) == {"magpie": 1, "breach": 4, "foundry": 6}[series]
assert not any(m.use_module for m in data.texts)
textures = [m for m in data.images if m.source == "FILE"]
assert textures and all(m.packed_file and m.size[0] for m in textures)
result = []
frames = range(1, 145) if os.getenv("NO_RENDER") else (1, 16, 32, 46, 60, 72, 86, 94, 116, 130, 144)


def verify(scene):
    ctx.window.scene = scene
    entry = ledger[scene["variant"]]
    assert scene.frame_end == 144 and scene.render.fps == 24
    name = entry["name"]
    groups = [n for n in scene.objects if "cellId" in n]
    assert len(groups) == entry["parts"]
    if series == "magpie":
        recovered = [n for n in groups if n.get("salvagedFrom") == "Earth"]
        assert sorted(n["item"] for n in recovered) == ["boost", "strike"]
        assert all(n.users_collection[0].name == "Earth · Recovered intact" for n in recovered)
    meshes = [m for m in scene.objects if m.type == "MESH"]
    assert sum(len(m.data.loop_triangles) for m in meshes) == entry["triangles"]
    assert not any(m.animation_data for m in meshes)
    margins = []
    for frame in frames:
        scene.frame_set(frame)
        ctx.view_layer.update()
        graph = ctx.evaluated_depsgraph_get()
        graph.update()
        camera = scene.camera.evaluated_get(graph)
        scale = camera.data.ortho_scale
        aspect = scene.render.resolution_x / scene.render.resolution_y
        view = camera.matrix_world.inverted()
        edge = 0
        separation = []
        for n in groups:
            delta = Vector((n["cell"][0], -n["cell"][2], n["cell"][1])) * 20
            actual = n.evaluated_get(graph).matrix_world.translation
            if delta.length:
                separation.append(actual.length / delta.length)
                assert (actual - delta * separation[-1]).length < 0.0002
            if not delta.length or frame <= 16 or frame >= 130:
                assert (actual - delta).length < 0.0001, (
                    name,
                    frame,
                    n.name,
                    actual,
                    delta,
                    ctx.scene.name,
                )
            elif 60 <= frame <= 86:
                assert (actual - delta * 1.62).length < 0.0001, (
                    name,
                    frame,
                    n.name,
                    actual,
                    delta,
                    ctx.scene.name,
                )
            else:
                assert delta.length - 0.0001 <= actual.length <= delta.length * 1.62 + 0.0001
        assert max(separation) - min(separation) < 0.0001, (name, frame, min(separation), max(separation))
        for m in meshes:
            transform = view @ m.evaluated_get(graph).matrix_world
            for corner in m.bound_box:
                x, y, z = transform @ Vector(corner)
                edge = max(edge, abs(x), abs(y) * aspect)
                assert camera.data.clip_start < -z < camera.data.clip_end
        margin = 0.5 - edge / scale
        if margin < 0.01:
            # Rotated AABBs are conservative. Check actual edges before failing.
            radius = 0
            for m in meshes:
                transform = view @ m.evaluated_get(graph).matrix_world
                for vert in m.data.vertices:
                    x, y, z = transform @ vert.co
                    radius = max(radius, abs(x), abs(y) * aspect)
            margin = 0.5 - radius / scale
        assert margin > 0.009, (name, frame, margin)
        margins.append(round(margin, 4))
    renders = []
    if not os.getenv("NO_RENDER"):
        for frame in [1, 60]:
            scene.frame_set(frame)
            scene.render.resolution_percentage = (
                80 if breach else 62 if name in ("Harrier", "Auriga") else 48
            )
            scene.cycles.samples = 8
            path = ev / f"assembly-{name.lower()}-{frame:03d}.png"
            scene.render.filepath = str(path)
            bpy.ops.render.render(write_still=True, scene=scene.name)
            assert path.stat().st_size > 20000
            renders.append(path.name)
    result.append(
        dict(name=name, animated_modules=len(groups) - 1, minimum_margin=min(margins), renders=renders)
    )
    print("Checked", name, len(groups) - 1, "moving modules", min(margins), flush=True)


for scene in data.scenes:
    verify(scene)
record = dict(
    file=source.name,
    sha256=hashlib.sha256(source.read_bytes()).hexdigest(),
    version=bpy.app.version_string,
    frames=144,
    fps=24,
    checked_frames_per_scene=len(frames),
    packed=[m.name for m in textures],
    ships=result,
)
out = f"{series}-motion.json" if os.getenv("NO_RENDER") else f"{series}-scenes.json"
(ev / out).write_text(json.dumps(record, indent=2) + "\n")
print("Verified all", len(result), "assembly scenes", flush=True)
