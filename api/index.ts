import express from 'express';
import { callback, login, logout, requireSession } from '../server/auth.ts';

export const app = express();

// A cached checklist is a wrong checklist.
app.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

// The only two routes that work signed out. Everything registered below
// requireSession is gated, including the 404.
app.get('/api/auth/login', login);
app.get('/api/auth/callback', callback);
app.use(requireSession);

app.use(express.json());

app.post('/api/auth/logout', logout);

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, node: process.version, tz: process.env.TZ ?? null });
});

app.use((_req, res) => {
  res.status(404).json({ error: 'not found' });
});

// Terminal error handler. Express 5 forwards rejected promises here; Express 4
// does not, which is why the version is pinned.
app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(err);
  res.status(500).json({ error: 'internal error' });
});

// No app.listen() — Vercel owns the server lifecycle.
export default app;
