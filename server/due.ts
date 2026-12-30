// The due engine. Never reads the clock: `today` is always passed in.
import type { Frequency } from './frequency.ts';
import { addDays, type LogicalDate } from './logical-date.ts';
import type { Completion, Task } from './schema.ts';

export type ListItem = Task & { completedToday: boolean };

/** Where the schedule last came due. See "When is a task due?" in planning.md. */
export function lastOccurrence(
  frequency: Frequency,
  startDate: LogicalDate,
  lastCompletedOn: LogicalDate | null,
): LogicalDate {
  switch (frequency.kind) {
    case 'everyNDays': {
      if (!lastCompletedOn) return startDate;
      const next = addDays(lastCompletedOn, frequency.n);
      return next > startDate ? next : startDate;
    }
    default:
      // The API doesn't accept the other kinds until phase 5 adds them here.
      throw new Error(`frequency not supported yet: ${frequency.kind}`);
  }
}

/** The schedule alone. Deferral and archiving are applied by todayList. */
export function isDue(
  task: Pick<Task, 'frequency' | 'startDate'>,
  lastCompletedOn: LogicalDate | null,
  today: LogicalDate,
): boolean {
  const occurrence = lastOccurrence(task.frequency, task.startDate, lastCompletedOn);
  return occurrence <= today && (!lastCompletedOn || occurrence > lastCompletedOn);
}

/**
 * (Due, not archived, not deferred) plus (completed today), in display order.
 * Only each task's latest completion matters, so that's all that need be passed.
 */
export function todayList(
  tasks: Task[],
  completions: Pick<Completion, 'taskId' | 'completedOn'>[],
  today: LogicalDate,
): ListItem[] {
  const lastCompleted = new Map<string, LogicalDate>();
  for (const { taskId, completedOn } of completions) {
    const previous = lastCompleted.get(taskId);
    if (!previous || completedOn > previous) lastCompleted.set(taskId, completedOn);
  }

  return tasks
    .map((task) => ({ ...task, completedToday: lastCompleted.get(task.id) === today }))
    .filter((task) => {
      if (task.completedToday) return true;
      if (task.archivedAt) return false;
      if (task.deferredUntil && task.deferredUntil > today) return false;
      return isDue(task, lastCompleted.get(task.id) ?? null, today);
    })
    .sort(
      (a, b) =>
        Number(a.completedToday) - Number(b.completedToday) ||
        a.sortOrder - b.sortOrder ||
        a.createdAt.getTime() - b.createdAt.getTime(),
    );
}
