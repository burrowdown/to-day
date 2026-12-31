import { describe, expect, it } from 'vitest';
import { frequencySchema, type Frequency } from '../server/frequency.ts';
import { draftToFrequency, frequencyToDraft, newDraft, stepDays, type FrequencyDraft } from './frequency-draft.ts';

const convert = (draft: Partial<FrequencyDraft>) => draftToFrequency({ ...newDraft, ...draft });

describe('draftToFrequency', () => {
  it('starts as a one-off', () => {
    expect(draftToFrequency(newDraft)).toEqual({ kind: 'once' });
  });

  it.each<[Partial<FrequencyDraft>, object]>([
    [{ kind: 'everyNDays' }, { kind: 'everyNDays', n: 1 }],
    [{ kind: 'everyNDays', n: '365' }, { kind: 'everyNDays', n: 365 }],
    [{ kind: 'weekly', days: [1, 4] }, { kind: 'weekly', days: [1, 4] }],
    [{ kind: 'monthly', day: 31 }, { kind: 'monthly', day: 31 }],
    [{ kind: 'annually', date: '2028-02-29' }, { kind: 'annually', month: 2, day: 29 }],
  ])('converts %o to something the API accepts', (draft, expected) => {
    expect(convert(draft)).toEqual(expected);
    expect(frequencySchema.safeParse(convert(draft)).success).toBe(true);
  });

  it.each<Partial<FrequencyDraft>>([
    { kind: 'everyNDays', n: '' },
    { kind: 'everyNDays', n: '0' },
    { kind: 'everyNDays', n: '366' },
    { kind: 'everyNDays', n: '2.5' },
    { kind: 'everyNDays', n: '-1' },
    { kind: 'weekly' },
    { kind: 'monthly' },
    { kind: 'annually' },
  ])('is null while incomplete: %o', (draft) => {
    expect(convert(draft)).toBeNull();
  });
});

describe('frequencyToDraft', () => {
  it.each<Frequency>([
    { kind: 'once' },
    { kind: 'everyNDays', n: 17 },
    { kind: 'weekly', days: [0, 6] },
    { kind: 'monthly', day: 31 },
    { kind: 'annually', month: 2, day: 29 },
    { kind: 'annually', month: 11, day: 5 },
  ])('opens %o in the picker without changing it', (frequency) => {
    expect(draftToFrequency(frequencyToDraft(frequency))).toEqual(frequency);
  });

  it('uses the format and a leap year the date input needs', () => {
    expect(frequencyToDraft({ kind: 'annually', month: 2, day: 9 }).date).toBe('2028-02-09');
  });
});

describe('stepDays', () => {
  it.each([
    ['1', 1, '2'],
    ['3', -1, '2'],
    ['1', -1, '1'],
    ['365', 1, '365'],
    ['', 1, '1'],
    ['', -1, '1'],
    ['999', -1, '365'],
  ])('%o stepped by %i is %s', (n, step, expected) => {
    expect(stepDays(n, step)).toBe(expected);
  });
});
