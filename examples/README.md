# Try a ship or a later flight

For a separate save with all equipment unlocked, choose **Menu → Practice workshop** in the full game. To try a ship within a campaign, open **Shipyard → Plans → Asteria → Test flight**. The compact edition calls the example **Try Asteria**.

## Salvage a first ship

**Magpie** uses both intact parts from the recorded Earth battle. Its cylinder supports a gun, the sphere feeds the engine and a short truss keeps the strike deck attached to the core if the sphere ruptures. The same layout costs 39 alloy when you have to fabricate the drive and bay, or 24 when both are in storage.

- Load `breach/Magpie.ovhull` from **Build hull → Plans → Open file** to use your own resources.
- The `breach/Magpie.json` checkpoint or its `.txt` save code starts after drones recovered the two parts. Save your current campaign before importing a checkpoint. Open **Shipyard → Plans → Magpie → New ship**. Preview the order and build. The new hull takes eight days and uses no cores.
- To build by hand, put a pressure drum and then a battery on the bow. Put a sphere behind the core. Put the Torch cluster aft of the sphere and a Strike deck on its port face. Snap a solar wing to starboard and one truss to port on the command core.

`node tools/breach-starter.js --verify` replays recovery on the exported wreck save, makes the seven placements and commissions the hull. It also replays the same opening volley against each of the six targets and prices the ship from the surviving equipment.

`breach/Magpie.glb` holds all eight parts from the commissioned flagship. In `breach/Orbital-Vanguard-Magpie.blend` open the **Earth · Recovered intact** collection to find both recovered components. Hit Space to watch them separate from the pressure hull. Frame 60 shows the exploded design. The compact game can load the same ship through **Log → Save codes** using the `.txt` file.

## Follow one ship through four rebuilds

The `breach` folder contains the latest numbered checkpoints and four stages of the same ship. The earlier numbered files at the root and the `pioneer` folder are kept for testing older saves. Open **Build hull → Plans → Open file** and pick an `.ovhull` file to try only the layout. This leaves your current fleet, resources and story intact. For a playable checkpoint, use the corresponding JSON or save code as described below.

| Files | Orbit | What changed | Build or refit |
|---|---|---|---|
| Pioneer-I | Earth | Fit the first saved Vector drive. A cargo hold and Prospector bay add five alloy per deposit. | 8 parts · 30 alloy |
| Pioneer-II | Mars | Trade the hold for a Swarm forge. Add flak, cooling fins, a hull section and a solar wing. | 12 parts · 25 alloy |
| Pioneer-III | Venus | Install the recovered Mass driver and add armor, a second battery and Split arrays. | 14 parts · 28 alloy |
| Pioneer-IV | Jupiter | Install a Flux reactor, shielding, a habitat ring and two more engines on side trusses. | 22 parts · 62 alloy and 2 cores |

These are incremental costs on the recorded route. The first ship takes eight days. The three refits take two days each. The old flagship, Leviathan-L, escorts Pioneer. The Jupiter checkpoint carries all four generations as blueprints. In the full game use **Y → Plans** to compare them. Use **Test flight** to try a change without commissioning it.

`node tools/foundry-career.js --verify` checks these saves by replaying the campaign from Earth through Pluto. The script uses standard rewards, research, steering and flight orders. This is a simulated playthrough.

## Resume a mission


The **Saturn** checkpoint puts you in command of Phalanx and an escort with a twin railgun. Press V in battle for the chase camera, R to fire the railgun and H for a clear view of the rings.

**Save your current progress first.** Loading a checkpoint replaces your active save after you confirm. In the workshop this replaces only the separate workshop save. Export the original JSON or copy your existing save code so you can return to it later.

- Full game — Use **Menu → Import save** and choose a `.json` file, or paste a code in **Menu → Save codes**.
- Compact Page — Open a `.txt` file, copy its entire contents and paste into **Log → Save codes**. Review the checkpoint and load it.

| Flight | What to try |
|---|---|
| 01 · Luna | Approach the deposits, stop to mine and watch the effect of cargo mass. |
| 02 · Mars | Try the newly researched single railgun on Leviathan-L. Watch the ship recoil. |
| 03 · Saturn | Change escort formations and fire twin railgun slugs through the hostile line. |
| 04 · Neptune | Test the optional particle lance and heat sinks on the invasion flagship. |
| 05 · Pluto | Take on the remnant after the main campaign with kinetic weapons. |
| 06 · Asteria | Launch a custom 120 m carrier at Saturn with a mass driver, Vector drive, Swarm forge and a habitat ring. |
| 07 · Shipyard | Choose **Shipyard → Plans** to build any of eight blueprints at Neptune. All research is complete and the eight custom berths are empty. |
| 08 · Fleet | All eight custom ships have been built. Choose **Fleet** to change command or fly Asteria with Peregrine as escort. |
| 09 · Formation | Command two custom ships over Neptune. Auriga carries a recovered mass driver and a lance. Harrier screens it with flak and autocannons. In the full game, press G to change formation and V to follow the action. |

The nine numbered checkpoints in `breach` come from two automated campaign playthroughs using regular flight orders and rewards. Neptune uses the particle-lance path. Shipyard, Fleet and Formation continue that run with twin railgun research. Formation starts from the practice stock and leaves Neptune’s battle ready to launch. The others follow the kinetic route. The ship definitions in `ships.json` are an input for reproducing these saves. None includes an active sortie. Run `node tools/examples.js --verify` to check them against the simulation.
