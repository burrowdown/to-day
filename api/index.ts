import express from 'express';

export const app = express();

app.use(express.json());

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, node: process.version, tz: process.env.TZ ?? null });
});

// The spike's real question: Vercel rewrites /api/(.*) to this one function, and
// Express has to still see the caller's path. If this echoes back /api/echo/deep/path
// rather than /api, the single-function-plus-router architecture works.
app.get('/api/echo/*splat', (req, res) => {
  res.json({ seenByExpress: req.originalUrl });
});

app.get('/api/boom', () => {
  throw new Error('intentional');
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
