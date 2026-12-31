# to-day — planning

A personal daily checklist app. Single user (me), mobile first, no animation, no frills.

## Goals

- Open it on my phone, see exactly what I should do today, check things off.
- Tasks recur on flexible schedules; anything I miss rolls over instead of disappearing.
- Four tabs: All, Brain, Body, Fun.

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
| **MongoDB Atlas M0** | 512 MB, free, pauses after ~30 days idle | Fine, but the data here is relational and tiny, so document storage buys nothing. |
| **Cloudflare D1** (SQLite) | 5 GB and 5M reads/day per account, 500 MB per database | Great limits. Workers *can* run Express now via `nodejs_compat` and `httpServerHandler`, so the old "non-Node runtime" objection is stale — but D1 is SQLite with a different operational model, and Postgres is the better fit. |

Places **not** to put things:

- **Render free Postgres** — time-limited and then deleted. Disqualifying.
- **Render free web services** — spin down after 15 min idle with a 30–60s cold start. Unusable for an app I open for ten seconds at a time.
- **Fly.io / Railway** — no real free tier anymore.

### Recommendation

**Neon for the database + Express deployed as Vercel serverless functions, with the Vite build served as static files from the same Vercel project.**

Reasoning:

- Postgres, not Mongo. Completions reference tasks; that's relational, and `nextDue` queries are easier in SQL.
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

A failed callback (bad `state`, cancelled, wrong account, GitHub error) redirects to `/?signin=failed`, and the sign-in screen shows one line saying it didn't work. The reason is only logged.

The `state` parameter isn't optional decoration — it's what stops an attacker from completing an OAuth flow in my browser with their code. And `SameSite=Lax` is what keeps the state-changing routes safe from cross-site requests, which is why there's no separate CSRF token scheme.

No user table needed. There is one user and it's me.

### Dependencies

Deliberately few. The notable calls:

**Luxon, server-side only.** Not for the recurrence logic but for the calendar arithmetic beneath it. Pacific observes daylight saving, so "add one day" has to mean a calendar day rather than 24 hours, or twice a year everything slips an hour and lands on the wrong logical date. Same for "last day of this month" and "what weekday is this". Native `Date` gets all of that wrong in ways that only surface in March and November.

Luxon over the alternatives because it takes its timezone data from `Intl` (so there's no bundled tzdb to go stale), it's immutable, and it's deliberately shaped like `Temporal`, making a later migration mechanical. Since due calculation is server-side, this never ships to the phone and its ~23KB is irrelevant — the usual argument between date libraries doesn't apply here.

**No `rrule`.** The obvious candidate, and it doesn't fit. It's built to expand a series between two dates, but the due rule needs the single most recent occurrence on or before today, so it would generate occurrences only to discard them. Its format is RFC 5545 strings, meaning a translation layer to and from the tagged union that's larger than the five functions it replaces. And it's stale — 2.8.1 has been current for years with a long tail of unresolved timezone and DST issues.

**zod** for validating `frequency` at the API boundary, including the 1–365 range for `everyNDays`. It's a `jsonb` column, so Postgres won't stop a malformed shape from being written. `z.discriminatedUnion` is a direct match for the frequency type, and the TypeScript type gets inferred from the schema instead of being declared twice and drifting.

**Not using native `Temporal`**, despite `Temporal.PlainDate` being the perfect type for a logical date. It reached Stage 4 in March 2026 and is in Chrome 144, Firefox 139, and Node 26 — but Vercel Functions currently top out at Node 24, and stable Safari doesn't have it yet either. Worth revisiting when Vercel picks up Node 26; Luxon is the stepping stone.

**wouter** for routing. There are about five URLs (four tabs and Manage), so React Router's loaders and nested layouts would go unused.

**TanStack Query** for client data: optimistic updates with rollback, refetch when the tab becomes visible, and a cache that outlives screen changes. Two things it doesn't do for us:

- By default it *pauses* mutations while offline and sends them on reconnect, which is the background sync this version rules out. Mutations need `networkMode: 'always'` so they fail and revert immediately.
- It doesn't know about the held list order. A same-day refetch returns completed tasks sorted to the bottom, so `holdOrder` in `src/today.ts` puts each response into the order already on screen, unless `logicalDate` has changed. The held order lives in the query's cached data, which lasts until the browser tab is closed or reloaded.

**CSS Modules** for styling, plus a small global file for colors and spacing. Built into Vite, so not actually a dependency.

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
  "regions": ["pdx1"]
}
```

Must be committed at the repo root. If it ends up gitignored the rewrites silently never apply and Vercel reports no error.

### Express constraints

- Export the app as a default export. **No `app.listen()`** — Vercel owns the server lifecycle.
- **A terminal error-handling middleware, and pin Express 5.** Vercel's own Express guidance is that letting Express render its default 500 page hides the failure from the platform; independent of whether that's the real mechanism, this app wants JSON errors and its own logging rather than an HTML error page, so the handler earns its place either way. The concrete trap is the version: **Express 4 does not forward rejected promises to error middleware and Express 5 does.** On 4, every `async` handler needs a `try/catch` or a wrapper, and a forgotten one is a request that hangs until timeout.
- Use Neon's HTTP driver rather than a TCP pool. Serverless instances can't share a connection pool, and the HTTP driver sidesteps connection exhaustion entirely. Note that it **has no transaction support** — `db.transaction()` throws at runtime. The one place that needs one is completing or unchecking a `once` task, which writes the completion and `archivedAt` together. That uses `db.batch()`, which runs its statements in a single transaction.

### Region pinning

**Put the function and the database in the same region — and check that the pairing actually exists.** Vercel Hobby defaults to `iad1` in Virginia; a west-coast Neon instance would then mean every query crosses the country and back, roughly 60–80ms each, several times per page load.

The obvious choice, `sfo1`, is **wrong**: Neon has no Northern California region. Its US West option is `aws-us-west-2` in Oregon, so `sfo1` would still be a cross-state hop. Use **`pdx1`** (Portland) paired with **`aws-us-west-2`** — same region, single-digit milliseconds.

Being on the west coast at all is the part that matters; the difference between Portland and San Francisco is small. But picking a Vercel region with no Neon counterpart means paying the latency the section exists to avoid, which is the worst of both.

### Cold starts, honestly

Neon suspends compute after 5 minutes idle and Vercel functions go cold too, so the first open of the morning pays both wake-ups — realistically a second or two before the list renders. Every subsequent open that day is warm and fast.

This is worth stating plainly because "opens fast on my phone" is the entire point of the app, and because it's the same category of problem that disqualified Render above. The difference is one of degree that actually matters: a second or two once a day is a pause, where Render's 30–60 seconds is an app you stop using. If the morning open ever becomes annoying, note that **Vercel's Hobby plan caps cron jobs at once per day** with up to an hour of scheduling jitter, so a keep-warm ping has to come from an external scheduler rather than `vercel.json`. Not a rewrite either way.

### Domain

**`to-day.burrow.dev`.** A single CNAME record for the `to-day` subdomain, pointed at the project-specific target from Vercel's project settings (now typically something like `d1d4fc829fe7bc7c.vercel-dns-017.com` rather than the older generic `cname.vercel-dns.com` — copy it exactly, including the trailing period). The apex `A` records stay pointed at GitHub Pages and are untouched; different hostnames, independent records, no conflict. Vercel issues the certificate automatically.

Not `burrow.dev/to-day`, which was the first instinct. DNS maps hostnames rather than paths, and GitHub Pages can't rewrite or proxy, so a path-based URL would mean either migrating the whole apex to Vercel or putting Cloudflare in front to route by path. Both also drag in subpath configuration — Vite's `base`, React Router's `basename`, API calls under `/to-day/api`, cookie path scoping — that a subdomain avoids entirely. The subdomain also gives the session cookie its own origin instead of sharing scope with the Pages site.

OAuth callback: `https://to-day.burrow.dev/api/auth/callback`.

### Preview deployments won't authenticate

Every branch push gets a fresh randomized URL, but a GitHub OAuth App accepts exactly one callback URL and it can't contain a wildcard. So OAuth only ever works on the registered production URL. **Accepted rather than worked around** — previews are useful for eyeballing layout, and real testing happens against production. Worth knowing up front so it isn't diagnosed as a bug later.

### Local development

Not `vercel dev` — it's slow and mishandles these rewrites locally, with the SPA fallback tending to eat `/api` requests. Instead keep the Express app importable on its own and add a small dev entry point that calls `app.listen(3001)`, with Vite proxying `/api` to it. Real HMR on the frontend, and a normal Node process to attach a debugger to. Secrets come down with `vercel env pull .env.local`, which defaults to the **Development** environment — so the variables have to be set for Development in project settings or the file comes down empty and local dev fails with blank credentials and no obvious cause. Production values need `--environment=production`, and that's the invocation to be careful with: confirm `.env*.local` is gitignored before running it.

This is also why the Express app is defined in a module that merely gets re-exported by `api/index.ts`: production and local dev both import the same app, and neither owns it.

### Environment variables

Set in Vercel project settings, per environment: the Neon connection string, GitHub OAuth client ID and secret, a session-cookie signing secret, and my GitHub user ID for the allowlist check. The auth ones are `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `SESSION_SECRET` and `GITHUB_ALLOWED_USER_ID`.

Local dev uses a separate GitHub OAuth app, since each app has one callback URL: `http://localhost:5173/api/auth/callback`. `npm run dev` loads `.env.local`.

The app connects with `DATABASE_URL` (pooled). Migrations use `DATABASE_URL_UNPOOLED` (direct), read from `.env.local` by `drizzle.config.ts`, so `npm run db:migrate` changes whichever Neon branch that file points at.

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
  startDate: string;                           // baseline for the due rule; defaults to the LOGICAL date of
                                               // creation — not `new Date()`, which on a UTC host rolls over
                                               // at 5pm Pacific and hides the task for its first cycle
  deferredUntil: string | null;
  archivedAt: string | null;
  sortOrder: number;
  createdAt: string;
};

type Completion = {
  id: string;
  taskId: string;
  completedOn: string;                         // logical date, YYYY-MM-DD
  completedAt: string;                         // real timestamp
};
```

**Two frequency values that must be rejected or clamped rather than stored naively.** An empty `weekly.days` array produces no occurrences ever, so the task is never due and never reaches today's list — it exists, but can only be found and fixed on the Manage screen. zod enforces at least one day. And an `annually` task on Feb 29 would otherwise fire once every four years, so it clamps to Feb 28 in common years, the same rule monthly already uses.

**`completions` needs a unique constraint on `(taskId, completedOn)`.** Without it a double-tap or a retry writes two rows for the same day. The constraint makes completion idempotent at the database level rather than relying on the client behaving.

Access is through **Drizzle** — typed schema, generated migrations, and queries that still read like SQL. It's the layer touched most often, so it's worth the schema being the single source of truth for both the migrations and the TypeScript types.

### Why a tagged union for frequency

Each variant gets one function, `lastOccurrenceOnOrBefore(freq, date)`. Adding a new kind later (e.g. "weekdays only", "every other Tuesday") is one new case in one switch, and the scheduling logic never changes. Full iCal RRULE is the alternative, but it's a large spec for rules I can list on one hand. Stored as `jsonb` so the shape can evolve without migrations.

### Why a completions table instead of `lastCompletedAt`

A separate row per completion costs nothing at this scale and makes streaks, history, and "what did I actually do last week" possible later without a schema change. `lastCompletedAt` is derivable with a `MAX()`.

### Categories

One required category per task. The All tab is just the unfiltered list.

### Subtasks — cut from v1

Every task is standalone. There is no nesting.

This was designed in detail and then cut, which is worth recording so it isn't relitigated from scratch. Two independent reviews of this document landed on the same conclusion: parent/child was the single largest source of complexity in the plan and the weakest-justified. It generated one-level enforcement in both directions, an archive cascade, a defer cascade, category inheritance, upsert-and-batch semantics for atomic writes, a "which task's completion history governs a child" rule that's easy to get silently wrong, hierarchical ordering that a flat sort can't express, a permanently-ignored `frequency` column, and around fifteen test cases. Most of the genuine bugs found in review were downstream of it.

Against that: "Morning routine — teeth, vitamins, stretch" is three tasks, or one task with a longer title. Neither is bad.

**To add it back later**, the pieces that matter are a nullable `parentId` (a one-line migration on a table with a few dozen rows), evaluating a child's due-ness against the *parent's* completion history rather than its own, cascading defer and archive as write-through updates rather than query-time joins, and sorting groups as units so children don't sink away from their parent when checked. Those four were the non-obvious ones.

---

## Scheduling rules

### The logical day

The timezone is hardcoded to `America/Los_Angeles`. Not read from the browser — that would make the app behave differently on a laptop that's travelled, and quietly reclassify which day a completion belongs to.

On top of that, a `dayStartHour` of 4am so anything done at 1am counts toward the previous day. Everything — due checks, completion dates, rollover — uses the logical date, never the raw timestamp.

**The arithmetic is a wall-clock hour comparison, not a duration subtraction**, and the two genuinely differ:

> Take the instant's Pacific calendar date. If its Pacific hour is less than 4, subtract one day.

Subtracting four real hours instead would give a different answer for exactly one hour per year: at 4:30am on spring-forward day, going back four hours lands at 23:30 the previous evening, so the logical day would start at 5am that morning. Hour comparison never constructs a wall-clock time, so it can't reference the nonexistent 2am hour and can't be caught by the ambiguous hour in November either.

It's a constant in the code, not a setting. There's no settings table and no settings screen, because this is the only thing that would be in one.

**The engine never reads the system clock.** `today` is always passed in. This isn't only for testability: Vercel functions run with `TZ=UTC`, so any code that implicitly trusts the host timezone works on my laptop and is wrong in production — the worst possible split. The timezone is named explicitly at every conversion, and the test suite runs under `TZ=UTC` to prove it.

Given hour comparison, the specific value 4 is a preference rather than a constraint — 2 or 3 would also be correct, since nothing ever constructs that hour. (An earlier draft claimed otherwise; the constraint is on the *arithmetic*, not the number.) 4 is chosen because a 1am check-off should count as the previous day.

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

Deferral is per-task, since every task is standalone in v1.

**Un-deferring has to be possible.** It's one of the reasons the Manage screen exists, and clearing `deferredUntil` isn't in `PATCH`'s field list or in the defer endpoint as first written. Allow `deferredUntil: null` through the defer route.

---

## UI

Mobile first, no animation. Assume one thumb.

### Layout

- Four tabs across the top: All, Brain, Body, Fun. Tab state lives in the URL so refresh keeps my place.
- Below that, a flat checklist. No nesting or indentation.
- A single add button, and a header button through to Manage.

### Colors and type

- Each category has a color: Brain blue, Body green, Fun yellow. Its tab, checkboxes, Manage heading and chip in the form all use it. Everything else is neutral: charcoal or off-white, with the main buttons and the All tab in the opposite shade.
- Red is only for errors. No task or category uses it.
- Task cards are neutral too. Tinting them by category looked muddy in dark mode. A checked-off card loses its fill, so what's left to do stands out.
- Every color has a light and a dark value, following the phone's setting. They're all in `src/index.css` (the other palettes tried are in [palettes.md](./palettes.md)), and `data-category` on an element switches the color for everything inside it.
- The font is Bricolage Grotesque, served from `src/fonts/` rather than Google Fonts, so opening the app contacts nobody else. Latin characters only; anything else falls back to the system font.

### The Manage screen

Today's list only shows what's due today, which means without a second surface a monthly task is editable one day in thirty, a deferred task can never be un-deferred, and an archived task can never come back. Manage is that surface.

A separate screen, reached from a header button, listing **every** task grouped by category — due or not, deferred, archived. Each row shows its title and a human-readable frequency, and opens the same edit sheet as the main list. Deferred tasks show their return date; archived tasks are in a collapsed section at the bottom, most recently archived first, with an unarchive action in the edit sheet.

Unarchiving a one-off means doing it again, so it also moves `startDate` to today, for the same reason as in "The edit sheet". If it was completed today, that completion is removed, exactly as if it had been unchecked.

No checkboxes here. Completing things happens on today's list; this screen is for maintenance, and mixing the two is how you tap the wrong thing.

### The all-done state

The state a working checklist app spends most of its time in, so it shouldn't be an afterthought or an accident of an empty `<ul>`. When everything in the current tab is checked, the list shows the completed items grayed out as normal with a plain line of text above them confirming the tab is clear. No illustration, no congratulation, no animation.

### Checklist behavior

- Tapping a task's checkbox completes it: it grays out and gets a strikethrough but **holds its position for the rest of the session**, so the list doesn't jump under my thumb.
- On reload, completed tasks sink to the bottom of their tab.
- Tapping again unchecks it (deletes today's completion row). **For a `once` task this must also clear `archivedAt`**, which completing it set. Otherwise unchecking removes it from both halves of the list union and the row vanishes mid-tap, recoverable only from Manage.
- Tap the task title (not the checkbox) to open edit/defer/archive.

### The edit sheet

The add form, filled in, with defer and archive below it. Defer and archive save as soon as they're tapped, separately from the fields above, so unsaved edits to those are dropped. Archiving doesn't ask for confirmation because it can be undone from Manage. A line on the list then says what happened, since the task has often just left it. A one-off that's been checked off is already archived, so it only gets the form.

**Switching to or from `once` changes more than the frequency**, because one completion finishes a one-off for good. The edit route handles it:

- A task that becomes a one-off gets `startDate` set to today. Otherwise any past completion would count as finishing it, and it would vanish. If it was already completed today, it's archived.
- A one-off completed today that starts repeating is unarchived. Otherwise it would never come back.

### When a request fails

The app is online-only, on a phone, which means requests will fail sometimes — a basement, a walk, a dead spot. The dangerous version of this is an optimistic checkbox that ticks, fails to save, and leaves me believing I did something I didn't. A checklist that silently loses a check is worse than one that admits it.

The cached list changes only when the server confirms. A tap that's still being saved is drawn over the top, so when it fails the row falls back to the last confirmed state and nothing has to be undone. Taps on the same task are sent one at a time, in order. A save that gets no answer in 10 seconds counts as failed.

So: check optimistically, because waiting on a round trip for every tap would feel awful, but on failure revert the checkbox and show a plain inline message. No retry queue, no background sync — that's the offline support this version deliberately doesn't have. Just don't lie about what got saved.

### When the day rolls over while the app is open

Realistic on a phone, where the tab is never actually closed: open it at 11pm, glance again at 5am, and the list is showing yesterday. Refetch on `visibilitychange` when the tab becomes visible again, and compare the logical date the payload was computed for against the current one.

This is cheap to do and confusing to omit — the failure mode is checking off tasks against the wrong day, which then writes completions with yesterday's `completedOn`.

**But the refetch must not re-sort a same-day list.** These two rules fight: completed tasks are supposed to hold their position for the session, and a refetch returns them freshly sorted to the bottom. Backgrounding the app for a minute would visibly rearrange the list under my thumb. So a refetch only re-sorts when the logical date has actually changed — otherwise it updates the data in place and leaves the existing order alone.

### Ordering

Incomplete tasks first, completed tasks at the bottom. Since nothing is overdue, there's no age-based sorting — the order is stable and predictable, which matters more on a list I look at every day. Manual reordering is a later addition; `sortOrder` exists now so it doesn't need a migration.

Sort by `(complete?, sortOrder, createdAt)`, never `sortOrder` alone. The `createdAt` tiebreak is essential: until manual reordering exists every task has the same `sortOrder`, and Postgres makes no guarantee about the order of rows that tie — so the list really would shuffle itself between loads, which is precisely the thing this section claims it won't do.

With subtasks cut, this is a flat sort over a flat list, which is the whole benefit.

### The frequency picker

The fiddliest screen in the app. Assume a 390px phone (~358px usable) and a 44px minimum touch target.

A single row of chips selects the **kind**, and one contextual control appears below it. Everything on one screen, no navigation, no hidden state.

```
Once   Every N days   Weekly   Monthly   Yearly
─────────────────────────────────────────────────
[ control for the selected kind ]
```

New tasks default to **Once**, which has no control at all — so the create form opens as just a title field and a category (the current tab's, or Brain from All), and capturing a one-off thought costs zero extra taps. Recurrence is a deliberate act.

| Kind | Control |
| --- | --- |
| Once | None. |
| Every N days | Number input flanked by 44px −/+ buttons, range 1–365. Stepping to 3 never opens the keyboard; typing 17 still can. |
| Weekly | Seven toggle circles, S M T W T F S, multi-select. At ~51px each they fit one row with room to spare. Full day names as aria-labels. |
| Monthly | A 7×5 grid of numbered cells, 1–31, single-select. One tap, no keyboard. |
| Yearly | Native `<input type="date">` with the year ignored. Zero custom code and it gives the native iOS wheel. |

Weekly, Monthly and Yearly start with nothing selected, and submitting without a choice says what's missing. The client can't preselect today's date, because it never works out "today". Each kind remembers its own choice while the form is open, so a mis-tapped chip loses nothing.

**Short months:** a task set to the 31st fires on the last day of any month that's shorter — Feb 28, or 29 in a leap year. The picker still offers 29–31. Clamping rather than skipping, because missing a monthly task entirely for the sake of a calendar technicality is the wrong behavior for a checklist.

The same applies to the Yearly control, where the native date input will happily let me pick Feb 29. Left alone that's a task recurring every four years; instead it fires on Feb 29 in leap years and clamps to Feb 28 in common ones.

**Later, without rework:** a row of preset chips (Daily, Weekdays, Weekly-on-today) could sit above this, with these controls becoming the "Custom" mode. That's purely additive — it needs one pure function mapping a stored frequency back to a preset — so nothing here has to change to allow for it.

---

## API surface

| Method | Route | Purpose |
| --- | --- | --- |
| GET | `/api/tasks/today` | The union described above — due today, plus anything completed today — in one round trip |
| GET | `/api/tasks` | Every task, for the Manage screen. `?includeArchived=true` |
| POST | `/api/tasks` | Create |
| PATCH | `/api/tasks/:id` | Edit title, category, frequency, startDate |
| POST | `/api/tasks/:id/archive` | Archive. No hard delete of tasks — history is kept |
| POST | `/api/tasks/:id/unarchive` | Restore |
| POST | `/api/tasks/:id/complete` | Complete for today. Idempotent — `ON CONFLICT DO NOTHING` against the unique constraint |
| DELETE | `/api/tasks/:id/complete` | Uncheck. Hard-deletes the completion row, and clears `archivedAt` on a `once` task |
| POST | `/api/tasks/:id/defer` | Set `deferredUntil`. `null` un-defers |
| POST | `/api/auth/logout` | Clear the session cookie |

Due calculation runs on the server so the client never has to reason about dates. Responses include the logical date they were computed for, so the client can tell when its view has gone stale — by comparing a **newly fetched** logical date against the previously fetched one, never by computing "today" locally. Computing it locally would need the Pacific timezone and the 4am rule on the client, which is exactly the thing this arrangement avoids.

`GET /api/tasks` returns `{ logicalDate, tasks }`, so Manage can tell a current deferral from one that has passed. Completing and unchecking return `{ logicalDate }`, the day they were applied to. The other task writes return the task. Invalid bodies get a 400; unknown task IDs get a 404.

All API responses send `Cache-Control: no-store`. A cached checklist is a wrong checklist, and it would fail in the most confusing possible way — showing yesterday's state with no indication anything is off.

Every request body is parsed with zod before it reaches a handler — `frequency` especially, since it lands in a `jsonb` column that Postgres won't police.

---

## Build phases

1. Vite + React + TypeScript scaffold, deployed to Vercel as a static site. Pin the region to `pdx1` and wire up `to-day.burrow.dev` now — the domain has to be stable before the OAuth app is registered.
2. Neon database in `aws-us-west-2` to match `pdx1`, Drizzle schema and migrations.
3. GitHub OAuth with `state` verification, and the session cookie gate.
4. Task CRUD with zod validation, hardcoded to a single frequency kind (`everyNDays`).
5. The full frequency union and due-date engine, written against the cases in [test-cases.md](./test-cases.md) — this is the part most likely to have subtle bugs (short months, leap years, the 4am boundary, and both DST transitions in each direction), so the tests come first. Vitest, because it shares Vite's config and transform pipeline and so needs no second build setup.
6. The frequency picker UI on top of that engine.
7. Tabs, checklist, session-vs-reload sort behavior, all-done state, failed-request revert, and the visibility refetch.
8. Edit, defer, and archive.
9. The Manage screen.

Phases 1–7 are a usable app. Everything after that is maintenance surface, and the honest test of the plan is whether you're still opening it daily by the time you get there.

---

## Accepted risks

Written down so they're choices rather than oversights.

- **No backups.** Neon's free tier gives a 6-hour history window and no real backup, so a bad migration or a mistaken bulk delete is unrecoverable after a day. Accepted: it's a checklist, and re-entering a few dozen tasks is an afternoon of mild annoyance rather than a disaster. If it ever holds a long completion history I'd care about, revisit with a cron `pg_dump`.
- **Preview deployments can't authenticate.** See above; real testing happens against production.
- **Free-tier ceilings.** 0.5 GB of Postgres and 100 CU-hours a month against one user writing a handful of rows a day. Not a risk so much as a rounding error, but it's the thing that would break silently if it ever did.

---

## Settled decisions

- No concept of overdue. Things stay on the list until done, with no visual escalation.
- No subtasks in v1. Every task is standalone.
- Archive only, never hard delete.
- Timezone hardcoded to Pacific.
- Frequency picker: kind chips plus one contextual control, defaulting to Once.
- Monthly schedules clamp to the last day of short months.
- Luxon for server-side calendar arithmetic; no recurrence library; zod for validating stored frequencies.
- Deployed at `to-day.burrow.dev` as a subdomain; GitHub Pages keeps the apex.
- Preview deployments won't authenticate, and that's fine.
- Function in `pdx1`, database in `aws-us-west-2` — the same region. Not `sfo1`, which Neon can't match.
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
- Sort by `(complete?, sortOrder, createdAt)` — the tiebreak is what makes the order stable.
- A same-day refetch never re-sorts; only a date change does.
- `everyNDays` drifts from the last completion, floored at `startDate`; the calendar kinds don't drift.
- Weekday lists display Sunday-first, matching the picker.
- The due engine never reads the system clock, and the suite runs under `TZ=UTC` to enforce it.
- The logical date is a wall-clock hour comparison, not a four-hour subtraction.
- The signed-out UI is a single "Sign in with GitHub" screen and nothing else — no marketing copy, no preview of the app behind it.
- Migrations are applied by hand, never as part of the Vercel build. One user, one deployer; a build-time migration step is machinery this app doesn't need and a way to fail a deploy on a schema problem at the worst possible moment.
- IDs are random UUIDs, generated by Postgres (`gen_random_uuid()` as the column default) rather than an app-side library — one fewer dependency, and it's the kind of value the database is already the right place to mint.
- `startDate` (and the other logical-date columns) are Postgres `date`, declared in Drizzle with `{ mode: 'string' }` — not `text`. See below for why.
- "Session" in "holds its position for the rest of the session" means **until the tab is closed**, not until the next reload. A hard reload necessarily wipes in-memory React state regardless of definition — you can't hold sort order across that. What this actually settles is the softer case: navigating to Manage and back, or the tab backgrounding and returning via `visibilitychange`, must not reset the order either, since the tab was never closed. Implication for implementation: the held order has to live somewhere that survives the checklist component unmounting (app-level state, not local component state), not just be an artifact of the component never having remounted.
- No `updatedAt` column. Nothing reads it: sorting uses `createdAt`, and history lives in `completions`.
- `GET /api/tasks/today` returns `{ logicalDate, items: ListItem[] }`, where `ListItem = Task & { completedToday: boolean }`. `lastCompletedOn` stays on the server; only the due engine needs it.
- One color per category, red only for errors, and Bricolage Grotesque served by the app.
- wouter for routing, TanStack Query for client data, CSS Modules for styling. See Dependencies.

### Why `startDate` is a Postgres `date`, not `text`

Both store the same `YYYY-MM-DD` string on the wire, so the choice comes down to what happens in between:

- **Validation.** A `date` column rejects an impossible calendar date (`2026-02-30`) at write time. `text` accepts anything and relies entirely on zod at the API boundary — the same gap the `jsonb` frequency column has, for the same reason: Postgres won't police a string any more than it polices a blob.
- **The real trap is the driver, and `{ mode: 'string' }` is what avoids it.** node-postgres (and Neon's driver sits on the same wire protocol) parses a `date` column into a JS `Date` object by default, anchored at UTC midnight. That's exactly the class of bug this whole document exists to avoid — a `Date` object is one `.toISOString()` or one non-UTC host away from silently shifting a day. Drizzle's `date(column, { mode: 'string' })` keeps the Postgres column typed as `date` for validation but hands the app a plain string, with no `Date` object ever constructed for it. That combination — DB-level validation, string-only in the app — has no real downside relative to `text`.
- **Sorting and comparison are a wash.** ISO 8601 strings sort lexicographically in the same order `date` sorts chronologically, so `text` loses nothing there.
- **SQL-native date arithmetic is unused either way.** All due-date math happens in Luxon, server-side, by design — the engine never asks Postgres to compute a date. So `date`'s built-in arithmetic is a capability that comes along with the type but isn't why it's chosen.
- **Self-documentation.** A `date` column tells anyone reading the schema — including future-me — that this is a calendar date, not a timestamp and not free text. `text` would need a comment to say the same thing.

Net: `date` with string mode gets the validation win with none of the timezone risk, for the same amount of code. Settled as `date`.
