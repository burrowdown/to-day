import { drizzle } from 'drizzle-orm/neon-http';
import { env } from './env.ts';
import * as schema from './schema.ts';

const connect = () => drizzle(env('DATABASE_URL'), { schema });
let db: ReturnType<typeof connect> | undefined;

// Created on first use so that importing the app, as the auth tests do, doesn't
// need a database. The HTTP driver has no db.transaction(); use db.batch().
export function getDb() {
  return (db ??= connect());
}
