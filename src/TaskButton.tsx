import { describeDate, describeFrequency } from './describe-frequency.ts';
import styles from './TaskButton.module.css';
import type { TaskItem } from './tasks.ts';

type Props = {
  task: TaskItem;
  completed?: boolean;
  deferredUntil?: string | null;
  onClick: () => void;
};

/** A task's title and schedule. Tapping it opens the edit sheet. */
export function TaskButton({ task, completed = false, deferredUntil, onClick }: Props) {
  return (
    <button type="button" className={styles.button} aria-haspopup="dialog" onClick={onClick}>
      <span className={completed ? styles.completed : undefined}>{task.title}</span>
      <span className={styles.detail}>{describeFrequency(task.frequency)}</span>
      {deferredUntil && (
        <span className={styles.detail}>Deferred until {describeDate(deferredUntil)}</span>
      )}
    </button>
  );
}
