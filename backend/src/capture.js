import { withTransaction } from './db.js';
import { DUE_WEEKS, isValidYmd, todayInZone, weekStartFor } from './dates.js';
import { HttpError, isUuid } from './errors.js';
import { findSegmentFor } from './segmentRules.js';

export const LIMITS = { title: 300, body: 20000, description: 1000, url: 2000 };
const KINDS = ['action', 'note', 'link'];
export const EFFORTS = ['small', 'medium', 'large'];

function text(value) {
  return typeof value === 'string' ? value.trim() : '';
}

export function normalizeUrl(raw) {
  const value = text(raw);
  if (!value || /\s/.test(value)) return null;
  if (/^[a-z][a-z0-9+.-]*:(?!\d)/i.test(value) && !/^https?:\/\//i.test(value)) return null;
  const withScheme = /^https?:\/\//i.test(value) ? value : `https://${value}`;
  let url;
  try {
    url = new URL(withScheme);
  } catch {
    return null;
  }
  if (!url.hostname.includes('.')) return null;
  return url.toString().length <= LIMITS.url ? url.toString() : null;
}

export function domainOf(url) {
  return new URL(url).hostname.replace(/^www\./, '');
}

function titleFromBody(body) {
  const first = body.split('\n').find((line) => line.trim()) ?? '';
  return first.trim().slice(0, 80);
}

function tooLong(label, value, max) {
  if (value.length > max) throw new HttpError(400, `${label} is too long (${max} characters at most).`);
}

export function validateCapture(input) {
  const raw = input && typeof input === 'object' ? input : {};
  if (!isUuid(raw.id)) throw new HttpError(400, 'That request is missing an item ID.');
  if (!KINDS.includes(raw.kind)) throw new HttpError(400, 'Choose Action, Note or Link.');
  if (raw.segmentId != null && !isUuid(raw.segmentId)) throw new HttpError(400, 'That segment doesn’t exist.');

  const kind = raw.kind;
  let title = text(raw.title);
  const body = text(raw.body);
  const description = text(raw.description);
  let url = null;
  let dueDate = null;
  let dueWeek = null;
  let effort = null;

  tooLong('The title', title, LIMITS.title);
  tooLong('The note', body, LIMITS.body);
  tooLong('The description', description, LIMITS.description);

  if (kind === 'action') {
    if (text(raw.url)) {
      url = normalizeUrl(raw.url);
      if (!url) throw new HttpError(400, 'That doesn’t look like a web address. Try something like example.com.');
    }
    if (!title) throw new HttpError(400, 'Add a title so you can find this later.');
    if (raw.dueDate != null && raw.dueDate !== '') {
      if (!isValidYmd(raw.dueDate) || raw.dueDate < '2000-01-01' || raw.dueDate > '2100-12-31') {
        throw new HttpError(400, 'That due date isn’t valid.');
      }
      dueDate = raw.dueDate;
    }
    if (raw.dueWeek != null && raw.dueWeek !== '') {
      if (!DUE_WEEKS.includes(raw.dueWeek)) throw new HttpError(400, 'Choose This week or Next week.');
      if (dueDate) throw new HttpError(400, 'Choose a day or a week, not both.');
      dueWeek = raw.dueWeek;
    }
    if (raw.effort != null && raw.effort !== '') {
      if (!EFFORTS.includes(raw.effort)) throw new HttpError(400, 'Effort is Small, Medium or Large.');
      effort = raw.effort;
    }
  }
  if (kind === 'note') {
    if (!title && !body) throw new HttpError(400, 'Write something in the note first.');
    if (!title) title = titleFromBody(body);
  }
  if (kind === 'link') {
    url = normalizeUrl(raw.url);
    if (!url) throw new HttpError(400, 'That doesn’t look like a web address. Try something like example.com.');
    if (!title) title = domainOf(url);
  }

  return {
    id: raw.id,
    kind,
    title,
    body: kind === 'note' && body ? body : null,
    url,
    description: kind === 'link' && description ? description : null,
    dueDate,
    dueWeek,
    effort,
    segmentId: raw.segmentId ?? null,
  };
}

const SUMMARY = `id, kind, state, title, segment_id as "segmentId", due_date as "dueDate", due_week_start as "dueWeekStart", effort`;

export async function createItem(db, { householdId, actorId, timeZone }, input, now = new Date()) {
  const item = validateCapture(input);
  const dueWeekStart = item.dueWeek ? weekStartFor(item.dueWeek, todayInZone(now, timeZone)) : null;
  return withTransaction(db, async (tx) => {
    let segment = null;
    if (item.segmentId) {
      segment = await findSegmentFor(tx, householdId, item.segmentId, item.kind);
    }
    const state = segment ? 'active' : 'inbox';
    const inserted = await tx.query(
      `insert into items (id, household_id, segment_id, kind, state, title, body, url, description, due_date, due_week_start, effort, created_by)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
       on conflict (id) do nothing
       returning ${SUMMARY}`,
      [item.id, householdId, segment?.id ?? null, item.kind, state, item.title, item.body, item.url, item.description, item.dueDate, dueWeekStart, item.effort, actorId]
    );
    if (inserted.rows[0]) {
      await tx.query(
        `insert into item_events (item_id, household_id, type, to_state, actor_id, data) values ($1, $2, 'created', $3, $4, $5)`,
        [item.id, householdId, state, actorId, JSON.stringify({ segmentName: segment?.name ?? null })]
      );
      return { created: true, item: inserted.rows[0], segmentName: segment?.name ?? null };
    }
    const existing = await tx.query(`select ${SUMMARY} from items where id = $1 and household_id = $2`, [item.id, householdId]);
    if (!existing.rows[0]) throw new HttpError(409, 'That item ID is already in use.');
    return { created: false, item: existing.rows[0], segmentName: null };
  });
}
