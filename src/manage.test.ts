import { describe, expect, it } from 'vitest';
import { currentDeferral, manageState } from './manage.ts';
import type { TaskItem } from './tasks.ts';

const TODAY = '2026-07-31';

const task = (title: string, changes: Partial<TaskItem> = {}): TaskItem => ({
  id: title,
  title,
  category: 'body',
  frequency: { kind: 'once' },
  deferredUntil: null,
  archivedAt: null,
  ...changes,
});
const titles = (tasks: TaskItem[]) => tasks.map((t) => t.title);

describe('manageState', () => {
  it('17.12 groups by category, in tab order, leaving out empty ones', () => {
    const { groups } = manageState([
      task('chess', { category: 'fun' }),
      task('stretch'),
      task('walk'),
    ]);
    expect(groups.map((g) => [g.label, titles(g.tasks)])).toEqual([
      ['Body', ['stretch', 'walk']],
      ['Fun', ['chess']],
    ]);
  });

  it('17.5 and 17.6 lists archived tasks apart, most recent first', () => {
    const { groups, archived } = manageState([
      task('old', { archivedAt: '2026-07-01T00:00:00.000Z' }),
      task('live'),
      task('new', { archivedAt: '2026-07-30T00:00:00.000Z', category: 'fun' }),
    ]);
    expect(groups.map((g) => titles(g.tasks))).toEqual([['live']]);
    expect(titles(archived)).toEqual(['new', 'old']);
  });

  it('17.8 copes with no tasks', () => {
    expect(manageState([])).toEqual({ groups: [], archived: [] });
  });
});

it.each([
  ['17.2', '2026-08-01', '2026-08-01'],
  ['7.2', TODAY, null],
  ['7.6', '2026-07-30', null],
  ['7.4', null, null],
])('%s: deferred until %s shows as %s', (_id, deferredUntil, expected) => {
  expect(currentDeferral({ deferredUntil } as TaskItem, TODAY)).toBe(expected);
});
