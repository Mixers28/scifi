# Breach ship library

For a flight, open **Open Workshop.html** in the extracted Designs archive. In the source project run `npm run build:library` after building the game and open **dist/library/index.html**. Choose **Play the trial** to start a practice engagement with Breakwater. Choose **Defend Earth** to use your campaign and recover modules for your fleet.

## Test and reinforce a joint

1. Choose **Calypso** beneath the model. The selected sphere at (1, 0, 0) carries the stern. On WebGL, the dependent parts light up orange. Choose **Test hit** to break it. With the engine gone, only the maneuvering jets provide thrust.
2. Choose **Add brace** to load a new, intact Calypso II. Apply the same hit. The drive remains attached. **Reset** restores the current ship and **Remove brace** returns to the first configuration.
3. To build the brace yourself, start with the original Calypso, select its command core and choose **Truss**. Snap one to **Port**, then snap one **Aft** of the new truss. These two modules at (0, 0, 1) and (1, 0, 1) complete another path to the stern. Select the sphere and press **B** to verify that nothing else would detach.

**Calypso-II.ovhull** is the result of those same two placements. It costs four additional alloy to build from scratch. Both the unreinforced and reinforced designs use early human components. Test hits are isolated previews with the shields down. Campaign fire must get through shields first.

## Test your own hull

Choose **Test my blueprint** in the library to open an `.ovhull` file from your device. Pick a module on the model or in the list, then use **Test hit**. The counters track how many guns, engines and bays remain attached. **Edit blueprint** opens the full ship in the practice yard. **Rebuild hull** opens only its surviving sections. Closing the library leaves your original file untouched.

You can run the same test from the game. In **Hull builder**, select a part, press **B** and choose **Test hit**. The shortcut **K** goes straight to the test. **Reset** restores the simulation. **Close** keeps the original. Choose **Rebuild hull** to keep the survivors in your draft. One **Undo** after rebuilding restores the original. No equipment is spent or earned in the test.

## Fly or edit a ship

Each **.ovhull** blueprint stores the grid, equipment, construction style, name and paint. Use **Build hull → Plans → Open file**. Test flights are free. To commission a hull, the yard checks the power budget, flight clearances, research, equipment, inventory and berth capacity. Select **Plans → Save file** to keep edits.

| Blueprint | Hull style | Parts | Span | First construction in the practice yard |
|---|---|---:|---:|---|
| Calypso | Orbital | 18 | 180 m | 44 alloy |
| Calypso II | Orbital, reinforced | 20 | 180 m | 48 alloy |
| Breakwater | Rampart | 44 | 240 m | 187 alloy |
| Javelin | Delta | 43 | 180 m | 155 alloy and 1 core |
| Orrery | Halo | 41 | 180 m | 360 alloy and 18 cores |

Each price assumes a fresh copy of the practice inventory. A stored copy of a gun, engine or drone bay covers its equipment cost. Extra mounts cost two alloy each. A design may require research beyond its style to unlock the engines or weapons.

**.glb** files are static exports of the four original designs. Load a file with **File → Import → glTF 2.0** in Blender. Export new variations, including Calypso II, with the game's **GLB** button. Keep the blueprint to fly a design in the game. Changes in a 3D program stay in that program.

## Blender assembly scenes

Open **Orbital-Vanguard-Breach.blend** with Blender 4.3 or later. Pick a ship from the scene list and press Space. Each six-second loop has 144 frames at 24 fps. The hull starts assembled, separates between frames 16 and 60, holds through frame 86 and rejoins at frame 130. Render the current frame with F12. **Orbital-Vanguard-Foundry.blend** contains the six earlier assemblies.

The root is the command core. Each child group has its own center pivot, cell ID and orientation. Nodes carry a 20 m pitch. In the game and glTF file the bow points along −X, up is +Y and port is +Z. Blender converts the model to (X, −Z, Y). Face adjacency determines structural support in the game independently of scene parenting.

| Scene | Mesh objects | Triangles at import |
|---|---:|---:|
| Calypso | 40 | 93,792 |
| Breakwater | 91 | 230,384 |
| Javelin | 88 | 232,596 |
| Orrery | 82 | 398,832 |

The sky uses the Milky Way texture from [Solar System Scope](https://www.solarsystemscope.com/textures/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The scene uses a packed copy with adjusted lighting. The hardware is original procedural geometry informed by the supplied Drone Carrier concept.
