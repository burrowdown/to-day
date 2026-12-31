import { MutationObserver, QueryObserver, type QueryClient } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createQueryClient } from './query-client.ts';
import {
  hasFailed,
  holdOrder,
  latestToggles,
  tabState,
  todayQuery,
  toggleOptions,
  withToggles,
  type Today,
  type TodayItem,
} from './today.ts';

const DATE = '2026-07-31';

/** 'a' is incomplete and 'a✓' is complete. */
function item(spec: string, category: TodayItem['category'] = 'body'): TodayItem {
  const id = spec.replace('✓', '');
  return {
    id,
    title: id,
    category,
    frequency: { kind: 'once' },
    deferredUntil: null,
    archivedAt: null,
    completedToday: spec !== id,
  };
}
const day = (specs: string[], logicalDate = DATE) =>
  ({ logicalDate, items: specs.map((spec) => item(spec)) }) as Today;
const specs = (items: TodayItem[]) => items.map((i) => i.id + (i.completedToday ? '✓' : ''));

describe('holdOrder', () => {
  const held = (before: string[], after: string[], afterDate = DATE) =>
    specs(holdOrder(day(before), day(after, afterDate)).items);

  it('uses the server order for the first load', () => {
    expect(specs(holdOrder(undefined, day(['b', 'a✓'])).items)).toEqual(['b', 'a✓']);
  });

  it('11.3 and 11.4 keeps the order on the same date, with new contents', () => {
    expect(held(['a', 'b', 'c'], ['b', 'c', 'a✓'])).toEqual(['a✓', 'b', 'c']);
  });

  it('11.5 takes the server order when the date changes', () => {
    expect(held(['a✓', 'b', 'c'], ['b', 'c', 'a'], '2026-08-01')).toEqual(['b', 'c', 'a']);
  });

  it('drops tasks that have left the list', () => {
    expect(held(['a', 'b', 'c'], ['c', 'a✓'])).toEqual(['a✓', 'c']);
  });

  it('puts a new task after the one it follows on the server', () => {
    expect(held(['a✓', 'b', 'c✓'], ['b', 'new', 'a✓', 'c✓'])).toEqual(['a✓', 'b', 'new', 'c✓']);
    expect(held(['a', 'b'], ['new', 'a', 'b'])).toEqual(['new', 'a', 'b']);
    expect(held([], ['x', 'y'])).toEqual(['x', 'y']);
  });
});

describe('tabState', () => {
  const items = [item('a✓', 'body'), item('b✓', 'body'), item('c', 'brain')];

  it('13.1 and 13.2 filters by category, and All has everything', () => {
    expect(specs(tabState(items, null).items)).toEqual(['a✓', 'b✓', 'c']);
    expect(specs(tabState(items, 'body').items)).toEqual(['a✓', 'b✓']);
    expect(specs(tabState(items, 'brain').items)).toEqual(['c']);
  });

  it('13.5 and 13.8 all-done is per tab', () => {
    expect(tabState(items, 'body').allDone).toBe(true);
    expect(tabState(items, 'brain').allDone).toBe(false);
    expect(tabState(items, null).allDone).toBe(false);
  });

  it('13.6 an empty tab is not all-done', () => {
    expect(tabState(items, 'fun')).toEqual({ items: [], allDone: false });
  });
});

describe('checking a box', () => {
  let client: QueryClient;
  let server: Set<string>;
  let serverDate: string;
  /** Requests waiting for an answer, oldest first. */
  let unsubscribe: () => void;
  let waiting: { method: string; answer: (ok?: boolean) => void }[];

  const serverList = () => {
    const done = ['a', 'b'].filter((id) => server.has(id)).map((id) => `${id}✓`);
    return day([...['a', 'b'].filter((id) => !server.has(id)), ...done], serverDate);
  };

  beforeEach(async () => {
    server = new Set();
    serverDate = DATE;
    waiting = [];
    client = createQueryClient();
    client.setDefaultOptions({ queries: { retry: false } });
    vi.stubGlobal('fetch', (path: string, { method = 'GET' }: RequestInit) => {
      if (method === 'GET') return Promise.resolve(Response.json(serverList()));
      return new Promise((resolve) => {
        waiting.push({
          method,
          answer: (ok = true) => {
            const id = path.split('/')[3]!;
            if (ok && method === 'POST') server.add(id);
            if (ok && method === 'DELETE') server.delete(id);
            resolve(ok ? Response.json({ logicalDate: serverDate }) : new Response('', { status: 500 }));
          },
        });
      });
    });
    // Stands in for the list being on screen; only queries in use are refetched.
    unsubscribe = new QueryObserver(client, todayQuery).subscribe(() => {});
    await settle();
  });
  afterEach(() => {
    unsubscribe();
    client.clear();
    vi.unstubAllGlobals();
  });

  const settle = () => new Promise((resolve) => setTimeout(resolve, 20));
  const tap = (id: string, completed: boolean) => {
    void new MutationObserver(client, toggleOptions(client, id)).mutate({ id, completed, logicalDate: DATE }).catch(() => {});
    return settle();
  };
  const toggles = () =>
    latestToggles(client.getMutationCache().getAll().map((m) => m.state as never));
  const shown = () =>
    specs(withToggles(client.getQueryData(todayQuery.queryKey)!.items, toggles()));

  it('14.3 shows the tap at once, stays checked, and holds its place', async () => {
    await tap('a', true);
    expect(shown()).toEqual(['a✓', 'b']);
    waiting[0]!.answer();
    await settle();
    expect(shown()).toEqual(['a✓', 'b']);
    expect(toggles().get('a')?.status).toBe('success');
  });

  it('14.1 reverts when the save fails, and reports it', async () => {
    await tap('a', true);
    waiting[0]!.answer(false);
    await settle();
    expect(shown()).toEqual(['a', 'b']);
    expect(hasFailed(toggles().get('a'), DATE)).toBe(true);
    expect(hasFailed(toggles().get('a'), '2026-08-01')).toBe(false);
  });

  it('14.6 sends two quick taps in order', async () => {
    await tap('a', true);
    await tap('a', false);
    expect(shown()).toEqual(['a', 'b']);
    expect(waiting.map((r) => r.method)).toEqual(['POST']);
    waiting[0]!.answer();
    await settle();
    expect(shown()).toEqual(['a', 'b']);
    waiting[1]!.answer();
    await settle();
    expect(shown()).toEqual(['a', 'b']);
    expect(server.size).toBe(0);
  });

  it('14.6 ends on the truth when both of two quick taps fail', async () => {
    await tap('a', true);
    await tap('a', false);
    waiting[0]!.answer(false);
    await settle();
    waiting[1]!.answer(false);
    await settle();
    expect(shown()).toEqual(['a', 'b']);
  });

  it('14.6 ends on the truth when only the second tap fails', async () => {
    await tap('a', true);
    await tap('a', false);
    waiting[0]!.answer();
    await settle();
    waiting[1]!.answer(false);
    await settle();
    expect(shown()).toEqual(['a✓', 'b']);
  });

  it('keeps tasks independent', async () => {
    await tap('a', true);
    await tap('b', true);
    waiting[1]!.answer();
    waiting[0]!.answer(false);
    await settle();
    expect(shown()).toEqual(['a', 'b✓']);
  });

  it('loads the new day when the server has moved on to it', async () => {
    serverDate = '2026-08-01';
    await tap('a', true);
    waiting[0]!.answer();
    await settle();
    expect(client.getQueryData(todayQuery.queryKey)!.logicalDate).toBe('2026-08-01');
    expect(shown()).toEqual(['b', 'a✓']);
  });
});
