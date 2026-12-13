import { useState } from 'react';
import { EFFORTS, EFFORT_HELP, NO_DUE, WEEK_CHOICES } from '../../lib/due.js';

export function DueChoice({ week, date, min, label = 'Due date', onChange }) {
  const [picking, setPicking] = useState(Boolean(date));
  return (
    <>
      {WEEK_CHOICES.map((w) => (
        <button
          key={w.key}
          type="button"
          className={`rd-btn rd-btn--sm ${week === w.key ? 'rd-btn--selected' : ''}`}
          aria-pressed={week === w.key}
          onClick={() => {
            setPicking(false);
            onChange(week === w.key ? NO_DUE : { week: w.key, date: '' });
          }}
        >
          {w.label}
        </button>
      ))}
      <button
        type="button"
        className={`rd-btn rd-btn--sm ${date ? 'rd-btn--selected' : ''}`}
        aria-expanded={picking}
        onClick={() => setPicking((v) => !v)}
      >
        Pick a day
      </button>
      {picking && (
        <input
          type="date"
          className="rd-input capture__date"
          aria-label={`${label}: pick a day`}
          min={min}
          value={date}
          onChange={(e) => onChange(e.target.value ? { week: '', date: e.target.value } : NO_DUE)}
        />
      )}
      {(week || date) && (
        <button
          type="button"
          className="rd-btn rd-btn--sm rd-btn--ghost"
          onClick={() => {
            setPicking(false);
            onChange(NO_DUE);
          }}
        >
          Clear
        </button>
      )}
    </>
  );
}

export function EffortChoice({ value, onChange }) {
  return (
    <>
      {EFFORTS.map((e) => (
        <button
          key={e.key}
          type="button"
          className={`rd-btn rd-btn--sm ${value === e.key ? 'rd-btn--selected' : ''}`}
          aria-pressed={value === e.key}
          title={e.hint}
          onClick={() => onChange(value === e.key ? '' : e.key)}
        >
          {e.label}
        </button>
      ))}
      <span className="rd-t-secondary rd-muted choice__hint">{EFFORT_HELP}</span>
    </>
  );
}
