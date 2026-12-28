# Orbital Vanguard · Recovery

[Fly the Mars drill](../../../dist/index.html#recovery) · [Open the flight board](review.html) · [Controls and rules](../../../README.md) · [Service models](../../../models/recovery/README.md)

## What changed

Campaign damage stays with each hull through victories, withdrawals, defeats, reassignment and saved games. The fitted blueprint retains the missing sockets. A surviving drone bay can service a different ship. Emergency towing moves the whole convoy to a reachable visited yard and advances the strategic clock. At the yard, select a connected gap and fit a stored module or fabricate the original. Replacing a propulsive or combat module changes what the next flight can do.

The drill starts on day 74 and uses a separate practice state. Select the damaged pressure sphere at section 17, then **Deploy drones → Tow to Earth → Fit Torch cluster → Return to Mars**. In a normal campaign, use **D** on the map, **I** for a combat repair priority and **3** to launch repair drones. A field order costs one alloy and one campaign day. A tow and a reserve rebuild take campaign time without charging alloy or cores. A reserve rebuild still uses available matching spares. Scheduled raid deadlines and production continue.

## Observed flights

- Withdrew from Mars with a damaged sphere and solar array, plus a missing drive at section 18. Drones brought Calypso from 1,889.32 to 2,119 hull points. Fractional health persists in the simulation. The HUD rounds current HP and gains up independently, so their displayed difference can be off by one.
- The drive stayed offline at full hull. The 30-day tow finished on day 105. One intact Torch cluster was fitted on day 106 at zero alloy cost. Thrust went from 14 to 92. The next Mars battle opened at 2,119 HP. The [seven checkpoints](../../../examples/recovery/README.md) include a victorious return with fresh damage.
- On an Earth patrol the carrier entered combat at 874 of 1,200 after wreck recovery and a reload. A separate forced defeat from 0.9% hull tested a cashless rebuild. A staged Luna outpost exercised a tow with two wounded ships.
- Two continuous browser campaigns finished with 21 sites, nine research projects and ten victories each. Classic ships took 69 route actions and 16 service or tow orders. Pioneer took 67 actions plus 9 orders. Its final hull carried 22 modules. The recorded saves use test profiles.
- Two further fixed-input simulations used the same game logic with different research priorities.

| Route | Final day | Service orders | Alloy spent on service | Tows |
|---|---:|---:|---:|---:|
| Kinetic | 1061 | 18 | 24 | 2 |
| Energy | 1063 | 17 | 23 | 2 |

## Section-by-section recovery

Started from a research-complete checkpoint with extra supplies, placed each ship at Earth, bypassed shields and forced a direct hit on one module at a time. The command-core case caused a defeat. Each other hit was followed by withdrawal. One copy of each hurt ship was rebuilt by reserve crews with zero starting materials. On the second copy the yard restored one reachable section at a time and repaired remaining hull damage. Saved and restored both formats after each replacement. Each next flight had to match the same layout, health and thrust, without creating spare stock.

There were 369 hits, 888 individually fitted replacement sections and 2,012 save comparisons per format. Largest loss includes the piece hit and excludes total command-core destruction.

| Plan | Sections | Largest loss |
|---|---:|---:|
| Auriga | 25 | 7 |
| Harrier | 15 | 2 |
| Kite | 7 | 4 |
| Longbow | 48 | 5 |
| Pathfinder | 9 | 2 |
| Prospect | 17 | 5 |
| Breakwater | 44 | 3 |
| Calypso-II | 20 | 5 |
| Calypso | 18 | 10 |
| Javelin | 43 | 3 |
| Orrery | 41 | 2 |
| Magpie | 8 | 2 |
| Pioneer-I | 8 | 2 |
| Pioneer-II | 12 | 2 |
| Pioneer-III | 14 | 1 |
| Pioneer-IV | 22 | 3 |
| Calypso-Torch | 18 | 10 |

## Interchangeable salvage

For an independent test, the same yard received a staged wreck containing one of each unlocked, nonstandard weapon, drive and drone bay. The test used normal recovery orders and repeated the experiment on all 17 custom plans and all four classic frames. It removed each piece of equipment in turn, tried every item in the crate and compared the result to the flight model. Every successful repair spent one compatible spare and zero extra alloy or cores. A second press could never fit a second copy to an occupied mount. All rejected jobs left the entire campaign unchanged.

| Outcome | Attempts |
|---|---:|
| Weapon fitted | 158 |
| Drive fitted | 151 |
| Drone bay fitted | 152 |
| Wrong mount | 936 |
| Insufficient power | 7 |
| Total | 1,404 |

## Test conditions

112 automated tests passed with zero skipped. The working baseline had 98. Chromium 156.0.8078.79 ran on the shared Linux Cloud computer. Firefox 153.0 and WebKit 26.5 loaded the standalone drill at file URLs with HTTP and HTTPS blocked. Phone sizes simulated touch. The compact fragment ran in a script-only local host. A saved OV1 profile crossed from the full game into the compact edition, was serviced, saved, reloaded and transferred back. The drill made no writes to the hosted campaign. Profile changes between editions require manual save codes.

The Page resolves service actions immediately. The full game animates jobs after committing the order. Use Skip to jump to the result. Reloading cannot charge a completed order again. Live battles save their outcome when resolved. Closing a tab during an unfinished fight restores the last checkpoint.

The captioned video is a 44.958-second browser capture. A stepped game clock and 24 fps encoding allow software rendering to finish. The Blender shot is a separate, editable illustration with a compressed timeline. The accompanying stills come from the reopened 264-frame scene in Blender 4.3.2.

### Timing

Measured at 1280 × 720 and device pixel ratio 1 in Chromium. WebGL reported `ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)`. The fallback used Canvas 2D. Each row is one live-clock job. Timing measures intervals between requested display callbacks, excluding the click and return to inspection. Peak WebGL calls and triangles count the inspection canvas. Timing includes instrumentation overhead. The readings do not predict hardware-accelerated desktop or mobile performance.

| Renderer | Action | Intervals | Median ms | p95 ms | Mean fps | Peak draws | Peak triangles |
|---|---|---:|---:|---:|---:|---:|---:|
| webgl | Drone flight | 31 | 83.4 | 133.3 | 11.3 | 46 | 88888 |
| webgl | Tow | 48 | 83.4 | 116.6 | 11.7 | 42 | 89276 |
| webgl | Engine fit | 19 | 116.6 | 150.0 | 8.5 | 48 | 106512 |
| canvas | Drone flight | 111 | 33.2 | 33.4 | 38.5 | — | — |
| canvas | Tow | 145 | 33.3 | 50.0 | 34.1 | — | — |
| canvas | Engine fit | 99 | 33.3 | 33.4 | 38.1 | — | — |

## Reproduce

Use Node v24.22.3, Python 3.11 or newer, the locked npm dependencies and current Playwright browsers. Building the library also needs FFmpeg with libwebp. See the main [README](../../../README.md) for optional Blender, recording and compact host dependencies.

```sh
npm ci
npm run build
npm test
npm run test:examples
npm run test:recovery-sweep
node tools/sol-tour.js --recovery
node tools/sol-tour.js --recovery --energy
npm run test:recovery-browser
npm run test:recovery-offline
npm run test:page
npm run test:campaign
npm run test:career
npm run test:recovery-perf
npm run build:library
npm run test:library
npm run test:rebuild
npm run review
```

Use `npm run review` to check the included observations against the shipped files. When repeating tests without the optional walkthrough movie, keep the original release evidence and direct new runs to a different EVIDENCE directory. Rerendering Blender or recording a different playthrough changes those assets. Renew the matching evidence before packaging a different build.

- Full build SHA-256 `e605a63907c803de10cefb046b214cef80eda8195500fdcce2c7dfb51483cee1`
- Page SHA-256 `617dcd451ed642eb4abafc89670a394bad18902557c5b18d23256123324c04d5` (259,102 bytes)
- [Components and accepted sources](parts.json) · [Observed checks and evidence](checks.json)
- Additional paid asset, generation or API services used for Recovery cost $0. Cloud compute and subscription use were not separately metered. Map credits are in [NOTICE](../../../assets/NOTICE.txt).

## Player check still open

Try a fresh recovery drill with the sound on, then reset and try the other engine. See whether the color, shape and status text make it clear why a full hull still cannot fly. Check whether the repair order is readable and tappable on a physical phone. From the campaign, decide whether a 30-day tow is worth a looming raid. The next small experiment is to compare these choices with a saved alternate repair order. Pacing and enjoyment need player feedback.
