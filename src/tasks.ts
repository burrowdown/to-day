import type { QueryClient } from '@tanstack/react-query';
import type { Task } from '../server/schema.ts';

export type TaskItem = Pick<
  Task,
  'id' | 'title' | 'category' | 'frequency' | 'deferredUntil'
> & {
  // A Date on the server, but text by the time it gets here.
  archivedAt: string | null;
};

/** Every query that lists tasks has a key starting with this. */
export const tasksKey = ['tasks'];

/** After a change to a task. Resolves once the lists on screen are up to date. */
export const refreshTasks = (client: QueryClient) =>
  client.invalidateQueries({ queryKey: tasksKey });
