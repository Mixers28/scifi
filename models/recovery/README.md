# Calypso · Recovery

**Orbital-Vanguard-Recovery.blend** opens under tow. Press **Space** to play, **Numpad 0** to toggle the shot camera or drag along the timeline to inspect a handoff. All textures are packed. This scene was built and reopened in Blender 4.3.2. The 264 frames run for 11 seconds at 24 fps. Timing and planet distances are compressed for this shot.

| Frame | Action | What to select |
|---:|---|---|
| 1 | Calypso has lost its ion drive over Mars. | The hull contains 18 section roots. The spare engine stays hidden during recovery. |
| 42 | Both drones patch attached modules. | Inspect **Repair arc 1** at the sphere and **Repair arc 2** at the solar array. |
| 136 | Vega pulls the damaged ship. | The port and starboard hawsers run from their own winches to clasps on the first pressure drum. |
| 224 | The captured engine approaches aft. | **18 · Torch cluster** has its own local position keys. |
| 243 | The engine seats. | Its pivot is 80 m aft of the command core, at the original ion drive socket. |
| 264 | The ship is ready to fly. | The 18 modules match the exported refit plan. |

The service lines use **Copy Location** and **Stretch To** constraints. Move a craft at a held frame to check both attachments. Key your changes to keep them. The drill uses its own reactive timing and camera. In-game repair crews work on the solar array and sphere until the job finishes.

## Files

- **Calypso-Torch.ovhull** is a playable plan. Use **Hull builder → Plans → Open file** to load it. It has the replacement engine, the original 20 m grid and the original hull name. A plan does not carry progress, inventory or damage.
- **Calypso-Torch.glb** is the shipyard export from that refit. Look for the item and grid properties on its children. The section called **boost** is the recovered Torch cluster.
- **Vega.glb** contains the tug and two named winches. **Repair-Drone.glb** contains a repair craft and its tool origin. The shot uses presentation lengths of 30 m and 8 m respectively. In the game the service overlay scales support craft for visibility.
- All three GLBs use metres, bow towards −X, +Y up. Import as glTF 2.0, with vertex colors enabled. In Blender the up axis is +Z. GLB and Blender files are for external editing. Load the plan to change a ship in the game.

## Rebuild from source

After installing the project dependencies, Python Playwright with Chromium and Blender, run `npm run build`, then `npm run models:recovery` from the source directory. The exporter plays the drill, verifies the replacement against the saved checkpoint and uses the actual shipyard download buttons. The two support meshes come from the game constructors. To check the saved scene and render four stills again, use `npm run test:recovery-scene`. Rendering uses Blender Cycles on the CPU.

The original spacecraft were made for Orbital Vanguard. The Mars, Earth and Milky Way maps are adapted from [Solar System Scope](https://www.solarsystemscope.com/textures/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The scene uses compressed maps, shaded spheres, a thin atmospheric rim and a cropped star field.
