import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      // No rewrite here on purpose. In production Vercel passes the original
      // path through to the function, so stripping /api locally would make the
      // dev server disagree with production about every route.
      '/api': 'http://localhost:3001',
    },
  },
});
