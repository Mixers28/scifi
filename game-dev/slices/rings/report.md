# Into the Rings

**31 December 2026 · Full game · Ready for playtest**

## Why Saturn

[Orbital Vanguard 7.0](../vector/report.md) lets a commander follow a [fighter](../wing/report.md) and plan a fleet intercept. The player chose exploration and direct fighter control together, then accepted the recommended first expedition. The question for the first playtest is whether a pilot who sees a gap in the wreck wants to break course and fly through it. Watch where the pilot goes before giving directions.

## First flight

Choose **Menu → Into the Rings**, press **R** on the map or open `dist/Into-the-Rings.html` after `npm run build:rings`. The [flight controls](../../../README.md#into-the-rings) also appear under **?** on the deck. Take the demonstration carrier or a practice copy of the current flagship. Pick a fighter, launch, steer from a chase camera and explore Saturn's rings at your own pace. Follow a survivor's distress signal, search the wreck for a recorder and decide whether to slip past or fight the sentries guarding salvage. Bring finds back to the carrier. Repair, rearm and relaunch. A lost fighter leaves its unreturned finds in the field.

## Decisions

- The player accepted a practice expedition first. Leave the career, workshop, pilot roster and cloud checkpoints untouched. Keep discoveries in the current session across launches. Leaving or resetting the expedition ends that session.
- Use the existing carrier and craft models, local artwork, flight equipment, sound controls and standalone build. Keep the compact Page independent.
- Use direct flight with momentum, chase view, an optional approach assist and assisted docking. Offer keyboard and touch controls. Combat is optional. There is no mission clock or forced exit.
- Start with one explorable wreck in one local sector. A persistent economy, cockpit interiors and interplanetary pursuit remain outside this playtest.

## Verification

| Check | Result | Evidence |
| --- | --- | --- |
| Pick any order and relaunch | Passed | `node --test tests/rings.test.js` covers six orders with each of three starter craft. It also checks steering, boost, impacts, targeting, stealth and loss. |
| Fly a borrowed design | Passed | `node tools/rings-sweep.js` returned all 243 equipment combinations with all three finds, without firing. Paint has no effect on flight. |
| Recall after free flight | Passed | The same sweep returned all 1,200 starting positions and velocities with sentries off. Three needed repairs after an impact. |
| Fly through both ends | Passed | The Chrome desktop run in `npm run test:rings` recovered the recorder, relaunched, flew the lit passage manually, braked beyond the stern and returned with 92 of 92 hull. |
| Preserve the campaign | Passed | Chrome desktop and simulated phone runs imported Pioneer IV. The Canvas test lost a fighter and recovered. Local and session saves matched before and after each run. The standalone file worked with network requests blocked. |
| Continue the career | Passed | `npm run test:loop` visited 21 sites, resumed patrols and reloaded the completed save for both fleets. `npm run test:continuity` checked competing saves, transfer cost, overheating and delayed Page updates. |
| Physical phone and human evaluation | Not run | Touch layouts were emulated. Player feedback is pending. |

The browser script writes screenshots and per-run results under `scratch/evidence/rings` by default. Set `EVIDENCE` to keep runs separate.

## What to watch

Early guided approaches hid the objects inside the fighter. The pilot now stops short of each find. Fast returns could cut corners or meet drifting ice. Guidance now brakes before plotting, allows for ice movement and plots again after a glancing hit.

For the first human playtest, offer the controls and let the pilot choose the route. Watch whether they leave guidance to explore the wreck and whether they choose to launch again after unloading. If they want another run, the next experiment could place a second opening off the marked route. If they stay on guidance, first find out whether steering or finding landmarks held them back.
