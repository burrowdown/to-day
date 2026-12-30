import { describe, expect, it } from 'vitest';
import { createTaskSchema, deferSchema, updateTaskSchema } from './tasks.ts';

const valid = { title: 'Stretch', category: 'body', frequency: { kind: 'everyNDays', n: 1 } };

describe('request bodies', () => {
  // Section 10 of test-cases.md.
  it.each([
    ['10.15', { startDate: '31-07-2026' }],
    ['10.16', { startDate: '2026-02-30' }],
    ['10.21 empty', { title: '' }],
    ['10.21 blank', { title: '   ' }],
    ['10.22', { category: 'sleep' }],
  ])('%s is rejected on create and update', (_id, change) => {
    expect(createTaskSchema.safeParse({ ...valid, ...change }).success).toBe(false);
    expect(updateTaskSchema.safeParse(change).success).toBe(false);
  });

  it('trims the title', () => {
    expect(createTaskSchema.parse({ ...valid, title: ' Stretch ' }).title).toBe('Stretch');
  });

  it('10.23 strips unknown keys', () => {
    expect(createTaskSchema.parse({ ...valid, id: 'x', archivedAt: null })).toEqual(valid);
  });

  it('rejects an update that changes nothing', () => {
    expect(updateTaskSchema.safeParse({}).success).toBe(false);
    expect(updateTaskSchema.safeParse({ id: 'x' }).success).toBe(false);
  });

  it('10.17 accepts a deferral in the past, and null to un-defer', () => {
    expect(deferSchema.safeParse({ deferredUntil: '2020-01-01' }).success).toBe(true);
    expect(deferSchema.safeParse({ deferredUntil: null }).success).toBe(true);
    expect(deferSchema.safeParse({}).success).toBe(false);
  });
});
