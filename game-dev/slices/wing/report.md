# Air Wing · Flight test

**[Design and fly a small craft](https://mixers28.github.io/scifi/#wing)** · [Workshop](https://mixers28.github.io/scifi/#workshop/wing) · [Ready-to-fly blueprints](../../../examples/wing) · [Review board](review.html)

## Try it

Name the default fighter and assign it. Load Osprey under **Designs** and assign it too. Those two ships fill Leviathan-L. Choose **Test wing → Launch**. Watch the hull and ammunition bars fall. Select a row to follow that craft, then use **Recall**. It lines up on the carrier, closes its wings and docks. Wait until both bars are full and choose **Auto** for another pass. End the trial in the flight menu. The roster stays with the carrier.

![Fighter approaching a pair of launch bays](captures/docking.webp)

The map shortcut is **A**. During combat **K** folds the orders, **2** launches the flagship's available craft and **L** recalls the selected craft or group. Set a subsystem with **C**. Escort wings cycle automatically until recalled. Manually recalled craft stay on deck until ordered out again. A full loadout can be tested in the workshop without spending campaign resources.

## Decisions

- The original carrier study suggested compact craft under a practical pressure hull. The nine editable groups use tapered body sections, a glazed cockpit, retracting wings, two engine mounts, two weapon mounts and dorsal equipment. The center nozzle on the heavier variants stays on the fuselage.
- The user controls the design, carrier, attack target, orders and camera. Pilots handle steering and the approach. The physics step runs at 60 Hz. Weapons use the current target and actual projectile simulation. An engagement owns each craft's health, magazine, launch count and return state.
- The first assignment replaces the standard strike group. Emptying the roster restores the earlier behavior. Assignments cost no alloy. A library update never rewrites an embarked copy. Active berths follow functioning carrier hardware. A reserve assignment can fly after capacity is restored.
- Small craft stay lost until the next encounter. The assigned complement is replenished between engagements. The carrier keeps its actual damage. Saves contain design keys and counts, independent of live flight state. The private cloud game transfers committed changes. A saved roster on a draft stays with that draft until the carrier is commissioned or refitted.
- In the practice range the carrier holds its main battery, asteroids are cleared and simulated point defense stops targeting craft at the emergency withdrawal threshold. In live combat point defense can finish a badly damaged fighter. Time a jammer or disable enemy weapons before a pass.

## Observations

The previous [Flight Deck release](../flightdeck/report.md) launched eight-second strike waves. Its 130 tests all passed before work began. The new release passed 147 tests and all four example replay groups. Independent rebuilds matched both recorded hashes in [checks.json](checks.json).

The [sweep](captures/sweep.json) exercised 243 functional configurations with six liveries, distributed over 16 carrier layouts. Each of the 1,458 cases flew a full service loop. An early practice run lost 264 craft, making the docking exercise unreliable. Tuning return exposure and safe fire limits in training produced 243 manual recalls, 457 empty-magazine returns and 758 low-hull returns. The longest observed approach took 8.483 simulated seconds. An independent repeat produced the same trace digest. These are range outcomes. Survival in the campaign depends on enemy fire and orders.

Two commissioned carriers cycled 32 airframes simultaneously. The test checks exclusive lane occupancy, individual return to the correct parent and full repair and rearm before another launch. Other tests cut a port on approach, remove every port, preserve damage across a save, reject invalid kit data and exercise multiple in-flight orders. The existing flight deck sweep covered 448 module cuts and 2,437 checkpoints.

[Browser traces](captures/traces.json) include two launches by the same fighter with an intervening recovery. [Run details](captures/runs.json) cover WebGL and software rendering, orders during pause, a separate Earth campaign sortie, 16 viewport sizes, the three portable squads and a simulated cross-device save. The yard layout suites checked 84 classic and 128 freeform cases. The compact Page uses a group interface, software models and **Strike**, **Recall** and **Auto**. The full game adds individual follow controls, a flight range and editable model export.

[Blender imports](captures/models.json) verified length, separate mounting pivots, indexed geometry, normals, vertex colors and three materials. A repeated export yielded byte-identical GLBs. [Source record](parts.json) lists authored procedural parts and hashes. The detailed models are designed for editing and close inspection. At battle distance the game batches the solid surfaces and lights into two draws per small craft. Assemblies use intersecting mechanical parts and vertex colors. They are intended for real-time display, with no UV unwrap or print preparation.

## Reproduce

Use Node 24, Python 3, Playwright and Chromium. The recorded environment used Node 24.22.3, Python 3.12.14, Playwright 1.62.0, Chromium 156.0.8078.79, WebKit 26.5, Firefox 153, Three.js r180 and Blender 4.3.2. The clip uses FFmpeg and the installed project fonts.

```sh
npm ci
npm run build
npm test
npm run test:examples
npm run test:wing
npm run test:wing-browser
npm run test:wing-glb
npm run test:flightdeck-sweep
npm run test:recovery-sweep
EVIDENCE=scratch/wing/ports npm run test:ports
EVIDENCE=scratch/wing/cloud npm run test:cloud
EVIDENCE=scratch/wing/page npm run test:page
EVIDENCE=scratch/wing/page YARD_WORK=scratch/wing/yard python3 tools/yard-browser.py layout
EVIDENCE=scratch/wing/page YARD_WORK=scratch/wing/foundry python3 tools/foundry-browser.py layout
GAME_BROWSER=webkit EVIDENCE=scratch/wing/webkit python3 tools/wing-browser.py design-phone-lite flight-phone-lite
GAME_BROWSER=firefox EVIDENCE=scratch/wing/firefox python3 tools/wing-browser.py design-phone-lite flight-phone-lite
python3 tools/wing-record.py
python3 tools/wing-review.py
```

The recorder steps the browser clock at 24 frames per second and sends game sound to an offline audio context. It uses the same game build, the on-screen half-speed control for launch and docking, and adds captions below the play area. This is an illustration of play, separate from any estimate of device speed. The board generator reads the checked-in records and checks source hashes before rebuilding the gallery. The Page test produces the save files used by the yard layout tests.

No additional purchases, generation services or new third-party assets were used. Device sizes and touch input were emulated. Cloud round trips used test identities and a local database. Hardware performance, battery use and human playtesting remain unmeasured. A useful next test is whether a new player can recall one damaged fighter on a phone while leaving the rest of the wing in combat.
