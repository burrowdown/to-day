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

// The functions below use UTC because there's no time of day involved, and UTC
// has no clock changes.

export function addDays(date: LogicalDate, days: number): LogicalDate {
  return toLogicalDate(parse(date).plus({ days }));
}

/** 0 = Sunday, matching the weekly frequency. */
export function dayOfWeek(date: LogicalDate): number {
  return parse(date).weekday % 7; // Luxon counts Monday as 1 and Sunday as 7.
}

export function yearAndMonth(date: LogicalDate): { year: number; month: number } {
  const { year, month } = parse(date);
  return { year, month };
}

/** That day of the month, or the month's last day if it's shorter. */
export function clampedDate(year: number, month: number, day: number): LogicalDate {
  const first = DateTime.utc(year, month);
  return toLogicalDate(first.set({ day: Math.min(day, first.daysInMonth!) }));
}

function parse(date: LogicalDate): DateTime {
  return DateTime.fromISO(date, { zone: 'utc' });
}

function toLogicalDate(value: DateTime): LogicalDate {
  // Luxon returns an invalid object instead of throwing, and it formats as null.
  const iso = value.toISODate();
  if (!iso) throw new Error(`invalid date: ${value.invalidExplanation}`);
  return iso as LogicalDate;
}
