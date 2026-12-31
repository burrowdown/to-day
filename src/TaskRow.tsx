import { useMutation, useQueryClient } from '@tanstack/react-query';
import { TaskButton } from './TaskButton.tsx';
import styles from './TaskRow.module.css';
import { toggleOptions, type TodayItem } from './today.ts';

type Props = { task: TodayItem; logicalDate: string; failed: boolean; onEdit: () => void };

export function TaskRow({ task, logicalDate, failed, onEdit }: Props) {
  const toggle = useMutation(toggleOptions(useQueryClient(), task.id));

  return (
    <li className={styles.card} data-category={task.category}>
      <label className={styles.check}>
        <input
          type="checkbox"
          aria-label={task.title}
          checked={task.completedToday}
          onChange={(e) => toggle.mutate({ id: task.id, completed: e.target.checked, logicalDate })}
        />
      </label>
      <div>
        <TaskButton task={task} completed={task.completedToday} onClick={onEdit} />
        {failed && (
          <p role="alert" className={`bad ${styles.error}`}>
            Couldn&apos;t save that. Try again.
          </p>
        )}
      </div>
    </li>
  );
}
