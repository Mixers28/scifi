# Orbital Vanguard · 3D fleet intercepts

**[Fly a fleet intercept](https://mixers28.github.io/scifi/#ambush)** · **[How to ambush a fleet](#intercept-a-fleet)** · **[Flight checks and gallery](game-dev/slices/vector/report.md)**

[![Leviathan-L coasting behind Earth toward a moving fleet, with the flip and line of sight marked](game-dev/slices/vector/captures/orbit.webp)](https://mixers28.github.io/scifi/#ambush)

Take the high route over Earth, let gravity swing you behind the fleet and brake into its blind spot. Cut the engine a little early to dive faster through the enemy plane. Your altitude, heading and velocity carry straight into battle. Try the same approach from below without risking your campaign.

**[Fly the lunar slingshot](https://mixers28.github.io/scifi/#orbit)** · **[Navigation controls](#fly-an-orbital-intercept)** · **[Flight checks](game-dev/slices/orbit/report.md)**

[![Leviathan-L leaving Earth, skimming past Luna and braking toward the future position of L1 Array](game-dev/slices/orbit/captures/course.webp)](https://mixers28.github.io/scifi/#orbit)

Launch from Earth and let the Moon pull you into a turn. Watch the white velocity marker while the ship flips. When the clock holds, press **X** or tap **Flip & burn** to reach the moving port at its own speed. Try **Coast instead** on a second run to see where gravity takes you.

**[Fly the Drift run](https://mixers28.github.io/scifi/#drift)** · **[Helm controls](#fly-the-drift-run)** · **[Flight checks and comparisons](game-dev/slices/inertia/report.md)**

[![A Leviathan-L threading the asteroid gap above Earth, with separate heading and velocity marks](game-dev/slices/inertia/captures/coast.webp)](https://mixers28.github.io/scifi/#drift)

Burn through the gap, cut the drive, then turn the nose. The ship keeps moving along the blue track. Flip and burn to slow down, then match the drifting wreck. You can practice with a fresh copy of your current flagship for free.

**[Rescue Echo under fire](https://mixers28.github.io/scifi/#rescue-flight)** · **[Start after the battle](https://mixers28.github.io/scifi/#rescue-drill)** · **[Open your roster](https://mixers28.github.io/scifi/#pilots)**

**[Try the Saturn wing drill](https://mixers28.github.io/scifi/#wing-drill)** · **[Design a fighter](https://mixers28.github.io/scifi/#wing)** · **[Play the campaign](https://mixers28.github.io/scifi/)** · **[Build a ship](https://mixers28.github.io/scifi/#workshop/build)** · **[Try the recovery drill](https://mixers28.github.io/scifi/#recovery)**

You command the only human drone carrier ready to launch. Break the attack on Earth, recover captured hardware and build a route through the Solar System. Build a carrier in orbit, fit it with parts from the last wreck, and lead a two-ship formation to Neptune. The campaign has 21 destinations and nine research projects. Start a hull with a single command core, or refit one of four classic carrier frames. Skirmish is a separate three-wave game.

In [Rescue under fire](https://mixers28.github.io/scifi/#rescue-flight), follow Ensign Hana “Echo” Sato over Saturn’s rings. The bridge crew handles the carrier. When her interceptor comes apart, press **B** or tap **Rescue**. Follow the recovery drone back, salvage the wreck and put Echo back in the cockpit. This drill uses a separate save in the current tab.

[![Echo’s rescue beacon and service record over Saturn](game-dev/slices/pilots/captures/beacon.webp)](https://mixers28.github.io/scifi/#rescue-drill)

In the [Saturn drill](https://mixers28.github.io/scifi/#wing-drill), Phalanx comes home with one fighter still able to fly, one interceptor grounded and another lost. Inspect the damage in 3D, salvage a hull kit for a replacement and take the rebuilt wing on patrol. The drill keeps its own save in this tab.

[![Inspecting the damaged Peregrine in Phalanx’s hangar after the Saturn battle](game-dev/slices/maintenance/captures/damage.webp)](https://mixers28.github.io/scifi/#wing-drill)

**[Service your fleet](https://mixers28.github.io/scifi/#damage)** · **[Try a spine shot](https://mixers28.github.io/scifi/#workshop/breach)** · **[3D ship library](#local-3d-ship-library)** · **[Fly a heavy carrier](https://mixers28.github.io/scifi/#workshop/longbow)** · **[See the flight tests](game-dev/slices/recovery/review.html)** · **[Inspect the recovery rig](models/recovery/README.md)** · **[Edit the 3D models](models/breach/README.md)**

[Rescue a pilot](#rescue-a-pilot) · [Pilot test report](game-dev/slices/pilots/report.md) · [Repair a wing](#repair-a-wing) · [Wing Service test report](game-dev/slices/maintenance/report.md) · [Launch a wing](#design-and-fly-a-wing) · [Air Wing test report](game-dev/slices/wing/report.md) · [Fit a flight deck](#fit-a-flight-deck) · [Move a campaign to your phone](#switch-between-pc-and-phone) · [Flight Deck test report](game-dev/slices/flightdeck/report.md)

GitHub Pages and the standalone file keep your progress in this browser. The [private cloud game](https://orbital-vanguard-save.regal-frog-1906.chatgpt.site/) adds automatic sync for the owner. You can keep playing locally and use **Menu → Cloud saves → Back up both** for a portable copy.

Each push to `main` [tests, builds and publishes the game](https://github.com/Mixers28/scifi/actions/workflows/pages.yml). Reload after a successful deployment to get the latest version. A failed test or build leaves the previous version online.

<details>
<summary>GitHub Pages setup and fallback download</summary>

In [Settings → Pages](https://github.com/Mixers28/scifi/settings/pages), set **Build and deployment → Source** to **GitHub Actions**. To publish again without a push, open [Publish Orbital Vanguard](https://github.com/Mixers28/scifi/actions/workflows/pages.yml) and choose **Run workflow → main → Run workflow**. Only the self-contained `index.html` goes to Pages.

If Pages is disabled, each successful build offers **Orbital-Vanguard.html** in the workflow summary for seven days. Download the file and open it in a browser to play offline.

</details>

## Into the Rings

[Play Into the Rings](https://mixers28.github.io/scifi/#rings) or choose **Menu → Into the Rings** from the campaign map. The keyboard shortcut is **R**. Run `npm run build:rings` to create `dist/Into-the-Rings.html` for a direct offline launch.

Pick the demo carrier or your flagship and cycle through your fighter designs and the three supplied craft. Click the carrier or fighter name to inspect it. Launch, cross the rings and fly through the Caldera’s broken hangar. Recover a pilot, a flight recorder and an ion supercharger in any order. The recorder powers the wreck’s guidance lights. The supercharger doubles boost recharge. Sentries guard the cache. A quiet approach below 16 m/s can avoid detection.

Use **W/S** for thrust and reverse, **A/D** to turn and **Q/E** to pitch. Release to coast. Hold **Shift** to boost, **X** to brake or **Space** to fire. On touch screens drag the sky to steer and hold the flight buttons.

**R** scans, **T** changes the selected signal and **F** guides you toward it. Steer to take over. Within 27 m and below 16 m/s, press **F** again to recover the target. **L** returns you to the deck for unloading, repairs and another launch. **Esc** pauses and **H** hides the controls.

This is a [practice expedition](game-dev/slices/rings/report.md). Lost cargo returns to the field. Delivered finds remain safe across launches until you reset the field or leave. Your campaign, roster and workshop stay unchanged.

Run `node tools/rings-sweep.js` for the equipment and navigation checks. After building, run `npm run test:rings` with the browser dependencies below.

## What carries over in a campaign

Repairs, flight orders, battles and salvage all use the same fleet. [Follow Wayfarer from Mars to Luna](game-dev/slices/links/report.md) to see a custom carrier return to combat with a replacement port, the same two pilots and an active raid deadline.

| What happened | What you can do next |
| --- | --- |
| The convoy lost an engine | Repair the ship named on the map, even if it’s in reserve. Away from a yard, request a tow. You can still fight locally with an armed formation. |
| The last gun was destroyed | An armed escort or a pilot with a flightworthy craft and a working port can cover the loss. Check **Wing service** for grounded fighters. |
| You came in behind the fleet | Automatic weapons and fighter launches wait for detection. Order a salvo or launch fighters yourself to attack early. |
| A hull section broke away | Recover the wreck, rebuild from the core outward and fit intact parts. Restoring a flight port lets the carrier service its fighters again. |
| You switched devices | Use the [private game](https://orbital-vanguard-save.regal-frog-1906.chatgpt.site/) on both. Wait for **Cloud saved**. Use [save codes](#switch-between-pc-and-phone) to transfer the compact edition manually. |

A battle saves on victory, defeat or **Withdraw**. The campaign resumes at the last checkpoint if you close it mid-flight. Flight school and drills leave your campaign alone. Workshop has its own save.

## Play from a checkout

Install Node.js 24, then run these commands from the project folder.

```sh
npm ci
npm run build
```

Open `dist/index.html` in a browser and choose **Menu → Fleet intercept drill**. The game runs offline. To serve it locally with Python 3, run `python3 -m http.server 3000 --bind 127.0.0.1 --directory dist` and open [the campaign](http://127.0.0.1:3000/) or [the Drift run](http://127.0.0.1:3000/#drift).

The game shortcuts in this guide open GitHub Pages. To use one offline, append the part starting with `#` to your local game URL, for example `dist/index.html#workshop/build`.

### Local 3D ship library

For the optional illustrated ship library, install Python 3.11 or newer and FFmpeg with libwebp, then run `npm run build:library` and open `dist/library/index.html`.

## Design and fly a wing

[Open Air wing in the campaign](https://mixers28.github.io/scifi/#wing) or [try the separate workshop](https://mixers28.github.io/scifi/#workshop/wing). On the map press **A** or choose **Fleet → Air wing** on a carrier you own.

1. Pick a frame. Edit the name above the ship. Choose wings, a weapon, an engine, equipment and colors. Drag to orbit or use the fixed views. **GLB** exports an editable model at real scale.
2. Choose **Save design** to keep a reusable blueprint. Pick a carrier and **Assign** to put a copy aboard. Use **+** and **−** for duplicates. Select a roster row and **Refit** to update all its copies on this carrier. Editing or deleting a library entry leaves assigned craft alone.
3. Use **Test craft** before assigning or **Test wing** to fly the current roster. Launch, watch hull and ammunition drop, and try a recall. The range holds back heavy weapons and stops targeting a craft at emergency hull strength. Choose **Flight menu → End trial** to return to the design. A trial spends no campaign time or resources.
4. In combat use **Launch** or **2** for the flagship. Escorts fly automatically. In **Air wing**, choose the carrier and then a craft for individual orders. Choose **All** to command that carrier’s group. **Follow** tracks a craft through attack and docking. Drag and zoom to inspect it.
5. Use **Recall** or **L** to bring them home and stop automatic launches. Craft also return with an empty magazine or at 35% hull. **Auto** relaunches each flightworthy craft once the crew finishes patching it and rearming. Space pauses combat for orders. Select an enemy and use **C** to change the subsystem your wing attacks.

| Starter | Length | Berths | Suggested role |
|---|---:|---:|---|
| Shrike interceptor | 7.2 m | 1 | Close quickly with sprint engines and autocannons. |
| Peregrine fighter | 8.8 m | 1 | Fire railgun rounds from a larger magazine. |
| Osprey gunship | 12.6 m | 2 | Carry torpedoes behind ablative plates. |

**[Open Wayfarer with its wing already assigned](https://mixers28.github.io/scifi/#workshop/plan/%7B%22name%22%3A%22Wayfarer%20Pair%22%2C%22paint%22%3A0%2C%22frame%22%3A0%2C%22wing%22%3A%5B%7B%22name%22%3A%22Aster%22%2C%22kit%22%3A%22111023%22%2C%22n%22%3A1%7D%2C%7B%22name%22%3A%22Osprey%22%2C%22kit%22%3A%22222212%22%2C%22n%22%3A1%7D%5D%2C%22gun%22%3A%22battery%22%2C%22engine%22%3A%22main%22%2C%22bay%22%3A%22mixed%22%2C%22power%22%3A%22solar%22%2C%22extra%22%3A%22bare%22%2C%22grid%22%3A%22NCIWPek0S4-0WzA5WzGWWzg4ZPXWbrr1.24%22%7D)**. In the builder, choose **Air wing → Test wing → Launch**. The [portable hull files](examples/wing) include Wayfarer Pair with two craft, Shearwater Lance with four and Vigil Wing with thirteen. Load one in **Plans → Open file** to try different rosters.

A starting Leviathan-L has three berths. Try a fighter and a gunship together. Each carrier can field up to six different designs within its berth limit. You can keep twelve named small craft designs per save. Assigning the first craft replaces the standard strike group. Removing the last restores it. Support drones keep their existing controls. Assignments in a hull draft go into the blueprint. Build or refit that hull to field them.

[![Fighter approaching its carrier through a live port](game-dev/slices/wing/captures/docking.webp)](https://mixers28.github.io/scifi/#workshop/wing)

A damaged carrier can lose berths. Returning craft divert to an intact port or hold if every port is gone. Launch and recovery share the same lane. The power bus, repair capacity and reload rate affect service times. Jamming and destroying enemy guns protect your wing. Carrier damage can keep a wing in reserve.

## Rescue a pilot

1. **Meet the pilots.** Assign a fighter, interceptor or gunship in Air wing. Press **P** on the map or open **Fleet → Pilots**. Each cockpit gets an ensign. Existing saves populate automatically. Standard strike drones fly without a pilot.
2. **Get them out.** On destruction, the pilot ejects with the craft’s velocity. Tap **Rescue** in Air wing or press **B** in battle to send a drone to each open beacon. The nearest carrier or escort with a working deck launches it. The crosshair beside Rescue tracks the pickup. You can issue orders during tactical pause, then resume to fly them.
3. **Watch the clamp.** Once the drone locks onto the capsule, the pilot is safe. If the battle ends first, the beacon stays at that location. In **Pilots**, select the SOS. Return to that orbit and choose **Send rescue drones** to recover everyone there in one campaign day. Combat pickups cost no days.
4. **Choose a cockpit.** A recovered pilot stays in reserve. Choose another craft immediately or select **Rebuild** to open Wing service at the lost tail number. Confirm the price, choose **Pilots**, then **Assign**. A relief pilot moves to reserve. Switching between two occupied posts swaps their pilots. Rank stays with each person.

A launch that fires or takes damage earns 10 XP for the battle. Add 2 XP per shot up to 10, plus 5 for docking at least once. The limit is 25 XP per battle, regardless of relaunches. Training trials grant none. The after-action report shows every participating pilot’s XP and promotion. Select a row to open the record.

| Rank | Total XP | Weapon fire rate |
|---|---:|---:|
| Ensign | 0 | Base |
| Lieutenant | 25 | +3% |
| Lt. Commander | 70 | +6% |
| Commander | 145 | +9% |
| Captain | 250 | +12% |

**Practice both rescues.** [The flight drill](https://mixers28.github.io/scifi/#rescue-flight) pauses on ejection and resumes on dispatch. [The orbital drill](https://mixers28.github.io/scifi/#rescue-drill) starts with the same pilot still adrift after salvage. Use **Exit drill** to return to the campaign and **Menu → Reset drill** for a fresh post-battle save. Starting the flight drill again replaces only this tab’s rescue exercise. The [example checkpoints](examples/pilots/README.md) follow Echo through 11 battles.

## Repair a wing

**[Open Wing service](https://mixers28.github.io/scifi/#wing-service)** or press **A → Wing service** from the map. You can also go straight from the debrief, **Fleet** or the carrier’s **Damage control** screen. If you have no custom craft yet, assign one in **Air wing** first.

Each named interceptor, fighter and gunship has a numbered berth on its carrier. Victory, withdrawal and defeat all save its remaining hull. A parked craft survives a disabled carrier. Ammunition refills between battles. A combat turnaround patches some of the latest damage. A repair rig makes those patches more effective and reduces lasting damage.

| Condition | Next launch |
|---|---|
| Damaged | Above 35% hull, the craft can launch with the HP it has left. |
| Grounded | At 35% or less, a surviving craft needs structural repairs before it can launch again. |
| Lost | The berth stays empty. Select its blueprint to rebuild the same craft, including its equipment and paint. |

1. Recover the wreck after a win to collect alloy and any hull kits. Mining also supplies alloy.
2. Choose a carrier and a tail number. Compare **Carrier** with **Shipyard**. A working flight deck can service its own craft away from port. A yard can service a disabled carrier and run several jobs in parallel. Use Earth, a friendly outpost or secured Mars, Jupiter or Saturn. A blockade closes a remote yard.
3. Choose **Repair**, **Rebuild** or **Restore wing**. The confirmation shows the cost and completion date. A repair scales with missing hull and costs at least one alloy. **Use salvaged hull kits** spends one kit per replacement, up to the available stock. Each kit saves two alloy. Leave it off to save kits for ship repairs.
4. Confirm to advance campaign time. Outposts keep producing and raids keep approaching. You can fly the repaired craft immediately if the carrier has a working port and a free launch berth.

| Replacement | On the carrier | At a shipyard |
|---|---|---|
| Interceptor | 3 alloy · 3 days | 2 alloy · 2 days |
| Fighter | 4 alloy · 4 days | 3 alloy · 2 days |
| Gunship | 6 alloy · 5 days | 5 alloy · 3 days |

[![Blueprint of a missing interceptor on the wing service screen](game-dev/slices/maintenance/captures/blueprint.webp)](https://mixers28.github.io/scifi/#wing-drill)

Try **Shipyard → Use salvaged hull kits → Restore wing** in the [Saturn drill](https://mixers28.github.io/scifi/#wing-drill). All three fly again in two days for two alloy and one kit. **Menu → Reset drill** restores the original losses. **Exit drill** returns to the campaign. The [replay and checkpoints](examples/wing/README.md) include the fight that caused this damage.

Repair or rebuild an affected craft before removing it, changing its equipment or recycling its carrier. You can still reorder flights, repaint craft or edit library designs. Hull plans, test flights and campaigns from earlier versions start with healthy craft. Standard strike waves, support drones and Skirmish retain their existing rules.

For PC and phone, use the [private Air wing](https://orbital-vanguard-save.regal-frog-1906.chatgpt.site/#wing) on both devices. Wait for **Cloud saved** after the battle or service order. Uncommitted edits and battles in progress stay on the current device. [Transfer an existing local save](#switch-between-pc-and-phone) once if you started on GitHub Pages.

## Fit a flight deck

[![Vigil with a split flight deck in the 3D yard](game-dev/slices/flightdeck/captures/vigil.webp)](https://mixers28.github.io/scifi/#workshop/vigil)

Open one of the three editable hulls. Each uses ordinary parts, so you can reproduce its layout starting from a single command core.

| Hull | Try this |
|---|---|
| [Wayfarer](https://mixers28.github.io/scifi/#workshop/wayfarer) | Start with nine early human sections. Find the launch opening in a pressure drum, then change its exit face. |
| [Shearwater](https://mixers28.github.io/scifi/#workshop/shearwater) | Fly a slender railgun escort and launch five fighters from the side of its keel. |
| [Vigil](https://mixers28.github.io/scifi/#workshop/vigil) | Inspect four ports in two armored outriggers. Pair a refit across the centerline to send repair drones from both sides. |

1. In **Build hull**, select a hull section, pressure drum, sphere or cargo hold. Open **Flight deck** or press **L**. You can also start here on a blank core to choose your first pressure section.
2. Choose the section and flight group, then a clear exit. The editor checks the entire departure lane. **Fit both sides** applies the mirrored exit to a matching section. Rotate the preview and choose **Test launch** to watch the craft clear the rails.
3. Choose **Fit port** or **Update port**. One port fits inside each eligible section and uses power, mass and equipment. The section count stays the same. **Remove port** keeps the underlying hull. Previous dedicated bay designs still fly. Editing a dedicated bay through Flight deck converts it to a hull section with a replaceable port.
4. **Save** keeps the blueprint, even if the design needs more research or power. **Fit basics** uses free pressure space for a missing bay when possible. Try **Test flight**, then tap **Fighters** or **Strike** (key **2**). To deploy repair or reconnaissance drones, use **3** or **5**. Departing craft inherit the carrier’s motion. Destroying a port interrupts its queued launches. Craft already clear stay in flight.

The three [portable plans](examples/flightdeck) can also be imported in **Plans**. An exported GLB includes the opening, tunnel, rails and lights. Each fitted section carries its equipment and launch direction in the node’s `extras.launchPort` field.

## Switch between PC and phone

The [private cloud game](https://orbital-vanguard-save.regal-frog-1906.chatgpt.site/) runs the same release as GitHub Pages. Open it on both devices with the same authorized ChatGPT account. A new cloud game starts empty.

1. **Bring over a local game once.** In the browser with your original [Pages save](https://mixers28.github.io/scifi/#cloud), choose **Menu → Cloud saves → Bring saves to cloud**. Sign in, check the campaign and practice workshop you want, and select **Use selected saves**. Any existing cloud slots start unchecked. Your original browser copy stays local.
2. **If the new tab loses the connection**, choose **Back up both** in the original game. Open the private game and choose **Menu → Cloud saves → Import fleet**. Select the `.ovfleet` file, review the slots and confirm. Keep the file private. This also works from the standalone file.
3. **Continue in the cloud game on both devices.** Finish a sortie or commit a campaign action. In the builder choose **Save** for each design. Look for **Cloud saved** in **Menu → Cloud saves** before switching. Use the same profile on the other device. Open [campaign plans](https://orbital-vanguard-save.regal-frog-1906.chatgpt.site/#plans) or [practice plans](https://orbital-vanguard-save.regal-frog-1906.chatgpt.site/#workshop/plans) and choose **Open plan** to continue a blueprint.

The map checks for changes when you return to an idle tab. A battle, editor or pending order stays open. If two devices progress independently, **Review saves** shows competing versions. Back up the local copy before choosing **Use cloud** or **Keep this device**. These choices replace a whole profile. The other slot is independent.

An offline edit in an open cloud game queues locally and retries when the connection returns. If you see **Keep tab open**, browser storage is unavailable. Reconnect and check for **Cloud saved** before closing. Opening the private game requires a connection. Mid-battle positions, unsaved drafts, both drills and Skirmish scores are excluded. For deployment details see the [save service guide](cloud/README.md).

## Bring Calypso home

Choose **Menu → Recovery drill** or open the [Mars drill](https://mixers28.github.io/scifi/#recovery). This exercise has its own save for the current tab. **Reset drill** restores the same ship. **Exit drill** returns to the campaign. In the Page edition use **Fleet → Recovery drill**. Its practice ship lives in memory.

1. Rotate Calypso. The red outline at section 18 marks the missing ion drive. Select the pressure sphere at 17 on the model or in the list. Try **Separate** on WebGL to see how the struts line up.
2. **Deploy drones** sends a crew from Leviathan-L. One day and one alloy brings the hull from 1,890 to 2,119 HP and patches the attached sphere and solar wings. The empty engine mount still limits thrust to 14.
3. Choose **Tow to Earth**. The trip takes 30 campaign days. At the yard, select section 18 and choose **Fit Torch cluster**. This engine came from the first fight over Earth. Installation uses one stored engine and one day. It costs zero alloy.
4. Thrust rises to 92. Choose **Return to Mars** to start the transfer. In the next battle, open **Fire control → Flagship** to see the replacement on the same mount. On the Page, use **System** to make the return trip.

Try the same drill again with the Vector drive or rebuild the original engine. Compare the bill, flight thrust and time to get back to Mars. The [checkpoints](examples/recovery/README.md) include the original fight and the subsequent recovery.

### Campaign rules

| Situation | What you can do |
|---|---|
| During combat | Press **I**, choose a friendly ship, select a damaged part and choose **Repair first**. Launch repair drones with **3**. They need a working bay. |
| After a battle | Open **Damage control** from the result, press **D** on the map or choose **Fleet → Repair**. Each hull keeps its own damage after victory, withdrawal, defeat, reassignment and reload. Shields recharge between sorties. |
| Amber section | Select the first part to patch. Field repairs use the fleet’s strongest functional drone bay, including a reserve ship. Each trip takes one day and one alloy. Further trips may be needed. |
| Missing section | The blueprint keeps the socket. Tow or fly to a yard, select the gap and fit a compatible stored module or build the original. Reconnect the branch from the core outward. The quote checks power, technology, mount type and stock. |
| Stranded | A missing main drive or derelict grounds the convoy. A tug carries it to a reachable, visited shipyard for zero alloy. The nearest eligible yard is selected first. Transit advances mines and raid deadlines. Uncollected wrecks stay behind. |
| In port | Earth always provides repairs. Liberate Mars, Jupiter or Saturn, or build an outpost, to add ports. A blockade closes a remote yard. **Restore ship** uses stored copies and fabricates the balance. **Reserve rebuild** uses available parts and spends extra campaign days instead of charging alloy or cores. |
| Wreck in orbit | Collect intact enemy equipment and surviving detached hardware after a win. Hull kits can replace a structural section or basic mount, or reduce the cost of a new small craft. A broken weapon, engine or bay leaves no duplicate in storage. |

The ship editor, recycling and trial flights respect these rules. Repair the physical ship before applying a redesign or recycling it. You can still edit a draft, stress-test a joint or fly a pristine design in a simulator. Trial damage and salvage stay in the simulation. Active battles resume from the previous checkpoint on reload. Use **Withdraw** to leave deliberately and keep that battle’s damage.

## Launch

Open `dist/index.html` in a current desktop browser. The file contains the entire game, including images, fonts, effects and a synthesized score. A WebGL 2 browser with hardware acceleration gives you the detailed carrier assemblies and lit planets. Devices without it get simpler 3D flight and ship inspection. The game also accepts touch input.

For a local web server, run `python3 -m http.server 3000 --bind 127.0.0.1 --directory dist` and open [the local game](http://127.0.0.1:3000/). The optional `npm start` command binds all network interfaces for a hosted preview. Gameplay makes no external asset requests.

In the Designs archive, extract the whole folder and open **Open Workshop.html** for the illustrated model library. **Play.html** is the complete offline game. Blueprints from the older Breach archive also open in this release. Use **Plans → Open file** to select a `.ovhull`. The GLBs and the Blender projects are for external editing.

To add the illustrated ship library to a local server, run `npm run build:library` and open [/library/](http://127.0.0.1:3000/library/). It uses the same game and saves as the home page when hosted on the same origin. Building the library requires Python 3.11 or newer and FFmpeg with libwebp. The optional `Orbital-Vanguard-Recovery.mp4` adds the captioned recovery demonstration to the guide. Run `npm run test:library` to check the hosted layout, game links and downloads with Chromium.

## Try a controlled hit

[Open a Breakwater trial](https://mixers28.github.io/scifi/#workshop/breach) to start paused with the enemy spine selected. This practice flight spends no resources and earns no salvage. [Plan a campaign attack](https://mixers28.github.io/scifi/#breach) to earn equipment at the current encounter. If your fleet is somewhere safe or a wreck is waiting, the link opens the map.

1. Press **I** or choose **Fire control**. Pick the enemy ship with the arrows. Drag the ship to rotate and select a part on the mesh or in the list. **Separate** exposes hidden mounts on WebGL. Choose **Track target** to watch the shot. Return to the battle and launch **Recon**, **Salvo** and **Strike** with 5, 1 and 2.
2. Take out the **Spine** to separate the engines and drone bay without shooting either. The ship coasts and cannot launch fresh drones. A direct hit on **Weapons** stops cannons, missiles and charging beams. Destroying **Radar** cancels queued missiles and stops steering missiles already in flight. They can still hit you as they coast, and gravity can bend their path. Radar loss also disables point defense and disrupts gun tracking. Disable weapons and engines on a surviving hull to capture it for an extra core, up to three per battle.
3. Check **Fire control → Flagship** or **Escort**. Each custom part has its own integrity. Standard frames use one structural group plus the fitted systems. **Repair first** prioritizes a damaged, attached part and queues drones when available. Once a part breaks off it stays gone for the rest of the fight. Losing the command core or exhausting the hull destroys the ship.
4. Check the damage report after the fight. For a custom hull, select an incident to revisit that joint. Keep flying with damage or order repairs. A defeat leaves a derelict, and a voluntary withdrawal keeps the damage taken so far. Both take one campaign day.
5. The wreck keeps the guns, engines and bays that still have full integrity. Recover them once by piloting to the wreck or sending drones. The yard adapts each to a compatible pattern using your technology. A recovered part pays for the equipment itself. A new grid mount still costs two alloy. Fitting a spare in an existing mount can cost zero alloy.

### Build a second ship from the first wreck

In the [local 3D ship library](#local-3d-ship-library), open **Magpie** at `#first-wreck` to inspect a design you can build with launch-day technology. Recover a **Torch cluster** and a **Strike deck** intact over Earth. The 10 starting alloy and 14 from recovery cover a second ship. Those two pieces would cost another 15 alloy to fabricate. Keep the three cores for research.

Open **Build hull → Plans → Open file**, choose [Magpie.ovhull](examples/breach/Magpie.ovhull) and preview the quote. To try the same campaign moment, save your current game and import [the optional checkpoint](examples/breach/Magpie.json) or its [save code](examples/breach/Magpie.txt). The parts are in storage and the blueprint is in **Shipyard → Plans → Magpie → New ship**. Construction takes eight days.

## Evolving a hull

Select **Hull style** above the ship. It changes construction, mass and protection without moving the sockets. **Plans** includes an example of each. A locked draft can be previewed, saved or tested. To commission it, unlock the style and all fitted parts.

| Research | Style and example | Change |
|---|---|---|
| Starting equipment | [Orbital · Calypso](https://mixers28.github.io/scifi/#workshop/calypso) | Exposed trusses, pressure drums and spheres. Standard mass and protection. |
| Drone foundry | [Rampart · Breakwater](https://mixers28.github.io/scifi/#workshop/breakwater) | Tapered prows and armored decks. 22% more hull and 12% more mass. |
| Fusion drive | [Delta · Javelin](https://mixers28.github.io/scifi/#workshop/javelin) | Swept wings. 16% less mass and 10% less hull, with a 20% turn bonus before limits. |
| Inertial drive | [Halo · Orrery](https://mixers28.github.io/scifi/#workshop/orrery) | Curved shells. Extra shield capacity equal to 18% of hull strength and a 12% turn bonus before limits. |

### Check your own hull for weak spots

1. In **Hull builder**, select a fitted part and press **B** for **Stress test**. The numbers show how many other parts each joint supports. Choose **Test hit** or press **K**. If you start at the command core, the test preselects the largest vulnerable branch and waits for your shot.
2. The simulation fires an unshielded hit that breaks one module. Each unsupported branch separates. Guns, engines, bays and power update immediately. Rotate the hull, select a second part on the ship or in the list, then fire again. **Reset** starts over. **Close** returns to your original layout.
3. Choose **Rebuild hull** to take the surviving sections into your draft. Reconnect an engine, add a second support, or change the design. One **Undo** immediately after the cut brings everything back. The test and the draft spend no supplies. The yard charges for the final build or refit when you confirm it.
4. To test a file outside the game, choose **Test my blueprint** in the [3D library](#local-3d-ship-library) and open an `.ovhull`. It stays on your device. **Edit blueprint** opens the full layout in the practice yard. **Rebuild hull** takes only the connected parts. The blueprint is in the local address fragment, so links you share can include the layout and its name.

**Try the same hit on two ships.** In the [3D library](#local-3d-ship-library), select Calypso and choose the sphere at 1 / 0 / 0. A test hit releases nine other modules and removes the only drive. **Reset** brings the whole ship back. To experiment with reinforcement, open the design and press **B** in the builder. Select a numbered joint to highlight every part that depends on it. Select the core and add a truss on **Port**. Put another truss **Aft** of the first one. That second path holds the stern. You can also [open Calypso II](https://mixers28.github.io/scifi/#workshop/calypso-ii) directly. The two extra trusses cost four alloy.

## Practice workshop

[Start with the command core](https://mixers28.github.io/scifi/#workshop/build), [open a modular frigate](https://mixers28.github.io/scifi/#workshop/harrier) or [choose a standard frame](https://mixers28.github.io/scifi/#workshop/new). From the game, open **Menu → Practice workshop**, then **Build hull** for the modular editor. On your first visit you’ll have 981 alloy, 28 cores, all four frames available and all nine research projects complete. These resources came from a campaign run that reached Neptune. The shipyard still enforces the power budget, inventory and fabrication costs. You can design and launch immediately.

The hull builder has twelve editable starting designs in **Plans**. The classic shipyard includes eight additional designs. Select a ship to open its draft. The examples leave all eight of your own blueprint slots free. After building, close the yard and choose **Engage hostiles** to fly against the invasion flagship above Neptune. A workshop battle only affects workshop progress.

Choose **Menu → Return to campaign** on the map to return to your own story. The workshop stores its progress separately, including across reloads when storage is available. **Menu → Reset workshop** starts over at Neptune after confirmation. A normal campaign begins over Earth with the early human equipment.

## Build from a single core

Choose **Build hull** on the chart, in **Fleet** or in the shipyard. On desktop press **B** from the map. [Start a campaign draft](https://mixers28.github.io/scifi/#build) uses your current save. [Practice at Neptune](https://mixers28.github.io/scifi/#workshop/build) has a separate inventory.

1. **Extend the hull.** Select a truss and tap **+ Bow** on the command core. The new truss becomes the active section. Attach a weapon to its bow. You can also drag a part from the palette directly onto an empty socket. The preview shows where the part will land and the change in cost and power.
2. **Branch in three dimensions.** Select the core. Enable **Mirror** and attach a bay at **Port**. The matching bay appears at **Starboard**. Add an engine aft of the selected bay for a matched pair. Turn off Mirror when you want one part. Add a power source on top. **Fit basics** fills missing functions.
3. **Check the layout.** Add as many connected branches as the grid permits. Click the part count to pick a hidden module from the installed list. **Rotate** changes its facing and **Roll** turns it in 90° steps. Use the target icon by the stats to see mass center, exhaust, guns and bay directions. **Clear lanes** tries to rotate obstructed parts.
4. **Revise.** Drag a fitted module to a different free port, or choose **Move**, pick the destination module and tap a face. To replace a module, select it, choose a different part in the palette and use **Swap**. The trash button removes a part. An edit that would sever a branch, overlap another module or leave the grid is refused. Use undo to recover previous layouts.
5. **Save and try it.** Give the design a name. **Save** keeps even an unfinished blueprint. **Plans → Save file** downloads a portable `.ovhull` layout. **Plans → Open file** loads a draft without changing your fleet or campaign. **Test flight** runs a complete, powered design for free, including locked hardware. Returning from the trial restores the draft.
6. **Commission.** **Build ship** shows the quote. Confirm to start the assembly. Your new ship takes command and your previous flagship becomes its escort. Close the editor to fly. Press **Y** from the chart to refit the same ship. Replace a system, add a branch or move the drives before choosing **Refit ship**.

The command core costs 10 alloy. Each additional occupied cell costs 2 alloy plus its equipment. The shipyard uses installed and stored copies first. Refitting to fewer occupied cells returns 1 alloy per removed mount. Moving an installed module costs no materials. A fresh build takes eight campaign days, structural and equipment changes take two, and renaming or repainting takes none.

### What placement changes

- Each hull fits 48 modules including its command core. A module snaps to one of six orthogonal faces on a 20 m grid, up to 12 cells from the origin on each axis. The design can branch above, below, to either side and along its length.
- Flight needs a weapon, at least one aft-facing drive, a bay and enough power. Leave the entire exhaust line clear. Keep the next cell at a weapon or dedicated bay clear. Hull-mounted launch ports need a clear line to open space. The editor can save a blocked draft.
- Moving heavy components farther out slows turns. A thrust line offset from the mass center consumes forward thrust in trim. Additional drives aimed away from aft aid attitude control. Fuel tanks shorten trips. Cargo holds and Prospector bays improve mining.
- Turrets track targets in flight. Guns and fighters use the positions of actual mounts. Multiple weapons share fire control. More bays increase capacity up to 16 fighters. A shot uses a simplified contact radius and a module impact position. Shields absorb damage before the structure is hit. Branches drift free when they lose their last connection to the core.

| Hull builder controls | Action |
|---|---|
| Drag empty space or the command core | Orbit the ship |
| Wheel, pinch, + or − | Zoom |
| Right drag or Shift + drag | Pan |
| Home | Reset camera and guides |
| 1 through 6 | Hull, weapons, engines, drone bays, power, utility |
| L | Open the flight deck and test a launch |
| [ and ] | Select the preceding or following module |
| R, T | Rotate facing or roll about that axis |
| M, G | Toggle mirror placement or move mode |
| B | Show the stress test and check a joint |
| K | Simulate a direct hit on the selected module, or choose a target when the core is selected |
| H | Hide or show guides |
| Delete or Backspace | Remove the selected module |
| Ctrl or Cmd + Z, with Shift to redo | Undo or redo |
| Ctrl or Cmd + S | Save blueprint |

For a carrier that grows with the campaign, try [Pioneer](examples/README.md). The first layout costs 30 alloy after recovering the drive over Earth. Three refits lead to a 22-module ship with a mass driver, a captured reactor and three engines.


## First flight

1. On the chart, select **Engage hostiles**. Press **Space** to pause and queue orders. Send **Recon** with 5, **Salvo** with 1 and **Strike** with 2. Resume with Space. Aim by selecting a contact. Autocannons lead moving targets and point defense tracks missiles.
2. Watch for the flak warning. Press **F** to burst shells across an inbound salvo. When a beam locks on, change altitude or launch the jammer with **4**. Repair with **3**. After a defeat, open **Damage control** and use the shipyard at Earth to rebuild.
3. After victory, choose **Fly salvage** and use **Approach**. Stop close enough to dock. Piloting earns ten extra alloy and one extra core. **Salvage drones** recovers the base reward. Both methods bring home intact equipment. Save some alloy for repairs or let reserve crews handle them.
4. Visit the L1 Array and fly to Luna or Bennu. Mine three deposits, then build an outpost if you want weekly income. Cargo adds mass on each pickup. Study the ion drive to open the route to Mars. Patrol cleared worlds for more alien cores.
5. The next order on the chart points to an achievable objective. Decide which nearby raids to intercept, which to pay the local grid to defend and which to retake later. Blockaded outposts stop producing alloy. Commissioning a new carrier turns the old flagship into an escort.

For a practice flight with no campaign consequences, choose **Menu → Free flight**. For a late-game trial, use one of the [included checkpoints](examples/README.md) after exporting your own save.

## Refit a standard carrier

Open **Shipyard** on the chart or press **Y** to refit the flagship. If you are editing a modular ship, choose **Frames** in the hull builder for a new classic design. On a small screen, look in **Fleet**. To jump straight to the yard, open [Shipyard](https://mixers28.github.io/scifi/#shipyard).

1. **Start with a frame.** Refit the selected ship or choose **New ship**. Give it a unique name and choose a paint color. The four carrier designs each have a fixed truss. Select **Explode** in the full game to see the parts that attach to it.
2. **Select a mount.** Click a part or its label, or press 1–5 for weapons, engines, drone bay, power and utility. Use [ and ] to switch mounts. Drag to rotate, scroll or pinch to zoom and press Home to reset. The minus button beside the mount name removes a part. **Fit basics** fills empty mounts.
3. **Check power and mass.** Weapons, engines, a drone bay and a power source are required. The utility collar can stay open. Choose the arrow by the gauges to compare all changes against the installed or standard build. Larger arrays can run a heavier load but the extra mass reduces acceleration.
4. **Test the design.** Save an unfinished build in **Plans**. A complete, powered design can take a **Test flight** even if some parts are locked or expensive. Trials preserve your resources, fleet and campaign clock. In the campaign, choose **Plans → Asteria → Test flight** to try the example immediately. The Page labels this choice **Try Asteria**.
5. **Commit the order.** **Build ship** or **Apply refit** shows the cost and any raid due during construction. Confirm to spend the materials. Your new ship takes command and the previous flagship flies as escort. The full game shows drones welding the modules in place. Skipping that sequence keeps the new ship.

### Parts from wrecks

These four milestone parts supplement individual systems recovered intact. The first copy of each is free. Thresholds use all the cores you’ve ever recovered, even those already spent on research. This also works with older campaign saves.

| Cores recovered | Part | Why fit it |
|---:|---|---|
| 2 | Vector drive | Adds 25% thrust and reduces transfer time by 12% before mass adjustment. |
| 6 | Swarm forge | Sends two more fighters per launch and shortens drone cooldowns by 24%. |
| 12 | Mass driver | Hits 36% harder with piercing slugs. Twin railgun research adds a second barrel. |
| 20 | Flux reactor | Supplies 18 units of power at much lower mass than split arrays. |

For a first mining ship, dock with the Earth wreck. Select **New ship → Fit basics**. Fit a **Flak battery**, **Vector drive** and **Prospector bay**. This first build costs 34 alloy with the recovered engine. It earns four additional alloy per deposit. Try replacing the bay with a **Strike deck** before the next patrol.

A stored module fits one ship at a time. To move one, replace it on the donor ship and confirm that refit first. Open **Storage** on the other ship to fit the spare. The quote includes fabrication costs for extra copies. Fleet batteries and engines follow your research. A specialized weapon replaces that battery and changes which firing commands are available.

### Keep a fleet

| Frame | Available after | New frame price |
|---|---|---:|
| Leviathan-L | Start | 20 alloy |
| Phalanx | Mars | 42 alloy |
| Nomad | Ceres | 68 alloy |
| Colossus | Jupiter | 106 alloy |

Custom hulls take eight days. Equipment swaps take two days. Changing only the name or paint is free and instant. The fleet has eight custom berths in addition to the four standard carrier slots and remembers up to eight blueprints. A blueprint reserves no parts. From **Fleet**, assign one escort, select a new flagship or recycle a repaired reserve custom hull for half the base frame cost and all its modules.

In the full game, **GLB** downloads a powered design with its named assemblies and editable mounts, including the gun pivot. The [workshop](models/shipyard/README.md) contains eight real exports and a Blender project with animated assemblies. GLBs are for 3D editing. Use a save or blueprint in the game to fly the corresponding ship.

## Exploring in three dimensions

- **System map** — Choose **3D** or press **O**. Drag to rotate and pinch, scroll or use + and − to zoom. Select a body, then tap it again to center and enlarge it. A route ends at the destination's projected arrival position. Use **Home** to find your ship and **O** to return to the fixed navigation chart. The destination list includes small moons and asteroids at every zoom.
- **3D inspection** — Click the flagship on the chart or press **V**. Switch carriers with the previous and next buttons. Drag or use arrow keys to inspect the hull. Choose **Exploded view** to separate the modules. Click an assembly, use [ and ] to step through parts, or choose **Isolate** to see a single part. The `models/Orbital-Vanguard.blend` project includes a fleet scene and four individual cameras. Use the four GLBs to import carriers separately.
- **Flight** — Use **V** to cycle the 3D orbit, follow and overhead tactical views. Drag to rotate the 3D camera. Pinch or scroll to zoom, **Home** to reset. **H** hides the controls for a clean view. Tap or press **H** again to restore them. Switching cameras preserves the same positions, velocities, targets and orders.

| Carrier | Length in the exported model | Modules | Tactical strength |
|---|---:|---:|---|
| Leviathan-L | 120 m | 12 | Fast launch cycles |
| Phalanx | 250 m | 14 | Double repairs and longer jamming |
| Colossus | 500 m | 15 | Heavy armor and extra strike drones |
| Nomad | 200 m | 15 | Fast burns and cooling |

## Intercept a fleet

Open **Menu → Fleet intercept drill** or [start over Earth](https://mixers28.github.io/scifi/#ambush). Practice uses an undamaged copy of the flagship and three training opponents. You can change the gravity well and repeat the drill. In the campaign, choose **Intercept** or press **I** at a hostile site. **Engage** on the map skips the approach. Damage, pilot losses and salvage count in campaign battles.

1. **Choose a plane.** Start **Above** at 38° with **Stern sweep**. Drag the globe to rotate. **Edge on** (F) shows the distance to the fleet plane. The tinted ribbon drops from your path to that plane. Compare **Below** and **Level**. The dial labels T along the enemy velocity at contact, R inward and N normal to the plane.
2. **Find cover.** Scrub the clock or tap **Pass**, **Sight**, **Flip** and **Contact**. The green interval is time behind the planet. The fleet follows the red track throughout. Choose a lower pass to turn farther, or switch to **Head-on** for a short, exposed approach. **Orbit** (C) resets the chart. **Close** (V) follows the pair.
3. **Launch intercept.** Use **Next event** (period) or let time run. **Space** pauses and **T** changes playback speed. Press **X** at the hold or arm the flip early. The engine stays off while the hull turns. Try **Coast instead** to see the miss, then retry with **R**.
4. **Choose your entry.** At the cutoff window, compare the predicted vertical speed after cutting now with the speed after a full burn. Press **N** or tap **Cut early** for the steeper crossing. Let the countdown run or tap **Finish burn** to keep the plotted approach. Cutting guidance much earlier gives you free flight with **A/D** for yaw, **E/Q** for pitch and **W/S** for thrust. You need to stay close enough in position and velocity to engage.
5. **Engage fleet.** The blue and red dashed lines predict eight combat seconds of free fall for your carrier and the selected contact. Dots are two seconds apart. The altitude gauge shows your signed height and vertical speed. Watch the sign of your height change as you cross the plane. **E/Q** set higher or lower levels, **Z** orders a return to the plane and **Y** switches to direct helm. In the aft blind spot, your guns hold until the enemy sees you or you order a strike. Queue **Salvo** (1) and **Strike** (2) during a tactical pause. A hit, boost, close pass or the next sensor sweep can end the surprise.

**Try a silent crossing.** In the stock Earth drill, keep the 38° approach and choose **Cut early** as soon as the window opens. Hold fire and coast. The carrier crosses the plane after about 5.1 combat seconds, with roughly 0.6 seconds left before the patrol sees it. Repeat with a full braking burn to see how the timing changes.

[![Looking down at the squadron as the carrier enters the fight under gravity](game-dev/slices/vector/captures/entry.webp)](https://mixers28.github.io/scifi/#ambush)

## Fly an orbital intercept

Open [Orbital flight school](https://mixers28.github.io/scifi/#orbit) from **Menu**. Your flagship starts undamaged at the opening date. Flight school unlocks every destination for practice and leaves your campaign alone.

1. **Pick the approach.** Start with Earth → L1 Array via Luna. Switch between **Trailing** and **Leading** at 608 km and watch the speed change in the Earth frame. A faster exit can still require more braking. Change **Flyby plane** to bank the coast up to 60° above or below the orbit. Compare **Engine Δv** for the whole trip with the direct route.
2. **Preview the meeting.** Scrub the timeline. The green diamond follows the port and the cross marks where to meet it. Under **Launch delay**, select **Compare dates…** to try 15 departure dates over the next 60 days.
3. **Launch flight.** Let the clock run or use **Next event** (period). **Space** pauses and **T** changes playback speed. **Course** (**C**) frames the whole trip. Use **Flyby** (**F**) to follow the moving body and **Ship** (**V**) to watch the turn. Drag to rotate in 3D, use **Edge** to look along the ecliptic or Shift-drag to pan. Pinch, scroll or tap + and − to zoom.
4. **Flip & burn.** Tap **Arm flip** or press **X** early to keep flying through the cue. Otherwise the clock holds at the amber diamond. Press **X** there to turn, then the drive fires automatically. You must reach the port within 1 km and 1 m/s of its velocity.
5. **Try a correction.** Press **N** to cut guidance. Purple dashes show free fall. Turn with **A/D**, pitch with **E/Q** and thrust with **W/S**, or hold the on-screen controls. **R** replots from your actual position and velocity if there's enough time and thrust left. Resume and follow the revised cue.

For a solar assist, fly Earth → Saturn via Venus. At the starting date the standard Leviathan-L can trade an extra 50 days for about 16 km/s less engine Δv. To fly past a second moon on your way to Europa, try Jupiter → Europa via Io.

**Campaign flights** start from the system chart. Select a reachable destination and press **G**, or choose **Plot course → Plot intercept**. Your drive, hull and route affect timing. Confirm **Dock** after matching velocity to advance production, raids and travel once, including any delay, staging and fast-burn charge. Exiting early discards the flight. **Set course** still handles quick travel.

## Fly the Drift run

Open **Menu → Drift run** on the chart. The exercise starts in direct helm. The timer starts with your first movement. You have 65 seconds and can retry without affecting the campaign.

1. **Burn.** Hold **W** to the indicated speed and release. On a phone, tap **Start burn** to cut thrust automatically at the goal. The target varies by hull.
2. **Coast.** Give the ship one second without thrust. Tap **A** or **D** to turn. Watch the nose swing across the blue dots, which show where your current velocity will carry you. **Cut** or **N** cancels a course and releases altitude hold.
3. **Brake.** Tap **Flip & burn** or press **X**. The ship turns against its velocity before firing the main engines. The cross shows the predicted stop in clear space. The **Stop in** number includes the turning distance. An amber warning gives the time until a possible impact if both objects coast.
4. **Rendezvous.** Tap **Approach** or fly alongside the wreck. Keep the hulls within 64 units and the difference in velocity at or below 4 u/s for 1.6 seconds. You can be moving at the same speed as the wreck and still miss if you are going in different directions.

For a second run, try the same maneuver on a heavy carrier. To test a collision, turn toward a rock before the burn. Watch for a contact countdown, then check which section struck first. Training protects the ship. In combat a hard impact can damage the struck section. A fast glancing pass usually does less damage than a head-on collision.

## Controls

| In flight | Keyboard or pointer |
|---|---|
| Plot a burn with automatic braking | Tap open space |
| Switch between assisted and direct control | Helm or Y |
| Assisted helm, the campaign default | WASD or arrows request thrust relative to the camera |
| Direct helm, the Drift run default | W main drive, S reverse jets, A/D yaw, ↑/↓ pitch, ←/→ slide |
| Cancel a course and drift freely | Cut or N |
| Boost a main burn | Hold Shift or toggle Boost |
| Flip to face against current velocity and brake | Brake or X |
| Descend, ascend, return to the orbital plane | Q, E, Z |
| Select a contact or deposit | Tap it or press T to cycle |
| Cycle hull, weapons, engines, radar, drone bay and spine | C |
| Pause to inspect a target or a friendly ship | I |
| Toggle the close camera on the selected target | J |
| Launch guided missiles, strike, repair, jammer or recon | 1, 2, 3, 4, 5 |
| Open or fold the Air wing controls | K |
| Launch the flagship’s assigned craft | 2 |
| Recall the selected craft or wing | L |
| Fire flak or a researched railgun | F or R |
| Fire the optional particle lance | 6 after research |
| Change escort formation | G |
| Approach a wreck or deposit | Approach button or Enter |
| Pause and queue orders | Space |
| Change speed | Speed button or Tab with the playfield focused |
| Flight menu, mute | Esc or P, M |

On the map, use **A** for Air wing, **D** for Damage control, **B** to start a hull, **Y** for the shipyard, **N** for the next order, **L** for research, **F** for the fleet, **I** for an intercept at a hostile site, **G** for a plotted trip to another site and the arrow keys to browse destinations. Click **?** for the flight manual. Touch controls expose flight orders, altitude, camera changes, pause, braking and boost.

Gun heat, projectile speed and recoil matter. Use a rock as cover, then climb until the line of fire clears. Slugs inherit the firing ship's velocity. Disabling a ship's engines and weapons before destroying its hull lets the boarding team recover additional cores. The twin railgun and the optional particle lance offer different ways to finish the campaign. It is possible to reach Pluto without firing the lance.

## Saves and the compact Page

The campaign autosaves after completed actions. The private game syncs these checkpoints. The local game uses browser storage. Skirmish scores stay separate. A reload during a sortie returns you to the last campaign checkpoint. A committed transfer saves its arrival immediately. Some browsers restrict storage for a directly opened HTML file. Export a save before changing browser, location or device.

In the local game, when a second tab changes the same save, the older tab pauses autosaving. To keep both versions, use **Menu → Export save** in the older tab before reloading it. Reloading opens the newer checkpoint. The campaign and practice workshop have separate saves.

- **JSON** — Use **Menu → Export save**. To restore, use **Menu → Import save**, inspect the proposed checkpoint and choose **Load campaign**.
- **Save code** — Use **Menu → Save codes** in the full game or **Log → Save codes** in the Page. Copy the complete `OV1.` code, paste it into the other copy, then review and confirm the import. The code includes campaign progress and up to 15 recent log entries. It also carries your ships, spares, hull styles, plans and uncollected wreck inventory. Transfers are manual. The two versions have separate storage. Use the current release on both sides when transferring a fleet with hull-mounted launch ports. The code preserves damage by ship, socket and numbered craft, empty berths, uncollected hardware, hull kits and salvaged replacements. Earlier campaigns and fixed-frame ships can still be opened here.
- **Air wing on the Page** — In **Fleet**, choose **Air wing** beside a carrier. Save a design and assign a copy. **Strike** launches the flagship’s small craft. **Recall** and **Auto** act on all custom wings in the formation. **Wing service** opens the list of losses. Select a craft or **All affected**, choose a site and confirm the cost. The full game adds detailed individual models, the follow camera, per-craft orders and the dedicated practice range.
- **Orbital flight on the Page** — Choose **Flight school → Route → Fleet intercept** to try the fight over Earth. Use **Above** or **Below** with **Stern sweep**. Switch to **Edge on** and select **Next event** to step through the pass and flip. The compact chart shares the 3D solver, braking cue and gravity in combat. Select **Intercept** at a hostile site or **Plot intercept** at a reachable destination for a campaign flight. Use the full game for the 3D ship view, timeline, date comparison and manual thrust.
- **Drift run on the Page** — Select **Drift run** on the chart. Use the guided actions or hold the flight buttons to steer. The cross marks the predicted stop in both editions. The full game adds detailed engine plumes and a flight instrument panel.
- **Page edition** — `page/orbital-vanguard.html` is a fragment for the Page host. It shares the shipyard, flight and campaign logic, with lower-detail software 3D, a smaller interface and a schematic map. It has twelve modular hull examples, the Asteria trial and eight player blueprint slots. On a fitted pressure section, choose **Port equipment** and an exit face to install a flight group. Tap a part on the ship or choose it in the fitted module list. Select a joint for its risk count. **Test hit** keeps the surviving parts in the draft. Choose **Undo** to reverse it. In combat, use **Fire control** to pause, choose a target or prioritize repairs. Choose a module and a **+** button to attach it. The illustrated bank of eight fixed examples, drag-and-drop editor, local design files, GLB export and separate practice save are in the full game. On the Page, field repairs, tow and fitting orders resolve immediately with the same campaign costs. The full game includes animated recovery, the detailed 3D system map, exploded assemblies, sound and the separate Skirmish. If the Page host cannot store progress, use save codes.

## Skirmish

Select **Skirmish** from the chart or menu, or open `dist/index.html#skirmish`. Pick a carrier and Standard or Veteran. Hold or drag on a target to fire. Holding Space uses slower assisted targeting. Release fire to cool down. Use 1 for strike, 2 for repair, 3 for jammer and 4 for recon. Choose a refit after each of the first two waves. Jam the dreadnought when the beam begins charging. This mode has separate controls and a fixed orbital defense position.

## Simulation choices

Plotted transfers integrate position and velocity on all three axes in kilometres and seconds. Planets and moons follow prescribed, inclined circular orbits. Triton travels retrograde. The ship feels moving gravity wells, including solar tides during local flights. A flyby is a coast with the drive off. The solver predicts the future port and chooses timed burns to match its position and velocity. Surface checks use physical radii. The course view enlarges bodies and ships so you can see them.

The campaign uses fictional dates, simplified engines and compressed travel times. Local legs can include staging. Solar flights end at high ports with a shuttle connection for moons. Engine Δv measures the thrust you used. Alloy is charged according to the campaign’s fast-burn quote. The orbital planner is a game simulation and is unsuitable for real navigation.

The fleet planner works backwards from the chosen attack geometry to stage the approach. Both ships then fly forward under the same gravity field. The low-pass solve adjusts the initial orbit to meet the selected altitude. Visibility follows the line between the two ships and the solid radius of the planet or moon. The short aft sensor delay is a game rule. A head-on run starts in view. The L1 relay and Phobos use Earth and Mars respectively as the primary.

Campaign battles and the intercept drill integrate motion at 60 steps per combat second. The reference origin follows the unpowered orbit of the lead enemy at entry. Axes stay fixed in space. Subtracting the acceleration of the origin leaves the difference in gravitational pull on each carrier, fighter, shell, loose section and rescue pod. The enemy plane is X/Y and altitude is Z. A combat length unit spans 1/12,500 of the patrol radius. A combat second advances the orbit by about 0.038 radians at its initial angular speed. The gauges convert back to physical distances and speeds. Ships, weapons, thrust and the battle clock are scaled for play. The Drift run, scripted tutorials and shipyard trials retain their original training conditions.

Direct helm allows three axes of translation plus yaw and pitch. Attitude jets arrest a turn after the stick is released. Roll is automatic. The flagship coasts without drag or a hard speed cap. Crossing the edge of the mission area triggers a powered return. Escort and enemy pilots still have flight limits. Distances, time, thrust, damage and payloads use game scales. A wing command represents more craft than are visible at once.

Contacts use overlapping spheres fitted to the hull and its surviving sections. On stock carriers the renderer and the collision model share solar panel positions and angles. A tilted tip can clip a rock above or below the keel. Losing the panel removes those contacts. The simulation exchanges momentum along the collision normal and applies torque for an off-center hit. A loose rock can move and a mined deposit shrinks. The three-second warning tests relative coasting paths at the current attitude. The stopping estimate simulates a flip and burn in the current gravity field. A moving obstacle, an impact or changing the boost order can change the actual result. Rotational inertia and propellant consumption are simplified.

The flight update keeps the previous save format. Campaign examples were replayed because mobile cover and collisions changed some battle outcomes. Use `npm test` for the game suite, `npm run test:examples` for the earned saves and `npm run test:inertia` for the hull and handling checks. The [test report](game-dev/slices/inertia/report.md) includes browser and recording instructions.

The system view uses circular orbits with chosen starting phases and approximate periods. Planet sizes, moon separation, orbital radii, travel days and transfer curves are adjusted for readability and pace. Local transit costs use simplified distances. The campaign date is fictional. The planets are illustrative and the routes do not implement a real-world trajectory solver.

## Rebuild

This project was tested with Node.js 24 and Python 3.12. To edit the game, work from the root of the extracted folder.

```sh
npm ci
npm test
npm run build
npm run tour
node tools/sol-tour.js --recovery --energy
python3 tools/rebuild.py
```

`npm run build:game` rebuilds the offline game. `npm run build:page` rebuilds the compact fragment. Set `OUT` to a separate directory for alternate outputs. Build inputs are already present. No planetary downloads or Blender installation are needed for a normal build.

| Source | Role |
|---|---|
| `src/sol/atlas.js`, `campaign.js`, `portable.js` | Sites, research, routes, events, storage validation and checkpoint codes |
| `src/sol/chart.js`, `ephemeris.js`, `orrery.js` | Schematic chart, common planetary positions and the 3D map |
| `src/sol/gravity.js`, `orbitAxes.js`, `intercept.js`, `orbitRun.js` | Spatial fields, moving ports, banked assists and manual burns |
| `src/sol/fleetCourse.js`, `fleetDeck.js`, `fleetPlot.js` | Intercept planning, moving formations, cover and entry choices |
| `src/sol/encounterFrame.js`, `battleOrbit.js`, `flightUnits.js` | Conversion to the tactical frame, differential gravity and instruments |
| `src/sol/damage.js`, `grid.js` | Health by section, support graph, breakage, motion, loss of capability, repair and salvage |
| `src/sol/airCondition.js`, `airOps.js`, `wingService.js` | Numbered craft, automatic flight, hull loss, repair and replacement quotes |
| `src/sol/wingBench.js`, `airWear.js`, `wingBench.css` | Carrier selection, 3D wear, blueprint preview and work orders |
| `src/sol/integrity.js`, `recovery.js` | Persistent condition, missing mounts, fleet repair quotes, towing and inventory consumption |
| `src/sol/damageControl.js`, `rescueRig.js`, `recovery.css` | Inspection, parts, in-space drone and tug sequences, orbital repairs |
| `src/sol/impact.js`, `impactView.js` | Isolated damage tests, surviving layouts, transfer to the practice yard |
| `src/sol/fireControl.js`, `scope.js`, `watch.js` | Targeting, model picking, shot tracking and damage control |
| `src/sol/library.js`, `tools/breach_library.py` | Offline and hosted model viewer with a live test hit |
| `src/sol/flight.js`, `sortie.js` | Simulation, flight commands, time controls and instrumentation |
| `src/sol/helm.js`, `contact.js`, `drift.js` | Steering, stopping prediction, contact dynamics and the rendezvous drill |
| `src/sol/inertialView.js`, `navConsole.js`, `navConsole.css` | Position-following camera, jets, instruments and touch controls |
| `src/sol/volume.js`, `orbitSky.js`, `bodies.js` | Perspective cameras, planetary shaders, ships, drones, rocks and arrays |
| `src/sol/tactical.js`, `lite.js` | Tactical projection, graphic overlays and software 3D |
| `src/model.js`, `surface.js`, `showroom.js` | Carrier geometry, materials and inspection renderer |
| `src/sol/yard.js`, `shipyard.js`, `yard.css` | Parts, storage, blueprint rules, pricing, fleet validation and the full editor |
| `src/sol/grid.js`, `drafting.js`, `ships.js` | Six faces, 24 orientations, compact layouts, connection rules, history and sample hulls |
| `src/sol/foundry.js`, `foundry.css`, `snapView.js`, `projection.js`, `handles.js` | Hull builder, guides, ports, camera, pointer and touch input |
| `src/sol/modules3d.js`, `forge3d.js` | Procedural module meshes, lights, adaptive detail and ray picking |
| `src/sol/balance.js` | Mass, inertia, thrust alignment, performance and weapon or bay positions |
| `src/sol/workshop.js`, `workshop.css` | Practice profile, earned starting snapshot and preset gallery |
| `src/sol/fittings.js`, `yardView.js`, `construction.js`, `glb.js` | 3D mounts, assembly and transfer animation, picking and export |
| `src/sol/blueprint.js`, `miniature.js` | Bridge portraits and compact ship models |
| `src/sol/inspector.js`, `assembly.js` | Module picking, exploded positions and isolation |
| `src/sol/index.js`, `dashboard.js`, `panels.js` | Campaign interface and transitions |
| `src/sol/widget.*`, `widgetHull.js` | Page interface and host integration |
| `src/main.js`, `battle.js`, `battle-view.js`, `fleet.js` | Mode switching, Skirmish and shared carrier stats |
| `src/sound.js` | Synthesized music and effects |

## Optional verification

After building, use `npm run test:continuity` for the two-tab save conflict, delayed Page updates, fast travel after building Magpie, and the railgun cooling lockout. Run `npm run test:loop` to play both the standard fleet and custom Pioneer routes through all 21 destinations in fresh browser profiles. Each run returns to Earth for two more patrols and a refit before testing reload and an explicit restart. These checks store screenshots and logs under `scratch/evidence/` unless you set `EVIDENCE`.

For browser checks install `playwright==1.62.0` for Python and a Chromium executable. Set `CHROMIUM` if it differs from `/usr/bin/chromium`. The scripts start temporary loopback HTTP servers. Run performance sampling with other tests stopped.

```sh
npm run test:vector
npm run test:vector-browser
npm run test:vector-page
npm run test:vector-cloud
npm run record:vector
npm run review:vector
npm run test:orbit
npm run test:orbit-browser
npm run test:orbit-cloud
npm run review:orbit
npm run build:library
npm run test:recovery
npm run test:recovery-sweep
npm run test:maintenance
npm run test:maintenance-browser
npm run test:wing
npm run test:wing-browser
npm run test:wing-glb
npm run test:ports
python3 tools/flightdeck-gallery.py
blender -b --factory-startup --python-exit-code 1 --python tools/flightdeck-models.py
npm run test:flightdeck-sweep
npm run test:cloud
npm run test:recovery-browser
npm run test:recovery-offline
npm run test:recovery-perf
npm run test:breach
npm run test:library
npm run test:foundry
npm run test:exchange
npm run test:motion
npm run test:offline
npm run test:breach-glb
npm run test:magpie-glb
npm run test:examples
npm run test:career
npm run test:campaign
python3 tools/sol-devices.py layouts mobile navigation assembly desktop offline
python3 tools/sol-devices.py measure
node tools/yard-combinations.js
node tools/yard-trials.js
npm run test:yard
python3 tools/yard-browser.py measure
python3 tools/yard-offline.py firefox webkit
npm run test:models
python3 tools/inspection.py
python3 tools/touch.py
npm run test:skirmish
npm run test:rebuild
```

The optional direct-file checks need Playwright’s Firefox and WebKit runtimes with their host libraries. To install both browser runtimes, use `python3 -m playwright install firefox webkit`. Those tests open a new profile, load the local game with network requests unavailable, test a draft, commit a ship, save, reload and switch to the main campaign.

Run `npm run test:flightdeck-sweep` to break every module on all 20 included ship plans. `npm run test:recovery-sweep` reproduces the earlier 17-plan set. The script uses an endgame save with all technology, positions it over Earth and applies a direct hit to one section at a time. It checks the same damaged profile on both save formats, repairs the ship with empty reserves and also replaces sections individually on an independent copy. The final flight must match the original layout, health and thrust without gaining spare parts. A second pass stages a full crate of recovered weapons, drives and bays and tests each alternative on those plans and the four standard frames. Rejected orders must leave the complete campaign unchanged.

The browser test for the opening engagement exports the wreck as a save code. `node tools/breach-starter.js --verify` compares this with a fresh simulation and tries the same opening orders on six different targets. It also verifies the Magpie build and the cost when a component is missing. `MAGPIE_ONLY=1 python3 tools/check-widget.py` checks just this checkpoint in the compact game. Both Blender tests take their GLBs from the browser exports in `scratch/breach/exported`.

The campaign test operates the visible game from Earth through Pluto. The `--foundry` route commissions one player-built ship after Earth and upgrades the same ship three times. `node tools/foundry-career.js` regenerates the four paired blueprints and checkpoints in `examples/breach`. `tools/sol-tour.js` can also write earned saves with `CHECKPOINTS=scratch/checkpoints node tools/sol-tour.js`. The Page test uses a local script-only host when the official developer frame is absent. Neither test writes to a live Page.

To re-create the 6.2 offline package, follow the [Wing Service run notes](game-dev/slices/maintenance/report.md#reproduce). The package includes the game, three carrier plans, three GLB exports, Saturn checkpoints and a local flight guide. The gameplay video is included when recorded.

To regenerate artwork, use `python3 tools/get-maps.py` for optional source maps. It verifies the downloads against `game-dev/slices/sol/planet-inputs.sha256`. For a local audit run `python3 tools/get-maps.py --verify-only`. With the maps installed, run the following from the project root.

```sh
python3 tools/render.py --verify
python3 tools/worlds.py --verify
python3 tools/worlds.py --surfaces --verify
```

Omit the verification flag to replace the rendered assets. `python3 tools/compact.py --page` rebuilds the Page artwork. `python3 tools/export-fleet.py` exports the GLB files. `blender --background --factory-startup --python-exit-code 1 --python tools/check-fleet.py` reimports and measures them. For the Blender workshop, run `blender -b --factory-startup --python-exit-code 1 --python tools/workshop.py` and then `blender -b --factory-startup models/Orbital-Vanguard.blend --python-exit-code 1 --python tools/check-workshop.py`. Results may vary between graphics drivers. The original Earth backdrop is a saved input.

The [recovery scene](models/recovery/Orbital-Vanguard-Recovery.blend) opens at frame 136, under tow. Scrub back to frame 42 for both drones or forward to 243 for the engine installation. [Service models and instructions](models/recovery/README.md) include the exported ship, Vega tug, repair drone and a [refitted Calypso plan](models/recovery/Calypso-Torch.ovhull). Use `npm run models:recovery` to regenerate them from a built game, or `npm run test:recovery-scene` to verify the existing rig and render its four stills.

For the four main designs, see the [Breach model notes](models/breach/README.md). The separate [Magpie scene](examples/breach/Orbital-Vanguard-Magpie.blend) marks the two acquired components in **Earth · Recovered intact**. Its [GLB](examples/breach/Magpie.glb) is the export from the commissioned ship. The six [Foundry ships](models/foundry/README.md) use the same part scale. The [classic workshop](models/shipyard/README.md) contains the eight earlier fixed-frame designs. **python3 tools/foundry-thumbs.py** redraws the module palette from the game models. This can vary with the graphics driver. Keep the provided assets for a byte-identical build.

Read the [Recovery test report](game-dev/slices/recovery/report.md) for measured results and test conditions. These commands record a new captioned game session, update the local review board and package the tested build. Install the browser dependencies and FFmpeg with libx264 and drawtext first. The recorder advances a real game at fixed intervals so software rendering can finish each frame. Its playback rate is independent of device performance.

```sh
python3 tools/yard-score.py --breach
python3 tools/recovery-record.py
python3 tools/recovery-film.py
npm run review
npm run release
npm run verify:release
```

The source archive includes the game, Page fragment, scripts, original art and model inputs, checkpoints and selected evidence. The release process verifies the tested build hashes. The verifier extracts the archive in a clean folder, installs locked dependencies and reruns the tests and both builds. Use the two build commands above for ordinary development. Regenerate evidence for a changed build before making a release.

## Credits

The supplied Drone Carrier diagram informed the four original meshes. The scenario and encounters are original. Solar System Scope provided the source maps under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). See [image credits](assets/NOTICE.txt) for adaptations. Three.js and the Space Grotesk, Oxanium, Orbitron and IBM Plex Mono font licenses are embedded in the full HTML.
