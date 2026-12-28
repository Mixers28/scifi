# Orbital Vanguard · Eight ships in orbit

These designs came from the game's 3D shipyard. The GLBs are static, editable exports. The Blender project adds lighting, a camera and an assembly animation for each ship. The save files let you build the same designs in the game.

## Fly one

For a free flight, choose **Shipyard → Plans → Asteria → Test flight** in the full game. The Page calls that example **Try Asteria**. To start with every part unlocked, choose **Menu → Practice workshop** in the full game. That mode has its own save and leaves the campaign untouched.

For a larger workshop, save a copy of your progress first. The example saves replace the active campaign when you confirm. In the full game use **Menu → Import save** for a JSON file, or **Menu → Save codes** for the entire text of an OV1 code. On the Page, use **Log → Save codes**. Each example comes in both formats.

- **06-Asteria** resumes over Saturn with Asteria in command and Phalanx as escort.
- **07-Shipyard** has all eight designs saved as blueprints over Neptune. Choose **Shipyard → Plans → New ship** on any design. All research is complete. You can pay for these builds with the alloy and cores already in the hold.
- **08-Fleet** starts with all eight in service. Choose **Fleet** to take command of any ship. Assign an escort and launch. You can free a berth by recycling a custom ship held in reserve. This returns its equipment and half the frame cost.

The design pack includes `Play.html`, an `examples` folder and a ship gallery. Open `Play.html` locally and select **Menu → Practice workshop** to get started. In the source package the same folder is at the project root. The GLB files do not contain campaign data. Edits made in Blender stay in Blender. The game accepts its own plans and campaign saves.

| Design | Frame | Weapons and engines | Bay | Power and utility |
|---|---|---|---|---|
| Asteria | Leviathan-L · 120 m | Mass driver, Vector drive | Swarm forge | Split arrays, habitat ring |
| Meridian | Leviathan-L · 120 m | Flak battery, Torch cluster | Prospector bay | Solar wings, armor plates |
| Kestrel | Leviathan-L · 120 m | Mass driver, Vector drive | Swarm forge | Flux reactor, habitat ring |
| Tethys | Phalanx · 250 m | Mass driver, Vector drive | Swarm forge | Split arrays, cooling fins |
| Umbra | Phalanx · 250 m | Prism lance, Vector drive | Swarm forge | Split arrays, open collar |
| Halcyon | Nomad · 200 m | Rotary cannon, Inertial core | Tender bay | Split arrays, habitat ring |
| Rook | Nomad · 200 m | Fleet battery, fleet engines | Multi-role bay | Folding panels, open collar |
| Peregrine | Colossus · 500 m | Fleet battery, Ion array | Strike deck | Flux reactor, shield coils |

Fleet equipment reflects the active research. Rook and Peregrine were exported with the kinetic battery. The Neptune saves also have a particle lance.

## Open the models

Open `Orbital-Vanguard-Shipyard.blend` in Blender 4.3 or newer. Use the **Scene** menu to switch designs. The ship sits at the origin in each scene. Play the timeline with Space. The assembled pose is at frame 1. At frame 58 the modules are separate. They are locked back in place from frame 129. The six-second loop uses native keyframes. Press Numpad 0 for free view, orbit with the middle mouse button and press F12 for a lit render. Images are packed.

In the Outliner select the module parent before moving it. The turret turns around the gun bearing. A single equipment choice can control multiple modules, such as the two bays on Asteria. Each root carries its original kit, vessel name, frame and length in custom properties. Animated rigs key the module locations. To start without the motion, use **File → Import → glTF 2.0** with one of the eight GLBs. Switch to Material Preview to see the markings.

One unit equals one metre. The bow faces −X. The deck faces +Y in glTF and +Z after Blender's axis conversion. Hull details use vertex colors and packed markings. The Blender sky uses an adapted [Solar System Scope](https://www.solarsystemscope.com/textures/) texture under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

## Rebuild from source

From the source package root, run the following after installing the dependencies listed in the main README. The first commands generate GLB files through the same button a player uses.

```sh
python3 tools/check-widget.py
python3 tools/yard-browser.py artist shared models
blender -b --factory-startup --python-exit-code 1 -P tools/check-yard-glb.py
```

The GLBs are written to `scratch/yard/exported`. After reviewing the new exports, copy the eight GLBs into `models/shipyard` to replace the ones used by the workshop. To check and build the files in that folder, run these commands.

```sh
blender -b --factory-startup --python-exit-code 1 -P tools/check-yard-glb.py -- models/shipyard/*.glb
blender -b --factory-startup --python-exit-code 1 -P tools/yard-workshop.py
blender -b --factory-startup models/shipyard/Orbital-Vanguard-Shipyard.blend --python-exit-code 1 -P tools/check-yard-workshop.py
```

The final command reopens the packed file, verifies lengths, pivots in motion, projected framing at five times and the return to the assembled pose. It renders one view of each design and a second view of the detached assemblies on Asteria. To set up the example saves again, run `node tools/examples.js`. The definitions in `examples/ships.json` describe the five mounts of each design.
