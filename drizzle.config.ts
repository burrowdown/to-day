import { defineConfig } from 'drizzle-kit';

process.loadEnvFile('.env.local');

export default defineConfig({
  dialect: 'postgresql',
  schema: './server/schema.ts',
  out: './drizzle',
  // Migrations need the direct connection, not the pooled one the app uses.
  dbCredentials: { url: process.env.DATABASE_URL_UNPOOLED! },
});
