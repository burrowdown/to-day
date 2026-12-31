import { describe, expect, it } from 'vitest';
import type { Frequency } from '../server/frequency.ts';
import { describeDate, describeFrequency } from './describe-frequency.ts';

const weekly = (...days: number[]): Frequency => ({ kind: 'weekly', days });
const monthly = (day: number): Frequency => ({ kind: 'monthly', day });

// Section 16 of test-cases.md.
describe('describeFrequency', () => {
  it.each<[string, Frequency, string]>([
    ['16.1', { kind: 'once' }, 'Once'],
    ['16.2', { kind: 'everyNDays', n: 1 }, 'Every day'],
    ['16.3', { kind: 'everyNDays', n: 2 }, 'Every 2 days'],
    ['16.4', { kind: 'everyNDays', n: 3 }, 'Every 3 days'],
    ['16.5', weekly(1), 'Every Monday'],
    ['16.6', weekly(1, 4), 'Every Monday and Thursday'],
    ['16.7', weekly(1, 3, 5), 'Every Monday, Wednesday and Friday'],
    ['16.8', weekly(1, 2, 3, 4, 5), 'Every weekday'],
    ['16.9', weekly(0, 1, 2, 3, 4, 5, 6), 'Every day'],
    ['16.10', weekly(6, 0), 'Every Sunday and Saturday'],
    ['16.10b', weekly(4, 1), 'Every Monday and Thursday'],
    ['16.11', monthly(1), 'Monthly on the 1st'],
    ['16.12', monthly(2), 'Monthly on the 2nd'],
    ['16.13', monthly(3), 'Monthly on the 3rd'],
    ['16.14', monthly(4), 'Monthly on the 4th'],
    ['16.15', monthly(11), 'Monthly on the 11th'],
    ['16.16', monthly(12), 'Monthly on the 12th'],
    ['16.17', monthly(13), 'Monthly on the 13th'],
    ['16.18', monthly(21), 'Monthly on the 21st'],
    ['16.19', monthly(22), 'Monthly on the 22nd'],
    ['16.20', monthly(23), 'Monthly on the 23rd'],
    ['16.21', monthly(31), 'Monthly on the 31st'],
    ['16.22', { kind: 'annually', month: 6, day: 2 }, 'Every June 2'],
    ['16.23', { kind: 'annually', month: 2, day: 29 }, 'Every February 29'],
  ])('%s', (_id, frequency, expected) => {
    expect(describeFrequency(frequency)).toBe(expected);
  });
});

it('describeDate writes a logical date out in full', () => {
  expect(describeDate('2027-01-03')).toBe('January 3, 2027');
  expect(describeDate('2026-12-31')).toBe('December 31, 2026');
});
