# Orbital Vanguard · Foundry models

Each ship has two files. Open its **.ovhull** in the game to move or replace parts and take a test flight. Use its **.glb** to edit the actual mesh groups in a 3D program. **Orbital-Vanguard-Foundry.blend** adds six separate assembly scenes with cameras, lights and keyframes.

## Fly and edit

Extract the full design archive, then open **Open Workshop.html**. Choose **Start with a core** or one of the five practice designs. To open Pathfinder or an extra Pioneer layout, choose **Plans → Open file** inside the hull builder. The full game also works directly from **Play.html**. In the source tree the game is **dist/index.html**.

A blueprint contains a name, paint, layout and equipment. Loading it opens a draft. The shipyard checks power and clearance for a **Test flight**. Committing a build also requires inventory, enough research or salvage, a free berth and payment. The practice workshop has its own save and all technology available. A normal game starts over Earth.

| Scene | Modules | Nominal span | Try this change |
|---|---:|---:|---|
| Harrier | 15 | 100 m | Turn one drive sideways and compare the turn rate and forward thrust. |
| Kite | 7 | 100 m | Replace its standard bay with a Prospector bay before a mining run. |
| Pathfinder | 9 | 80 m | Split the hull to inspect a mass driver, two bays, two drives and a reactor. |
| Prospect | 17 | 120 m | Trace the off-center boom, cargo holds and two Prospector bays. |
| Auriga | 25 | 160 m | Keep the railgun and replace its Prism lance to cut power draw. |
| Longbow | 48 | 260 m | Start with Swap or Move. Every available module slot is occupied. |

A standard battery reflects the current research in your game. The included exports came from the fully researched workshop. Static models show the fitted hardware at export time. Use **GLB** to export a fresh snapshot after editing. Save the layout separately with **Plans → Save file**. Geometry changes in Blender stay in the model. The game imports its own layout files and saves.

## Inspect the joints in Blender

Use Blender 4.3 or later. Choose a vessel in the Scene menu and press Space. The ship holds its flight pose through frame 16, separates through frame 60, holds until frame 86 and locks back into place on frame 130. Each loop lasts six seconds at 24 fps. The camera follows the changing bounds. F12 renders the current frame. To see the original unanimated assembly, import a GLB with **File → Import → glTF 2.0**.

- In the Outliner, expand the hull collection, then the ship root. Each module has its own named transform. Move that parent to keep the shell, lamps and arrays together. Weapon groups pivot about their own mount centers.
- The command core anchors the origin. Neighboring centers are 20 metres apart. The listed span measures the longest occupied axis including the two outer half cells. Physical surface dimensions differ slightly because of the gaps between parts.
- One world unit is one metre. The bow is −X. In glTF, up is +Y and port is +Z. Blender maps a cell `(x, y, z)` to `(20x, −20z, 20y)`. The first child level under the root contains the module pivots. Leave the importer's root scale in place.
- The root stores the design in the custom property `kit`. Each child records `item`, `cell`, `cellId` and `d`. Take `d` modulo 6 for bow, aft, top, bottom, port or starboard, in that order. Divide `d` by 6 and round down for the count of quarter turns.
- Material Preview shows the vertex colors. Painted alloy, photovoltaic surfaces and navigation lights use shared materials. The sky is packed in the Blender file.

The supplied drone carrier diagram informed the shapes of the hulls, latticework and arrays. The sky uses an adapted [Solar System Scope](https://www.solarsystemscope.com/textures/) texture under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

## Reproduce from source

After `npm ci`, install the browser test dependencies listed in the project README. Run the commands from the project root.

```sh
python3 tools/foundry-browser.py journey models
npm run test:foundry-glb
```

The browser saves files to `scratch/freeform/exported` using the same export buttons available to a player. Blender checks the files, copies validated designs and rebuilds the packed project in `models/foundry`. Set `FOUNDRY_MODELS` to a separate folder for an experimental import and supply that location to the second Blender command in `package.json`. The scene check reopens the saved project, samples motion and framing, and renders the flight and exploded poses for each ship. Its measurements are in `game-dev/slices/freeform/evidence/foundry-blender.json` and `foundry-scenes.json`.
