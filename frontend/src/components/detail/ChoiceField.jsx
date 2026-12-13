import { useState } from 'react';
import Icon from '../Icon.jsx';

export default function ChoiceField({ label, display, placeholder, initial, hasValue, disabled, onSave, children }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(initial);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  async function save(next) {
    setSaving(true);
    const result = await onSave(next);
    setSaving(false);
    if (result.ok) setEditing(false);
    else setError(result.error);
  }

  if (!editing) {
    return (
      <button
        type="button"
        className="detail-field"
        disabled={disabled}
        aria-label={`Edit ${label}`}
        onClick={() => {
          setDraft(initial);
          setError(null);
          setEditing(true);
        }}
      >
        <span className="rd-t-secondary rd-muted detail-field__label">{label}</span>
        <span className="detail-field__value rd-ell">{display || <span className="rd-quiet">{placeholder}</span>}</span>
        <Icon name="edit" size={16} />
      </button>
    );
  }

  return (
    <form
      className="detail-field detail-field--editing"
      aria-label={label}
      onSubmit={(e) => {
        e.preventDefault();
        save(draft);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          setEditing(false);
        }
      }}
    >
      <span className="rd-t-secondary rd-muted">{label}</span>
      <div className="capture__panel">{children(draft, setDraft)}</div>
      {error && (
        <p className="waiting-form__error" role="alert">
          <Icon name="alert" size={16} /> {error}
        </p>
      )}
      <div className="picker__buttons">
        <button type="button" className="rd-btn" onClick={() => setEditing(false)}>
          Cancel
        </button>
        <button type="submit" className="rd-btn rd-btn--primary" disabled={saving}>
          Save
        </button>
      </div>
    </form>
  );
}
