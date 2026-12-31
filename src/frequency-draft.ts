import type { Frequency } from '../server/frequency.ts';

const MAX_DAYS = 365;

/**
 * What the picker is showing, which may not be a complete frequency yet. Every
 * kind keeps its own field, so tapping the wrong chip and back loses nothing.
 */
export type FrequencyDraft = {
  kind: Frequency['kind'];
  /** Text, so the field can be cleared while typing. */
  n: string;
  days: number[];
  day: number | null;
  /** YYYY-MM-DD from the native date input. The year is ignored. */
  date: string;
};

export const newDraft: FrequencyDraft = { kind: 'once', n: '1', days: [], day: null, date: '' };

/** Opens the picker on a saved frequency. */
export function frequencyToDraft(frequency: Frequency): FrequencyDraft {
  const draft = { ...newDraft, kind: frequency.kind };
  switch (frequency.kind) {
    case 'once':
      return draft;
    case 'everyNDays':
      return { ...draft, n: String(frequency.n) };
    case 'weekly':
      return { ...draft, days: frequency.days };
    case 'monthly':
      return { ...draft, day: frequency.day };
    case 'annually': {
      const [month, day] = [frequency.month, frequency.day].map((n) => String(n).padStart(2, '0'));
      // The input needs some year. A leap year, so that Feb 29 is valid.
      return { ...draft, date: `2028-${month}-${day}` };
    }
  }
}

/** Null until the selected kind has everything it needs. */
export function draftToFrequency(draft: FrequencyDraft): Frequency | null {
  switch (draft.kind) {
    case 'once':
      return { kind: 'once' };
    case 'everyNDays': {
      const n = Number(draft.n);
      return Number.isInteger(n) && n >= 1 && n <= MAX_DAYS ? { kind: 'everyNDays', n } : null;
    }
    case 'weekly':
      return draft.days.length > 0 ? { kind: 'weekly', days: draft.days } : null;
    case 'monthly':
      return draft.day ? { kind: 'monthly', day: draft.day } : null;
    case 'annually': {
      const [, month, day] = draft.date.split('-').map(Number);
      return month && day ? { kind: 'annually', month, day } : null;
    }
  }
}

/** For the - and + buttons: always lands in range, whatever was typed. */
export function stepDays(n: string, step: number): string {
  return String(Math.min(MAX_DAYS, Math.max(1, (Number(n) || 0) + step)));
}
