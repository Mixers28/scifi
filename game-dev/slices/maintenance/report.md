# Wing Service · release 6.2

[Play the Saturn drill](https://mixers28.github.io/scifi/#wing-drill) · [Open the campaign hangar](https://mixers28.github.io/scifi/#wing-service) · [Review the captures](review.html)

After a win, retreat or defeat, the next battle starts with the surviving hull of each numbered craft. The hangar shows scorch marks on surviving craft and a transparent blueprint at an empty berth. A replacement uses the original frame, weapon, engine, equipment and paint. Use **A → Wing service** or select the service notice in Damage control.

## Try it

1. In the drill, rotate Peregrine 01. The hull reads 68/92. Select **Carrier → Repair** to spend one alloy and one day.
2. Select Shrike 01 at 16/50. **Shipyard → Repair** spends one alloy and one day.
3. Select the lost Shrike 02. Check **Use salvaged hull kits** and confirm **Rebuild**. A kit pays the two-alloy price of an interceptor at the yard. Two days pass.
4. Start a patrol, press **2** to launch and **K** to select a craft. **Follow** tracks it and **L** recalls the selection. Damage to carrier modules still affects the available launch ports.
5. Use **Menu → Reset drill** to compare the group orders. A yard can restore the wing in two days for four alloy or two alloy plus a kit. The carrier takes five days and six alloy before discounts. **Exit drill** returns to the original campaign.

## What changed

The campaign keeps an optional `airDamage` map indexed by carrier ID. Each entry records integer HP in flight and tail-number order. Zero reserves an empty berth. A pristine roster needs no entry, which keeps old campaigns compatible. Damage is validated before either ship in a formation commits. Equipment changes, removals and recycling cannot clear outstanding losses. Matching craft retain their own HP across reordering and repainting. Ship plans and practice flights contain only the designs.

At 35% hull or less, surviving craft are grounded between missions. A combat turnaround restores ammunition and some hull up to a limit set by preflight condition and hits taken during the battle. A hit normally reduces this limit by about a quarter of its damage. A repair rig reduces the share to about one eighth, rounded to the nearest HP with a minimum of one. A crew still patching a fighter at the end of a fight saves its actual remaining HP. Ammunition refills at the next mission.

Repairs use alloy from recovery or mines. Prices rise with damage and stay below a standard replacement at the same site. A replacement may also use one salvaged hull kit for a two-alloy discount. Kits are off by default. Order confirmation advances campaign time, income and raid deadlines. An operational carrier can work away from a port. An open yard accepts an offline deck. Standard strike drones, the independent Skirmish mode and campaign flight tests retain their previous behavior.

## Observations

The paired [simulation](captures/sweep.json) used identical starting saves, target priorities and launch times at Saturn. Both won in 23.4 seconds. On commit `a1fa75b`, the wing ended at 84, 20 and 0 HP and began the next battle at 92, 50 and 50. This release ended and restarted at 68, 16 and 0. This changes both field repairs and persistence. See the [orders and outcome](captures/saturn.json).

- The sweep ran all 1,458 equipment and paint combinations through enemy fire at Earth, withdrawal, save, reload and repair. A separate synthetic loss for every combination exercised both work sites and kit pricing in 2,916 rebuilds.
- In [browser tests](captures/runs.json), two fighters won at Earth, recovered 14 alloy and returned to the hangar. Chromium saved 79 and 84 HP. Buying one repair changed those values to 92 and 84 in the next engagement. Live input timing varies by browser. The deterministic comparison uses fixed ticks.
- Desktop and touch cases covered quotes, cancellation, single and batch orders, changing carrier, reloads, independent drill storage, Damage control and a real follow-up launch. Stress cases used a commissioned Vigil hull, all 16 craft missing and 14 kits. Fourteen layouts from 320 × 568 to 1920 × 1080 covered normal and crowded rosters. Testing the narrowest views prompted a shorter scrollable roster and a separate visible tail number on long names.
- The save handoff used the game Worker with local SQLite, simulated identities and two isolated browser contexts. A phone-sized client rebuilt only Shrike 02. The desktop read 68, 16 and 50 HP and the updated balance. A second client with a stale revision received 409. The compact Page ran inside a local sandbox with its state bridge. The [Page capture](captures/page.webp) shows the kit discount.
- A fresh Air Wing regression run covered all 13 browser cases, including export and the carrier plans. Blender 4.3.2 reimported Shrike, Peregrine and Osprey. Their GLB hashes, lengths, nine pivots per craft and triangle counts matched the previous release. The models had 6,432, 7,008 and 7,000 triangles respectively. The earlier Mars recovery drill, campaign and compact save exchange also passed.
- The prior carrier, fighter and hangar assets were reused. Wear uses projected, seeded surface marks. An empty berth uses edges from the fitted mesh. The rebuild motion uses the existing component pivots. Software rendering uses tinted geometry. Reduced motion skips assembly. The visible marks illustrate severity. Individual hit coordinates are not saved. See [parts](parts.json) and [checks](checks.json).

The full game and Page each built twice with identical SHA-256 hashes. The Page uses smaller versions of 16 existing environment sprites to stay within 256 KiB. Its largest observed checkpoint write was 4,657 bytes. The full game's planet and ship detail is unchanged.

## Reproduce

Run from the repository root with Node.js 24.22.3, Three.js r180 and esbuild 0.28.2. Browser checks used Python 3.12.14, Playwright 1.62.0, Chromium 156, WebKit 26.5 and Firefox 153. The simulation steps at 60 Hz. The 1280 × 800 film is a timed recording from the built game at 24 fps with offline Web Audio, captions and chapters encoded with FFmpeg 7.1.5. The film clock controls playback for capture, so its frame rate is not a performance measurement.

```sh
npm ci
npm run build
npm test
npm run test:examples
npm run test:maintenance
npm run test:wing
python3 tools/maintenance-review.py
```

Install Playwright and the corresponding browsers for these optional checks. Use `CHROMIUM` for a nonstandard Chromium executable.

```sh
EVIDENCE=scratch/maintenance/rc npm run test:maintenance-browser
GAME_BROWSER=webkit EVIDENCE=scratch/maintenance/rcwebkit python3 tools/maintenance-browser.py drill-phone-offline sortie-phone-offline yard-phone-offline
GAME_BROWSER=firefox EVIDENCE=scratch/maintenance/rcfirefox python3 tools/maintenance-browser.py drill-offline campaign-offline yard-offline
EVIDENCE=scratch/maintenance/rccloud python3 tools/cloud-browser.py
EVIDENCE=scratch/maintenance/rcpage python3 tools/check-widget.py
EVIDENCE=scratch/maintenance/prior npm run test:wing-browser
EVIDENCE=scratch/maintenance/prior npm run test:wing-glb
python3 tools/wing-record.py --maintenance
EVIDENCE=scratch/maintenance/prior python3 tools/maintenance-package.py
```

For the historical comparison in a checkout with the previous release, run the following.

```sh
mkdir -p scratch/maintenance/baseline-src
git archive a1fa75bb639f42cb90f89a1fc408d03bba8165a0 src/sol src/fleet.js src/icons.js tools/sol-tour.js package.json | tar -xf - -C scratch/maintenance/baseline-src
node tools/maintenance-sweep.js scratch/maintenance/baseline-src
```

## Scope

No paid assets or new services were purchased. The builds used existing project assets and the existing private save service. Automation and visual inspection covered the game. Physical-device frame rates and human playtesting remain unmeasured. The next balance test is to compare an early recall with repeated automatic launches during the same defense and ask whether the saved alloy changes the player's choice.
