# Due-engine test cases

The due engine is the part of [to-day](./planning.md) most likely to have quiet bugs — the kind where a task simply doesn't appear one morning and I never notice why. These are the cases to write as Vitest specs before implementing it.

Written as a spec rather than code because there's no repo scaffold yet. Every row should become one `it()`.

## Functions under test

```ts
// A logical date, always 'YYYY-MM-DD'. Not a timestamp, and deliberately not a
// Luxon DateTime — the domain has no times in it, and a distinct type stops a
// timestamp being passed where a date belongs.
type LogicalDate = string & { readonly __brand: 'LogicalDate' };

// The logical date for an instant: Pacific, shifted back by dayStartHour (4).
logicalDate(instant: Date): LogicalDate

// Where the schedule last came due. See planning.md for the two families.
lastOccurrence(
  freq: Frequency,
  startDate: LogicalDate,
  today: LogicalDate,
  lastCompletedOn: LogicalDate | null,
): LogicalDate | null

// The schedule rule only. Deferral and archiving are list-level filters applied
// on top by todayList, not folded in here.
isDue(task: Task, lastCompletedOn: LogicalDate | null, today: LogicalDate): boolean

// Today's list: the union of (due, not archived, not deferred) and (completed today),
// sorted. Sections 8, 11 and 13 exercise this rather than isDue directly.
todayList(tasks: Task[], completions: Completion[], today: LogicalDate): ListItem[]

// Pure, client-side. Section 16.
describeFrequency(freq: Frequency): string
```

Luxon is an implementation detail *inside* these functions. It shouldn't appear in any signature, and no Luxon object should ever be returned — see 15.4.

Sections 8.9–8.13, 9 and 11.1 need a database. They run against PGlite, an in-memory Postgres, in `server/tasks.db.test.ts`.

## Reference dates

Fixed points used throughout, so cases stay readable and nothing depends on the current date.

| What | When |
| --- | --- |
| Reference week | Mon 2026-07-27 through Sun 2026-08-02 |
| Spring forward | Sun 2026-03-08, 2:00am PST jumps to 3:00am PDT |
| Fall back | Sun 2026-11-01, 2:00am PDT falls back to 1:00am PST |
| Non-leap February | 2027-02, 28 days |
| Leap February | 2028-02, 29 days |
| Short month | 2026-04, 30 days |

**Default `startDate` is 2020-01-01** for any case that doesn't state one. Several cases silently depend on this — 4.5 and 6.7 both flip to "not due" under a late enough `startDate` — so it needs a stated value rather than an assumption.

**The engine must never read the system clock.** `today` is always a parameter. Any test that would pass in July and fail in August is a bug in the test, and probably in the engine too.

---

## 1. The logical day

`dayStartHour` is 4, so the logical date only advances at 4am Pacific.

| # | Pacific wall clock | Expected logical date |
| --- | --- | --- |
| 1.1 | 2026-07-31 00:01 | 2026-07-30 |
| 1.2 | 2026-07-31 03:59 | 2026-07-30 |
| 1.3 | 2026-07-31 04:00 | 2026-07-31 |
| 1.4 | 2026-07-31 04:01 | 2026-07-31 |
| 1.5 | 2026-07-31 12:00 | 2026-07-31 |
| 1.6 | 2026-07-31 23:59 | 2026-07-31 |

Timezone correctness, expressed as UTC instants so the conversion is actually exercised:

| # | Instant (UTC) | Expected | Why |
| --- | --- | --- | --- |
| 1.7 | 2026-07-31T10:59:00Z | 2026-07-30 | 03:59 PDT, still yesterday |
| 1.8 | 2026-07-31T11:00:00Z | 2026-07-31 | 04:00 PDT |
| 1.9 | 2026-01-15T11:59:00Z | 2026-01-14 | 03:59 PST — the offset differs in winter |
| 1.10 | 2026-01-15T12:00:00Z | 2026-01-15 | 04:00 PST |

DST transitions:

| # | Situation | Expected |
| --- | --- | --- |
| 1.11 | 2026-03-08 01:30 PST (before the jump) | 2026-03-07 |
| 1.12 | 2026-03-08 03:30 PDT (after the jump, before 4am) | 2026-03-07 — the jump doesn't advance the logical day, the 4am boundary does |
| 1.12b | 2026-03-08 05:00 PDT (`2026-03-08T12:00:00Z`) | 2026-03-08 |
| 1.13 | 2026-11-01 `08:30:00Z` — 01:30 PDT, **first** pass | 2026-10-31 |
| 1.14 | 2026-11-01 `09:30:00Z` — 01:30 PST, **second** pass | 2026-10-31 |
| 1.15 | 2026-11-01 04:00 PST | 2026-11-01 |

1.13 and 1.14 are the same wall-clock reading an hour apart in real time, which is why they're specified as UTC instants — "01:30, second pass" isn't expressible as a wall-clock string, and a developer transcribing it literally would write the same test twice. Both must land on Oct 31 and neither may throw.

1.12 is the case to get right. The instinct is that the clock jumping forward advances the day; it doesn't. 3:30am is before 4am under either arithmetic, so the logical date is still March 7. 1.12b covers the other side of the boundary on the same day, which 1.12 would otherwise leave untested.

The logical date has to be used on the **write** path too, not just for reading the list — otherwise a late-night check-off is recorded against the wrong day and quietly satisfies tomorrow's occurrence instead of today's:

| # | Completing at | `completedOn` should be |
| --- | --- | --- |
| 1.16 | 2026-08-01 01:30 Pacific | 2026-07-31 |
| 1.17 | 2026-08-01 04:30 Pacific | 2026-08-01 |
| 1.18 | 2026-08-01 01:30 Pacific | not `2026-08-01`, whatever `new Date()` would have said |

---

## 2. `once`

| # | startDate | Completed | Today | Due? |
| --- | --- | --- | --- | --- |
| 2.1 | 2026-07-31 | never | 2026-07-31 | yes |
| 2.2 | 2026-07-20 | never | 2026-07-31 | yes — one-offs wait indefinitely |
| 2.3 | 2026-08-05 | never | 2026-07-31 | no — not started |
| 2.4 | 2026-07-31 | 2026-07-31 | 2026-07-31 | no |
| 2.5 | 2026-07-20 | 2026-07-25 | 2026-07-31 | no — never returns |
| 2.6 | 2026-07-20 | 2026-07-25 | 2027-07-25 | no — still never, a year later |

---

## 3. `everyNDays` (drifting)

Anchored to the last completion, not to a fixed grid.

| # | n | startDate | Completed | Today | Due? |
| --- | --- | --- | --- | --- | --- |
| 3.1 | 1 | 2026-07-01 | 2026-07-30 | 2026-07-31 | yes |
| 3.2 | 1 | 2026-07-01 | 2026-07-31 | 2026-07-31 | no |
| 3.3 | 3 | 2026-07-01 | 2026-07-29 | 2026-07-31 | no — day 2 of 3 |
| 3.4 | 3 | 2026-07-01 | 2026-07-28 | 2026-07-31 | yes — exactly 3 days |
| 3.5 | 3 | 2026-07-01 | 2026-07-21 | 2026-07-31 | yes, **once** — 10 days late is still one instance |
| 3.6 | 1 | 2026-07-31 | never | 2026-07-31 | yes — startDate is the anchor |
| 3.7 | 1 | 2026-08-05 | never | 2026-07-31 | no |
| 3.8 | 7 | 2026-07-01 | 2026-07-24 | 2026-07-31 | yes |
| 3.9 | 365 | 2026-07-01 | 2026-07-30 | 2026-07-31 | no |

**The drift itself**, which is the behavior that distinguishes this family — worth an explicit test rather than trusting it falls out:

| # | Setup | Assert |
| --- | --- | --- |
| 3.10 | n=3, completed 2026-07-28, then completed late on 2026-08-02 | Not due 2026-08-03 or 08-04; due 2026-08-05. The schedule re-anchors to the late completion rather than snapping back to a grid. |

`startDate` acts as a floor on the anchor, which only shows up if `startDate` is edited forward after a completion already exists:

| # | Setup | Today | Expected |
| --- | --- | --- | --- |
| 3.14 | n=3, completed 2026-07-20, `startDate` then moved to 2026-07-25 | 2026-07-31 | due — the anchor is `max(completion + n, startDate)`, so 2026-07-25, not 2026-07-23 |
| 3.15 | n=3, completed 2026-07-20, `startDate` then moved to 2026-08-10 | 2026-07-31 | not due — the floor is in the future |

Defensive, for a completion dated later than today (clock skew, or a hand-edited row):

| # | Setup | Today | Expected |
| --- | --- | --- | --- |
| 3.16 | n=1, completed 2026-08-05 | 2026-07-31 | not due, and no crash or negative-interval nonsense |

Across DST, where a naive "add 24 hours × n" implementation breaks:

| # | n | Completed | Today | Due? |
| --- | --- | --- | --- | --- |
| 3.11 | 1 | 2026-03-07 | 2026-03-08 | yes — spring forward, a 23-hour day |
| 3.12 | 1 | 2026-10-31 | 2026-11-01 | yes — fall back, a 25-hour day |
| 3.13 | 7 | 2026-03-02 | 2026-03-09 | yes — a week spanning the transition |

---

## 4. `weekly` (fixed calendar)

Reference week is Mon 2026-07-27 to Sun 2026-08-02. `days` uses 0=Sun.

| # | days | Completed | Today | Due? |
| --- | --- | --- | --- | --- |
| 4.1 | [5] Fri | never | Fri 2026-07-31 | yes |
| 4.2 | [5] | Fri 2026-07-31 | Fri 2026-07-31 | no |
| 4.3 | [5] | Fri 2026-07-31 | Sat 2026-08-01 | no |
| 4.4 | [5] | never | Sat 2026-08-01 | yes — rolled over |
| 4.5 | [5] | never | Thu 2026-07-30 | yes — last Friday's, still outstanding |
| 4.6 | [5] | Fri 2026-07-24 | Thu 2026-07-30 | no — that occurrence is done |
| 4.7 | [5] | Fri 2026-07-24 | Fri 2026-07-31 | yes — a new occurrence |
| 4.8 | [1,4] Mon+Thu | Mon 2026-07-27 | Thu 2026-07-30 | yes |
| 4.9 | [1,4] | Thu 2026-07-30 | Fri 2026-07-31 | no |
| 4.10 | [1,4] | Thu 2026-07-30 | Mon 2026-08-03 | yes |
| 4.11 | [0,6] Sun+Sat | Sat 2026-08-01 | Sun 2026-08-02 | yes |
| 4.12 | [1,2,3,4,5] weekdays | Fri 2026-07-31 | Sat 2026-08-01 | no |
| 4.13 | [1,2,3,4,5] | Fri 2026-07-31 | Mon 2026-08-03 | yes |
| 4.14 | [5] | never, 3 weeks missed | Fri 2026-08-21 | yes, **once** |
| 4.15 | [5], startDate Sat 2026-08-01 | never | Sat 2026-08-01 | no — no occurrence since startDate yet |
| 4.16 | [5], startDate Sat 2026-08-01 | never | Fri 2026-08-07 | yes |
| 4.16b | [5], startDate Fri 2026-07-31 | never | Fri 2026-07-31 | **yes** — the floor is inclusive |

4.16b matters more than it looks. Every other `startDate` case puts the boundary strictly above or below an occurrence, so a `>` written where `>=` belongs passes all of them — and then every newly created task silently misses its own first occurrence. Add the equivalent for `monthly` (day=15, startDate 2026-07-15, today 2026-07-15) and `annually` (6/2, startDate 2026-06-02, today 2026-06-02).

**Fixed, not drifting** — the mirror of case 3.10:

| # | Setup | Assert |
| --- | --- | --- |
| 4.17 | days=[5], completed late on Sun 2026-08-02 | Due again Fri 2026-08-07, not Sun 2026-08-09. A late completion doesn't move the schedule. |

**Sunday tasks and DST.** US transitions always fall on a Sunday, so `days` containing 0 lands exactly on both transition dates every year — not an edge case, an annual certainty.

| # | days | Completed | Today | Due? |
| --- | --- | --- | --- | --- |
| 4.18 | [0] Sun | Sun 2026-03-01 | Sun 2026-03-08 | yes — spring forward, a 23-hour day |
| 4.19 | [0] | Sun 2026-10-25 | Sun 2026-11-01 | yes — fall back, a 25-hour day |
| 4.20 | [0] | Sun 2026-03-08 | Mon 2026-03-09 | no — the transition day's occurrence is done |
| 4.21 | [0] | never | Mon 2026-11-02 | yes — rolled over across the transition |

All seven days, which should behave like a daily task that doesn't drift:

| # | days | Completed | Today | Due? |
| --- | --- | --- | --- | --- |
| 4.22 | [0,1,2,3,4,5,6] | 2026-07-30 | 2026-07-31 | yes |
| 4.23 | [0,1,2,3,4,5,6] | 2026-07-31 | 2026-07-31 | no |
| 4.24 | [0,1,2,3,4,5,6] | 2026-07-28 | 2026-07-31 | yes, **once** |

4.22–4.24 should produce identical results to the equivalent `everyNDays` n=1 cases (3.1, 3.2, and a 3-days-late variant). The two families reach the same answer by different routes here, which makes it a useful check that neither path is subtly off by a day.

---

## 5. `monthly` (fixed calendar, clamped)

| # | day | Completed | Today | Due? |
| --- | --- | --- | --- | --- |
| 5.1 | 15 | never | 2026-07-15 | yes |
| 5.2 | 15 | 2026-07-15 | 2026-07-15 | no |
| 5.3 | 15 | 2026-07-15 | 2026-07-20 | no |
| 5.4 | 15 | never | 2026-07-20 | yes — rolled over |
| 5.5 | 15 | 2026-06-15 | 2026-07-14 | no — June's is done, July's hasn't arrived |
| 5.6 | 15 | 2026-06-15 | 2026-07-15 | yes |
| 5.7 | 1 | never | 2026-07-01 | yes |
| 5.8 | 1 | 2026-07-01 | 2026-07-31 | no |

Clamping, which is where the bugs will be:

| # | day | Today | lastOccurrence | Why |
| --- | --- | --- | --- | --- |
| 5.9 | 31 | 2027-02-28 | 2027-02-28 | February has 28 days in 2027 |
| 5.10 | 31 | 2028-02-29 | 2028-02-29 | 2028 is a leap year |
| 5.11 | 31 | 2028-02-28 | 2028-01-31 | Feb 29 hasn't arrived yet, so January's is the most recent |
| 5.12 | 31 | 2026-04-30 | 2026-04-30 | April has 30 days |
| 5.13 | 30 | 2027-02-28 | 2027-02-28 | clamped |
| 5.14 | 29 | 2027-02-28 | 2027-02-28 | clamped |
| 5.15 | 29 | 2028-02-29 | 2028-02-29 | not clamped in a leap year |
| 5.16 | 31 | 2026-05-01 | 2026-04-30 | previous month, clamped |

| # | Setup | Today | Due? |
| --- | --- | --- | --- |
| 5.17 | day=31, completed 2027-02-28 | 2027-02-28 | no — completing the clamped date satisfies it |
| 5.18 | day=31, completed 2027-01-31 | 2027-02-28 | yes — February's clamped occurrence is new |

Year boundary, no stacking, `startDate`, and a transition day:

| # | Setup | Today | Expected |
| --- | --- | --- | --- |
| 5.19 | day=15, completed 2026-12-15 | 2027-01-05 | not due — lastOccurrence is 2026-12-15, across the year boundary |
| 5.20 | day=15, completed 2026-12-15 | 2027-01-15 | due |
| 5.21 | day=15, completed 2026-04-15 | 2026-07-20 | due **once** — three missed months don't stack |
| 5.22 | day=15, startDate 2026-07-20 | 2026-07-31 | not due — July's occurrence predates startDate, so lastOccurrence is null |
| 5.23 | day=15, startDate 2026-07-20 | 2026-08-15 | due |
| 5.24 | day=8, completed 2026-02-08 | 2026-03-08 | due — the occurrence is the spring-forward day |
| 5.25 | day=1, completed 2026-10-01 | 2026-11-01 | due — the occurrence is the fall-back day |

---

## 6. `annually` (fixed calendar, clamped)

| # | month/day | Completed | Today | Due? |
| --- | --- | --- | --- | --- |
| 6.1 | 6/2 | never | 2026-06-02 | yes |
| 6.2 | 6/2 | 2026-06-02 | 2026-06-02 | no |
| 6.3 | 6/2 | 2026-06-02 | 2026-06-03 | no |
| 6.4 | 6/2 | never | 2026-06-03 | yes — rolled over |
| 6.5 | 6/2 | 2026-06-02 | 2027-06-01 | no — this year's hasn't arrived |
| 6.6 | 6/2 | 2026-06-02 | 2027-06-02 | yes |
| 6.7 | 6/2 | never | 2026-01-15 | yes — last June's, still outstanding |
| 6.8 | 1/1 | 2026-01-01 | 2026-12-31 | no |
| 6.9 | 12/31 | never | 2026-12-31 | yes |

Feb 29, the case the native date picker will happily produce:

| # | month/day | Today | lastOccurrence | Why |
| --- | --- | --- | --- | --- |
| 6.10 | 2/29 | 2027-03-01 | 2027-02-28 | clamped in a common year, not skipped to 2028 |
| 6.11 | 2/29 | 2028-02-29 | 2028-02-29 | exact in a leap year |
| 6.12 | 2/29 | 2027-02-28 | 2027-02-28 | clamped, and due that day |
| 6.12b | 2/29 | 2100-03-01 | 2100-02-28 | **2100 is not a leap year** — divisible by 100 but not 400. A hand-rolled `y % 4 === 0` passes every other case here and fails this one |

Year boundary, no stacking, and `startDate`:

| # | Setup | Today | Expected |
| --- | --- | --- | --- |
| 6.13 | 12/31, completed 2026-12-31 | 2027-01-01 | not due — lastOccurrence is yesterday, and it's done |
| 6.14 | 6/2, completed 2024-06-02 | 2026-07-01 | due **once** — two missed years don't stack |
| 6.15 | 6/2, startDate 2026-07-01 | 2026-12-01 | not due — 2026's occurrence predates startDate |
| 6.16 | 6/2, startDate 2026-07-01 | 2027-06-02 | due |

---

## 7. Deferral

`deferredUntil` is inclusive: the task is back **on** that date.

| # | deferredUntil | Today | Visible? |
| --- | --- | --- | --- |
| 7.1 | 2026-08-01 | 2026-07-31 | no |
| 7.2 | 2026-08-01 | 2026-08-01 | yes |
| 7.3 | 2026-08-01 | 2026-08-02 | yes |
| 7.4 | null | 2026-07-31 | yes |

| # | Setup | Assert |
| --- | --- | --- |
| 7.5 | Daily task, deferred 3 days, not completed | Hidden for 3 days, then reappears exactly **once**. Deferral hides; it doesn't accumulate a backlog. |
| 7.6 | Deferred task whose defer date has passed | Treated as undeferred. No cleanup job is required for correctness. |

---

## 8. Archiving and today's list

Today's list is the union: *(due, not archived, not deferred)* ∪ *(completed today)*.

| # | Setup | Today | On the list? |
| --- | --- | --- | --- |
| 8.1 | Daily task, archived, not completed today | 2026-07-31 | no |
| 8.2 | Daily task, archived, completed today | 2026-07-31 | yes — the union's second half |
| 8.3 | `once` task completed today (so auto-archived) | 2026-07-31 | yes |
| 8.4 | The same task | 2026-08-01 | no |
| 8.5 | Daily task completed today | 2026-07-31 | yes, shown complete |
| 8.6 | Daily task completed yesterday | 2026-07-31 | yes, shown incomplete |
| 8.7 | Archived daily task, then unarchived | 2026-07-31 | yes — unarchive restores it to the list |
| 8.8 | Task deferred to today and completed today | 2026-07-31 | yes, shown complete |

Completion is idempotent and reversible:

| # | Setup | Assert |
| --- | --- | --- |
| 8.9 | Complete a task twice | One completion row, no error |
| 8.10 | Complete, then uncheck | No completion row for today; the task reads as incomplete |
| 8.11 | Complete, uncheck, complete again | Exactly one row |
| 8.12 | Uncheck a task that was never completed | No error, no change |
| 8.13 | Complete today, then uncheck tomorrow | Yesterday's row is untouched — unchecking only ever affects today |

---

## 9. Concurrency

Subtasks are cut from v1 (see planning.md), so the parent/child cases that lived here are gone. One case survives on its own merits:

| # | Setup | Assert |
| --- | --- | --- |
| 9.1 | Two sequential inserts of the same `(taskId, completedOn)` with `ON CONFLICT DO NOTHING` | One completion row, neither insert errors |

Written as two sequential inserts rather than "two devices at the same moment" deliberately — the mechanism is what's being tested, and a real race is a flaky test that proves nothing on a good day.

---

## 10. Validation

Rejected by the zod schema before reaching the database.

| # | Input | Result |
| --- | --- | --- |
| 10.1 | `{ kind: 'weekly', days: [] }` | rejected — would be permanently invisible |
| 10.2 | `{ kind: 'weekly', days: [7] }` | rejected — out of range |
| 10.3 | `{ kind: 'weekly', days: [1,1,4] }` | **rejected.** Not "rejected or deduplicated" — those are different observable outcomes and a test can only assert one |
| 10.4 | `{ kind: 'everyNDays', n: 0 }` | rejected |
| 10.5 | `{ kind: 'everyNDays', n: -1 }` | rejected |
| 10.6 | `{ kind: 'monthly', day: 0 }` | rejected |
| 10.7 | `{ kind: 'monthly', day: 32 }` | rejected |
| 10.8 | `{ kind: 'annually', month: 13, day: 1 }` | rejected |
| 10.9 | `{ kind: 'annually', month: 4, day: 31 }` | rejected — April has 30 days |
| 10.10 | `{ kind: 'nonsense' }` | rejected |
| 10.11 | `{ kind: 'monthly' }` with no `day` | rejected |
| 10.12 | `{ kind: 'everyNDays', n: 2.5 }` | rejected — must be a whole number |
| 10.13 | `{ kind: 'everyNDays', n: 400 }` | rejected. Note this promotes the picker's 1–365 range into a schema constraint — fine, but planning.md should say so rather than leaving it as a UI detail |
| 10.14 | `{ kind: 'annually', month: 0, day: 1 }` | rejected — months are 1-based here, unlike weekday numbers |
| 10.15 | `startDate: '31-07-2026'` | rejected — not ISO |
| 10.16 | `startDate: '2026-02-30'` | rejected — parses shape-wise but isn't a real date |
| 10.17 | `deferredUntil: '2026-07-31'` in the past | accepted — the API doesn't police it; see 7.6 |
| 10.21 | `title: ''` or `'   '` | rejected — titles are trimmed and required |
| 10.22 | `category: 'sleep'` | rejected — not one of body/brain/fun |
| 10.23 | Unknown extra keys in the body | **stripped**, and the request otherwise succeeds — zod's default behavior |

10.9 and 10.14 encode a deliberate asymmetry worth not "fixing" later: `monthly` day 31 is valid and clamps per month, but `annually` April 31 is rejected outright, because there is no April 31 in any year. One is a rule about a moving target; the other is just wrong.

---

## 11. Ordering

| # | Setup | Assert |
| --- | --- | --- |
| 11.1 | Several tasks, all with the same `sortOrder` | Order is identical across repeated fetches — the `createdAt` tiebreak holds. **Must be an integration test against the real query**; calling a pure sort twice on one array trivially agrees, including with the `sortOrder`-only bug this exists to catch |
| 11.2 | Mixed complete and incomplete | Incomplete first, complete at the bottom |
| 11.3 | A task completed during the session | Holds its position until the date changes |
| 11.4 | A refetch on the same logical date | Order unchanged |
| 11.5 | A refetch after the logical date changes | Re-sorted |

---

## 12. Editing an existing task

Completion history survives edits, which means a changed schedule is immediately reinterpreted against old completions. Easy to get wrong, and invisible when it goes wrong.

| # | Setup | Assert |
| --- | --- | --- |
| 12.1 | Daily task completed today, changed to `weekly` [5] on Fri 2026-07-31 | Not due — Friday's occurrence is already satisfied by today's completion |
| 12.2 | Daily task completed today, changed to `weekly` [1] Mon, today Fri | Not due — Monday's occurrence predates the completion |
| 12.3 | `monthly` day=15 completed 2026-07-15, changed to daily on 2026-07-20 | Due — the daily occurrence for today is newer than the completion |
| 12.4 | Any task, `startDate` moved to a future date | Not due, regardless of history |
| 12.5 | `everyNDays` n=3 completed 2026-07-30, changed to n=7 | Next due 2026-08-06, recalculated from the existing completion |
| 12.7 | Editing title only | Due state and completion history unchanged |
| 12.8 | `once` completed today (so auto-archived), changed to daily | No longer archived; still shown complete today, and due tomorrow |
| 12.9 | Daily, completed yesterday, changed to `once` today | Due today. Without moving `startDate` to today, the old completion would count as finishing the one-off |
| 12.10 | Daily, completed today, changed to `once` | Archived, as if completed as a one-off; gone tomorrow. Unchecking brings it back |
| 12.11 | `once`, archived without being completed, changed to daily | Still archived |

---

## 13. Tabs and grouping

| # | Setup | Assert |
| --- | --- | --- |
| 13.1 | A `body` task | Appears in All and Body; not in Brain or Fun |
| 13.2 | Tasks in all three categories | All shows every one of them |
| 13.5 | Every task in a tab complete | The all-done state renders, with the completed items still listed |
| 13.6 | A tab with no tasks at all | Renders empty without error — distinct from all-done |
| 13.7 | A tab with 2 completed tasks and 1 deferred | All-done renders. Deferred tasks aren't on the list, so they can't hold it open |
| 13.8 | All-done in Body while Brain still has work | Only the Body tab shows all-done; the state is per tab, not global |

---

## 14. Client behavior

Not due-engine logic, but the places where the UI can lie about what was saved.

| # | Setup | Assert |
| --- | --- | --- |
| 14.1 | Check a box, server returns 500 | Checkbox reverts, an inline message appears |
| 14.2 | Check a box, request times out | Same — reverts rather than staying optimistically checked |
| 14.3 | Check a box, server succeeds | Stays checked, no flicker back and forth |
| 14.4 | Check a box, then reload before the response | Server state is the source of truth on reload |
| 14.5 | Any API response | Carries `Cache-Control: no-store` |
| 14.6 | Two rapid taps on the same checkbox | Settles in a consistent state matching the server |

---

## 15. Environment and implementation traps

The cases most likely to pass on my laptop and fail on Vercel, or to pass every day of the year except one.

| # | Setup | Assert |
| --- | --- | --- |
| 15.1 | Run the entire suite with `TZ=UTC` | Identical results. **Vercel functions run in UTC**, so a suite that only passes under a Pacific system clock is testing my laptop, not the app |
| 15.2 | Run the entire suite with `TZ=Asia/Tokyo` | Identical results. Tokyo specifically, not New York — a host zone *ahead* of UTC is where date-line sign errors surface, and an East Coast zone is on the same side as Pacific so it exercises nothing new |
| 15.3 | Any engine function | Never reads the system clock. Enforce with an ESLint `no-restricted-syntax` rule banning `Date.now`, `new Date()` and `DateTime.now` in the engine module — a lint, not a Vitest case, since a grep-based test is brittle and defeated by an alias |

Luxon returns an **Invalid DateTime** rather than throwing, so bad arithmetic propagates silently and surfaces as the literal string "Invalid DateTime" in the UI:

| # | Setup | Assert |
| --- | --- | --- |
| 15.4 | Every function, across every case above | Returns a valid date or an explicit `null` — never an invalid Luxon object |
| 15.5 | `monthly` day=31 in February | The clamp happens *before* constructing the date, not by building Feb 31 and hoping |

Performance, which here is really a correctness proxy:

Absolute dates, not "20 years ago" — a relative date would make these the exact kind of test the reference-dates note prohibits. And the assertion is a **call count, not a duration**: a day-by-day backward search returns the right answer, just slowly, so a timing threshold is either flaky or vacuous.

| # | Setup | Assert |
| --- | --- | --- |
| 15.6 | `weekly` [5], `startDate` 2006-07-31, never completed, today 2026-07-31 | Returns 2026-07-31, having made a bounded number of date operations. A backward day-by-day search would do ~7,000 — `lastOccurrence` must compute the answer arithmetically |
| 15.7 | `everyNDays` n=1, `startDate` 2006-07-31, never completed, today 2026-07-31 | Same |
| 15.8 | `annually` 6/2, `startDate` 1976-07-31, today 2026-07-31 | Same |

---

## 16. Rendering a frequency as text

A pure function used on both the task list and the Manage screen. Cheap to test and user-visible on every row.

| # | Frequency | Expected |
| --- | --- | --- |
| 16.1 | `once` | Once |
| 16.2 | `everyNDays` n=1 | Every day — **not** "Every 1 days" |
| 16.3 | `everyNDays` n=2 | Every 2 days |
| 16.4 | `everyNDays` n=3 | Every 3 days |
| 16.5 | `weekly` [1] | Every Monday |
| 16.6 | `weekly` [1,4] | Every Monday and Thursday |
| 16.7 | `weekly` [1,3,5] | Every Monday, Wednesday and Friday |
| 16.8 | `weekly` [1,2,3,4,5] | Every weekday |
| 16.9 | `weekly` [0,1,2,3,4,5,6] | Every day |
| 16.10 | `weekly` [6,0] | Every Sunday and Saturday — Sunday-first, matching the picker's `S M T W T F S`. Input deliberately out of order, since `[0,6]` is already sorted and so can't distinguish week order from stored order |
| 16.10b | `weekly` [4,1] stored out of order | Every Monday and Thursday — normalized for display |
| 16.11 | `monthly` day=1 | Monthly on the 1st |
| 16.12 | `monthly` day=2 | Monthly on the 2nd |
| 16.13 | `monthly` day=3 | Monthly on the 3rd |
| 16.14 | `monthly` day=4 | Monthly on the 4th |
| 16.15 | `monthly` day=11 | Monthly on the 11th — **not** "11st" |
| 16.16 | `monthly` day=12 | Monthly on the 12th — **not** "12nd" |
| 16.17 | `monthly` day=13 | Monthly on the 13th — **not** "13rd" |
| 16.18 | `monthly` day=21 | Monthly on the 21st |
| 16.19 | `monthly` day=22 | Monthly on the 22nd |
| 16.20 | `monthly` day=23 | Monthly on the 23rd |
| 16.21 | `monthly` day=31 | Monthly on the 31st |
| 16.22 | `annually` 6/2 | Every June 2 |
| 16.23 | `annually` 2/29 | Every February 29 |

16.15 through 16.17 are the ordinal suffix trap — 11, 12 and 13 take "th" despite ending in 1, 2 and 3. Any naive `switch` on the last digit gets all three wrong, and they're the only three days of the month where it shows.

---

## 17. The Manage screen

Its whole reason for existing is showing what today's list can't, so the cases are largely the inverse of section 8.

| # | Setup | On Manage? |
| --- | --- | --- |
| 17.1 | A `monthly` task, day=15, today 2026-07-25 | yes — not due for another 21 days, and this is the point of the screen |
| 17.2 | A deferred task | yes, with its return date shown |
| 17.3 | A task due today | yes — Manage shows everything, not only the not-due |
| 17.4 | An archived task, default request | no — collapsed section only, behind `?includeArchived=true` |
| 17.5 | An archived task, `?includeArchived=true` | yes, in the archived section |
| 17.6 | A completed one-off (auto-archived) | in the archived section, not the live list |
| 17.8 | No tasks at all | renders empty without error |

| # | Setup | Assert |
| --- | --- | --- |
| 17.9 | Every row | Shows a human-readable frequency from `describeFrequency` — the section 16 function, not a second implementation |
| 17.10 | Unarchive from Manage | The task returns to today's list if its schedule says it's due |
| 17.10b | Unarchive a one-off completed last week | Back on today's list, still to do; the old completion is kept |
| 17.10c | Unarchive a one-off completed today | The same as unchecking it: today's completion is removed, and it's still to do |
| 17.10d | Unarchive a daily task completed today | Still shown complete today |
| 17.11 | Any row | No checkbox is rendered anywhere on this screen |
| 17.12 | Grouping | By category, and consistent with which tab each task appears in |

---

## Cases deliberately not covered

- Time-of-day scheduling. Tasks are date-granular; there are no times.
- Configurable timezones. Pacific is hardcoded, so there's nothing to vary. This is separate from 15.1–15.2, which vary the *host* `TZ` to prove the app ignores it.
- Multi-user isolation. There is one user.
- Occurrence expansion between two dates. The engine only ever looks backward for the most recent occurrence, which is why no recurrence library is needed.
- Auth. The OAuth round trip and the `state` check are verified by hand once, against production, since preview deployments can't authenticate anyway.
- Manual reordering. `sortOrder` exists but nothing writes to it yet, so 11.1 covers all the behavior there is.
