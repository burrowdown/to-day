import { date, integer, jsonb, pgEnum, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';
import type { Frequency } from './frequency.ts';
import type { LogicalDate } from './logical-date.ts';

export const category = pgEnum('category', ['body', 'brain', 'fun']);

// Logical dates use mode: 'string' so no Date object is ever built for them.
// The timestamps are real instants, so Date is the right type there.

export const tasks = pgTable('tasks', {
  id: uuid('id').primaryKey().defaultRandom(),
  title: text('title').notNull(),
  category: category('category').notNull(),
  frequency: jsonb('frequency').$type<Frequency>().notNull(),
  // No default: it has to be the logical date, which Postgres's current_date isn't.
  startDate: date('start_date', { mode: 'string' }).$type<LogicalDate>().notNull(),
  deferredUntil: date('deferred_until', { mode: 'string' }).$type<LogicalDate>(),
  archivedAt: timestamp('archived_at', { withTimezone: true }),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const completions = pgTable(
  'completions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    // No cascade: tasks are archived, never deleted.
    taskId: uuid('task_id')
      .notNull()
      .references(() => tasks.id),
    completedOn: date('completed_on', { mode: 'string' }).$type<LogicalDate>().notNull(),
    completedAt: timestamp('completed_at', { withTimezone: true }).notNull().defaultNow(),
  },
  // Makes completing idempotent, and doubles as the index for a task's latest completion.
  (table) => [unique('completions_task_id_completed_on_unique').on(table.taskId, table.completedOn)],
);

export type Task = typeof tasks.$inferSelect;
export type Completion = typeof completions.$inferSelect;
