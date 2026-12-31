import { useMutationState } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'wouter';
import { TABS } from './categories.ts';
import { describeFrequency } from './describe-frequency.ts';
import { Sheet } from './Sheet.tsx';
import { SignOut } from './SignOut.tsx';
import { TaskActions } from './TaskActions.tsx';
import { TaskForm } from './TaskForm.tsx';
import { TaskRow } from './TaskRow.tsx';
import {
  hasFailed,
  latestToggles,
  tabState,
  toggleKey,
  withToggles,
  type Today,
  type TodayItem,
  type ToggleState,
} from './today.ts';
import styles from './TodayScreen.module.css';

type Props = { today: Today; tab: (typeof TABS)[number]; refreshFailed: boolean };

export function TodayScreen({ today, tab, refreshFailed }: Props) {
  const [adding, setAdding] = useState(false);
  // The task as it was when tapped, so a refresh can't close the sheet or change
  // it halfway through an edit.
  const [editing, setEditing] = useState<TodayItem | null>(null);
  const [message, setMessage] = useState('');

  function finish(message: string) {
    setMessage(message);
    setAdding(false);
    setEditing(null);
  }

  // Read from the shared cache, not from each row, so a tap that's still being
  // saved looks the same after switching tabs.
  const toggles = latestToggles(
    useMutationState({
      filters: { mutationKey: toggleKey },
      select: (mutation) => mutation.state as ToggleState,
    }),
  );
  const { items, allDone } = tabState(withToggles(today.items, toggles), tab.category);

  return (
    <main>
      <header className={styles.header}>
        <h1>to-day</h1>
        <button
          className="button"
          type="button"
          onClick={() => {
            setMessage('');
            setAdding(true);
          }}
        >
          Add
        </button>
      </header>

      <nav className={styles.tabs} aria-label="Categories">
        {TABS.map(({ path, label }) => (
          <Link key={path} href={path} replace aria-current={path === tab.path ? 'page' : undefined}>
            {label}
          </Link>
        ))}
      </nav>

      {refreshFailed && (
        <p className="bad">Couldn&apos;t refresh, so this list may be out of date.</p>
      )}
      {/* Names the task because it may not be in this tab, or due today at all. */}
      <p role="status" className={styles.status}>
        {message}
      </p>

      {allDone && <p>All done.</p>}
      {items.length === 0 && <p>Nothing here today.</p>}
      <ul className={styles.list}>
        {items.map((task) => (
          <TaskRow
            key={task.id}
            task={task}
            logicalDate={today.logicalDate}
            failed={hasFailed(toggles.get(task.id), today.logicalDate)}
            onEdit={() => {
              setMessage('');
              setEditing(task);
            }}
          />
        ))}
      </ul>

      <SignOut />

      {adding && (
        <Sheet title="Add a task" focusField onClose={() => setAdding(false)}>
          <TaskForm
            category={tab.category}
            onCancel={() => setAdding(false)}
            onSaved={(task) =>
              finish(`Added “${task.title}”: ${describeFrequency(task.frequency)}`)
            }
          />
        </Sheet>
      )}

      {editing && (
        <Sheet title="Edit task" onClose={() => setEditing(null)}>
          <TaskForm
            category={editing.category}
            task={editing}
            onCancel={() => setEditing(null)}
            onSaved={(task) =>
              finish(`Saved “${task.title}”: ${describeFrequency(task.frequency)}`)
            }
          />
          {/* An archived task is only here because it was completed today. */}
          {!editing.archivedAt && (
            <TaskActions task={editing} logicalDate={today.logicalDate} onDone={finish} />
          )}
        </Sheet>
      )}
    </main>
  );
}
