import { queryOptions } from '@tanstack/react-query';
import { request } from './api.ts';
import { CATEGORIES } from './categories.ts';
import { tasksKey, type TaskItem } from './tasks.ts';

export const manageQuery = queryOptions({
  queryKey: [...tasksKey, 'all'],
  queryFn: () =>
    request<{ logicalDate: string; tasks: TaskItem[] }>('GET', '/tasks?includeArchived=true'),
});

/** Live tasks by category, and the archived ones apart, most recently archived first. */
export function manageState(tasks: TaskItem[]) {
  const live = tasks.filter((task) => !task.archivedAt);
  const groups = CATEGORIES.map(({ value, label }) => ({
    category: value,
    label,
    tasks: live.filter((task) => task.category === value),
  })).filter((group) => group.tasks.length > 0);
  const archived = tasks
    .filter((task) => task.archivedAt)
    .sort((a, b) => (a.archivedAt! < b.archivedAt! ? 1 : -1));
  return { groups, archived };
}

/** The date a task is hidden until. A deferral that has passed is the same as none. */
export function currentDeferral(
  { deferredUntil }: Pick<TaskItem, 'deferredUntil'>,
  logicalDate: string,
): string | null {
  return deferredUntil && deferredUntil > logicalDate ? deferredUntil : null;
}
