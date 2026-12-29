# Flight Deck

**[Open Vigil](https://mixers28.github.io/scifi/#workshop/vigil)** · **[Build from a bare core](https://mixers28.github.io/scifi/#workshop/build)** · **[Move local progress](https://mixers28.github.io/scifi/#cloud)** · **[Private game](https://orbital-vanguard-save.regal-frog-1906.chatgpt.site/)**

![Vigil in the orbital workshop with four hull ports](captures/vigil.webp)

## What changed on an existing ship

Both captures use the same 44-section Breakwater blueprint in a 1440 × 900 browser with guides off. The upper armor follows the spine. Windows and recessed belts now run along neighboring sections. A missile hit can still tear the connections apart.

| Previous release | Flight Deck |
|---|---|
| ![Breakwater's separate armored boxes](captures/prior-breakwater.webp) | ![Joined shoulder armor and side ports](captures/breakwater.webp) |

![A strike fighter clearing a lit runway on Vigil's port side](captures/flight-deck.webp)

A pressure drum, sphere, hull section or cargo hold can carry one launch port. The rails, door frame and cutout belong to the host. One flight group can leave through any unblocked face. The editor checks the full lane and keeps the aperture aligned when the drum rotates. A paired edit mirrors the exit. Independently equipped sides keep their own flight groups when you move or rotate both shells.

## Build and fly

| Hull | Sections | Launch ports | GLB triangles |
|---|---:|---:|---:|
| [Wayfarer](https://mixers28.github.io/scifi/#workshop/wayfarer) | 9 | 1 multirole | 39,846 |
| [Shearwater](https://mixers28.github.io/scifi/#workshop/shearwater) | 23 | 1 strike | 76,526 |
| [Vigil](https://mixers28.github.io/scifi/#workshop/vigil) | 47 | 2 strike, 2 multirole | 164,816 |

| Early pressure vessel | Swept railgun escort |
|---|---|
| ![Wayfarer](captures/wayfarer.webp) | ![Shearwater](captures/shearwater.webp) |

1. Open **Flight deck** with **L**. Choose a host, flight group and clear exit. Drag the preview to see the depth of the opening. Choose **Test launch** to play the sequence, or step through it with reduced motion enabled.
2. Select **Fit port** or **Update port**. Check power, save the plan and start **Test flight**. Press **2** or use the wing control. A strike port launches five fighters. Craft leave 0.16 simulation seconds apart per port, inheriting their carrier’s velocity. The preview uses slow motion.
3. Use **Stress test** to check whether losing a supporting joint cuts off the flight deck. In combat, destroying the port cancels its queued launches. Surviving detached equipment can enter the wreck inventory.
4. To repeat a design, open **Plans → Open plan**. To start fresh, choose **New hull**. Download an editable 3D model with **GLB** or open a [portable design](../../../examples/flightdeck) with **Plans → Open file**.

## Switch devices

The [private game](https://orbital-vanguard-save.regal-frog-1906.chatgpt.site/) uses the owner’s ChatGPT sign-in and saves the campaign and workshop separately. GitHub Pages retains local progress until the player explicitly transfers it. Follow the [first transfer steps](../../../README.md#switch-between-pc-and-phone). Wait for **Cloud saved** before switching. A running battle and an unsaved draft stay on the current device.

| Launch preview | Phone plan library | Recovered repair port |
|---|---|---|
| ![Fighter leaving the hull](captures/launch.webp) | ![Saved plans appear above the examples](captures/phone-plans.webp) | ![An upper repair port after offline editing](captures/phone-ports.webp) |

The test phone repaired a drive-disabled ship near Mars while a stale desktop issued a tow to Earth. The service returned a conflict. The desktop kept both choices until it was told which to use. A later offline workshop edit reached the phone after reconnection. A second test account had no saves until explicitly importing a backup.

![Both competing checkpoints shown for review](captures/conflict.webp)

## Technical evidence

- [Checks and file hashes](checks.json) and [component notes](parts.json) identify the inputs. The previous build was the public game from commit `88755fe`.
- [Recovery sweep](captures/sweep.json) covers 448 forced hits on 20 blueprints, 1,073 individual replacements and 2,437 checkpoint comparisons. Swaps also exercised all four fixed frames. The tests rejected wrong slots and insufficient power.
- [Blender imports](captures/models.json) record actual triangle counts and the six launch ports. All three exports retained editable section groups, vertex colors, materials, orientations and blueprint fields.
- [Transfer trace](captures/transfer.json) contains synthetic test identities and response codes. The automated account tests use the Worker code and a temporary SQLite database behind a simulated identity gateway. The deployed service’s readiness check accessed its D1 table. A non-player request could not read saves.
- The compact Page fragment ran in a local host. It fits within 256 KiB and supports port editing and manual transfers. Live private sync is available in the full game.
- No paid asset generation was used. The meshes, launch animation and three example plans are original. The engineering reference supplied the design direction. Planet artwork credits are in [the asset notices](../../../assets/NOTICE.txt).

## Reproduce

Use Node 24, Python 3, Playwright and Chromium. Blender 4.3.2 was used for the import check. Run these commands from the project root.

```sh
npm ci
npm run build
npm test
npm run test:examples
npm run test:flightdeck-sweep
npm run test:cloud
npm run test:ports
npm run test:page
python3 tools/flightdeck-gallery.py
blender -b --factory-startup -t 2 --python-exit-code 1 --python tools/flightdeck-models.py
```

Set `PREVIOUS_GAME_DIR` to a folder with the previous `index.html` to add the comparison shot. For other installed Playwright runtimes, set `GAME_BROWSER` to `webkit` or `firefox`. Test captures under `scratch/ports` use disposable profiles. Build instructions for the Worker are in the [service guide](../../../cloud/README.md).

## Still to playtest

No physical phone or personal account was used. Device speed, touch comfort, sign-in across real devices and player preferences remain open. A useful first playtest is to fit asymmetrical ports on Vigil, save under a new name, reopen the design on a phone and fly it. Check how easily you can identify each launch group at combat zoom.
