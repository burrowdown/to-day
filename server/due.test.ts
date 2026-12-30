import { describe, expect, it } from 'vitest';
import { isDue, todayList } from './due.ts';
import type { Frequency } from './frequency.ts';
import type { LogicalDate } from './logical-date.ts';
import type { Task } from './schema.ts';

const d = (date: string) => date as LogicalDate;
const every = (n: number): Frequency => ({ kind: 'everyNDays', n });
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

function due(n: number, startDate: string, completed: string | null, today: string) {
  return isDue(task({ frequency: every(n), startDate: d(startDate) }), completed ? d(completed) : null, d(today));
}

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
