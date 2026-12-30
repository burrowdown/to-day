# to-day

Daily checklist tool just for me, extremely vibe-coded.

Design and decisions live in [planning.md](./planning.md). Due-engine test cases, to be written before the engine itself, are in [test-cases.md](./test-cases.md).

## Running it

```bash
npm install
npm run dev          # Vite on :5173, Express on :3001, proxied
```

`npm run dev` needs a `.env.local`; the variables are listed under "Environment variables" in planning.md.

`npm run build` typechecks and builds. There is no `vercel dev` — it's slow and mishandles the SPA rewrite, so the API runs as a plain Node process instead. Node 24 strips TypeScript natively, so `scripts/dev-server.ts` runs without a build step or a loader.

## Deployment spike

Before building anything real, the riskiest structural assumption was checked: that a Vite static bundle and a single Express function can coexist in one Vercel project behind `vercel.json` rewrites. All of it passes locally.

| Check | Result |
| --- | --- |
| Express function responds | `{"ok":true,"node":"v24.16.0"}` |
| **Original path reaches the router** | `/api/echo/deep/path`, not `/api` |
| SPA deep link served | `200 text/html` |
| SPA fallback doesn't eat `/api` | `application/json` |
| Unknown API route | JSON `404`, not the SPA |
| Thrown error hits terminal handler | JSON `500` |

The second row is the load-bearing one. `vercel.json` rewrites every `/api/*` request to one function, and the whole single-function-plus-Express-router design depends on Express still seeing the caller's path rather than the rewrite target.

Confirmed on Vercel too: the deployed function sees the original path, and its `TZ` is UTC. The spike's test routes have since been removed, and `/api/health` now needs a session.

**One known local wrinkle:** `node --watch` fails with `EMFILE` under a restricted sandbox even though the descriptor limit is enormous — the filesystem-watch syscalls are what's blocked. It should be fine in a normal shell; if it isn't, `npm run dev:api` without `--watch-path` or a plain `node --env-file=.env.local scripts/dev-server.ts` both work.

## TODO

### Migrate from Luxon to native Temporal once Vercel supports Node 26

**Trigger:** Vercel Functions offering Node 26.x. As of July 2026 the ceiling is 24.x — check the [supported versions page](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions). Node 26 entered the Current line in May 2026 and is scheduled for LTS in October 2026, so Vercel will likely offer it some months after that.

**Why:** `Temporal` reached TC39 Stage 4 in March 2026 and is part of ES2026. `Temporal.PlainDate` is precisely the type this app's domain is built on — a logical date with no time attached — and using it would eliminate a whole class of "is this a timestamp or a date" bugs that Luxon can only discourage rather than prevent. It also drops a dependency.

**What to do:**

1. Bump `engines.node` to `26.x` in `package.json` and confirm with `process.version` after deploying.
2. Replace Luxon in the due-date engine. Occurrence and completion dates become `Temporal.PlainDate`; "now" becomes `Temporal.Now.zonedDateTimeISO('America/Los_Angeles')`.
3. The due-engine test suite should pass unchanged — that's the point of having written it first. Do not modify tests to make the migration pass.
4. Remove `luxon` and `@types/luxon`.

Luxon was chosen partly because it's deliberately Temporal-shaped, so this should be mechanical rather than a rewrite. Not urgent; nothing is broken.
