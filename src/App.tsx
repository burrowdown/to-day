import { useEffect, useState } from 'react';

type Health = { ok: boolean; node: string; tz: string | null };
type Echo = { seenByExpress: string };

export function App() {
  const [health, setHealth] = useState<Health | null>(null);
  const [echo, setEcho] = useState<Echo | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      fetch('/api/health').then((r) => r.json()),
      fetch('/api/echo/deep/path').then((r) => r.json()),
    ])
      .then(([h, e]) => {
        setHealth(h);
        setEcho(e);
      })
      .catch((e: unknown) => setError(String(e)));
  }, []);

  return (
    <main>
      <h1>to-day</h1>
      <p className="sub">Deployment spike — proving the shape before building on it.</p>

      {error && <p className="bad">API unreachable: {error}</p>}

      <ul className="checks">
        <li>
          <span className={health?.ok ? 'ok' : 'pending'}>{health?.ok ? '✓' : '·'}</span>
          Express function responds
          {health && <code>node {health.node}</code>}
        </li>
        <li>
          <span className={echo?.seenByExpress === '/api/echo/deep/path' ? 'ok' : 'pending'}>
            {echo ? (echo.seenByExpress === '/api/echo/deep/path' ? '✓' : '✗') : '·'}
          </span>
          Original path reaches the router
          {echo && <code>{echo.seenByExpress}</code>}
        </li>
        <li>
          <span className="ok">✓</span>
          SPA deep link served
          <code>{window.location.pathname}</code>
        </li>
      </ul>

      <p className="hint">
        Visit <a href="/some/deep/link">/some/deep/link</a> directly. If it renders this page
        instead of a 404, the SPA fallback works and doesn&apos;t eat <code>/api</code>.
      </p>
    </main>
  );
}
