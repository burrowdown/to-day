import { QueryClient } from '@tanstack/react-query';
import { ApiError } from './api.ts';

export const isSignedOut = (error: unknown) => error instanceof ApiError && error.status === 401;

export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      // 'always' means fail straight away when offline. The default would hold a
      // change and send it later, and leave a first load waiting without a word.
      mutations: { networkMode: 'always' },
      queries: {
        networkMode: 'always',
        refetchOnReconnect: true,
        retry: (failures, error) => failures < 2 && !isSignedOut(error),
      },
    },
  });
}
