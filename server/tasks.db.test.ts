// The task routes against a real Postgres (PGlite, in memory), built from the
// actual migrations. Only the driver differs from production.
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { PGlite } from '@electric-sql/pglite';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { app } from '../api/index.ts';
import { createSessionToken } from './auth.ts';
import type { ListItem } from './due.ts';
import type { Frequency } from './frequency.ts';
import { completions, tasks, type Task } from './schema.ts';

const client = new PGlite();
const db = drizzle(client);

// PGlite's driver has no batch(), so this copies the Neon driver's: run the
// statements in order, in one transaction.
async function batch(queries: PromiseLike<unknown>[]) {
  await client.exec('begin');
  try {
    const results = [];
    for (const query of queries) results.push(await query);
    await client.exec('commit');
    return results;
  } catch (err) {
    await client.exec('rollback');
    throw err;
  }
}

vi.mock('./db.ts', () => ({ getDb: () => Object.assign(db, { batch }) }));

let server: Server;

beforeAll(async () => {
  await migrate(db, { migrationsFolder: 'drizzle' });
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  vi.stubEnv('GITHUB_ALLOWED_USER_ID', '42');
  vi.stubEnv('SESSION_SECRET', 'test-secret');
  vi.useFakeTimers({ toFake: ['Date'] });
}, 30_000);

afterAll(async () => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  server.close();
  await client.close();
});

beforeEach(async () => {
  await db.delete(completions);
  await db.delete(tasks);
  vi.setSystemTime('2026-07-31T12:00:00-07:00');
});

async function call(method: string, path: string, body?: unknown) {
  const { port } = server.address() as AddressInfo;
  const res = await fetch(`http://127.0.0.1:${port}/api/tasks${path}`, {
    method,
    headers: {
      cookie: `session=${createSessionToken('42', Date.now())}`,
      'content-type': 'application/json',
    },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
  const json = (await res.json()) as any;
  return { status: res.status, body: json, headers: res.headers };
}

async function create(
  title: string,
  frequency: Frequency = { kind: 'everyNDays', n: 1 },
): Promise<Task> {
  // PGlite's now() reads the frozen clock, so tick it or every createdAt ties.
  vi.advanceTimersByTime(1000);
  const res = await call('POST', '', { title, category: 'body', frequency });
  expect(res.status).toBe(201);
  return res.body;
}

const complete = (id: string) => call('POST', `/${id}/complete`);
const uncheck = (id: string) => call('DELETE', `/${id}/complete`);

/** Titles on today's list, with a check mark on the completed ones. */
async function todayTitles() {
  const items: ListItem[] = (await call('GET', '/today')).body.items;
  return items.map((task) => task.title + (task.completedToday ? '✓' : ''));
}

async function manageTitles(query = '') {
  const res = await call('GET', query);
  return (res.body.tasks as Task[]).map((task) => task.title);
}

async function completedDates(taskId: string) {
  const rows = await db.select().from(completions).where(eq(completions.taskId, taskId));
  return rows.map((row) => row.completedOn).sort();
}

async function isArchived(id: string) {
  const [task] = await db.select().from(tasks).where(eq(tasks.id, id));
  return task!.archivedAt !== null;
}

describe('creating', () => {
  it('defaults startDate to the logical date, not the calendar date', async () => {
    vi.setSystemTime('2026-08-01T01:30:00-07:00');
    expect((await create('a')).startDate).toBe('2026-07-31');
  });
});

describe('frequencies', () => {
  // Today is Friday 2026-07-31, and so is every startDate.
  it.each<[Frequency, string[]]>([
    [{ kind: 'once' }, ['a']],
    [{ kind: 'everyNDays', n: 3 }, ['a']],
    [{ kind: 'weekly', days: [5] }, ['a']],
    [{ kind: 'weekly', days: [4] }, []],
    [{ kind: 'monthly', day: 31 }, ['a']],
    [{ kind: 'monthly', day: 30 }, []],
    [{ kind: 'annually', month: 7, day: 31 }, ['a']],
    [{ kind: 'annually', month: 7, day: 30 }, []],
  ])('stores %o and lists it only when due', async (frequency, expected) => {
    expect((await create('a', frequency)).frequency).toEqual(frequency);
    expect(await todayTitles()).toEqual(expected);
  });

  it('12.1 changing the schedule keeps the completion', async () => {
    const { id } = await create('a');
    await complete(id);
    await call('PATCH', `/${id}`, { frequency: { kind: 'weekly', days: [5] } });
    vi.setSystemTime('2026-08-06T12:00:00-07:00');
    expect(await todayTitles()).toEqual([]);
    vi.setSystemTime('2026-08-07T12:00:00-07:00');
    expect(await todayTitles()).toEqual(['a']);
  });
});

describe('completing', () => {
  it.each([
    ['1.16 and 1.18', '2026-08-01T01:30:00-07:00', '2026-07-31'],
    ['1.17', '2026-08-01T04:30:00-07:00', '2026-08-01'],
  ])('%s: at %s is recorded on %s', async (_id, instant, expected) => {
    const { id } = await create('a');
    vi.setSystemTime(instant);
    expect((await complete(id)).body).toEqual({ logicalDate: expected });
    expect(await completedDates(id)).toEqual([expected]);
  });

  it('8.9 and 9.1 completing twice leaves one row', async () => {
    const { id } = await create('a');
    expect((await complete(id)).status).toBe(200);
    expect((await complete(id)).status).toBe(200);
    expect(await completedDates(id)).toEqual(['2026-07-31']);
  });

  it('8.10 unchecking removes the row and the task reads as incomplete', async () => {
    const { id } = await create('a');
    await complete(id);
    expect(await todayTitles()).toEqual(['a✓']);
    await uncheck(id);
    expect(await completedDates(id)).toEqual([]);
    expect(await todayTitles()).toEqual(['a']);
  });

  it('8.11 complete, uncheck, complete leaves one row', async () => {
    const { id } = await create('a');
    await complete(id);
    await uncheck(id);
    await complete(id);
    expect(await completedDates(id)).toEqual(['2026-07-31']);
  });

  it('8.12 unchecking a task that was never completed does nothing', async () => {
    const { id } = await create('a');
    expect((await uncheck(id)).status).toBe(200);
    expect(await todayTitles()).toEqual(['a']);
  });

  it("8.13 unchecking tomorrow leaves today's row alone", async () => {
    const { id } = await create('a');
    await complete(id);
    vi.setSystemTime('2026-08-01T12:00:00-07:00');
    await uncheck(id);
    expect(await completedDates(id)).toEqual(['2026-07-31']);
  });

  it("only affects the task it's called on", async () => {
    const a = await create('a');
    const b = await create('b');
    await complete(a.id);
    await complete(b.id);
    await uncheck(a.id);
    expect(await todayTitles()).toEqual(['a', 'b✓']);
  });
});

describe('one-offs', () => {
  it('8.3 and 8.4 completing archives it but keeps it on the list for the day', async () => {
    const { id } = await create('once', { kind: 'once' });
    await complete(id);
    expect(await isArchived(id)).toBe(true);
    expect(await todayTitles()).toEqual(['once✓']);
    vi.setSystemTime('2026-08-01T12:00:00-07:00');
    expect(await todayTitles()).toEqual([]);
  });

  it('unchecking brings it back from the archive', async () => {
    const { id } = await create('once', { kind: 'once' });
    await complete(id);
    await uncheck(id);
    expect(await isArchived(id)).toBe(false);
    expect(await completedDates(id)).toEqual([]);
    expect(await todayTitles()).toEqual(['once']);
  });

  it('unchecking one that was not completed today leaves it archived', async () => {
    const { id } = await create('once', { kind: 'once' });
    await call('POST', `/${id}/archive`);
    await uncheck(id);
    expect(await isArchived(id)).toBe(true);
  });

  it('completing a recurring task does not archive it', async () => {
    const { id } = await create('a');
    await complete(id);
    expect(await isArchived(id)).toBe(false);
  });
});

describe('editing', () => {
  it('12.7 changing the title leaves the schedule and history alone', async () => {
    const task = await create('a');
    await complete(task.id);
    const res = await call('PATCH', `/${task.id}`, { title: 'renamed' });
    expect(res.body).toEqual({ ...task, title: 'renamed' });
    expect(await completedDates(task.id)).toEqual(['2026-07-31']);
  });

  it('12.8 a one-off completed today comes out of the archive when it starts repeating', async () => {
    const { id } = await create('a', { kind: 'once' });
    await complete(id);
    await call('PATCH', `/${id}`, { frequency: { kind: 'everyNDays', n: 1 } });
    expect(await isArchived(id)).toBe(false);
    expect(await todayTitles()).toEqual(['a✓']);
    vi.setSystemTime('2026-08-01T12:00:00-07:00');
    expect(await todayTitles()).toEqual(['a']);
  });

  it('12.9 a repeating task completed before becomes a one-off that is still to do', async () => {
    const { id } = await create('a');
    await complete(id);
    vi.setSystemTime('2026-08-01T12:00:00-07:00');
    await call('PATCH', `/${id}`, { frequency: { kind: 'once' } });
    expect(await isArchived(id)).toBe(false);
    expect(await todayTitles()).toEqual(['a']);
    await complete(id);
    vi.setSystemTime('2026-08-02T12:00:00-07:00');
    expect(await todayTitles()).toEqual([]);
  });

  it('12.10 a repeating task completed today becomes a finished one-off', async () => {
    const { id } = await create('a');
    // So that startDate and today differ.
    vi.setSystemTime('2026-08-01T12:00:00-07:00');
    await complete(id);
    await call('PATCH', `/${id}`, { frequency: { kind: 'once' } });
    expect(await isArchived(id)).toBe(true);
    expect(await todayTitles()).toEqual(['a✓']);
    await uncheck(id);
    expect(await isArchived(id)).toBe(false);
    expect(await todayTitles()).toEqual(['a']);
  });

  it('12.11 changing the schedule of an archived one-off leaves it archived', async () => {
    const { id } = await create('a', { kind: 'once' });
    await call('POST', `/${id}/archive`);
    await call('PATCH', `/${id}`, { frequency: { kind: 'everyNDays', n: 1 } });
    expect(await isArchived(id)).toBe(true);
  });

  it('saving a one-off without changing its schedule keeps its startDate', async () => {
    const task = await create('a', { kind: 'once' });
    vi.setSystemTime('2026-08-05T12:00:00-07:00');
    const res = await call('PATCH', `/${task.id}`, { title: 'b', frequency: { kind: 'once' } });
    expect(res.body).toEqual({ ...task, title: 'b' });
  });

  it('defers and un-defers', async () => {
    const { id } = await create('a');
    await call('POST', `/${id}/defer`, { deferredUntil: '2026-08-05' });
    expect(await todayTitles()).toEqual([]);
    await call('POST', `/${id}/defer`, { deferredUntil: null });
    expect(await todayTitles()).toEqual(['a']);
  });

  it('8.7 unarchiving restores a task to the list', async () => {
    const { id } = await create('a');
    await call('POST', `/${id}/archive`);
    expect(await todayTitles()).toEqual([]);
    await call('POST', `/${id}/unarchive`);
    expect(await todayTitles()).toEqual(['a']);
  });

  it('17.10b unarchiving a one-off completed earlier makes it due again', async () => {
    const { id } = await create('a', { kind: 'once' });
    await complete(id);
    vi.setSystemTime('2026-08-07T12:00:00-07:00');
    const res = await call('POST', `/${id}/unarchive`);
    expect(res.body).toMatchObject({ id, archivedAt: null });
    expect(await todayTitles()).toEqual(['a']);
    expect(await completedDates(id)).toEqual(['2026-07-31']);
  });

  it('17.10c unarchiving a one-off completed today unchecks it', async () => {
    const { id } = await create('a', { kind: 'once' });
    const other = await create('b', { kind: 'once' });
    await complete(id);
    await complete(other.id);
    await call('POST', `/${id}/unarchive`);
    expect(await todayTitles()).toEqual(['a', 'b✓']);
    expect(await completedDates(id)).toEqual([]);
  });

  it('17.10d unarchiving a repeating task leaves its completion and startDate alone', async () => {
    const { id, startDate } = await create('a');
    vi.setSystemTime('2026-08-01T12:00:00-07:00');
    await complete(id);
    await call('POST', `/${id}/archive`);
    const res = await call('POST', `/${id}/unarchive`);
    expect(res.body.startDate).toBe(startDate);
    expect(await todayTitles()).toEqual(['a✓']);
  });

  it('archiving twice keeps the first time', async () => {
    const { id } = await create('a');
    const first = await call('POST', `/${id}/archive`);
    const second = await call('POST', `/${id}/archive`);
    expect(first.body.archivedAt).toBeTruthy();
    expect(second.body.archivedAt).toBe(first.body.archivedAt);
  });
});

describe('listing', () => {
  it('17.4 and 17.5 leaves archived tasks out unless asked', async () => {
    const { id } = await create('a');
    await create('b');
    await call('POST', `/${id}/archive`);
    expect(await manageTitles()).toEqual(['b']);
    expect(await manageTitles('?includeArchived=true')).toEqual(['a', 'b']);
  });

  it('17.1 lists tasks that are not due, and 17.6 a finished one-off as archived', async () => {
    await create('monthly', { kind: 'monthly', day: 15 });
    const { id } = await create('once', { kind: 'once' });
    await complete(id);
    expect(await todayTitles()).toEqual(['once✓']);
    expect(await manageTitles()).toEqual(['monthly']);
    expect(await manageTitles('?includeArchived=true')).toEqual(['monthly', 'once']);
  });

  it('11.1 keeps the order when every sortOrder ties', async () => {
    const { id } = await create('a');
    await create('b');
    await create('c');
    // An update moves the row within the table, so without the createdAt
    // tiebreak Postgres would now return it last.
    await call('PATCH', `/${id}`, { title: 'a2' });
    for (let i = 0; i < 3; i++) {
      expect(await manageTitles()).toEqual(['a2', 'b', 'c']);
      expect(await todayTitles()).toEqual(['a2', 'b', 'c']);
    }
  });

  it('14.5 reports the logical date and is never cached', async () => {
    vi.setSystemTime('2026-08-01T01:30:00-07:00');
    for (const path of ['', '/today']) {
      const res = await call('GET', path);
      expect(res.body.logicalDate).toBe('2026-07-31');
      expect(res.headers.get('cache-control')).toBe('no-store');
    }
  });
});

describe('errors', () => {
  const unknown = '00000000-0000-4000-8000-000000000000';

  it.each([
    ['POST', `/${unknown}/complete`, undefined],
    ['DELETE', `/${unknown}/complete`, undefined],
    ['PATCH', `/${unknown}`, { title: 'x' }],
    ['POST', '/not-a-uuid/archive', undefined],
    ['POST', `/${unknown}/unarchive`, undefined],
  ])('%s %s is a 404', async (method, path, body) => {
    expect((await call(method, path, body)).status).toBe(404);
  });

  it.each([
    ['an invalid task', { title: '', category: 'body' }],
    ['malformed JSON', '{bad'],
    ['no body', undefined],
    [
      'an invalid frequency',
      { title: 'x', category: 'body', frequency: { kind: 'weekly', days: [] } },
    ],
  ])('creating with %s is a 400', async (_name, body) => {
    expect((await call('POST', '', body)).status).toBe(400);
    expect(await manageTitles()).toEqual([]);
  });
});
