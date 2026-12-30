# Phalanx returns from Saturn

[Play the wing drill](https://mixers28.github.io/scifi/#wing-drill). You start after a victory and recovery. The drill has its own checkpoint for this tab. Use **Menu → Reset drill** to repeat it or **Exit drill** to return to your campaign.

| Tail | Returned hull | Crew order |
|---|---|---|
| Peregrine 01 | 77 / 92 | Can fly. Select **Carrier → Repair** and confirm to spend one alloy and one day. |
| Shrike 01 | 16 / 50 | Grounded. Select **Shipyard → Repair** to spend one alloy and one day. |
| Shrike 02 | 0 / 50 | Lost. Select **Shipyard → Use salvaged hull kits → Rebuild**. One hull kit covers the full alloy price. The yard needs two days. |

Leave the hangar and start a patrol. Press **2** to launch, **K** to open flight controls and **L** to recall your selection. You can also repeat the drill and compare **Restore wing** quotes. The shipyard can handle all three orders in parallel in two days.

## Files

- [before.json](before.json) starts before the Saturn engagement. Phalanx carries a railgun fighter and two interceptors.
- [after.json](after.json) starts on day 533 after the battle and salvage. This is the built-in drill.
- [restored.json](restored.json) starts on day 537 after the three individual orders above. The carrier itself still has damage.
- [trace.json](trace.json) records the flight, captures, recovery, quotes and next patrol. It is a test record.
- The three `.ovhull` files are reusable carrier designs. Open them in **Plans → Open file**. Each includes the wing configuration. **Wayfarer Pair** carries two craft, **Shearwater Lance** carries four and **Vigil Wing** carries thirteen.

**Importing a campaign replaces the selected save.** Use the drill link to play without importing. To inspect the other checkpoints, back up your progress first and use **Menu → Import save** in a spare profile.

Run `node tools/wing-drill.js` to replay from a fresh campaign and verify the files. The instructor launches the wing at 3.5 seconds and targets the enemy engines half a second later. Three captures yield three hull kits. Add `--write` only to regenerate the four JSON files after a deliberate simulation change.
