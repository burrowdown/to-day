import type { Task } from '../server/schema.ts';

export type Category = Task['category'];

export const CATEGORIES: { value: Category; label: string }[] = [
  { value: 'body', label: 'Body' },
  { value: 'brain', label: 'Brain' },
  { value: 'fun', label: 'Fun' },
];

export const TABS: { path: string; label: string; category: Category | null }[] = [
  { path: '/', label: 'All', category: null },
  ...CATEGORIES.map(({ value, label }) => ({ path: `/${value}`, label, category: value })),
];

export const MANAGE_PATH = '/manage';
