# Orbital Vanguard 6.5 · Orbital flight

[Fly the lunar route](https://mixers28.github.io/scifi/#orbit) · [Navigation controls](../../../README.md#fly-an-orbital-intercept) · [Gallery source](review.html) · [Measurements](checks.json) · [Asset sources](parts.json)

[![Flight school showing the departure, lunar pass, flip and moving target](captures/course.webp)](https://mixers28.github.io/scifi/#orbit)

## Try two flights

Choose **Launch flight** with the opening Earth → L1 Array course. The green diamond follows the port. The cross marks its predicted position at rendezvous. The carrier steers through the early burns and coasts around Luna. **Next event** steps through the pass. The amber diamond marks when you need to start the final turn.

1. At **Flip now**, tap **Flip & burn** or press **X**. Watch the bow rotate while the ship still carries its earlier velocity. Confirm the port range and relative speed on the result screen.
2. Repeat with **Coast instead**. Compare the forecast miss distance with the result. On another attempt, cut guidance with **N**, make a short burn and use **R** early enough to recover. Replot uses the current position, velocity and heading.

In the campaign, select a reachable destination and press **G** or choose **Plot course → Plot intercept**. **Dock** commits the day, alloy, discoveries and log through the existing travel action. Before docking, leaving a flight, missing, colliding or reloading returns to the previous checkpoint. Practice is separate. The quick travel command remains available.

## What changes in flight

The previous build (0402faa) drew a strategic transfer curve. The local helm already supported inertia. Plotted travel now integrates a test ship in a moving gravitational field. The orbital plane uses kilometres, seconds and km/s. In the frame of a planet, the model subtracts each secondary body's acceleration at the origin, including the Sun. A local turnaround and a high-port solar transfer use different reference frames.

The solver chooses two finite burns per powered leg. For a flyby, it starts at a selected closest approach and integrates both ways with the drive off. It solves the inbound and outbound burns around that coast. A check against a smaller integration step filters sensitive solar solutions. During playback the navigator integrates the actual commands again. A premature cutoff changes the ship's state. If the available thrust and time allow, a new solution starts there.

A matching position alone cannot capture the port. The game requires a position error of at most 1 km and a velocity difference of at most 1 m/s. A moving-surface crossing ends the attempt. Hull turn ratings affect the time needed to swing around. In the 16-hull test the turn took 135 to 500 simulated seconds. Zoom, camera, time compression and engine-glow art have no effect on the solution.

## Measured outcomes

The baseline ran 202 tests. The new suite passed 215, including 13 orbital tests. Both editions rebuilt byte for byte. The independent checks used the following experiments.

| Experiment | Observation |
| --- | --- |
| One circular orbit at a 14,000 km radius with 500 integration steps | After 16,485.53 s the ship closed within 0.097 m. The largest fractional radius and speed changes were both below 0.000000002. |
| Direct transfer, each ordered pair of 21 locations at day zero | All 420 reached the moving port. Availability locks were set aside for this planner test. The campaign tests separately enforce them. |
| Later dates, one per ordered pair with the standard engine | All 420 direct routes worked. Of 406 sampled assists, 393 worked immediately and 13 required a delay. All 13 worked with a different listed launch date. |
| Flyby controls on Luna, Io and Venus | All 900 combinations reached the port. Each route used 15 launch dates, five altitudes, both pass sides and both engine settings. |
| Default carrier at the lunar flip | Start the 178° turn at T+ 2d 10:55:06. Allow 135 s to rotate. Ignoring the turn misses by 48,485 km. |
| Engine effort for Earth → Saturn | Via Venus the trailing pass uses 326.08 km/s of powered Δv over 255 campaign days. The direct solution uses 342.24 km/s over 205 days. |
| Try the same flight with a different approach | At 608 km over Luna the trailing and leading passes change speed in the Earth frame by +0.53 and −0.66 km/s. The lunar detour requires more powered Δv than the direct L1 trip. |

Each row below uses the same positions, velocities, entry time and duration for its two calculations. The last column suppresses just that body's gravity. A second calculation used an independent four-stage Runge–Kutta integrator with 8,000 steps per encounter, the same prescribed body orbits and a separate force evaluation. It matched the changes within 1 m/s and the minimum altitudes within 1 km.

| Body | Frame | Side | Altitude, km | Speed change, km/s | Without that body, km/s |
| --- | --- | --- | ---: | ---: | ---: |
| Luna | Earth | Trailing | 608 | +0.533 | −0.076 |
| Luna | Earth | Leading | 608 | −0.659 | −0.049 |
| Io | Jupiter | Trailing | 638 | +0.993 | −0.604 |
| Io | Jupiter | Leading | 638 | −2.207 | −0.613 |
| Venus | Sun | Trailing | 2,118 | +5.715 | −0.296 |
| Venus | Sun | Leading | 2,118 | −6.262 | −0.251 |

**Interpretation.** The capture test measures agreement with the game's own discrete model. Halving the timestep while holding the burn commands fixed changed the most sensitive direct arrival by about 6,455 km on the 6.053-billion-km Bennu → Pluto span, about 0.000107%. This limits the physical precision of extreme solar transfers. The model is unsuitable for real mission planning.

## Presentation and scope

The full game renders the fitted carrier with the shared Three.js model, including the gun mounts on custom hulls. A fitted portrait is available without WebGL. The chart enlarges planets and hulls. **Flyby** uses a moving origin and the real model radius. The six new moon and dwarf-planet disks were rendered from the game's globe shaders. Underlying surface and sky maps are adapted from [Solar System Scope](https://www.solarsystemscope.com/textures/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). See [asset credits](../../../assets/NOTICE.txt).

The planet and moon paths are prescribed, circular and coplanar. The model omits mutual orbital perturbations, inclinations, atmosphere, fuel mass changes and full three-dimensional navigation. Local legs can include staging. Solar journeys start and end at high ports, with a local shuttle connection for moons. Campaign travel time and fast-burn cost use game rules. Engine Δv is a comparison of propulsive effort. Battles stay in the existing local inertial frame.

## Verification

- A clean checkout of the staged files, a fresh dependency install and a rebuild reproduced both binaries, then passed all 215 tests.
- The first automated campaign lost the last battle at Pluto with a Phalanx. The orbital replay flew the lunar intercept at L1 and spent its earnings on beam research and a Colossus before that battle. It won, visited all 21 locations, unlocked all nine technologies, owned four carrier classes and reloaded the final save after 69 actions. Individual battles depend on orders and timing.
- The browser cases cover the live controls, 14 layout sizes, keyboard, touch, zoom, the unpowered pass, the cue, an early arm, a missed turn, replot, pause, departure search, practice isolation and a fitted Calypso campaign checkpoint. Chromium tests include a two-finger gesture and software rendering. Firefox covers desktop controls. WebKit covers the standalone file and touch layouts. The managed Chromium installation blocks file URLs, so its tests use loopback HTTP. In flight school, Pluto → Mars via Mercury with a 30-day delay produced a blocked intercept. The date comparison disabled that row. Changing to immediate launch produced a successful rendezvous.
- The compact Page uses the same integrator and simpler graphics. Its tests exercise the host's script-only frame with sample states, check that practice makes no writes and confirm that a dock writes one checkpoint. The cross-device test uses the real save handler with local SQLite and simulated accounts. Calypso missed a lunar intercept on desktop, retried and docked. The miss made no write. Docking created one revision, and a fresh phone context exported the identical L1 Array campaign.
- The movie uses actual gameplay at 24 frames per second with the rendering clock controlled for capture. A caption strip sits below the original play area. Capture speed does not establish a hardware frame rate.
- The [brief](brief.json) lists the hypothesis, assumptions and reference build. The [records](checks.json) identify the tested binaries and tool versions. No additional paid services were used. Physical phones and player feedback are pending. A useful next playtest is to see whether a first-time pilot can distinguish the flip deadline from ignition and recover a deliberate coast without a hint.

## Reproduce

Start at the repository root with Node 24, Python 3.12, Playwright 1.62 and installed Chromium, Firefox and WebKit. Set `CHROMIUM` to your Chromium executable if needed. The optional gallery collection uses ImageMagick 7 and FFmpeg with drawtext. The Page harness uses the Visualize render script at `scratch/viz/scripts/render.py` when available. It reports a local mock if absent.

```sh
npm ci
mkdir -p scratch/orbit
npm run build
OUT=scratch/orbit/reproduce npm run build
cmp dist/index.html scratch/orbit/reproduce/index.html
cmp page/orbital-vanguard.html scratch/orbit/reproduce/orbital-vanguard.html
npm test >scratch/orbit/units.log
npm run test:examples >scratch/orbit/examples.log
node tools/orbit-sweep.js >scratch/orbit/sweep.json
node tools/orbit-sweep.js >scratch/orbit/sweep-repeat.json
node tools/orbit-sweep.js --windows >scratch/orbit/windows.json
node tools/orbit-sweep.js --epochs >scratch/orbit/epochs.json
python3 tools/orbit-globes.py --verify >scratch/orbit/art2.log
EVIDENCE=scratch/orbit/final python3 tools/orbit-browser.py phone desktop-layout manual campaign
EVIDENCE=scratch/orbit/blocked python3 tools/orbit-browser.py obstructed obstructed-phone-lite
EVIDENCE=scratch/orbit/final-touch python3 tools/orbit-browser.py campaign-phone manual-phone-lite phone-lite
EVIDENCE=scratch/orbit/final-gecko GAME_BROWSER=firefox python3 tools/orbit-browser.py desktop-layout manual
EVIDENCE=scratch/orbit/final-webkit GAME_BROWSER=webkit python3 tools/orbit-browser.py phone-offline campaign-phone manual-phone
EVIDENCE=scratch/orbit/compact python3 tools/check-widget.py
EVIDENCE=scratch/orbit/compact ORBIT_ONLY=1 python3 tools/check-widget.py
EVIDENCE=scratch/orbit/cloudtest npm run test:cloud
EVIDENCE=scratch/orbit/exchange npm run test:orbit-cloud
EVIDENCE=scratch/orbit/solcheck python3 tools/sol-browser.py --orbit
npm run record:orbit
npm run review:orbit -- --collect --package
```

Use `npm run review:orbit` alone to regenerate the gallery from the checked-in measurements. The `--offline` option embeds the screenshots in one file. The `--package` option also exports the matching game, movie and a ZIP with the guide linked to local practice. A different graphics stack may bake slightly different disk textures. Verify the supplied assets before choosing to regenerate them.
