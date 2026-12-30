// The due engine. Never reads the clock: `today` is always passed in.
import type { Frequency } from './frequency.ts';
import {
  addDays,
  clampedDate,
  dayOfWeek,
  yearAndMonth,
  type LogicalDate,
} from './logical-date.ts';
import type { Completion, Task } from './schema.ts';

export type ListItem = Task & { completedToday: boolean };

/** Where the schedule last came due. See "When is a task due?" in planning.md. */
export function lastOccurrence(
  frequency: Frequency,
  startDate: LogicalDate,
  today: LogicalDate,
  lastCompletedOn: LogicalDate | null,
): LogicalDate | null {
  switch (frequency.kind) {
    case 'once':
      return startDate;
    case 'everyNDays': {
      // Drifts: counted from the last completion, which may put it after today.
      if (!lastCompletedOn) return startDate;
      const next = addDays(lastCompletedOn, frequency.n);
      return next > startDate ? next : startDate;
    }
    default: {
      // Fixed to the calendar, whenever the task was last completed.
      const occurrence = lastCalendarOccurrence(frequency, today);
      return occurrence >= startDate ? occurrence : null;
    }
  }
}

type CalendarFrequency = Extract<Frequency, { kind: 'weekly' | 'monthly' | 'annually' }>;

/** The most recent occurrence on or before today. */
function lastCalendarOccurrence(frequency: CalendarFrequency, today: LogicalDate): LogicalDate {
  switch (frequency.kind) {
    case 'weekly': {
      const weekday = dayOfWeek(today);
      const daysAgo = frequency.days.map((day) => (weekday - day + 7) % 7);
      return addDays(today, -Math.min(...daysAgo));
    }
    case 'monthly': {
      const { year, month } = yearAndMonth(today);
      const thisMonth = clampedDate(year, month, frequency.day);
      if (thisMonth <= today) return thisMonth;
      return month === 1
        ? clampedDate(year - 1, 12, frequency.day)
        : clampedDate(year, month - 1, frequency.day);
    }
    case 'annually': {
      const { year } = yearAndMonth(today);
      const thisYear = clampedDate(year, frequency.month, frequency.day);
      return thisYear <= today
        ? thisYear
        : clampedDate(year - 1, frequency.month, frequency.day);
    }
  }
}

/** The schedule alone. Deferral and archiving are applied by todayList. */
export function isDue(
  task: Pick<Task, 'frequency' | 'startDate'>,
  lastCompletedOn: LogicalDate | null,
  today: LogicalDate,
): boolean {
  const occurrence = lastOccurrence(task.frequency, task.startDate, today, lastCompletedOn);
  if (!occurrence || occurrence > today) return false;
  return !lastCompletedOn || occurrence > lastCompletedOn;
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
