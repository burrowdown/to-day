# to-day — planning

A personal daily checklist app. Single user (me), mobile first, no animation, no frills.

## Goals

- Open it on my phone, see exactly what I should do today, check things off.
- Tasks recur on flexible schedules; anything I miss rolls over instead of disappearing.
- Four tabs: All, Body, Brain, Fun.

## Non-goals (v1)

- Multi-user, sharing, notifications, offline support, animation, native apps.
- No reminders or push. If I don't open the app, nothing happens.

---

## Stack

- **Frontend:** TypeScript + React + Vite.
- **Auth:** GitHub OAuth, used purely as a lock — my GitHub account ID is the only one allowed in.
- **Backend + DB:** see decision below.

### Hosting and database options

The constraint is: hosted, permanently free, near-zero traffic, and it must not quietly delete my data.

| Option | Free tier reality | Notes |
| --- | --- | --- |
| **Neon** (serverless Postgres) | 0.5 GB storage, 100 CU-hours/project/month, permanent | Scales to zero after 5 min idle, wakes on connect (~sub-second). Has an HTTP driver, so it works from serverless functions without connection-pool problems. |
| **Supabase** (Postgres + auth) | 500 MB, 50k MAU, unlimited API requests | Paused after 7 days of no DB activity, restorable for a year. A daily-use app never idles that long, but a two-week vacation means a ~30s wake-up. |
| **MongoDB Atlas M0** | 512 MB, always free, no auto-pause | Fine, but the data here is relational and tiny, so document storage buys nothing. |
| **Cloudflare D1** (SQLite) | 5 GB, 5M reads/day | Great limits, but Workers run a non-Node runtime, so no Express. |

Places **not** to put things:

- **Render free Postgres** — time-limited and then deleted. Disqualifying.
- **Render free web services** — spin down after 15 min idle with a 30–60s cold start. Unusable for an app I open for ten seconds at a time.
- **Fly.io / Railway** — no real free tier anymore.

### Recommendation

**Neon for the database + Express deployed as Vercel serverless functions, with the Vite build served as static files from the same Vercel project.**

Reasoning:

- Postgres, not Mongo. Tasks reference a parent task and completions reference tasks; that's relational, and `nextDue` queries are easier in SQL.
- Neon over Supabase. Both idle down, but differently in a way that matters: Neon suspends compute after 5 minutes and resumes automatically on the next connection in well under a second, whereas Supabase *pauses the project* after 7 days and needs a manual restore taking ~30 seconds. Neon's is a pause you never notice; Supabase's is one you have to go fix. And I'm writing my own auth anyway, so Supabase's real advantage — built-in GitHub OAuth — goes unused.
- Vercel Hobby is free forever for personal projects, has no spin-down for static assets, and serverless cold starts are a few hundred milliseconds rather than Render's 30+ seconds. It also gives somewhere safe to keep the GitHub OAuth client secret, which a pure Vite SPA cannot do.
- Everything lives in one repo and one deploy.

The main tradeoff: Vercel functions can't hold state between requests and have a short execution timeout. Neither matters for CRUD on a few dozen rows.

**Fallback if this gets annoying:** Supabase for both database and GitHub auth, with no API code at all — access control moves into row-level security policies. Fewer moving parts, less control.

### Auth flow

1. `GET /api/auth/login` generates a random `state` value, stores it in a short-lived cookie, and redirects to GitHub OAuth carrying it.
2. `GET /api/auth/callback` verifies `state` matches before doing anything else, then exchanges the code for a token, reads the GitHub user ID, and rejects anything that isn't mine (ID hardcoded in an env var).
3. Sets a signed, httpOnly, secure, `SameSite=Lax` session cookie with a 90-day expiry. Long, because logging in on my phone every week would be the thing that kills the habit.
4. Every route checks the cookie except `/api/auth/login` and `/api/auth/callback`, which can't — the gate is middleware with those two exempted, rather than a check remembered per handler.
5. `POST /api/auth/logout` clears it.

The `state` parameter isn't optional decoration — it's what stops an attacker from completing an OAuth flow in my browser with their code. And `SameSite=Lax` is what keeps the state-changing routes safe from cross-site requests, which is why there's no separate CSRF token scheme.

No user table needed. There is one user and it's me.

### Dependencies

Deliberately few. The notable calls:

**Luxon, server-side only.** Not for the recurrence logic but for the calendar arithmetic beneath it. Pacific observes daylight saving, so "add one day" has to mean a calendar day rather than 24 hours, or twice a year everything slips an hour and lands on the wrong logical date. Same for "last day of this month" and "what weekday is this". Native `Date` gets all of that wrong in ways that only surface in March and November.

Luxon over the alternatives because it takes its timezone data from `Intl` (so there's no bundled tzdb to go stale), it's immutable, and it's deliberately shaped like `Temporal`, making a later migration mechanical. Since due calculation is server-side, this never ships to the phone and its ~23KB is irrelevant — the usual argument between date libraries doesn't apply here.

**No `rrule`.** The obvious candidate, and it doesn't fit. It's built to expand a series between two dates, but the due rule needs the single most recent occurrence on or before today, so it would generate occurrences only to discard them. Its format is RFC 5545 strings, meaning a translation layer to and from the tagged union that's larger than the five functions it replaces. And it's stale — 2.8.1 has been current for years with a long tail of unresolved timezone and DST issues.

**zod** for validating `frequency` at the API boundary. It's a `jsonb` column, so Postgres won't stop a malformed shape from being written. `z.discriminatedUnion` is a direct match for the frequency type, and the TypeScript type gets inferred from the schema instead of being declared twice and drifting.

**Not using native `Temporal`**, despite `Temporal.PlainDate` being the perfect type for a logical date. It reached Stage 4 in March 2026 and is in Chrome 144, Firefox 139, and Node 26 — but Vercel Functions currently top out at Node 24, and stable Safari doesn't have it yet either. Worth revisiting when Vercel picks up Node 26; Luxon is the stepping stone.

**The client barely touches dates at all.** The server decides what's due, so the frontend only needs to render a frequency as a human-readable string. That's a pure function over the union, not a dependency.

---

## Deployment

One repo, one Vercel project, two kinds of artifact from a single `git push`. Vercel runs the Vite build and pushes `dist/` to its CDN as static files, and separately bundles the Express app into a **single** Vercel Function — not one per route. Express's own router does the path matching inside it. It runs on Fluid compute, so one warm instance serves multiple requests; at one user and a handful of requests a day, most hits land on a warm instance.

```
api/index.ts        ← Express app, default-exported
src/                ← React app
dist/               ← build output, gitignored
vercel.json
package.json
```

### vercel.json

Required, and **rule order is load-bearing**. Vercel resolves URLs as filesystem paths by default, so without a rewrite, opening a client-side route directly returns Vercel's 404 instead of the app. But a naive catch-all also swallows `/api/*`, so the API rule goes first:

```json
{
  "$schema": "https://openapi.vercel.sh/vercel.json",
  "rewrites": [
    { "source": "/api/(.*)", "destination": "/api/index" },
    { "source": "/((?!api/).*)", "destination": "/index.html" }
  ],
  "regions": ["sfo1"]
}
```

Must be committed at the repo root. If it ends up gitignored the rewrites silently never apply and Vercel reports no error.

### Express constraints

- Export the app as a default export. **No `app.listen()`** — Vercel owns the server lifecycle.
- **A terminal error-handling middleware is mandatory, not hygiene.** Express catches thrown errors and renders its own 500, which prevents Vercel from detecting the failure and recycling the instance — leaving a function in a bad state serving later requests. The handler logs and returns JSON itself.
- Use Neon's HTTP driver rather than a TCP pool. Serverless instances can't share a connection pool, and the HTTP driver sidesteps connection exhaustion entirely.

### Region pinning

**Put the function and the database in the same region.** Vercel Hobby defaults to `iad1` in Virginia; a west-coast Neon instance would then mean every query crosses the country and back, roughly 60–80ms each, several times per page load. `sfo1` plus a matching Neon region makes it a couple of milliseconds. Hobby allows one region — the cost here is only in forgetting to choose.

### Cold starts, honestly

Neon suspends compute after 5 minutes idle and Vercel functions go cold too, so the first open of the morning pays both wake-ups — realistically a second or two before the list renders. Every subsequent open that day is warm and fast.

This is worth stating plainly because "opens fast on my phone" is the entire point of the app, and because it's the same category of problem that disqualified Render above. The difference is one of degree that actually matters: a second or two once a day is a pause, where Render's 30–60 seconds is an app you stop using. If the morning open ever becomes annoying, the fix is a cron ping to keep things warm — not a rewrite.

### Domain

**`to-day.burrow.dev`.** A single CNAME record for the `to-day` subdomain, pointed at the project-specific target from Vercel's project settings (now typically something like `d1d4fc829fe7bc7c.vercel-dns-017.com` rather than the older generic `cname.vercel-dns.com` — copy it exactly, including the trailing period). The apex `A` records stay pointed at GitHub Pages and are untouched; different hostnames, independent records, no conflict. Vercel issues the certificate automatically.

Not `burrow.dev/to-day`, which was the first instinct. DNS maps hostnames rather than paths, and GitHub Pages can't rewrite or proxy, so a path-based URL would mean either migrating the whole apex to Vercel or putting Cloudflare in front to route by path. Both also drag in subpath configuration — Vite's `base`, React Router's `basename`, API calls under `/to-day/api`, cookie path scoping — that a subdomain avoids entirely. The subdomain also gives the session cookie its own origin instead of sharing scope with the Pages site.

OAuth callback: `https://to-day.burrow.dev/api/auth/callback`.

### Preview deployments won't authenticate

Every branch push gets a fresh randomized URL, but a GitHub OAuth App accepts exactly one callback URL and it can't contain a wildcard. So OAuth only ever works on the registered production URL. **Accepted rather than worked around** — previews are useful for eyeballing layout, and real testing happens against production. Worth knowing up front so it isn't diagnosed as a bug later.

### Local development

Not `vercel dev` — it's slow and mishandles these rewrites locally, with the SPA fallback tending to eat `/api` requests. Instead keep the Express app importable on its own and add a small dev entry point that calls `app.listen(3001)`, with Vite proxying `/api` to it. Real HMR on the frontend, and a normal Node process to attach a debugger to. Secrets come down with `vercel env pull .env.local` — which puts production credentials on disk, so confirm `.env*.local` is gitignored before running it the first time.

This is also why the Express app is defined in a module that merely gets re-exported by `api/index.ts`: production and local dev both import the same app, and neither owns it.

### Environment variables

Set in Vercel project settings, per environment: the Neon connection string, GitHub OAuth client ID and secret, a session-cookie signing secret, and my GitHub user ID for the allowlist check.

**None of these may be named with a `VITE_` prefix.** Vite inlines any `VITE_`-prefixed variable into the client bundle as plain text, so a mistyped name here doesn't fail — it silently publishes the database password to anyone who views source. Frontend and backend variables share one Vercel project, which is exactly the arrangement where this mistake happens.

### Not doing

No web app manifest. Home-screen install and standalone display would be cheap, but this runs in the browser like anything else.

---

## Data model

```ts
type Category = 'body' | 'brain' | 'fun';

type Frequency =
  | { kind: 'once' }
  | { kind: 'everyNDays'; n: number }
  | { kind: 'weekly'; days: number[] }        // 0=Sun … 6=Sat, e.g. [1,4]. Must be non-empty
  | { kind: 'monthly'; day: number }          // 1–31, clamped to month length
  | { kind: 'annually'; month: number; day: number };  // Feb 29 clamps to Feb 28 off-cycle

type Task = {
  id: string;
  title: string;
  category: Category;
  frequency: Frequency;                        // jsonb column
  parentId: string | null;
  startDate: string;                           // baseline for the due rule; defaults to creation date
  deferredUntil: string | null;
  archivedAt: string | null;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
};

type Completion = {
  id: string;
  taskId: string;
  completedOn: string;                         // logical date, YYYY-MM-DD
  completedAt: string;                         // real timestamp
};
```

**Two frequency values that must be rejected or clamped rather than stored naively.** An empty `weekly.days` array produces no occurrences ever, so the task is never due and never reaches today's list — it exists, but can only be found and fixed on the Manage screen. zod enforces at least one day. And an `annually` task on Feb 29 would otherwise fire once every four years, so it clamps to Feb 28 in common years, the same rule monthly already uses.

**`completions` needs a unique constraint on `(taskId, completedOn)`.** Without it a double-tap, a retry, or the parent/child cascade racing itself writes two rows for the same day. The constraint makes completion idempotent at the database level rather than relying on the client behaving.

Access is through **Drizzle** — typed schema, generated migrations, and queries that still read like SQL. It's the layer touched most often, so it's worth the schema being the single source of truth for both the migrations and the TypeScript types.

### Why a tagged union for frequency

Each variant gets one function, `lastOccurrenceOnOrBefore(freq, date)`. Adding a new kind later (e.g. "weekdays only", "every other Tuesday") is one new case in one switch, and the scheduling logic never changes. Full iCal RRULE is the alternative, but it's a large spec for rules I can list on one hand. Stored as `jsonb` so the shape can evolve without migrations.

### Why a completions table instead of `lastCompletedAt`

A separate row per completion costs nothing at this scale and makes streaks, history, and "what did I actually do last week" possible later without a schema change. `lastCompletedAt` is derivable with a `MAX()`.

### Categories

One required category per task. The All tab is just the unfiltered list.

### Parent / child semantics

One level of nesting only. A parent is a real task that happens to have children.

- **The parent owns the schedule.** Children have no frequency of their own; they're due whenever the parent is. This avoids a pile of edge cases about a child being due on a day its parent isn't.
- Checking every child auto-checks the parent.
- Checking the parent checks all its children, writing a completion row for each. **This has to be an upsert** — some children may already be checked, and the unique constraint on `(taskId, completedOn)` would otherwise make the cascade fail outright. `ON CONFLICT DO NOTHING` is the whole fix, but only if it's there from the start.
- Unchecking the parent unchecks all children. Unchecking any child unchecks the parent.

Children inherit the parent's category, so a group can't be split across tabs.

Rules the API has to enforce, since "one level" isn't self-enforcing:

- A task that already has children can't be given a parent, and a task that has a parent can't be given children. Re-parenting has to check both directions or the tree silently grows a third level.
- Archiving a parent archives its children. An orphaned child would be unreachable — it has no schedule of its own.
- Archived children don't count toward the group. Checking the remaining live children completes the parent, and a parent whose children are all archived behaves as an ordinary standalone task. Otherwise archiving one step of a group would make that group permanently uncompletable.
- A child's own `frequency` column is meaningless and ignored. It exists only because `Task` is a single type.

---

## Scheduling rules

### The logical day

The timezone is hardcoded to `America/Los_Angeles`. Not read from the browser — that would make the app behave differently on a laptop that's travelled, and quietly reclassify which day a completion belongs to.

On top of that, a `dayStartHour` of 4am so anything done at 1am counts toward the previous day. The logical date is Pacific time shifted back by that many hours. Everything — due checks, completion dates, rollover — uses the logical date, never the raw timestamp.

It's a constant in the code, not a setting. There's no settings table and no settings screen, because this is the only thing that would be in one.

**The engine never reads the system clock.** `today` is always passed in. This isn't only for testability: Vercel functions run with `TZ=UTC`, so any code that implicitly trusts the host timezone works on my laptop and is wrong in production — the worst possible split. The timezone is named explicitly at every conversion, and the test suite runs under `TZ=UTC` to prove it.

**The 4 is load-bearing — don't casually change it to 2 or 3.** On spring-forward day in Pacific the clock jumps from 1:59am straight to 3:00am, so 2am is a wall-clock time that doesn't exist that day and 3am lands exactly on the transition instant. 4 is comfortably clear of both. This is a constraint on the constant, not a preference.

### When is a task due?

One rule covers every frequency kind. Stated precisely, because this sentence is the heart of the app:

> Let **lastOccurrence** be `lastOccurrence(frequency, startDate, today, lastCompletedOn)`.
> The task is **due** if lastOccurrence exists, falls on or before today, and either the task has never been completed or lastOccurrence is later than `lastCompletedOn`.

`startDate` is the baseline that makes the rule total — without it, a task that has never been completed has nothing to compare against. It defaults to the task's creation date, so a weekly task created on a Friday doesn't retroactively owe you every Friday since the epoch.

**Two families of schedule, which is why `lastCompletedOn` is an input.** The kinds don't all anchor the same way:

| Family | Kinds | lastOccurrence is |
| --- | --- | --- |
| Drifting | `everyNDays` | `lastCompletedOn + n`, or `startDate` if never completed |
| Fixed calendar | `weekly`, `monthly`, `annually` | the most recent calendar occurrence on or before today, no earlier than `startDate` |
| Single | `once` | `startDate` |

The distinction matters and isn't cosmetic. "Water the plants every 3 days" means three days after I last watered them — if I'm two days late, the next one should be three days from *then*, not immediately. On a fixed grid a late completion would leave the task due again the next day, which is punishing and wrong. But "every Monday" genuinely shouldn't drift just because I did it on a Tuesday once, so the calendar kinds ignore completion history when locating occurrences and use it only for the comparison.

Consequences that fall out for free:

- Skipping a daily task for five days produces **one** due instance, not five. Misses never stack.
- Incomplete tasks roll over automatically — there's no separate rollover process, they simply stay due.
- A `once` task has exactly one occurrence, at `startDate`. Completing it leaves no later occurrence, so it's simply never due again.

### What today's list actually contains

Not just "what's due" — the query is a union of two sets:

> **(due today, and not archived, and not deferred past today)** ∪ **(anything completed today)**

The second half is what lets a task stay visible after being checked off, since completing it usually makes it stop being due. It's also what makes one-off tasks work cleanly: **completing a `once` task also sets `archivedAt`**, so it drops off tomorrow's list and lands in Manage's archived section instead of accumulating there forever as a completed row nobody can do anything with. Today it's still visible, because it was completed today.

Without that, every one-off ever created would pile up in Manage permanently — which over a couple of years is the majority of the list.

### There is no "overdue"

A task is either on today's list or it isn't. Nothing is late, nothing accumulates guilt, nothing gets a badge or a red color. A thing I've been putting off for a month looks exactly like a thing that came up this morning.

This is a deliberate product decision, and it removes code: no need to compute or store how long something has been pending, and no age-based sorting.

### Deferral

`deferredUntil` hides a task from the list until that date without touching its schedule. Snooze, not reschedule.

The date is **inclusive**: deferring to Friday means it's back on Friday's list, not Saturday's. That's the reading that matches how you'd say it out loud, and it's the kind of off-by-one that's easier to fix now than to notice later.

Deferring a parent defers the whole group — children have no independent `deferredUntil`. Same reasoning as the schedule living on the parent: a group is one unit.

---

## UI

Mobile first, no animation. Assume one thumb.

### Layout

- Four tabs across the top: All, Body, Brain, Fun. Tab state lives in the URL so refresh keeps my place.
- Below that, a flat checklist. Children indented one level under their parent.
- A single add button, and a header button through to Manage.

### The Manage screen

Today's list only shows what's due today, which means without a second surface a monthly task is editable one day in thirty, a deferred task can never be un-deferred, and an archived task can never come back. Manage is that surface.

A separate screen, reached from a header button, listing **every** task grouped by category — due or not, deferred, archived. Each row shows its title and a human-readable frequency, and opens the same edit sheet as the main list. Deferred tasks show their return date; archived tasks are in a collapsed section at the bottom with an unarchive action.

No checkboxes here. Completing things happens on today's list; this screen is for maintenance, and mixing the two is how you tap the wrong thing.

### The all-done state

The state a working checklist app spends most of its time in, so it shouldn't be an afterthought or an accident of an empty `<ul>`. When everything in the current tab is checked, the list shows the completed items grayed out as normal with a plain line of text above them confirming the tab is clear. No illustration, no congratulation, no animation.

### Checklist behavior

- Tapping a task's checkbox completes it: it grays out and gets a strikethrough but **holds its position for the rest of the session**, so the list doesn't jump under my thumb.
- On reload, completed tasks sink to the bottom of their tab.
- Tapping again unchecks it (deletes today's completion row).
- Tap the task title (not the checkbox) to open edit/defer/archive.

### When a request fails

The app is online-only, on a phone, which means requests will fail sometimes — a basement, a walk, a dead spot. The dangerous version of this is an optimistic checkbox that ticks, fails to save, and leaves me believing I did something I didn't. A checklist that silently loses a check is worse than one that admits it.

So: check optimistically, because waiting on a round trip for every tap would feel awful, but on failure revert the checkbox and show a plain inline message. No retry queue, no background sync — that's the offline support this version deliberately doesn't have. Just don't lie about what got saved.

### When the day rolls over while the app is open

Realistic on a phone, where the tab is never actually closed: open it at 11pm, glance again at 5am, and the list is showing yesterday. Refetch on `visibilitychange` when the tab becomes visible again, and compare the logical date the payload was computed for against the current one.

This is cheap to do and confusing to omit — the failure mode is checking off tasks against the wrong day, which then writes completions with yesterday's `completedOn`.

**But the refetch must not re-sort a same-day list.** These two rules fight: completed tasks are supposed to hold their position for the session, and a refetch returns them freshly sorted to the bottom. Backgrounding the app for a minute would visibly rearrange the list under my thumb. So a refetch only re-sorts when the logical date has actually changed — otherwise it updates the data in place and leaves the existing order alone.

### Ordering

Incomplete tasks first by `sortOrder`, completed tasks at the bottom. Since nothing is overdue, there's no age-based sorting — the order is stable and predictable, which matters more on a list I look at every day. Manual reordering is a later addition; `sortOrder` exists now so it doesn't need a migration.

Sort by `(sortOrder, createdAt)`, never `sortOrder` alone. Until manual reordering exists every task will have the same `sortOrder`, and Postgres makes no guarantee about the order of rows that tie — so the list really would shuffle itself between loads, which is precisely the thing this section claims it won't do.

### The frequency picker

The fiddliest screen in the app. Assume a 390px phone (~358px usable) and a 44px minimum touch target.

A single row of chips selects the **kind**, and one contextual control appears below it. Everything on one screen, no navigation, no hidden state.

```
Once   Every N days   Weekly   Monthly   Yearly
─────────────────────────────────────────────────
[ control for the selected kind ]
```

New tasks default to **Once**, which has no control at all — so the create form opens as just a title field and a category, and capturing a one-off thought costs zero extra taps. Recurrence is a deliberate act.

| Kind | Control |
| --- | --- |
| Once | None. |
| Every N days | Number input flanked by 44px −/+ buttons, range 1–365. Stepping to 3 never opens the keyboard; typing 17 still can. |
| Weekly | Seven toggle circles, S M T W T F S, multi-select. At ~51px each they fit one row with room to spare. Full day names as aria-labels. |
| Monthly | A 7×5 grid of numbered cells, 1–31, single-select. One tap, no keyboard. |
| Yearly | Native `<input type="date">` with the year ignored. Zero custom code and it gives the native iOS wheel. |

**Short months:** a task set to the 31st fires on the last day of any month that's shorter — Feb 28, or 29 in a leap year. The picker still offers 29–31. Clamping rather than skipping, because missing a monthly task entirely for the sake of a calendar technicality is the wrong behavior for a checklist.

The same applies to the Yearly control, where the native date input will happily let me pick Feb 29. Left alone that's a task recurring every four years; it clamps to Feb 28 instead.

**Later, without rework:** a row of preset chips (Daily, Weekdays, Weekly-on-today) could sit above this, with these controls becoming the "Custom" mode. That's purely additive — it needs one pure function mapping a stored frequency back to a preset — so nothing here has to change to allow for it.

---

## API surface

| Method | Route | Purpose |
| --- | --- | --- |
| GET | `/api/tasks/today` | The union described above — due today, plus anything completed today — in one round trip |
| GET | `/api/tasks` | Every task, for the Manage screen. `?includeArchived=true` |
| POST | `/api/tasks` | Create |
| PATCH | `/api/tasks/:id` | Edit title, category, frequency, parent, startDate |
| POST | `/api/tasks/:id/archive` | Archive, cascading to children. There is no hard delete — history is always kept |
| POST | `/api/tasks/:id/unarchive` | Restore |
| POST | `/api/tasks/:id/complete` | Complete for today, cascading to children or parent |
| DELETE | `/api/tasks/:id/complete` | Uncheck |
| POST | `/api/tasks/:id/defer` | Set `deferredUntil` |
| POST | `/api/auth/logout` | Clear the session cookie |

Due calculation runs on the server so the client never has to reason about dates. Responses include the logical date they were computed for, so the client can tell when its view has gone stale.

All API responses send `Cache-Control: no-store`. A cached checklist is a wrong checklist, and it would fail in the most confusing possible way — showing yesterday's state with no indication anything is off.

Every request body is parsed with zod before it reaches a handler — `frequency` especially, since it lands in a `jsonb` column that Postgres won't police.

---

## Build phases

1. Vite + React + TypeScript scaffold, deployed to Vercel as a static site. Pin the region to `sfo1` and wire up `to-day.burrow.dev` now — the domain has to be stable before the OAuth app is registered.
2. Neon database in a region matching `sfo1`, Drizzle schema and migrations.
3. GitHub OAuth with `state` verification, and the session cookie gate.
4. Task CRUD with zod validation, hardcoded to a single frequency kind (`everyNDays`).
5. The full frequency union and due-date engine, written against the cases in [test-cases.md](./test-cases.md) — this is the part most likely to have subtle bugs (short months, leap years, the 4am boundary, and both DST transitions in each direction), so the tests come first. Vitest, because it shares Vite's config and transform pipeline and so needs no second build setup.
6. The frequency picker UI on top of that engine.
7. Tabs, checklist, session-vs-reload sort behavior, all-done state, failed-request revert, and the visibility refetch.
8. Parent/child cascade, including the one-level and archive-cascade rules.
9. Defer, edit, archive.
10. The Manage screen.

---

## Accepted risks

Written down so they're choices rather than oversights.

- **No backups.** Neon's free tier gives a 6-hour history window and no real backup, so a bad migration or a mistaken bulk delete is unrecoverable after a day. Accepted: it's a checklist, and re-entering a few dozen tasks is an afternoon of mild annoyance rather than a disaster. If it ever holds a long completion history I'd care about, revisit with a cron `pg_dump`.
- **Preview deployments can't authenticate.** See above; real testing happens against production.
- **Free-tier ceilings.** 0.5 GB of Postgres and 100 CU-hours a month against one user writing a handful of rows a day. Not a risk so much as a rounding error, but it's the thing that would break silently if it ever did.

---

## Settled decisions

- No concept of overdue. Things stay on the list until done, with no visual escalation.
- Deferring a parent defers the whole group.
- Archive only, never hard delete.
- Timezone hardcoded to Pacific.
- Frequency picker: kind chips plus one contextual control, defaulting to Once.
- Monthly schedules clamp to the last day of short months.
- Luxon for server-side calendar arithmetic; no recurrence library; zod for validating stored frequencies.
- Deployed at `to-day.burrow.dev` as a subdomain; GitHub Pages keeps the apex.
- Preview deployments won't authenticate, and that's fine.
- Function and database both pinned to `sfo1`.
- No web app manifest.
- Drizzle for schema, migrations, and queries; Vitest for tests.
- A Manage screen for tasks that aren't due today; no checkboxes on it.
- `dayStartHour` is a constant, not a setting. No settings screen.
- Completing a one-off sinks it to the bottom for the day; it's gone tomorrow.
- No backups.
- Optimistic checkboxes that revert visibly on failure. No retry queue.
- Deferral dates are inclusive.
- `Cache-Control: no-store` on every API response.
- Today's list is a union: due today, plus anything completed today.
- Completing a one-off archives it, so it doesn't linger in Manage forever.
- Sort by `(sortOrder, createdAt)` — the tiebreak is what makes the order stable.
- A same-day refetch never re-sorts; only a date change does.
- `everyNDays` drifts from the last completion, floored at `startDate`; the calendar kinds don't drift.
- Weekday lists display Sunday-first, matching the picker.
- The due engine never reads the system clock, and the suite runs under `TZ=UTC` to enforce it.
- Archived children don't count toward completing their parent.
