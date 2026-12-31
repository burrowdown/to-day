import type { Frequency } from '../server/frequency.ts';

/** Sunday first, so the index is the weekday number the API uses. */
export const WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export function describeFrequency(frequency: Frequency): string {
  switch (frequency.kind) {
    case 'once':
      return 'Once';
    case 'everyNDays':
      return frequency.n === 1 ? 'Every day' : `Every ${frequency.n} days`;
    case 'weekly':
      return `Every ${describeWeekdays(frequency.days)}`;
    case 'monthly':
      return `Monthly on the ${ordinal(frequency.day)}`;
    case 'annually':
      return `Every ${MONTHS[frequency.month - 1]} ${frequency.day}`;
  }
}

/** '2027-01-03' as 'January 3, 2027'. */
export function describeDate(logicalDate: string): string {
  const [year, month, day] = logicalDate.split('-').map(Number);
  return `${MONTHS[month! - 1]} ${day}, ${year}`;
}

function describeWeekdays(days: number[]): string {
  if (days.length === 7) return 'day';
  if (days.length === 5 && !days.includes(0) && !days.includes(6)) return 'weekday';
  const names = WEEKDAYS.filter((_name, day) => days.includes(day));
  const last = names.pop();
  return names.length > 0 ? `${names.join(', ')} and ${last}` : `${last}`;
}

function ordinal(n: number): string {
  // 11th, 12th and 13th, despite ending in 1, 2 and 3.
  if (n >= 11 && n <= 13) return `${n}th`;
  const suffixes: Record<number, string> = { 1: 'st', 2: 'nd', 3: 'rd' };
  return `${n}${suffixes[n % 10] ?? 'th'}`;
}
