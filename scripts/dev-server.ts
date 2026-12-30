// Local-only entry point. Deliberately NOT in api/, because Vercel deploys every
// file there as a function — this one would become a live endpoint that calls
// app.listen(). `vercel dev` isn't used either: it's slow and mishandles the SPA
// rewrite, so the same app runs as a plain Node process with Vite proxying to it.
import { app } from '../api/index.ts';

const port = Number(process.env.PORT ?? 3001);

app.listen(port, () => {
  console.log(`api listening on http://localhost:${port}`);
});
