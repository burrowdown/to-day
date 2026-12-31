import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'wouter';
import { EditTask } from './EditTask.tsx';
import { currentDeferral, manageQuery, manageState } from './manage.ts';
import styles from './ManageScreen.module.css';
import { TaskButton } from './TaskButton.tsx';
import type { TaskItem } from './tasks.ts';

/** Every task, due or not. No checkboxes: completing happens on today's list. */
export function ManageScreen() {
  const { data, isError } = useQuery(manageQuery);
  const [editing, setEditing] = useState<TaskItem | null>(null);
  const [message, setMessage] = useState('');

  const { groups, archived } = manageState(data?.tasks ?? []);

  const list = (tasks: TaskItem[]) => (
    <ul className={styles.list}>
      {tasks.map((task) => (
        <li key={task.id} data-category={task.category}>
          <TaskButton
            task={task}
            // Being archived already says it's hidden.
            deferredUntil={task.archivedAt ? null : currentDeferral(task, data!.logicalDate)}
            onClick={() => {
              setMessage('');
              setEditing(task);
            }}
          />
        </li>
      ))}
    </ul>
  );

  return (
    <main>
      <header className={styles.header}>
        <h1>Manage</h1>
        <Link href="/" className="button">
          Today
        </Link>
      </header>

      {isError && (
        <p className="bad">
          {data
            ? 'Couldn’t refresh, so this list may be out of date.'
            : 'Can’t load your tasks. Reload to try again.'}
        </p>
      )}
      {!data && !isError && <p>Loading…</p>}
      <p role="status" className={styles.status}>
        {message}
      </p>

      {data && groups.length === 0 && <p>No tasks.</p>}
      {groups.map((group) => (
        <section key={group.category} data-category={group.category}>
          <h2 className={styles.heading}>{group.label}</h2>
          {list(group.tasks)}
        </section>
      ))}

      {archived.length > 0 && (
        <details className={styles.archived}>
          <summary>Archived ({archived.length})</summary>
          {list(archived)}
        </details>
      )}

      {editing && (
        <EditTask
          task={editing}
          logicalDate={data!.logicalDate}
          onDone={(done) => {
            setMessage(done);
            setEditing(null);
          }}
          onClose={() => setEditing(null)}
        />
      )}
    </main>
  );
}
