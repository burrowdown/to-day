import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import type { Frequency } from '../server/frequency.ts';
import { request } from './api.ts';
import { CATEGORIES, type Category } from './categories.ts';
import controls from './controls.module.css';
import { draftToFrequency, newDraft } from './frequency-draft.ts';
import { FrequencyPicker } from './FrequencyPicker.tsx';
import styles from './TaskForm.module.css';
import { todayQuery } from './today.ts';

export type NewTask = { title: string; category: Category; frequency: Frequency };

const MISSING_FREQUENCY: Record<Frequency['kind'], string> = {
  once: '',
  everyNDays: 'Enter a number of days from 1 to 365.',
  weekly: 'Pick at least one day of the week.',
  monthly: 'Pick a day of the month.',
  annually: 'Pick a date.',
};

type Props = {
  /** Selected to begin with: the category of the tab the form was opened from. */
  category: Category | null;
  onAdded: (task: NewTask) => void;
  onCancel: () => void;
};

export function TaskForm({ category: initialCategory, onAdded, onCancel }: Props) {
  const queryClient = useQueryClient();
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState(initialCategory);
  const [draft, setDraft] = useState(newDraft);
  const [submitted, setSubmitted] = useState(false);

  const create = useMutation({
    mutationFn: (task: NewTask) => request<NewTask>('POST', '/tasks', task),
    onSuccess: async (task) => {
      // Wait for the list, so the task is there when the form closes.
      await queryClient.invalidateQueries({ queryKey: todayQuery.queryKey });
      onAdded(task);
    },
  });

  const frequency = draftToFrequency(draft);
  // Worked out on every render, so a message goes away once it's dealt with.
  let problem: string | null = null;
  if (!title.trim()) problem = 'Enter a title.';
  else if (!category) problem = 'Pick a category.';
  else if (!frequency) problem = MISSING_FREQUENCY[draft.kind];
  const shownProblem = submitted ? problem : null;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (create.isPending) return;
    create.reset();
    setSubmitted(true);
    if (category && frequency && !problem) create.mutate({ title, category, frequency });
  }

  // noValidate because the browser can't check "at least one weekday", and two
  // styles of error message would be worse than one.
  return (
    <form onSubmit={submit} noValidate>
      <label className={controls.group}>
        Title
        <input
          type="text"
          className={controls.field}
          autoComplete="off"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>

      <fieldset className={controls.group}>
        <legend>Category</legend>
        <div className={styles.categories}>
          {CATEGORIES.map(({ value, label }) => (
            <label key={value} className={controls.chip}>
              <input
                type="radio"
                name="category"
                checked={category === value}
                onChange={() => setCategory(value)}
              />
              {label}
            </label>
          ))}
        </div>
      </fieldset>

      <FrequencyPicker draft={draft} onChange={setDraft} />

      <div className={styles.actions}>
        <button className="button" type="submit" disabled={create.isPending}>
          Add task
        </button>
        <button className="button" type="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
      <p role="status" className={shownProblem || create.isError ? 'bad' : undefined}>
        {shownProblem}
        {create.isError && 'Couldn’t save the task. Try again.'}
      </p>
    </form>
  );
}
