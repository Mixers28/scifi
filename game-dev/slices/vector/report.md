# Orbital Vanguard 7.0.0 · Flight report

[Fly the Earth drill](https://mixers28.github.io/scifi/#ambush) · [Fly Earth to L1](https://mixers28.github.io/scifi/#orbit) · [Controls](../../../README.md#intercept-a-fleet) · [Measurements](checks.json)

![The approach plotted over Earth](captures/orbit.webp)

## Try this pass

Choose **Above**, **38°** and **Stern sweep**. Switch to **Edge on** to see height relative to the enemy plane. Launch and use **Next event** to reach the flip. Press **X** at the hold. Finish braking and engage. While you are hidden, press **Space** and queue a salvo and a strike. Repeat from **Below** with **Cut early**. Compare the direction and magnitude of the speed beside your altitude. The exercise leaves your career unchanged.

On the default Earth run, gravity turned the unpowered velocity vector by **102.8°** before braking. Earth blocked the fleet's line of sight for **24 min 49 s** of simulated time. The two fully braked approaches reached **+117.9 km** and **-117.9 km** relative to the enemy plane. Removing gravity during that coast put the ship **16,437 km** away from the burn point.

**Timing tip.** With no further orders in the default drill, cutting thrust at the first safe opportunity put the carrier across the plane after **5.05 combat seconds**. The patrol still needed **0.61 seconds** to reacquire it. Completing the burn gave a slower crossing at **8.68 seconds**, after detection. The sweep checks both directions. Boost and early hits can change that timing.

![Carrier and fleet at contact](captures/entry.webp)

The desktop captures below use a steeper 60° approach and a lower pass after showing the default plot. The recording keeps the 38° approach and completes the full burn.

## How the simulation works

- The orbit solver propagates three position and three velocity components in kilometres and seconds. The bodies follow inclined circular paths. Forces include the acceleration of the chosen origin. A swept surface test catches crossings between samples.
- For fleet approaches the planner chooses a staging orbit by reverse integration from the requested encounter. The carrier and patrol then fly forward. The ship turns without thrust, brakes over a finite interval and may shut down early. A missed crossing requires a new approach. A planet must physically block the sight line to provide cover.
- The battle frame translates with a freely falling reference. Its axes stay fixed at contact. Both the leader and the carrier convert into that frame. The simulation subtracts the reference acceleration, so free projectiles, ships, fighters, debris and ejection pods feel the difference in gravity across the formation.
- The dashed paths predict eight combat seconds of free fall. New thrust, guidance and impacts can take a ship off that forecast. An aft entry after cover delays detection for up to 5.8 combat seconds. A hit, proximity or boost can end that advantage.
- The game stages each intercept at a hostile site. It uses scripted celestial orbits, a compressed combat clock, enlarged ship models and a bounded tactical sector with automatic return thrust. The enemy formation is local to the encounter. Planetary atmospheres, mutual forces between massive bodies, finite propellant and uninterrupted interplanetary pursuit are outside this model. The compact Page uses the same integration and a smaller set of route controls.

## Measured checks

| Check | Observed result |
| --- | --- |
| Node | 235 passed, no failures or skips. Includes swept hits, orbit closure, tilted and retrograde motion, manual pitch and replanning, transfer and sensor timing. |
| Fleet planner | 532 combinations at 19 gravity wells, each flown with a full burn and an early cutoff. 42 later campaign entries, 16 hulls and 10 hostile formations. |
| Independent comparison | A 4096-step Runge–Kutta integration independently sums the same attracting bodies in six cases. The Earth coast differed by 0.626 mm at brake ignition. |
| Coordinate conversion | Worst round trip for carrier or lead contact was 3.64e-12 km in position and 1.78e-15 km/s in velocity. These measure conversion error only. |
| Combat | 18 scripted victories in the gravity of Earth, Luna and Jupiter. Direct approaches and hidden stern entries exercise both signs of altitude and level flight. |
| Moving ports | 420 ordered pairs on the opening date, 900 additional departure windows, 24 banked assist checks. At later epochs 420 direct plans and 406 assists completed. 7 assists needed a later date. |
| Resolution | Halving the integration step changed the worst opening transfer by 0.000055% of its span. The 1 km and 1 m/s docking tolerances apply to the game's own integrator. |
| Units | A separate Bennu run checks speed below 1 cm/s and altitude in metres. Saturn and Io exercise the fully rendered approach and battle on larger bodies. |
| Desktop and touch | Chromium WebGL and Canvas runs. 20 browser scenarios including local-file launches in WebKit 26.5 and Firefox 153.0. 14 viewport sizes include 320 × 568 and landscape. |
| Campaign | 69 actions, 21 locations, no outbound requests or recorded page errors. Separate career intercepts settle and persist through reload. |
| Save tests | A simulated account moved a fleet checkpoint and a port arrival to a fresh phone context. The official local script-only host ran the compact flight exercise and a career encounter. No player account was used for these tests. |
| Build | Two fresh builds of each edition were byte-identical to their respective release files. |
| Recording | 1181 frames at 24 fps, 49.2 seconds. Browser input on a controlled clock with game audio and a caption strip. |

These are scripted checks on Linux with software rendering and emulated touch. The clip uses a controlled simulation clock. Physical device performance and human playtesting are pending. The next playtest is to ask a pilot to approach from below and choose the steeper crossing without advance instructions, then ask what told them they were behind the fleet.

## Build and reproduce

node v24.22.3, python 3.12.14, playwright 1.62.0, chromium 156.0.8078.79, three 0.180.0, esbuild 0.28.2. The browser rig needs Python Playwright, Chromium at `/usr/bin/chromium` or `CHROMIUM`, and Playwright WebKit and Firefox. The gallery uses ImageMagick. Recording requires FFmpeg with drawtext. No new paid services or generation credits were used.

```sh
npm ci
npm run build
logs=scratch/vector/finalqa
mkdir -p "$logs"
npm test > "$logs/tests.log"
npm run test:inertia
npm run test:examples
node tools/vector-sweep.js > "$logs/sweep.json"
node tools/orbit-sweep.js --windows > "$logs/windows.json"
node tools/orbit-sweep.js --epochs > "$logs/epochs.json"
EVIDENCE="$logs" npm run test:rebuild
EVIDENCE="$logs/controls" python3 tools/vector-browser.py quick-touch-phone-lite hud-layout-cut-lite quick-touch-phone manual-cut-lite manual-phone-lite campaign-layout-lite campaign-phone-lite desktop-layout phone
EVIDENCE="$logs/wells" python3 tools/vector-browser.py hud-quick-bennu-lite quick-saturn quick-below-io
GAME_BROWSER=webkit EVIDENCE="$logs/offline" python3 tools/vector-browser.py offline-webkit offline-phone-webkit
GAME_BROWSER=firefox EVIDENCE="$logs/offline" python3 tools/vector-browser.py offline-firefox offline-phone-firefox
EVIDENCE="$logs/offline" python3 tools/orbit-browser.py desktop-layout-lite phone-lite manual-lite campaign-lite
EVIDENCE="$logs/campaign" python3 tools/sol-browser.py --orbit
EVIDENCE="$logs/exchange" npm run test:vector-cloud
EVIDENCE="$logs/exchange" npm run test:orbit-cloud
EVIDENCE="$logs/compact" python3 tools/check-widget.py > "$logs/compact.log"
EVIDENCE="$logs/compactCareer" npm run test:vector-page >> "$logs/compact.log"
VECTOR_TAKE="$logs/movie" npm run record:vector
npm run review:vector -- --collect --package
```

Run `npm run review:vector` alone to regenerate this report and the local [review board](review.html) from the stored records. [Parts](parts.json) lists pivots, source files and hashes. [Brief](brief.json) records the starting version, hypothesis and acceptance criteria.

| Build | SHA-256 |
| --- | --- |
| Standalone | `8766689cf7fbaf961b339e6f670a3905fa41540258c5f5beca3f87ed1f891703` |
| Compact | `9432cc855b89b9a8840dd2ac4f5b418343839ab8e8868407084aa59e4e4b1063` |
| Recording | `385643b9b7347f317aa8b16f9059e26436acb7f3d58f763f49fc3ec60673596d` |

## Flight gallery

**Read the plane** — The ribbon drops from the carrier path to the enemy orbital plane.

![Read the plane](captures/side.webp)

**Coast in cover** — The planet obscures the carrier while the fleet keeps moving.

![Coast in cover](captures/masked.webp)

**Turn before thrust** — The clock waits for the flip command. Velocity persists through the turn.

![Turn before thrust](captures/flip.webp)

**Choose a crossing speed** — Compare an early shutdown with the rest of the braking burn.

![Choose a crossing speed](captures/cutoff.webp)

**Check the separation** — Close view uses the same screen directions as the opening battle camera.

![Check the separation](captures/contact.webp)

**Commit the attack** — Direct a salvo and launch a strike while the formation closes.

![Commit the attack](captures/engaged.webp)

**Repeat the drill** — Retry preserves your approach choices. Practice leaves the campaign untouched.

![Repeat the drill](captures/result.webp)

**Fight for the campaign** — The bridge intercept ends in a persistent combat result.

![Fight for the campaign](captures/return.webp)

**Pass underneath** — Preview a negative entry height in portrait.

![Pass underneath](captures/phone.webp)

**Pick a ship** — A tap switches the lock from the lead interceptor to the missile boat.

![Pick a ship](captures/lock.webp)

**Lightweight renderer** — The same tap picks the same boat without WebGL.

![Lightweight renderer](captures/lite.webp)

**Compact edition** — The Page flight school uses a smaller chart and the shared flight calculation.

![Compact edition](captures/compact.webp)

**Dive over Saturn** — A change of primary replots the trajectory and changes the braking speed.

![Dive over Saturn](captures/saturn.webp)

**Rise toward the patrol** — A low arrival at Io starts below the fleet plane with an upward velocity.

![Rise toward the patrol](captures/io.webp)

**Bank around Luna** — An inclined gravity assist on the port route to L1.

![Bank around Luna](captures/bank.webp)

**Miss and retry** — A coast past the braking cue fails to match the fleet.

![Miss and retry](captures/miss.webp)

Solar System Scope • CC BY 4.0 • https://www.solarsystemscope.com/textures/. Adapted sky and surface maps. [Art notices](../../../assets/NOTICE.txt).
