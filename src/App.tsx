import { useEffect, useState } from 'react';
import { TaskForm } from './TaskForm.tsx';

type Status = 'loading' | 'signedOut' | 'signedIn' | 'error';

export function App() {
  const [status, setStatus] = useState<Status>('loading');
  const [signOutFailed, setSignOutFailed] = useState(false);

  // /api/health stands in until this screen loads the list: any gated route says
  // whether the session is good.
  useEffect(() => {
    fetch('/api/health')
      .then((res) => setStatus(res.ok ? 'signedIn' : res.status === 401 ? 'signedOut' : 'error'))
      .catch(() => setStatus('error'));
  }, []);

  async function signOut() {
    setSignOutFailed(false);
    try {
      const res = await fetch('/api/auth/logout', { method: 'POST' });
      // 401 means the session had already ended.
      if (!res.ok && res.status !== 401) throw new Error(`logout returned ${res.status}`);
      window.history.replaceState(null, '', '/');
      setStatus('signedOut');
    } catch {
      setSignOutFailed(true);
    }
  }

  if (status === 'loading') return null;

  if (status === 'error') {
    return (
      <main>
        <p className="bad">Can&apos;t reach the server. Reload to try again.</p>
      </main>
    );
  }

  if (status === 'signedOut') {
    const failed = new URLSearchParams(window.location.search).get('signin') === 'failed';
    return (
      <main className="signed-out">
        {failed && <p className="bad">Sign-in didn&apos;t work. Try again.</p>}
        <a className="button" href="/api/auth/login">
          Sign in with GitHub
        </a>
      </main>
    );
  }

  return (
    <main>
      <h1>to-day</h1>
      <TaskForm />
      {signOutFailed && <p className="bad">Couldn&apos;t sign out. Try again.</p>}
      <button className="button" type="button" onClick={signOut}>
        Sign out
      </button>
    </main>
  );
}
