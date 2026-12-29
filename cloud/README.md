# Private campaign saves

The [signed-in game](https://orbital-vanguard-save.regal-frog-1906.chatgpt.site/) runs behind the private Site’s ChatGPT sign-in. The site owner is the intended player. A GitHub Pages visitor can play and back up their local fleet without signing in. See [switch between PC and phone](../README.md#switch-between-pc-and-phone).

## Where data goes

| Request | Result |
|---|---|
| `GET /` | The Worker streams the single HTML game from the fixed, public Pages URL. It sends a fresh request with no incoming cookies or identity headers. |
| `GET /transfer` | Same game with a one-time, user-initiated transfer from the Pages window. Both windows check the exact origin and window reference. The player reviews each slot before writing. |
| `GET /api/saves` | The signed-in player’s campaign and workshop slots, with timestamps, revision counters and an opaque account tag. |
| `POST /api/saves` | One validated save. The Worker requires the same origin, JSON, the current account tag, a known slot and the expected revision. A conflicting update returns status 409 and the current version. |
| `GET /health` | A read-only database readiness check with no player data. |

The Sites gateway authenticates the player and supplies `oai-authenticated-user-id`. Only the gateway-provided ID determines the owner. The returned tag guards against an account change in an open tab. There are no account tokens or write credentials in the game, saves or source. Keep the Worker behind a trusted gateway that sets the identity header. Never expose a server that trusts an identity header supplied by a browser.

D1 holds the latest checkpoint for each slot. There is no version history. Completed uploads remove the matching queued change from local storage. Queued changes are scoped to the current account and retry on reconnect. A lost reply is safe to retry. Keep a private `.ovfleet` backup before choosing between conflicting versions. The backup is plain JSON.

The private game executes code published from this repository. Keep write access to the repository restricted to trusted maintainers. GitHub Pages itself receives no save data. If the Pages release is unavailable, the signed-in game cannot start and existing checkpoints stay intact.

## Build and verify

From the game repository with Node 24, Python 3 and Playwright for the browser checks, run

```sh
npm ci
npm run build
npm run test:cloud
npm run test:ports
```

The browser checks intercept requests in fresh profiles and route them through the Worker with synthetic identities and in-memory SQLite. They never access a player’s account. The full tests cover campaign damage, profile transfers, an offline ship edit, stale writes, signed-in isolation, mobile controls, physical launch clearance and GLB metadata.

## Deploy the save service

Keep the private Site in its own checkout. Use a Worker Site with a D1 binding named `DB`, its existing `.openai/hosting.json` and private access. From this repository, supply the absolute path of that checkout.

```sh
node cloud/build.js /path/to/private-site
cd /path/to/private-site
bash scripts/build.sh
```

The build bundles the game’s real save validator into `worker/index.js`, copies the tracked migrations and produces the Worker under `dist/server`. Review the checkout, commit it to the same Site source repository and deploy a private version. Apply schema changes with a new numbered migration. Keep the same Site ID to retain the database and stable player identities.

Ordinary client changes ship automatically with the GitHub Pages release. For a new save format, first deploy a backwards-compatible Worker that accepts both formats. Then publish the client. Check the private game’s sign-in, database readiness and served HTML after deployment.

For a separate installation, set the game and cloud origins in `src/sol/cloud.js`, the public game URL in `cloud/worker.js` and the local fallback in `src/main.js`. The Pages-to-Site transfer requires the exact two published origins. No CORS access to the save API is needed.
