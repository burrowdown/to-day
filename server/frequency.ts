import { z } from 'zod';

// Longest each month can be. Feb 29 is allowed; the due engine clamps it to
// Feb 28 in common years.
const MONTH_LENGTHS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/** Stored as jsonb, which Postgres won't check, so this is the only guard on its shape. */
export const frequencySchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('once') }),
  z.object({ kind: z.literal('everyNDays'), n: z.int().min(1).max(365) }),
  z.object({
    kind: z.literal('weekly'),
    // 0 = Sunday. An empty list would never be due, so it's rejected.
    days: z
      .array(z.int().min(0).max(6))
      .min(1)
      .refine((days) => new Set(days).size === days.length, 'Repeated weekday'),
  }),
  z.object({ kind: z.literal('monthly'), day: z.int().min(1).max(31) }),
  z
    .object({
      kind: z.literal('annually'),
      month: z.int().min(1).max(12),
      day: z.int().min(1).max(31),
    })
    .refine(({ month, day }) => day <= MONTH_LENGTHS[month - 1]!, {
      path: ['day'],
      message: 'That month has no such day',
    }),
]);

export type Frequency = z.infer<typeof frequencySchema>;
