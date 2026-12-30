import { DateTime } from 'luxon';
import { describe, expect, it, vi } from 'vitest';
import { isDue, lastOccurrence, todayList } from './due.ts';
import type { Frequency } from './frequency.ts';
import type { LogicalDate } from './logical-date.ts';
import type { Task } from './schema.ts';

const d = (date: string) => date as LogicalDate;
const every = (n: number): Frequency => ({ kind: 'everyNDays', n });
const weekly = (...days: number[]): Frequency => ({ kind: 'weekly', days });
const monthly = (day: number): Frequency => ({ kind: 'monthly', day });
const annually = (month: number, day: number): Frequency => ({ kind: 'annually', month, day });
const once: Frequency = { kind: 'once' };
const ALWAYS = '2020-01-01'; // The default startDate in test-cases.md.
const TODAY = '2026-07-31';

function task(overrides: Partial<Task> = {}): Task {
  return {
    id: 'a',
    title: 'Task',
    category: 'body',
    frequency: every(1),
    startDate: d('2020-01-01'),
    deferredUntil: null,
    archivedAt: null,
    sortOrder: 0,
    createdAt: new Date('2020-01-01T12:00:00Z'),
    ...overrides,
  };
}

function dueFor(frequency: Frequency, completed: string | null, today: string, startDate = ALWAYS) {
  const input = { frequency, startDate: d(startDate) };
  return isDue(input, completed ? d(completed) : null, d(today));
}

function due(n: number, startDate: string, completed: string | null, today: string) {
  return dueFor(every(n), completed, today, startDate);
}

describe('once', () => {
  it.each([
    ['2.1', '2026-07-31', null, TODAY, true],
    ['2.2', '2026-07-20', null, TODAY, true],
    ['2.3', '2026-08-05', null, TODAY, false],
    ['2.4', '2026-07-31', '2026-07-31', TODAY, false],
    ['2.5', '2026-07-20', '2026-07-25', TODAY, false],
    ['2.6', '2026-07-20', '2026-07-25', '2027-07-25', false],
  ])('%s', (_id, startDate, completed, today, expected) => {
    expect(dueFor(once, completed, today, startDate)).toBe(expected);
  });
});

describe('everyNDays', () => {
  it.each([
    ['3.1', 1, '2026-07-01', '2026-07-30', TODAY, true],
    ['3.2', 1, '2026-07-01', '2026-07-31', TODAY, false],
    ['3.3', 3, '2026-07-01', '2026-07-29', TODAY, false],
    ['3.4', 3, '2026-07-01', '2026-07-28', TODAY, true],
    ['3.5', 3, '2026-07-01', '2026-07-21', TODAY, true],
    ['3.6', 1, '2026-07-31', null, TODAY, true],
    ['3.7', 1, '2026-08-05', null, TODAY, false],
    ['3.8', 7, '2026-07-01', '2026-07-24', TODAY, true],
    ['3.9', 365, '2026-07-01', '2026-07-30', TODAY, false],
    ['3.11 spring forward', 1, '2020-01-01', '2026-03-07', '2026-03-08', true],
    ['3.12 fall back', 1, '2020-01-01', '2026-10-31', '2026-11-01', true],
    ['3.13 week across DST', 7, '2020-01-01', '2026-03-02', '2026-03-09', true],
    ['3.14 startDate floor', 3, '2026-07-25', '2026-07-20', TODAY, true],
    ['3.15 floor in the future', 3, '2026-08-10', '2026-07-20', TODAY, false],
    ['3.16 completed in the future', 1, '2020-01-01', '2026-08-05', TODAY, false],
  ])('%s', (_id, n, startDate, completed, today, expected) => {
    expect(due(n, startDate, completed, today)).toBe(expected);
  });

  it('3.10 re-anchors to a late completion', () => {
    const dueOn = (today: string) => due(3, '2026-07-01', '2026-08-02', today);
    expect(['2026-08-03', '2026-08-04', '2026-08-05'].map(dueOn)).toEqual([false, false, true]);
  });

  it('12.5 recalculates from the existing completion when n changes', () => {
    expect(due(7, '2026-07-01', '2026-07-30', '2026-08-05')).toBe(false);
    expect(due(7, '2026-07-01', '2026-07-30', '2026-08-06')).toBe(true);
  });
});

describe('weekly', () => {
  const everyDay = weekly(0, 1, 2, 3, 4, 5, 6);
  const weekdays = weekly(1, 2, 3, 4, 5);

  it.each([
    ['4.1', weekly(5), null, '2026-07-31', true],
    ['4.2', weekly(5), '2026-07-31', '2026-07-31', false],
    ['4.3', weekly(5), '2026-07-31', '2026-08-01', false],
    ['4.4', weekly(5), null, '2026-08-01', true],
    ['4.5', weekly(5), null, '2026-07-30', true],
    ['4.6', weekly(5), '2026-07-24', '2026-07-30', false],
    ['4.7', weekly(5), '2026-07-24', '2026-07-31', true],
    ['4.8', weekly(1, 4), '2026-07-27', '2026-07-30', true],
    ['4.9', weekly(1, 4), '2026-07-30', '2026-07-31', false],
    ['4.10', weekly(1, 4), '2026-07-30', '2026-08-03', true],
    ['4.11', weekly(0, 6), '2026-08-01', '2026-08-02', true],
    ['4.12', weekdays, '2026-07-31', '2026-08-01', false],
    ['4.13', weekdays, '2026-07-31', '2026-08-03', true],
    ['4.14', weekly(5), null, '2026-08-21', true],
    ['4.18 spring forward', weekly(0), '2026-03-01', '2026-03-08', true],
    ['4.19 fall back', weekly(0), '2026-10-25', '2026-11-01', true],
    ['4.20', weekly(0), '2026-03-08', '2026-03-09', false],
    ['4.21', weekly(0), null, '2026-11-02', true],
    ['4.22', everyDay, '2026-07-30', '2026-07-31', true],
    ['4.23', everyDay, '2026-07-31', '2026-07-31', false],
    ['4.24', everyDay, '2026-07-28', '2026-07-31', true],
  ])('%s', (_id, frequency, completed, today, expected) => {
    expect(dueFor(frequency, completed, today)).toBe(expected);
  });

  it.each([
    ['4.15', '2026-08-01', '2026-08-01', false],
    ['4.16', '2026-08-01', '2026-08-07', true],
    ['4.16b the floor is inclusive', '2026-07-31', '2026-07-31', true],
  ])('%s', (_id, startDate, today, expected) => {
    expect(dueFor(weekly(5), null, today, startDate)).toBe(expected);
  });

  it('4.17 a late completion does not move the schedule', () => {
    const on = (today: string) => dueFor(weekly(5), '2026-08-02', today);
    expect(['2026-08-03', '2026-08-06', '2026-08-07'].map(on)).toEqual([false, false, true]);
  });
});

describe('monthly', () => {
  it.each([
    ['5.1', 15, null, '2026-07-15', true],
    ['5.2', 15, '2026-07-15', '2026-07-15', false],
    ['5.3', 15, '2026-07-15', '2026-07-20', false],
    ['5.4', 15, null, '2026-07-20', true],
    ['5.5', 15, '2026-06-15', '2026-07-14', false],
    ['5.6', 15, '2026-06-15', '2026-07-15', true],
    ['5.7', 1, null, '2026-07-01', true],
    ['5.8', 1, '2026-07-01', '2026-07-31', false],
    ['5.17', 31, '2027-02-28', '2027-02-28', false],
    ['5.18', 31, '2027-01-31', '2027-02-28', true],
    ['5.19', 15, '2026-12-15', '2027-01-05', false],
    ['5.20', 15, '2026-12-15', '2027-01-15', true],
    ['5.21', 15, '2026-04-15', '2026-07-20', true],
    ['5.24 spring forward', 8, '2026-02-08', '2026-03-08', true],
    ['5.25 fall back', 1, '2026-10-01', '2026-11-01', true],
  ])('%s', (_id, day, completed, today, expected) => {
    expect(dueFor(monthly(day), completed, today)).toBe(expected);
  });

  it.each([
    ['5.9', 31, '2027-02-28', '2027-02-28'],
    ['5.10', 31, '2028-02-29', '2028-02-29'],
    ['5.11', 31, '2028-02-28', '2028-01-31'],
    ['5.12', 31, '2026-04-30', '2026-04-30'],
    ['5.13', 30, '2027-02-28', '2027-02-28'],
    ['5.14', 29, '2027-02-28', '2027-02-28'],
    ['5.15', 29, '2028-02-29', '2028-02-29'],
    ['5.16', 31, '2026-05-01', '2026-04-30'],
    ['5.19', 15, '2027-01-05', '2026-12-15'],
  ])('%s: day %i on %s last occurred %s', (_id, day, today, expected) => {
    expect(lastOccurrence(monthly(day), d(ALWAYS), d(today), null)).toBe(expected);
  });

  it.each([
    ['5.22', '2026-07-20', '2026-07-31', false],
    ['5.23', '2026-07-20', '2026-08-15', true],
    ['4.16b for monthly', '2026-07-15', '2026-07-15', true],
  ])('%s', (_id, startDate, today, expected) => {
    expect(dueFor(monthly(15), null, today, startDate)).toBe(expected);
  });

  it('5.22 has no occurrence before startDate', () => {
    expect(lastOccurrence(monthly(15), d('2026-07-20'), d('2026-07-31'), null)).toBeNull();
  });
});

describe('annually', () => {
  it.each([
    ['6.1', annually(6, 2), null, '2026-06-02', true],
    ['6.2', annually(6, 2), '2026-06-02', '2026-06-02', false],
    ['6.3', annually(6, 2), '2026-06-02', '2026-06-03', false],
    ['6.4', annually(6, 2), null, '2026-06-03', true],
    ['6.5', annually(6, 2), '2026-06-02', '2027-06-01', false],
    ['6.6', annually(6, 2), '2026-06-02', '2027-06-02', true],
    ['6.7', annually(6, 2), null, '2026-01-15', true],
    ['6.8', annually(1, 1), '2026-01-01', '2026-12-31', false],
    ['6.9', annually(12, 31), null, '2026-12-31', true],
    ['6.12', annually(2, 29), null, '2027-02-28', true],
    ['6.13', annually(12, 31), '2026-12-31', '2027-01-01', false],
    ['6.14', annually(6, 2), '2024-06-02', '2026-07-01', true],
  ])('%s', (_id, frequency, completed, today, expected) => {
    expect(dueFor(frequency, completed, today)).toBe(expected);
  });

  it.each([
    ['6.10', 2, 29, '2027-03-01', '2027-02-28'],
    ['6.11', 2, 29, '2028-02-29', '2028-02-29'],
    ['6.12', 2, 29, '2027-02-28', '2027-02-28'],
    ['6.12b', 2, 29, '2100-03-01', '2100-02-28'],
    ['6.13', 12, 31, '2027-01-01', '2026-12-31'],
  ])('%s: %i/%i on %s last occurred %s', (_id, month, day, today, expected) => {
    expect(lastOccurrence(annually(month, day), d(ALWAYS), d(today), null)).toBe(expected);
  });

  it.each([
    ['6.15', '2026-07-01', '2026-12-01', false],
    ['6.16', '2026-07-01', '2027-06-02', true],
    ['4.16b for annually', '2026-06-02', '2026-06-02', true],
  ])('%s', (_id, startDate, today, expected) => {
    expect(dueFor(annually(6, 2), null, today, startDate)).toBe(expected);
  });
});

describe('editing a task that has history', () => {
  it.each([
    ['12.1 daily to weekly, same day', weekly(5), '2026-07-31', '2026-07-31', false],
    ['12.2 daily to weekly, earlier day', weekly(1), '2026-07-31', '2026-07-31', false],
    ['12.3 monthly to daily', every(1), '2026-07-15', '2026-07-20', true],
  ])('%s', (_id, frequency, completed, today, expected) => {
    expect(dueFor(frequency, completed, today)).toBe(expected);
  });

  it.each([once, every(1), weekly(5), monthly(31), annually(7, 31)])(
    '12.4 $kind is not due before a future startDate',
    (frequency) => {
      expect(dueFor(frequency, null, TODAY, '2026-08-10')).toBe(false);
      expect(dueFor(frequency, '2026-07-01', TODAY, '2026-08-10')).toBe(false);
    },
  );
});

describe('cost', () => {
  // Counts Luxon calls instead of timing them: a search that steps back one day
  // at a time gives the right answer after thousands of calls.
  it.each([
    ['15.6', weekly(5), '2006-07-31', '2026-07-31'],
    ['15.7', every(1), '2006-07-31', '2006-07-31'],
    ['15.8', annually(6, 2), '1976-07-31', '2026-06-02'],
  ])('%s does not depend on the age of the task', (_id, frequency, startDate, expected) => {
    const spies = [
      vi.spyOn(DateTime, 'fromISO'),
      vi.spyOn(DateTime, 'utc'),
      vi.spyOn(DateTime.prototype, 'plus'),
      vi.spyOn(DateTime.prototype, 'minus'),
    ];
    const occurrence = lastOccurrence(frequency, d(startDate), d(TODAY), null);
    const calls = spies.reduce((total, spy) => total + spy.mock.calls.length, 0);
    vi.restoreAllMocks();

    expect(occurrence).toBe(expected);
    expect(calls).toBeLessThan(10);
  });
});

describe('todayList', () => {
  /** Titles on the list, with a check mark on the completed ones. */
  function list(tasks: Task[], completions: [taskId: string, on: string][], today = TODAY) {
    const rows = completions.map(([taskId, on]) => ({ taskId, completedOn: d(on) }));
    return todayList(tasks, rows, d(today)).map((t) => t.id + (t.completedToday ? '✓' : ''));
  }
  const archivedAt = new Date('2026-07-31T20:00:00Z');

  it.each([
    ['7.1', '2026-07-31', []],
    ['7.2', '2026-08-01', ['a']],
    ['7.3', '2026-08-02', ['a']],
  ])('%s: deferred to 2026-08-01, on %s', (_id, today, expected) => {
    expect(list([task({ deferredUntil: d('2026-08-01') })], [], today)).toEqual(expected);
  });

  it('7.4 shows a task that is not deferred', () => {
    expect(list([task()], [])).toEqual(['a']);
  });

  it('7.5 a deferred daily task comes back once', () => {
    const tasks = [task({ deferredUntil: d('2026-08-03') })];
    const on = (today: string) => list(tasks, [['a', '2026-07-30']], today);
    expect(['2026-07-31', '2026-08-02', '2026-08-03'].map(on)).toEqual([[], [], ['a']]);
  });

  it('8.1 hides an archived task', () => {
    expect(list([task({ archivedAt })], [])).toEqual([]);
  });

  it('8.2 keeps an archived task that was completed today', () => {
    expect(list([task({ archivedAt })], [['a', TODAY]])).toEqual(['a✓']);
  });

  it('8.3 and 8.4 a completed one-off stays for the day, then goes', () => {
    const tasks = [task({ frequency: { kind: 'once' }, archivedAt })];
    expect(list(tasks, [['a', TODAY]])).toEqual(['a✓']);
    expect(list(tasks, [['a', TODAY]], '2026-08-01')).toEqual([]);
  });

  it('8.5 and 8.6 show today as complete and yesterday as incomplete', () => {
    expect(list([task()], [['a', TODAY]])).toEqual(['a✓']);
    expect(list([task()], [['a', '2026-07-30']])).toEqual(['a']);
  });

  it('8.8 shows a task deferred to today and completed today', () => {
    expect(list([task({ deferredUntil: d(TODAY) })], [['a', TODAY]])).toEqual(['a✓']);
  });

  it('11.2 sorts by complete, then sortOrder, then createdAt', () => {
    const tasks = [
      task({ id: 'done', sortOrder: -1 }),
      task({ id: 'last', sortOrder: 1 }),
      task({ id: 'newer', createdAt: new Date('2026-02-01') }),
      task({ id: 'older', createdAt: new Date('2026-01-01') }),
    ];
    expect(list(tasks, [['done', TODAY]])).toEqual(['older', 'newer', 'last', 'done✓']);
  });
});
