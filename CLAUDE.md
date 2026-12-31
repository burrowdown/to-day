# to-day

A personal daily checklist app: single user, mobile first, no animation.

- [planning.md](planning.md) is the source of truth for design. Read the relevant section before building something, and check "Settled decisions" before proposing an alternative.
- [test-cases.md](test-cases.md) specifies the due engine. Each row becomes one `it()`, written before the implementation.
- If a decision changes, update planning.md in the same change.

## Commands

```bash
npm install
npm run dev        # Vite on :5173, Express on :3001, proxied
npm run build      # typecheck, then build
npx vitest run     # run tests once (npm test may stay in watch mode)
npm run db:generate  # write a migration from server/schema.ts
npm run db:migrate   # apply migrations: the user runs this, never you
```

Use Node 24, the version pinned in package.json and the newest Vercel supported when the plan was written. Don't use `vercel dev`; it mishandles the SPA rewrite.

## Layout

- `api/index.ts`: the single Express app, deployed as one Vercel function. Vercel turns other files in `api/` into live endpoints, so put server modules elsewhere.
- `server/`: server modules imported by `api/index.ts`, with their tests.
- `server/schema.ts`: the Drizzle tables. Generated migrations go in `drizzle/`; don't edit one that has been applied.
- `server/due.ts`: the due engine. `server/tasks.ts`: the task routes.
- `scripts/dev-server.ts`: local-only entry point for the API. `app.listen()` belongs here, never in `api/`.
- `src/today.ts`: today's list on the client: held order, optimistic checks, tabs. No React in it, so it's tested without a browser.
- `src/manage.ts`: the Manage screen's grouping, also without React.
- `src/`: the React client. It may import types from `server/`, never code. Shared form styles are in `src/controls.module.css`.

A new server folder also has to be added to `include` in `tsconfig.node.json`, or the build won't typecheck it, and to `--watch-path` in the `dev:api` script.

Node runs the TypeScript directly in local dev, so relative imports need the `.ts` extension, and enums, namespaces and constructor parameter properties aren't allowed.

## Stack

TypeScript, React, Vite, Express 5, Vitest, PGlite (tests only). Chosen but not all installed yet: Neon Postgres (HTTP driver), Drizzle, zod, Luxon (server only), wouter, TanStack Query, CSS Modules. Ask before adding any other dependency.

## Rules that are easy to break

**Dates**
- Logical dates are `YYYY-MM-DD` strings, never `Date` objects. In Drizzle, use `date(..., { mode: 'string' })`.
- The timezone is always `America/Los_Angeles`, named explicitly. Never rely on the host's timezone.
- The day starts at 4am: take the Pacific calendar date, and if the Pacific hour is below 4, go back one day. Don't subtract four hours.
- The due engine never reads the clock; `today` is passed in. Its tests run under `TZ=UTC`.
- The client never works out "today". It uses the `logicalDate` the server returns.

**Data**
- Tasks are archived, never hard-deleted. Unchecking a task does delete that day's completion row.
- Completing a `once` task sets `archivedAt`; unchecking it clears `archivedAt`. Changing a task to or from `once` can also change `startDate` and `archivedAt` (`scheduleChange` in `server/tasks.ts`).
- Completions are unique on `(taskId, completedOn)`, and completing is idempotent.
- Migrations are run by hand by the user. Never apply them yourself or add them to the build.

**API**
- Validate every request body with zod.
- Send `Cache-Control: no-store` on every API response.

**UI**
- Checkboxes update optimistically and visibly revert on failure. No retry queue: mutations use `networkMode: 'always'`.
- A same-day refetch never re-sorts the list. Only a change of `logicalDate` does.
- Touch targets are at least 44px. Nothing is ever shown as overdue.

**Out of scope for v1:** subtasks, reminders, offline support, multiple users, a settings screen.
