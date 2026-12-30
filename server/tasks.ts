import { and, asc, desc, eq, exists, isNull, sql } from 'drizzle-orm';
import type { PgUpdateSetSource } from 'drizzle-orm/pg-core';
import { Router, type Response } from 'express';
import { z } from 'zod';
import { getDb } from './db.ts';
import { todayList } from './due.ts';
import { frequencySchema } from './frequency.ts';
import { logicalDate, logicalDateSchema } from './logical-date.ts';
import { category, completions, tasks } from './schema.ts';

export const createTaskSchema = z.object({
  title: z.string().trim().min(1),
  category: z.enum(category.enumValues),
  // Phase 4 only. Remove the refinement once the due engine handles every kind.
  frequency: frequencySchema.refine(({ kind }) => kind === 'everyNDays', 'Not supported yet'),
  startDate: logicalDateSchema.optional(),
});

export const updateTaskSchema = createTaskSchema
  .partial()
  .refine((changes) => Object.keys(changes).length > 0, 'Nothing to update');

export const deferSchema = z.object({ deferredUntil: logicalDateSchema.nullable() });

const today = () => logicalDate(new Date());
const isOnce = sql`${tasks.frequency}->>'kind' = 'once'`;
// The id settles ties, so the order never varies between requests.
const displayOrder = [asc(tasks.sortOrder), asc(tasks.createdAt), asc(tasks.id)];

export const tasksRouter = Router();

function notFound(res: Response) {
  res.status(404).json({ error: 'not found' });
}

tasksRouter.param('id', (_req, res, next, id) => {
  // Postgres raises an error for a malformed uuid, which would surface as a 500.
  if (z.uuid().safeParse(id).success) next();
  else notFound(res);
});

async function updateTask(id: string, changes: PgUpdateSetSource<typeof tasks>, res: Response) {
  const [task] = await getDb().update(tasks).set(changes).where(eq(tasks.id, id)).returning();
  if (task) res.json(task);
  else notFound(res);
}

tasksRouter.get('/today', async (_req, res) => {
  const db = getDb();
  const date = today();
  const [allTasks, latestCompletions] = await db.batch([
    db.select().from(tasks).orderBy(...displayOrder),
    db
      .selectDistinctOn([completions.taskId], {
        taskId: completions.taskId,
        completedOn: completions.completedOn,
      })
      .from(completions)
      .orderBy(completions.taskId, desc(completions.completedOn)),
  ]);
  res.json({ logicalDate: date, items: todayList(allTasks, latestCompletions, date) });
});

tasksRouter.get('/', async (req, res) => {
  const includeArchived = req.query.includeArchived === 'true';
  const rows = await getDb()
    .select()
    .from(tasks)
    .where(includeArchived ? undefined : isNull(tasks.archivedAt))
    .orderBy(...displayOrder);
  // The date lets Manage tell a current deferral from one that has passed.
  res.json({ logicalDate: today(), tasks: rows });
});

tasksRouter.post('/', async (req, res) => {
  const body = createTaskSchema.parse(req.body);
  const [task] = await getDb()
    .insert(tasks)
    .values({ ...body, startDate: body.startDate ?? today() })
    .returning();
  res.status(201).json(task);
});

tasksRouter.patch('/:id', async (req, res) => {
  await updateTask(req.params.id, updateTaskSchema.parse(req.body), res);
});

tasksRouter.post('/:id/archive', async (req, res) => {
  // Archiving twice keeps the original time.
  await updateTask(req.params.id, { archivedAt: sql`coalesce(${tasks.archivedAt}, now())` }, res);
});

tasksRouter.post('/:id/unarchive', async (req, res) => {
  await updateTask(req.params.id, { archivedAt: null }, res);
});

tasksRouter.post('/:id/defer', async (req, res) => {
  await updateTask(req.params.id, deferSchema.parse(req.body), res);
});

async function taskExists(id: string): Promise<boolean> {
  const rows = await getDb().select({ id: tasks.id }).from(tasks).where(eq(tasks.id, id));
  return rows.length > 0;
}

// Completing or unchecking a one-off also changes archivedAt. db.batch() runs
// both statements in one transaction, so they can't disagree. Both routes return
// the date they applied to, which may be newer than the list on screen.

tasksRouter.post('/:id/complete', async (req, res) => {
  const { id } = req.params;
  if (!(await taskExists(id))) return notFound(res);

  const db = getDb();
  const date = today();
  await db.batch([
    db.insert(completions).values({ taskId: id, completedOn: date }).onConflictDoNothing(),
    db
      .update(tasks)
      .set({ archivedAt: sql`now()` })
      .where(and(eq(tasks.id, id), isOnce, isNull(tasks.archivedAt))),
  ]);
  res.json({ logicalDate: date });
});

tasksRouter.delete('/:id/complete', async (req, res) => {
  const { id } = req.params;
  if (!(await taskExists(id))) return notFound(res);

  const db = getDb();
  const date = today();
  const todaysCompletion = and(eq(completions.taskId, id), eq(completions.completedOn, date));
  await db.batch([
    // First, while the row still exists: unchecking a one-off that wasn't
    // completed today must not bring it back from the archive.
    db
      .update(tasks)
      .set({ archivedAt: null })
      .where(
        and(
          eq(tasks.id, id),
          isOnce,
          exists(db.select({ id: completions.id }).from(completions).where(todaysCompletion)),
        ),
      ),
    db.delete(completions).where(todaysCompletion),
  ]);
  res.json({ logicalDate: date });
});
