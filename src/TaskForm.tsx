import { useMutation } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import type { Frequency } from '../server/frequency.ts';
import controls from './controls.module.css';
import { describeFrequency } from './describe-frequency.ts';
import { draftToFrequency, newDraft } from './frequency-draft.ts';
import { FrequencyPicker } from './FrequencyPicker.tsx';
import styles from './TaskForm.module.css';

const CATEGORIES = [
  ['body', 'Body'],
  ['brain', 'Brain'],
  ['fun', 'Fun'],
] as const;

type Category = (typeof CATEGORIES)[number][0];
type NewTask = { title: string; category: Category; frequency: Frequency };

const MISSING_FREQUENCY: Record<Frequency['kind'], string> = {
  once: '',
  everyNDays: 'Enter a number of days from 1 to 365.',
  weekly: 'Pick at least one day of the week.',
  monthly: 'Pick a day of the month.',
  annually: 'Pick a date.',
};

async function createTask(task: NewTask): Promise<NewTask> {
  const res = await fetch('/api/tasks', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(task),
  });
  if (!res.ok) throw new Error(`creating a task returned ${res.status}`);
  return res.json();
}

export function TaskForm() {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<Category | null>(null);
  const [draft, setDraft] = useState(newDraft);
  const [submitted, setSubmitted] = useState(false);

  const create = useMutation({
    mutationFn: createTask,
    onSuccess: () => {
      setTitle('');
      setCategory(null);
      setDraft(newDraft);
      setSubmitted(false);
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
          {CATEGORIES.map(([value, label]) => (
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

      <button className="button" type="submit" disabled={create.isPending}>
        Add task
      </button>
      <p role="status" className={shownProblem || create.isError ? 'bad' : undefined}>
        {shownProblem}
        {create.isError && 'Couldn’t save the task. Try again.'}
        {create.isSuccess &&
          `Added “${create.data.title}”: ${describeFrequency(create.data.frequency)}`}
      </p>
    </form>
  );
}
