export const WEEK_CHOICES = [
  { key: 'this', label: 'This week' },
  { key: 'next', label: 'Next week' },
];

export const EFFORTS = [
  { key: 'small', label: 'Small', short: 'SM', hint: 'a few minutes' },
  { key: 'medium', label: 'Medium', short: 'MD', hint: 'an hour or a few' },
  { key: 'large', label: 'Large', short: 'LG', hint: 'a day or two' },
];

export const EFFORT_HELP = EFFORTS.map((e) => `${e.label}: ${e.hint}`).join(' · ');

export const effortOf = (key) => EFFORTS.find((e) => e.key === key) ?? null;

export const weekLabel = (key) => WEEK_CHOICES.find((w) => w.key === key)?.label ?? null;

export const NO_DUE = { week: '', date: '' };

export function duePayload({ week, date }) {
  return { dueDate: date || null, dueWeek: week || null };
}
