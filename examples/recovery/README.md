# A drive lost over Mars

Start with **Menu → Recovery drill** to try this encounter after the withdrawal. In the Page edition open **Fleet → Recovery drill**. Practice is separate from your active campaign.

These optional checkpoints come from one continuous run. Importing a checkpoint replaces the campaign in the active profile. Export your current save first.

| File | Day | Stage |
|---|---:|---|
| [win.json](win.json) | 1 | Earth is safe. Recover the wreck and its Torch cluster and Strike deck. |
| [before.json](before.json) | 73 | Calypso starts the Mars encounter with 18 working sections. |
| [adrift.json](adrift.json) or [Page save code](adrift.txt) | 74 | The ion drive is gone. The solar wings and one sphere are damaged. |
| [patched.json](patched.json) | 75 | Leviathan-L’s drones have patched all attached parts. No main drive. |
| [berthed.json](berthed.json) | 105 | The convoy has arrived at the Earth shipyard. Select section 18 to see compatible engines. |
| [fixed.json](fixed.json) | 106 | A recovered Torch cluster occupies the old mount. |
| [after.json](after.json) | 146 | The return flight and victory at Mars are complete. The ship took fresh damage. |

In the full game use **Menu → Import save** for JSON. To load a code, use **Log → Save codes** on the Page or **Menu → Save codes** in the full game. Copy the entire line beginning with `OV1.` and check the date before confirming.

In the source project, run `node tools/recovery-drill.js --verify` to reproduce [the flight log](trace.json), the JSON checkpoints and the code with ordinary campaign actions. The first encounter uses a spine shot to preserve the engine. The drone order prioritizes the damaged sphere. After the tug arrives, the order consumes one captured engine without charging alloy. Every checkpoint must load successfully in the full game and round-trip through the compact code format.
