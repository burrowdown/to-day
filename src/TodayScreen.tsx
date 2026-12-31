import { useMutationState } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'wouter';
import { MANAGE_PATH, TABS } from './categories.ts';
import { describeFrequency } from './describe-frequency.ts';
import { EditTask } from './EditTask.tsx';
import { Sheet } from './Sheet.tsx';
import { SignOut } from './SignOut.tsx';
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
    <main className={styles.screen}>
      <header className={styles.header}>
        <h1>to-day</h1>
        <div className={styles.actions}>
          <Link href={MANAGE_PATH} className="button">
            Manage
          </Link>
          <button
            className="button primary"
            type="button"
            onClick={() => {
              setMessage('');
              setAdding(true);
            }}
          >
            Add
          </button>
        </div>
      </header>

      <nav className={styles.tabs} aria-label="Categories">
        {TABS.map(({ path, label, category }) => (
          <Link
            key={path}
            href={path}
            replace
            data-category={category}
            aria-current={path === tab.path ? 'page' : undefined}
          >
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

      <footer className={styles.footer}>
        <SignOut />
      </footer>

      {adding && (
        <Sheet title="Add a task" focusField onClose={() => setAdding(false)}>
          <TaskForm
            category={tab.category ?? 'brain'}
            onCancel={() => setAdding(false)}
            onSaved={(task) =>
              finish(`Added “${task.title}”: ${describeFrequency(task.frequency)}`)
            }
          />
        </Sheet>
      )}

      {editing && (
        <EditTask
          task={editing}
          logicalDate={today.logicalDate}
          // An archived task is only here because it was completed today.
          hideActions={editing.archivedAt !== null}
          onDone={finish}
          onClose={() => setEditing(null)}
        />
      )}
    </main>
  );
}
