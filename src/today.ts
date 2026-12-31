import { mutationOptions, queryOptions, type QueryClient } from '@tanstack/react-query';
import type { ListItem } from '../server/due.ts';
import { request } from './api.ts';
import type { Category } from './categories.ts';

export type TodayItem = Pick<
  ListItem,
  'id' | 'title' | 'category' | 'frequency' | 'deferredUntil' | 'completedToday'
> & {
  // A Date on the server, but text by the time it gets here.
  archivedAt: string | null;
};
export type Today = { logicalDate: string; items: TodayItem[] };

const queryKey = ['today'];

// The held order lives in this query's cached data, so it survives the list
// unmounting. gcTime keeps it there until the browser tab is closed or reloaded.
export const todayQuery = queryOptions({
  queryKey,
  queryFn: async ({ client }) => {
    const fresh = await request<Today>('GET', '/tasks/today');
    return holdOrder(client.getQueryData<Today>(queryKey), fresh);
  },
  gcTime: Infinity,
});

/**
 * Fresh contents in the order already on screen, so the list never moves under a
 * thumb. A new logical date is the only thing that brings in the server's order.
 */
export function holdOrder(previous: Today | undefined, fresh: Today): Today {
  if (previous?.logicalDate !== fresh.logicalDate) return fresh;

  const freshById = new Map(fresh.items.map((item) => [item.id, item]));
  const items = previous.items.flatMap(({ id }) => freshById.get(id) ?? []);
  const placed = new Set(items);
  fresh.items.forEach((item, i) => {
    if (placed.has(item)) return;
    // Everything earlier in the server's order is placed by now, so a new task
    // goes straight after the one it follows there.
    const before = fresh.items[i - 1];
    items.splice(before ? items.indexOf(before) + 1 : 0, 0, item);
  });
  return { ...fresh, items };
}

/** logicalDate is the date of the list that was tapped. */
export type Toggle = { id: string; completed: boolean; logicalDate: string };
export type ToggleState = { status: string; variables: Toggle | undefined };

export const toggleKey = ['toggle'];

/**
 * Checks or unchecks a task. The cached list changes only once the server has
 * confirmed. Until then withToggles() shows the tap, so a failure needs no undo:
 * the row falls back to what was last confirmed.
 */
export const toggleOptions = (client: QueryClient, id: string) =>
  mutationOptions({
    mutationKey: toggleKey,
    // One at a time per task, so two quick taps reach the server in order.
    scope: { id: `toggle-${id}` },
    mutationFn: ({ id, completed }: Toggle) =>
      request<{ logicalDate: string }>(completed ? 'POST' : 'DELETE', `/tasks/${id}/complete`),
    onSuccess: async ({ logicalDate }, { id, completed }) => {
      // A refetch already under way may predate this change.
      await client.cancelQueries({ queryKey });
      client.setQueryData<Today>(queryKey, (today) => {
        // On a new day this list is out of date; the refetch below replaces it.
        if (today?.logicalDate !== logicalDate) return today;
        const items = today.items.map((item) =>
          item.id === id ? { ...item, completedToday: completed } : item,
        );
        return { ...today, items };
      });
    },
    onSettled: () => {
      // Once the last pending tap is done. Not awaited, or the tap would stay
      // pending until the refetch finished.
      if (client.isMutating({ mutationKey: toggleKey }) === 1) {
        void client.invalidateQueries({ queryKey });
      }
    },
  });

/** Each task's most recent toggle. States must be oldest first. */
export function latestToggles(states: ToggleState[]): Map<string, ToggleState> {
  return new Map(states.flatMap((s) => (s.variables ? [[s.variables.id, s] as const] : [])));
}

/** The items as they should look, with taps that are still being saved applied. */
export function withToggles(items: TodayItem[], toggles: Map<string, ToggleState>): TodayItem[] {
  return items.map((item) => {
    const toggle = toggles.get(item.id);
    return toggle?.status === 'pending' && toggle.variables
      ? { ...item, completedToday: toggle.variables.completed }
      : item;
  });
}

/** Whether to say the last tap wasn't saved. Yesterday's failure isn't worth mentioning today. */
export function hasFailed(toggle: ToggleState | undefined, logicalDate: string): boolean {
  return toggle?.status === 'error' && toggle.variables?.logicalDate === logicalDate;
}

export function tabState(all: TodayItem[], category: Category | null) {
  const items = category ? all.filter((item) => item.category === category) : all;
  return { items, allDone: items.length > 0 && items.every((item) => item.completedToday) };
}
