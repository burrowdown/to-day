# to-day

Daily checklist tool just for me, extremely vibe-coded.

Design and decisions live in [planning.md](./planning.md). Due-engine test cases, to be written before the engine itself, are in [test-cases.md](./test-cases.md).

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
