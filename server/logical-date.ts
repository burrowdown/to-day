import { DateTime } from 'luxon';
import { z } from 'zod';

/** A calendar date, always YYYY-MM-DD. Branded so a timestamp can't be passed as one. */
export type LogicalDate = string & { readonly __brand: 'LogicalDate' };

export const logicalDateSchema = z.iso.date().transform((date) => date as LogicalDate);

const DAY_START_HOUR = 4;

/**
 * The Pacific calendar date, or the day before if it's earlier than 4am there.
 * Compares the hour rather than subtracting four, which would be wrong on the
 * days the clocks change.
 */
export function logicalDate(instant: Date): LogicalDate {
  const pacific = DateTime.fromJSDate(instant, { zone: 'America/Los_Angeles' });
  return toLogicalDate(pacific.hour < DAY_START_HOUR ? pacific.minus({ days: 1 }) : pacific);
}

export function addDays(date: LogicalDate, days: number): LogicalDate {
  // UTC because there's no time of day here, and UTC has no clock changes.
  return toLogicalDate(DateTime.fromISO(date, { zone: 'utc' }).plus({ days }));
}

function toLogicalDate(value: DateTime): LogicalDate {
  // Luxon returns an invalid object instead of throwing, and it formats as null.
  const iso = value.toISODate();
  if (!iso) throw new Error(`invalid date: ${value.invalidExplanation}`);
  return iso as LogicalDate;
}
