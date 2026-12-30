# Pilot rescue · flight report

In the Saturn exercise, Ensign Hana “Echo” Sato loses Shrike 02. Dispatching a drone returns her to reserve with 20 XP. Waiting until after the battle leaves her beacon at Saturn. A one-day sweep of that orbit retrieves her. Her promotion progress survives either route. Neither route restores the interceptor. After Wing service builds a replacement, assigning Echo to the new Shrike 02 sends the relief pilot to reserve.

[Play the guided battle](https://mixers28.github.io/scifi/#rescue-flight) · [Practice the orbital pickup](https://mixers28.github.io/scifi/#rescue-drill) · [Review the captures](review.html)

## What changed

The baseline at `8cbd149` retained fighter damage and empty berths. It had 166 passing tests and no separate pilot record. All 181 tests passed from a clean installation of the staged project, including 15 pilot tests. Both the standalone game and the compact Page rebuilt byte for byte. The current build tracks a permanent service number, name, callsign, XP, combat missions, launches, rescues, last cockpit and a distress location when necessary. The prompt and accepted source hashes are in [parts.json](parts.json). [checks.json](checks.json) identifies the two builds and their supporting captures.

* The first 16 service numbers have distinct original portraits. Larger rosters reuse those portraits, with numbered callsigns and individual service records. The save format holds 384 pilots. At the limit an empty fighter waits for an available pilot if everyone else is posted or stranded.
* Each battle with a launch and shots fired or damage sustained pays 10 XP, plus 2 per shot up to 10 and 5 for docking at least once. After a victory, withdrawal or defeat the campaign settles the awards once. Trial flights and ordinary uncrewed drones have no careers.
* Ranks start at 0, 25, 70, 145 and 250 XP. The next battle uses the promoted pilot’s rate when calculating weapon cooldown. Range, hull, payload and magazine size still depend on the aircraft.
* A lost fighter ejects a single capsule with its inherited 3D velocity and a separation impulse. The capsule brakes. A working carrier or escort can send one Ibis per active signal. The drone matches velocity and locks its arms. After capture it will divert if its original deck goes down. Capture secures the pilot even when the fight ends before touchdown.
* Missed beacons persist at their original location. There is no random death roll or oxygen timer. These survival rules and the promotion bonuses are balance choices for this build. The orbital sweep is an immediate campaign order with a skippable visual replay. In combat both vehicles move in the tactical simulation.

## Evidence

**Campaign.** In [the checkpoint run](captures/career.json) Echo reaches Lieutenant in the second battle, Lt. Commander in the third, Commander in the sixth and Captain in the eleventh. She finishes with 270 XP, 25 launches and seven rescues. The first rescue costs a day. Six pickups finish in battle. The driver services the carriers and aircraft, explicitly assigns Echo and reloads the portable save before each new sortie. Examples are earned through gameplay commands.

**Flight dynamics.** [The isolated sweep](captures/sweep.json) uses the normal 60 Hz update. It covers eight bearings, three carrier motions, five separations, three elevations, three launch speeds, and 24 further simultaneous losses across paired custom carriers. Each of the 1,104 scenarios reached its destination. All 1,848 capsules were picked up. A deck was disabled after dispatch in 264 cases. The other ship remained available. The latest clamp was at 7.867 simulated seconds and the last return at 26.517 seconds. Those are bounds for these controlled inputs. Real battles can end sooner.

**Browser checks.** [The run record](captures/runs.json) includes a real Saturn win, a defeat, an interrupted rescue, an older campaign, a new air wing, two overlapping ejections and a comparison across 17 viewport sizes. The guided battle issues normal flagship commands. No loss or XP award is injected. The paired emergency test triggers player controls at HUD transitions. The small-screen alert identifies the next SOS while retaining the tracked pilot’s status. Tap the crosshair to follow the other signal. An additional CSS sweep measured 3,825 header layouts, including widths down to 320 pixels and the extra controls for saved designs.

**Persistence.** The local cloud exercise used separate desktop and phone browser contexts, the real Worker handler, SQLite and simulated identities. Both clients read the same roster after four campaign writes. The suite also checked conflicts and account separation. The deployed owner-only service uses the same save validator. No test accounts were written to its production database. Private sync is accessed through the owner’s signed-in game. The public game and offline file save locally. The compact Page stores a separate checkpoint. Its preview completed the pilot loop and a portable-code round trip. Very large Page campaigns can exceed its storage budget. Use **Log → Save codes** to keep a copy.

**Visuals and access.** The campaign runs on Three.js r180 with a Canvas fallback. Chromium tested WebGL through SwiftShader and the fallback. Firefox and WebKit opened the standalone file with separate storage, including a reduced-motion pass. Phone tests used touch and viewport emulation. Performance on a physical phone remains unmeasured. The compact edition uses smaller world sprites, simplified 3D and text records. The full game adds portraits, rescue tracking and the orbital replay.

**3D assets.** Blender 4.3.2 imported the Kite capsule, Ibis drone and paired capture scene. Each mesh had colored, finite, nondegenerate triangles. The arm pivots stayed fixed 2.51 units apart and rotated 0.299 radians each. The combined scene uses an inspection animation with the same capture spacing as the game. The recorded walkthrough uses the player controls and sound in Chromium, advancing the browser clock at 24 frames per second. Capture speed depends on the test clock.

## Reproduce from the checkout

Use Node 24, Python 3 with Playwright, Chromium, Firefox, WebKit, Blender, ImageMagick and FFmpeg. Supply the executable location in `CHROMIUM` if needed.

```sh
npm ci
npm run build
npm test
npm run test:pilots
npm run test:maintenance
npm run test:wing
npm run test:examples
npm run test:pilots-browser
python3 tools/check-pilot-headers.py
npm run test:cloud
npm run test:page
npm run models:pilots
python3 tools/wing-record.py --pilots
python3 tools/pilot-review.py
```

The default review command checks accepted sources, captures and build hashes, then writes the board. To collect new evidence for a deliberate release, use the runs in `tools/pilot-review.py` with `EVIDENCE=scratch/pilots/<group>` and the corresponding `GAME_BROWSER` for direct-file checks. Save the compact run log as `scratch/pilots/pagefinal.log`. Inspect the results, then run `python3 tools/pilot-review.py --capture`. To package, run `python3 tools/wing-browser.py models` with its default output, then `python3 tools/pilot-package.py`. Use `GAME_BROWSER=webkit python3 tools/check-pilot-package.py` to exercise the extracted copy in offline mode. The game, guide and recording are included in the release download. A local package build includes the recording only if its file and hash match the recorded run.

## Playtest still open

The technical checks do not establish whether the risk feels right. In one run, press **B** immediately. In another, resume the drill without rescuing, and use **Pilots** after the battle. Check whether the player can find the signal, understand when the pilot is safe and distinguish the survivor from the replacement fighter. The next tuning decision is whether a one-day delay gives enough incentive to risk a pickup under fire.

No additional paid service was requested or purchased. One original portrait sheet used the available image-generation tool. The platform did not expose a per-generation cost.
