import type { Frequency } from '../server/frequency.ts';
import controls from './controls.module.css';
import { WEEKDAYS } from './describe-frequency.ts';
import { stepDays, type FrequencyDraft } from './frequency-draft.ts';
import styles from './FrequencyPicker.module.css';

const KINDS: [Frequency['kind'], string][] = [
  ['once', 'Once'],
  ['everyNDays', 'Every N days'],
  ['weekly', 'Weekly'],
  ['monthly', 'Monthly'],
  ['annually', 'Yearly'],
];

const DAYS_OF_MONTH = Array.from({ length: 31 }, (_, i) => i + 1);

type Props = { draft: FrequencyDraft; onChange: (draft: FrequencyDraft) => void };

export function FrequencyPicker({ draft, onChange }: Props) {
  const update = (changes: Partial<FrequencyDraft>) => onChange({ ...draft, ...changes });

  return (
    <>
      <fieldset className={controls.group}>
        <legend>How often</legend>
        <div className={styles.kinds}>
          {KINDS.map(([kind, label]) => (
            <label key={kind} className={controls.chip}>
              <input
                type="radio"
                name="kind"
                checked={draft.kind === kind}
                onChange={() => update({ kind })}
              />
              {label}
            </label>
          ))}
        </div>
      </fieldset>

      {draft.kind === 'everyNDays' && (
        <div className={styles.stepper}>
          <span>Every</span>
          <button
            type="button"
            className={styles.step}
            aria-label="Fewer days"
            onClick={() => update({ n: stepDays(draft.n, -1) })}
          >
            −
          </button>
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={365}
            aria-label="Number of days"
            className={controls.field}
            value={draft.n}
            onChange={(e) => update({ n: e.target.value })}
          />
          <button
            type="button"
            className={styles.step}
            aria-label="More days"
            onClick={() => update({ n: stepDays(draft.n, 1) })}
          >
            +
          </button>
          <span>{draft.n === '1' ? 'day' : 'days'}</span>
        </div>
      )}

      {draft.kind === 'weekly' && (
        <fieldset className={controls.group}>
          <legend>Days of the week</legend>
          <div className={styles.sevenColumns}>
            {WEEKDAYS.map((name, day) => (
              <label key={name} className={`${controls.chip} ${styles.circle}`}>
                <input
                  type="checkbox"
                  aria-label={name}
                  checked={draft.days.includes(day)}
                  onChange={(e) =>
                    update({
                      days: e.target.checked
                        ? [...draft.days, day].sort()
                        : draft.days.filter((other) => other !== day),
                    })
                  }
                />
                {name[0]}
              </label>
            ))}
          </div>
        </fieldset>
      )}

      {draft.kind === 'monthly' && (
        <fieldset className={controls.group}>
          <legend>Day of the month</legend>
          <div className={styles.sevenColumns}>
            {DAYS_OF_MONTH.map((day) => (
              <label key={day} className={controls.chip}>
                <input
                  type="radio"
                  name="day"
                  checked={draft.day === day}
                  onChange={() => update({ day })}
                />
                {day}
              </label>
            ))}
          </div>
        </fieldset>
      )}

      {draft.kind === 'annually' && (
        <label className={controls.group}>
          Date (the year is ignored)
          <input
            type="date"
            className={controls.field}
            value={draft.date}
            onChange={(e) => update({ date: e.target.value })}
          />
        </label>
      )}
    </>
  );
}
