import { useState } from 'react';
import { Link } from 'react-router-dom';
import { addDays } from '../../lib/dates.js';
import { NO_DUE, duePayload } from '../../lib/due.js';
import { DueChoice, EffortChoice } from '../ui/DueChoice.jsx';

export default function SortPhone({ item, segments, today, busy, offline, onMove, openDetails }) {
  const [segmentId, setSegmentId] = useState('');
  const [due, setDue] = useState(NO_DUE);
  const [effort, setEffort] = useState('');
  const segment = segments.find((s) => s.id === segmentId);
  const isAction = item.kind === 'action';

  return (
    <div className="sorter">
      <div className="rd-overline">Segment</div>
      <div className="sorter__grid">
        {segments.map((s) => (
          <button
            key={s.id}
            type="button"
            className={`rd-btn rd-btn--sm sorter__seg ${segmentId === s.id ? 'rd-btn--selected' : ''}`}
            aria-pressed={segmentId === s.id}
            onClick={() => setSegmentId(s.id)}
          >
            <i className={`rd-dot rd-seg-${s.color}`} aria-hidden="true" />
            <span className="rd-ell">{s.name}</span>
          </button>
        ))}
      </div>
      {isAction && (
        <>
          <div className="rd-overline">Due date (optional)</div>
          <div className="sorter__dates">
            <DueChoice week={due.week} date={due.date} min={addDays(today, -365)} onChange={setDue} />
          </div>
          <div className="rd-overline">Effort (optional)</div>
          <div className="sorter__dates">
            <EffortChoice value={effort} onChange={setEffort} />
          </div>
        </>
      )}
      <button
        type="button"
        className="rd-btn rd-btn--primary sorter__move"
        disabled={!segment || busy || offline}
        onClick={() => onMove(segmentId, isAction ? { ...duePayload(due), effort: effort || null } : {})}
      >
        {segment ? `Move to ${segment.name}` : 'Pick a segment'}
      </button>
      <Link to={openDetails} className="sorter__details">
        Open details
      </Link>
    </div>
  );
}
