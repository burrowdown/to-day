import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { request } from './api.ts';
import controls from './controls.module.css';
import { describeDate } from './describe-frequency.ts';
import { currentDeferral } from './manage.ts';
import styles from './TaskActions.module.css';
import { refreshTasks, type TaskItem } from './tasks.ts';

type Action = {
  path: 'defer' | 'archive' | 'unarchive';
  body?: { deferredUntil: string | null };
  done: string;
};

type Props = {
  task: TaskItem;
  logicalDate: string;
  /** Called with a sentence saying what happened. */
  onDone: (message: string) => void;
};

/** Defer and archive, or unarchive. Each saves straight away, separately from the form's fields. */
export function TaskActions({ task, logicalDate, onDone }: Props) {
  const queryClient = useQueryClient();
  const deferredUntil = currentDeferral(task, logicalDate);
  const [date, setDate] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const save = useMutation({
    mutationFn: ({ path, body }: Action) => request('POST', `/tasks/${task.id}/${path}`, body),
    onSuccess: () => refreshTasks(queryClient),
  });
  const run = (action: Action) => {
    setSubmitted(false);
    // Skipped if the sheet was closed in the meantime, as in TaskForm.
    save.mutate(action, { onSuccess: () => onDone(action.done) });
  };

  const validDate = date > logicalDate;

  function defer(event: FormEvent) {
    event.preventDefault();
    if (save.isPending) return;
    save.reset();
    if (!validDate) return setSubmitted(true);
    run({
      path: 'defer',
      body: { deferredUntil: date },
      done: `Deferred “${task.title}” until ${describeDate(date)}`,
    });
  }

  const error = save.isError && 'Couldn’t save that. Try again.';

  if (task.archivedAt) {
    return (
      <section className={styles.actions} aria-label="Unarchive">
        <button
          className="button"
          type="button"
          disabled={save.isPending}
          onClick={() => run({ path: 'unarchive', done: `Unarchived “${task.title}”` })}
        >
          Unarchive
        </button>
        <p role="status" className="bad">
          {error}
        </p>
      </section>
    );
  }

  return (
    <section className={styles.actions} aria-label="Defer or archive">
      {deferredUntil && (
        <div className={styles.deferred}>
          <span>Deferred until {describeDate(deferredUntil)}</span>
          <button
            className="button"
            type="button"
            disabled={save.isPending}
            onClick={() =>
              run({
                path: 'defer',
                body: { deferredUntil: null },
                done: `“${task.title}” is no longer deferred`,
              })
            }
          >
            Stop deferring
          </button>
        </div>
      )}

      <form onSubmit={defer} noValidate>
        <label className={styles.label} htmlFor="defer-until">
          Hide until
        </label>
        <div className={styles.defer}>
          <input
            id="defer-until"
            type="date"
            className={controls.field}
            min={logicalDate}
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
          <button className="button" type="submit" disabled={save.isPending}>
            Defer
          </button>
        </div>
      </form>

      <button
        className="button"
        type="button"
        disabled={save.isPending}
        onClick={() => run({ path: 'archive', done: `Archived “${task.title}”` })}
      >
        Archive
      </button>

      <p role="status" className="bad">
        {submitted && !validDate && 'Pick a date after today.'}
        {error}
      </p>
    </section>
  );
}
