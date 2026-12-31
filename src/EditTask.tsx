import { describeFrequency } from './describe-frequency.ts';
import { Sheet } from './Sheet.tsx';
import { TaskActions } from './TaskActions.tsx';
import { TaskForm } from './TaskForm.tsx';
import type { TaskItem } from './tasks.ts';

type Props = {
  /** As it was when tapped, so a refresh can't change it halfway through an edit. */
  task: TaskItem;
  logicalDate: string;
  hideActions?: boolean;
  /** Called with a sentence saying what happened. */
  onDone: (message: string) => void;
  onClose: () => void;
};

export function EditTask({ task, logicalDate, hideActions = false, onDone, onClose }: Props) {
  return (
    <Sheet title="Edit task" onClose={onClose}>
      <TaskForm
        category={task.category}
        task={task}
        onCancel={onClose}
        onSaved={(saved) =>
          onDone(`Saved “${saved.title}”: ${describeFrequency(saved.frequency)}`)
        }
      />
      {!hideActions && <TaskActions task={task} logicalDate={logicalDate} onDone={onDone} />}
    </Sheet>
  );
}
