# Orbital Vanguard · Carrier workshop

## Open the whole fleet

Open `Orbital-Vanguard.blend` in Blender 4.3 or later. The fleet view shows all four carriers at the lengths in the reference diagram. Use the **Scene** selector in the top bar to switch to an individual camera. Press **F12** for the lit render. The project includes five cameras, three lights, packed markings and a star field. The initial viewport uses solid shading with vertex colors.

Numpad **0** switches between the camera and a free view. Drag with the middle mouse button to orbit. Use the **Show Overlays** button in the viewport header if you want to see the axes, lights and guides. Select a module parent in the Outliner before moving it. Its fittings will follow it. Geometry is shared between the individual and formation scenes, so edits appear in both. Save a working copy before making changes.

## Import a single carrier

For another scene or engine, choose an individual binary glTF file. In Blender, use **File → Import → glTF 2.0**. Switch to Material Preview to see the vertex colors, solar cells and lettering. Each GLB contains the materials and markings it needs. In glTF the bow points toward −X and the deck faces +Y. Blender converts the deck to +Z on import. One scene unit is one meter.

| File | Length | Editable modules | Role |
|---|---:|---:|---|
| `Leviathan-L.glb` | 120 m | 12 | Light drone carrier |
| `Phalanx.glb` | 250 m | 14 | Ring carrier |
| `Colossus.glb` | 500 m | 15 | Heavy carrier |
| `Nomad.glb` | 200 m | 15 | Uncrewed carrier |

The four carriers were modeled in code for this game from the supplied modular carrier concept. They are fictional. Subassemblies have local pivots. These are static meshes. The game adds the engine glow, exhaust, surface wear, moving components, lighting and orbital environments at runtime.

The fleet manifest contains mesh counts and hashes. The import report records the Blender 4.3.2 check. The separate source archive includes the geometry generator, exporter, lighting setup and verification scripts.

The Blender star field adapts the Milky Way map from [Solar System Scope](https://www.solarsystemscope.com/textures/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The map was cropped, recolored and combined with procedural stars.
