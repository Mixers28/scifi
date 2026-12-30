# Orbital Vanguard · Drift run

[Fly the exercise](https://mixers28.github.io/scifi/#drift) · [View the sequence offline](review.html) · [Check the measurements](checks.json) · [Inspect the components](parts.json)

[![A turn through the pass with the main drive off](captures/coast.webp)](https://mixers28.github.io/scifi/#drift)

## Try the maneuver

Open **Menu → Drift run**. The exercise uses a pristine copy of your flagship. The 65-second clock starts on movement. Retry or return to the bridge without spending materials, changing crew or advancing the date.

1. Hold **W** to reach the indicated speed, then release. On touch, **Start burn** cuts thrust at the goal. **N** or **Cut** cancels the current order and altitude hold.
2. Turn with **A/D** as you coast for a second. The white chevron follows the nose. The blue dots mark half-second intervals along the flight path.
3. **X** or **Flip & burn** turns the bow against your velocity and fires the main drive. The cross marks the predicted stop in clear space.
4. Tap **Approach** or fly alongside the rotating wreck. Hold within 64 game units of its surface with a velocity difference of at most 4 u/s for 1.6 seconds. A stationary ship will slip away.
5. Choose **Fly again** and angle toward the near rock. The contact countdown shows how soon the current path will intersect it. The contact message names the struck section. Only combat applies collision damage.

Campaign sorties start with camera-relative steering. **Helm** or **Y** toggles direct control. **W/S** apply main or reverse thrust. **A/D** turn, **↑/↓** pitch and **←/→** slide. **Shift** boosts the main drive. **E/Q** change altitude and **Z** returns to the plane. **V** cycles the camera, **Space** pauses and **Esc** opens flight options.

## Identical inputs on Leviathan-L

The comparison runs the public Flight simulation at 60 Hz against commit [`943488c6`](https://github.com/Mixers28/scifi/commit/943488c64a254e9102ec3e17749c046a8ab40ca4) and the updated build. A fresh carrier burns forward for 45 steps with no obstacles, coasts for 60 and brakes below 0.1 u/s. Independent runs sample the first boosted sideways order and 132 steps of forward thrust. For each contact, a carrier moving at 90 u/s approaches a stationary radius-45 rock on the X axis, first bow-on, then rotated 90°. Readings are from the first tick with an impulse.

| Measured quantity | Previous | Inertial flight |
|---|---:|---:|
| Unpowered travel in 1 s at 99 u/s | 99 u | 99 u |
| Speed lost in that second | 0 u/s | 0 u/s |
| First lateral acceleration with boost held | 116.7 u/s² | 31.02 u/s² |
| Boost spent on that first step | 0.6 points | 0 points |
| Speed after a 2.2 s main burn | 220 u/s | 290.4 u/s |
| Braking acceleration with the nose still forward | 26.33 u/s² | 0 u/s² |
| Time until main braking exceeds 70% | 0.97 s | 1.35 s |
| Time to stop from 99 u/s | 1.43 s | 2.08 s |
| Travel during that stop | 100.38 u | 168.28 u |
| Bow first · ship center to rock surface | 40 u | 66.52 u |
| Bow first · rock velocity along the approach | 0 u/s | 7.59 u/s |
| Broadside · ship center to rock surface | 40 u | 40.12 u |
| Broadside · rock velocity along the approach | 0 u/s | 6.39 u/s |

The original carrier already coasted. The largest handling change is how far it travels while turning to brake. Side jets now have less authority than the drive. A body can pass closer to a panel than to the bow. A loose asteroid takes some momentum and can change the next firing lane.

## Ship measurements

[Compare the Colossus panels and contact spheres](review.html#contacts) in the offline guide. The diagram uses a single orthographic render of the flight model. Each ring projects a 3D contact sphere through that camera. Use **Ship only**, **Previous** and **Current** to switch views. Projected overlap alone does not prove contact because the screen hides depth.

Each stop starts at 99 u/s with the nose pointing along the velocity vector, no cargo, no extra boost and clear space. Turn is time spent aligning before braking. Stop time includes the turn. The game uses local units and game seconds.

| Ship | Thrust (u/s²) | Turn (s) | Stop (s) | Travel (u) | Level error (u) | Worst of 10 poses (u) |
|---|---:|---:|---:|---:|---:|---:|
| Leviathan-L | 132 | 1.33 | 2.08 | 168.3 | 1.14 | 3.22 |
| Phalanx | 132 | 1.33 | 2.08 | 168.3 | 1.15 | 2.46 |
| Colossus | 99 | 1.33 | 2.33 | 180.7 | 2.20 | 2.33 |
| Nomad | 163.68 | 1.33 | 1.95 | 161.1 | 0.91 | 4.79 |
| Kite | 122.222 | 1.70 | 2.52 | 207.6 | 1.00 | 5.91 |
| Harrier | 147.826 | 2.28 | 2.97 | 258.3 | 4.52 | 6.06 |
| Prospect | 87.663 | 2.65 | 3.78 | 317.4 | 2.10 | 4.36 |
| Auriga | 129.237 | 4.47 | 5.23 | 479.2 | 1.36 | 4.44 |
| Longbow | 78.861 | 5.00 | 6.27 | 556.3 | 0.53 | 2.86 |
| Calypso | 68.365 | 3.72 | 5.17 | 438.8 | 0.69 | 4.07 |
| Breakwater | 60.468 | 5.00 | 6.65 | 575.2 | 0.22 | 3.57 |
| Javelin | 167.754 | 3.95 | 4.55 | 419.4 | 3.08 | 4.13 |
| Orrery | 92.18 | 5.00 | 6.08 | 547.3 | 1.27 | 4.43 |
| Vigil | 62.914 | 5.00 | 6.58 | 572.0 | 0.97 | 2.63 |
| Shearwater | 166.181 | 3.52 | 4.12 | 376.8 | 1.93 | 4.92 |
| Wayfarer | 110.924 | 2.33 | 3.23 | 274.3 | 2.71 | 4.67 |

The geometry check rotates the Three.js mesh, mounted guns and contact spheres into ten yaw and pitch combinations per ship. It compares the six faces of the axis-aligned boxes that enclose the model and the spheres. The columns show the largest face mismatch in level flight and across all ten poses. Light sprites and exhaust are excluded. Across 160 checks the worst error was 4.519 u in level flight and 6.059 u overall. This checks outer dimensions. A sphere can still extend into a gap between struts or miss a thin edge.

On the four stock carriers, the worst mismatch across the same poses fell from 13.036 u on the [earlier contact model](https://github.com/Mixers28/scifi/commit/dd333eadb087f3cfe23e5ef89835eaa05b724e53) to 4.786 u. A level check alone missed the tilted panel tips. The collision model now reads the same array positions and angles as the renderer. The Phalanx ring, Nomad side hulls and tapered bows have additional contact points. The measurements include every pose in degrees under `sweep.poses`, with corresponding errors under `sweep.hulls[].geometry.poseErrors` and `priorBounds.hulls[].poseErrors`.

## What ran

- **Simulation.** 202 tests passed with zero failures and zero skipped. The earlier build passed 181. The campaign replay reached the two-ship formation and the pilot replay reached Captain. Save formats stayed the same. Some earned outcomes changed because cover moves.
- **Course and work.** 48 guided runs on 16 hulls with input delays of 0, 50 and 120 ticks. Worst final velocity difference was 2.227 u/s. 48 jobs included mining, stationary salvage and moving salvage. Together these posted 0 impacts at or above 18 u/s. The separate contact exercises intentionally hit the rock.
- **Prediction.** 176 stops across the fleet, including pitch, spin, extra load and partial boost. Largest endpoint error was 0.0000 u. This measures agreement with the controller in unobstructed space. It does not validate a real spacecraft.
- **Browser.** 16 recorded control or layout cases in Chromium 156.0.8078.79, Firefox 153.0, WebKit 26.5. Chromium exercised WebGL with SwiftShader and the software fallback. The two 15-size sweeps tested controls and projected labels from 320 × 568 through 1440 × 900. WebKit and Firefox opened the local HTML file. A separate test ran the compact edition in the official local script-only host and verified a return to the chart with the test campaign unchanged. The cloud test used the local worker and isolated profiles.
- **Visual inspection.** Checked the coast, retrograde burn, rendezvous, warning, contact and portrait controls. The recorded WebGL run used synthetic keyboard and pointer input at 24 captured frames per second, 646 frames in 26.92 s, including the second pass. This is a capture setting. No hardware frame-rate claim is made.
- **Scope.** The local model integrates three axes of translation, yaw and pitch. Attitude stabilization is automatic. The camera can orbit freely. Roll is cosmetic. A powered return keeps the flagship in the mission area. AI vessels still use simpler guidance. Surface contact, spin, restitution and damage are approximations. The three-second warning assumes constant velocities and current attitudes. The strategic map retains its existing simplified orbits.
- **Playtest pending.** A person still needs to judge timing and readability on their own hardware. Try the same brake point with Leviathan-L and Breakwater. Can you tell when to turn without watching the speed number? Try the touch controls with two thumbs.
- **Cost.** No additional asset purchases or paid generation. Existing game art, procedural code, local simulation and recordings were used.

## Reproduce

Run from the repository root. The measured setup used Node v24.22.3, Three.js 0.180.0, Python 3.12.14, Playwright, Chromium, Firefox, WebKit, FFmpeg and ImageMagick. Set `CHROMIUM` to the browser executable if it is outside `/usr/bin/chromium`. Browser checks use temporary profiles. Only run the archive comparison with the baseline commit available.

```sh
set -e
npm ci
mkdir -p scratch/vector/base
npm run build
sha256sum dist/index.html page/orbital-vanguard.html > scratch/vector/release.sha
npm run build
sha256sum --check scratch/vector/release.sha
npm test > scratch/vector/finaltests.log
npm run test:examples > scratch/vector/examples-final.log
git archive 943488c64a254e9102ec3e17749c046a8ab40ca4 src examples package.json | tar -xf - -C scratch/vector/base
node tools/motion-compare.js scratch/vector/base > scratch/vector/old.json
node tools/motion-compare.js > scratch/vector/current.json
mkdir -p scratch/vector/rig/tools
git archive dd333eadb087f3cfe23e5ef89835eaa05b724e53 src examples package.json | tar -xf - -C scratch/vector/rig
cp tools/inertia-sweep.js scratch/vector/rig/tools/
node scratch/vector/rig/tools/inertia-sweep.js --stock-bounds > scratch/vector/prior-bounds.json
node tools/inertia-sweep.js > scratch/vector/final-sweep.json
npm run review:drift -- --overlay
EVIDENCE=scratch/vector/final-3d python3 tools/inertia-browser.py drill-phone drill combat
EVIDENCE=scratch/vector/final-lite python3 tools/inertia-browser.py layout-lite layout-combat-lite drill-phone-lite input-lite input-phone-lite menu-lite seed-lite combat-phone-lite drill-reduced-lite
GAME_BROWSER=firefox EVIDENCE=scratch/vector/firefox python3 tools/inertia-browser.py drill-phone-offline-lite input-lite
GAME_BROWSER=webkit EVIDENCE=scratch/vector/webkit python3 tools/inertia-browser.py drill-phone-offline-lite input-lite
EVIDENCE=scratch/vector/cloud npm run test:cloud > scratch/vector/cloud.log
EVIDENCE=scratch/vector/widget python3 tools/check-widget.py > scratch/vector/widget.log
npm run record:drift
npm run review:drift -- --collect
```

`npm run review:drift` alone regenerates this report and the local review board from the retained measurements and stills. The full movie and generated game stay outside Git. A fresh recording may differ by a few frames as the browser presents the button presses.

| Output | Bytes | SHA-256 |
|---|---:|---|
| Offline game | 16407154 | `0953229fca02b3f7f3df9ef8246fec409c1b1c54457c91f31e80adb3e8bcb15e` |
| Compact game | 262011 | `4218b2b034778a4a65dd0fcfd6fd02e0e1a7329b41be88958aa3f509abeccdb7` |
| Flight recording | 8535676 | `f9deb9ae946c915a7e42083235c3f8aaecc12042b78dd92e88b82c094e246a92` |
