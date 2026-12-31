import { useQuery } from '@tanstack/react-query';
import { Redirect, useLocation } from 'wouter';
import { MANAGE_PATH, TABS } from './categories.ts';
import { ManageScreen } from './ManageScreen.tsx';
import { isSignedOut } from './query-client.ts';
import { SignIn } from './SignIn.tsx';
import { todayQuery } from './today.ts';
import { TodayScreen } from './TodayScreen.tsx';

export function App() {
  const today = useQuery(todayQuery);
  const [path] = useLocation();
  const tab = TABS.find((t) => t.path === path);

  if (isSignedOut(today.error)) return <SignIn />;

  if (!today.data) {
    return (
      <main>
        {today.isError ? (
          <p className="bad">Can&apos;t reach the server. Reload to try again.</p>
        ) : (
          <p>Loading…</p>
        )}
      </main>
    );
  }

  if (path === MANAGE_PATH) return <ManageScreen />;
  if (!tab) return <Redirect to="/" replace />;

  return <TodayScreen today={today.data} tab={tab} refreshFailed={today.isRefetchError} />;
}
