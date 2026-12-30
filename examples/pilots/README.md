# Echo’s service record

For practice, start [before ejection](https://mixers28.github.io/scifi/#rescue-flight) or [with the beacon active](https://mixers28.github.io/scifi/#rescue-drill). Both use the rescue drill slot in this tab.

These files are also valid **Menu → Import save** checkpoints. Import replaces the selected campaign. Export your own save first or use the isolated drill.

| Checkpoint | Situation |
|---|---|
| [Before](../wing/before.json) | Saturn approach with the wing intact |
| [After](../wing/after.json) | Shrike 02 destroyed, Echo adrift at Saturn |
| [Recovered](recovered.json) | After the one-day rescue, Echo in reserve with 20 XP |
| [Assigned](assigned.json) | Wing restored, Echo assigned to the replacement Shrike 02 |
| [Captain](captain.json) | 270 XP, 11 battles, 25 launches and 7 recoveries |

[The flight log](trace.json) records the intervening battles. This file is evidence and cannot be loaded as a save. Run `node tools/wing-drill.js` then `node tools/pilot-drill.js` to verify these checkpoints against the simulator. Add `--write` to regenerate the respective examples after an intentional balance change.
