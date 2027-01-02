# Orbital Vanguard 7.0.1 · One carrier, two battles

**Wayfarer stopped the Luna raid with the crew who fought at Mars.** The campaign kept the fitted deck, salvaged gun, missing sections, pilots, fighter damage, production and raid deadline across the transfers.

[Play the campaign](https://mixers28.github.io/scifi/) · [Play with cloud saves](https://orbital-vanguard-save.regal-frog-1906.chatgpt.site/) · [Eight-stage walkthrough](review.html) · [Measurements and hashes](checks.json)

[![Wayfarer, Leviathan-L and the two Shrikes enter combat 29 km below the enemy plane.](captures/wayfarer-ambush.webp)](captures/wayfarer-ambush.webp)

## The flight log

This was a scripted playthrough. It began with the stock Earth carrier and ordinary campaign resources. Neither the pilots nor the repair inventory were added by hand. The same campaign also ran through the simulation alone so the two routes could be compared at Luna.

| Day | What happened | Connection checked |
| --- | --- | --- |
| 1–33 | Leviathan-L defended Earth. The crew recovered the wreck, used a lunar assist to reach L1, mined Luna, built an outpost and researched ion propulsion. | Battle rewards paid for development. The mine raised weekly income from 2 to 5 alloy and opened a yard. |
| 56 | The yard built [Wayfarer](../../../examples/flightdeck/Wayfarer.ovhull) and assigned two Shrikes. Leviathan-L became the escort. | The installed port, blueprint, fighter plan and pilot seats survived the transfer via Venus. |
| 129–131 | Mars fell to the fleet. An enemy raid targeted the Luna outpost for day 219. Three sections were missing on Wayfarer. | The severed branch took its gun and launch port offline. Both fighters were damaged. Each pilot earned 25 XP. |
| 132–134 | The compact game rebuilt the connecting drum from a hull kit, then fitted an intact strike deck and rotary cannon. | The campaign spent three days and no alloy. The mine continued producing. The blueprint stayed unchanged. Carrier service became available again. |
| 135–167 | The carrier restored both fighters for two alloy. Drones patched both ships. The fleet returned to Luna. | The phone export matched the headless campaign field for field after limiting the log to the 15 most recent entries. The raid was 52 days away. |
| 167–168 | The crew used Luna for cover, cut the drive early and entered from below. They stopped all four hostiles. | Four launches, two dockings and 43 fighter shots. Both pilots reached 50 XP. The next checkpoint had 81% hull, fighters at 45 and 40 HP and two intact modules waiting in the wreck. |
| 170 | The headless route recovered the wreck. | The crew received 26 alloy, three cores and the stored parts. A second claim was unavailable. |

| At the Mars yard | After the transfer | After the raid |
| --- | --- | --- |
| [![Three missing sections](captures/mars-holes.webp)](captures/mars-holes.webp) | [![Three repaired sections](captures/mars-return.webp)](captures/mars-return.webp) | [![Two pilots and two intact modules](captures/wayfarer-result.webp)](captures/wayfarer-result.webp) |

The exchange went from the local desktop through the cloud transfer screen. A save code carried the same checkpoint to the compact game for repairs. A simulated phone imported the new code on the private game. A second desktop session serviced the wing, then the phone sent drones and flew back to Luna. The WebGL client flew the battle from that phone checkpoint. The original local save stayed unchanged.

## What the check fixed

- **Stranded ships.** The compact game previously allowed a convoy with no drive to intercept. The map and the actual handoff now check every travelling ship, including reserves. A functioning combat ship can defend locally. On the Earth test, replacing the missing starter drive took one day and two alloy.
- **Automatic attacks.** A cycling escort wing could fire under cover. The Shrike test revealed the fleet after 2.02 seconds of a 5.66-second sensor window. All three presets now hold through the window and launch on detection. An explicit launch still works while hidden.
- **Grounded fighters.** An intact bay could count as an attack option after the last gun was lost, even with every assigned craft grounded. Readiness now checks the pilot, fighter condition, deck capacity and escort. Servicing one usable fighter restored combat access.
- **Campaign replay.** The test pilot still expected an obsolete bay swap on Mars. It now fits a starboard launch port on the existing cargo section. The four archived Pioneer examples still verify with their original layouts.

## What stays separate

- Planet travel docks the fleet and advances the campaign clock. A **fleet intercept** starts at the current site. That approach passes its three-dimensional position, velocity and attitude into combat. There is no continuous pursuit between planets.
- The chart saves completed orders. A battle commits on victory, defeat or withdrawal. Closing an active battle resumes the preceding checkpoint.
- Flight school and drills leave the main campaign alone. Workshop has a separate save. Skirmish is a separate game mode.
- The [private game](https://orbital-vanguard-save.regal-frog-1906.chatgpt.site/) syncs across devices on the same account. Wait for **Cloud saved**. GitHub Pages and the offline file save locally. Use **Menu → Cloud saves** for the first transfer.
- The compact Page keeps a separate campaign. Use **Log → Save codes** there and **Menu → Save codes** in the full game. A code transfers one checkpoint and up to 15 recent log entries. Publishing the GitHub build does not automatically change the Page embed.

## Checks and reproduction

All 245 automated tests passed, including ten new integration tests. A second browser route completed 67 actions, ten battles, four shipyard orders and eight service orders across all 21 destinations. It arrived at Pluto with Pioneer IV and collected the final wreck on day 770. That run logged zero page errors or external requests.

The sweeps covered 420 direct routes, 532 fleet approaches, 448 individual section hits on 20 designs, 1,458 fighter loadouts and 1,104 rescue scenarios. Separate Saturn tests resumed after an in-battle rescue and a later orbital pickup, then reassigned each veteran to a replacement. Two fresh builds of each edition matched their respective release files byte for byte.

From the repository root, use Node 24 and Python 3 with Playwright and Chromium. Set `CHROMIUM` if it is outside `/usr/bin/chromium`. Run the checks after `npm ci`.

```sh
npm run build
npm test
npm run test:examples
node tools/linked-campaign.js
export EVIDENCE=scratch/links-check
npm run test:rebuild
npm run test:links-browser
npm run test:links-career
npm run test:page
npm run test:cloud
npm run test:vector-cloud
npm run test:orbit-cloud
npm run test:vector
npm run test:orbit
npm run test:inertia
npm run test:flightdeck-sweep
npm run test:wing
npm run test:maintenance
npm run test:pilots
```

`test:links-browser` uses a temporary SQLite database, simulated sign-ins and isolated browser profiles. It loads the actual game and save handler. The compact test uses the local Page renderer when installed and a state bridge fallback otherwise. This run used the official local renderer. The test never contacts personal save storage. For additional direct-file runs with installed Playwright browsers, use `GAME_BROWSER=webkit python3 tools/vector-browser.py offline-phone offline` and repeat with `GAME_BROWSER=firefox`.

Tested on Linux with Node 24.22.3, Three.js 0.180.0, esbuild 0.28.2, Python 3.12.14, Playwright 1.62.0, Chromium 156, Firefox 153 and WebKit 26.5. Phone checks used emulation. Physical-device performance, human playtesting and account-provider behavior on a real device remain unmeasured. No paid services were used. The next useful playtest is switching from a PC to a physical phone at the Mars repair screen.

[Source inventory](parts.json) · [Acceptance criteria](brief.json) · [Texture and portrait credits](../../../assets/NOTICE.txt)

Planet and sky backgrounds use [Solar System Scope](https://www.solarsystemscope.com/textures/) maps on rendered spheres and simulated skies under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
