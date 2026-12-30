import { describe, expect, it } from 'vitest';
import { frequencySchema } from './frequency.ts';

describe('frequencySchema', () => {
  it.each([
    { kind: 'once' },
    { kind: 'everyNDays', n: 1 },
    { kind: 'everyNDays', n: 365 },
    { kind: 'weekly', days: [6, 0] },
    { kind: 'monthly', day: 31 },
    { kind: 'annually', month: 2, day: 29 },
  ])('accepts $kind', (value) => {
    expect(frequencySchema.parse(value)).toEqual(value);
  });

  // Section 10 of test-cases.md.
  it.each([
    ['10.1', { kind: 'weekly', days: [] }],
    ['10.2', { kind: 'weekly', days: [7] }],
    ['10.3', { kind: 'weekly', days: [1, 1, 4] }],
    ['10.4', { kind: 'everyNDays', n: 0 }],
    ['10.5', { kind: 'everyNDays', n: -1 }],
    ['10.6', { kind: 'monthly', day: 0 }],
    ['10.7', { kind: 'monthly', day: 32 }],
    ['10.8', { kind: 'annually', month: 13, day: 1 }],
    ['10.9', { kind: 'annually', month: 4, day: 31 }],
    ['10.10', { kind: 'nonsense' }],
    ['10.11', { kind: 'monthly' }],
    ['10.12', { kind: 'everyNDays', n: 2.5 }],
    ['10.13', { kind: 'everyNDays', n: 400 }],
    ['10.14', { kind: 'annually', month: 0, day: 1 }],
  ])('%s: rejects %o', (_id, value) => {
    expect(frequencySchema.safeParse(value).success).toBe(false);
  });
});
