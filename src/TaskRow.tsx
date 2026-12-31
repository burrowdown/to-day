import { useMutation, useQueryClient } from '@tanstack/react-query';
import { describeFrequency } from './describe-frequency.ts';
import styles from './TaskRow.module.css';
import { toggleOptions, type TodayItem } from './today.ts';

type Props = { task: TodayItem; logicalDate: string; failed: boolean; onEdit: () => void };

export function TaskRow({ task, logicalDate, failed, onEdit }: Props) {
  const toggle = useMutation(toggleOptions(useQueryClient(), task.id));

  return (
    <li className={styles.row}>
      <label className={styles.check}>
        <input
          type="checkbox"
          aria-label={task.title}
          checked={task.completedToday}
          onChange={(e) => toggle.mutate({ id: task.id, completed: e.target.checked, logicalDate })}
        />
      </label>
      <div className={task.completedToday ? styles.completed : undefined}>
        <button type="button" className={styles.edit} aria-haspopup="dialog" onClick={onEdit}>
          <span className={styles.title}>{task.title}</span>
          <span className={styles.frequency}>{describeFrequency(task.frequency)}</span>
        </button>
        {failed && (
          <p role="alert" className={`bad ${styles.error}`}>
            Couldn&apos;t save that. Try again.
          </p>
        )}
      </div>
    </li>
  );
}
