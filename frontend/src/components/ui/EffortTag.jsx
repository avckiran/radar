import { effortOf } from '../../lib/due.js';

export default function EffortTag({ effort }) {
  const found = effortOf(effort);
  if (!found) return null;
  const text = `Effort: ${found.label}`;
  return (
    <span className="effort-tag" role="img" aria-label={text} title={text}>
      {found.short}
    </span>
  );
}
