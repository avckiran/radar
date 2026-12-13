import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { buildSeed } from '../src/seedData.js';
import { dueWeekOf, startOfWeek, weekStartFor } from '../src/dates.js';
import { HttpError } from '../src/errors.js';
import { createItem, validateCapture } from '../src/capture.js';
import { planEdit, updateItem } from '../src/itemEdit.js';
import { sortItem } from '../src/sort.js';
import { dueSortKey, needsAttention } from '../src/rules/needsAttention.js';
import { attentionSections } from '../src/rules/homeBoxes.js';
import { buildDigest } from '../src/digest/content.js';
import { buildSegmentView } from '../src/rules/segmentView.js';
import { buildDetail } from '../src/rules/itemView.js';
import { renderText } from '../src/digest/render.js';
import { SAMPLE_HOUSEHOLD, SAMPLE_USER } from '../src/digest/sampleData.js';

const TZ = 'America/New_York';
const WED = new Date('2026-12-16T15:00:00Z');
const SUN = '2026-12-13';
const NEXT_SUN = '2026-12-20';
const ID = '11111111-1111-4111-8111-111111111111';

const fails = (fn, pattern) => assert.throws(fn, (e) => e instanceof HttpError && e.status === 400 && pattern.test(e.message));

let n = 0;
const item = (over = {}) => ({
  id: `i${++n}`, kind: 'action', state: 'active', title: `Item ${n}`, body: null, url: null, due_date: null, due_week_start: null, effort: null,
  snoozed_until: null, follow_up_date: null, waiting_since: null, created_at: new Date('2026-12-01T15:00:00Z'), updated_at: new Date('2026-12-01T15:00:00Z'),
  segment_id: 's1', segment_name: 'Health', segment_color: 'rose', creator: 'Komal', ...over,
});

test('weeks run Sunday to Saturday; a week left open rolls forward to this week', () => {
  assert.equal(startOfWeek('2026-12-16'), SUN);
  assert.equal(startOfWeek(SUN), SUN);
  assert.equal(startOfWeek('2026-12-19'), SUN);
  assert.equal(weekStartFor('this', '2026-12-19'), SUN);
  assert.equal(weekStartFor('next', '2026-12-19'), NEXT_SUN);
  assert.equal(dueWeekOf(null, '2026-12-16'), null);
  assert.equal(dueWeekOf(SUN, '2026-12-16'), 'this');
  assert.equal(dueWeekOf(NEXT_SUN, '2026-12-16'), 'next');
  assert.equal(dueWeekOf(SUN, '2026-12-22'), 'this');
  assert.equal(dueWeekOf(NEXT_SUN, '2026-12-20'), 'this');
});

test('capture accepts a week or a day (not both) and an optional effort', () => {
  const base = { id: ID, kind: 'action', title: 'Sort the garage' };
  assert.deepEqual([validateCapture(base).dueWeek, validateCapture(base).effort], [null, null]);
  assert.equal(validateCapture({ ...base, dueWeek: 'next' }).dueWeek, 'next');
  assert.equal(validateCapture({ ...base, dueWeek: '' }).dueWeek, null);
  assert.equal(validateCapture({ ...base, effort: 'large' }).effort, 'large');
  fails(() => validateCapture({ ...base, dueWeek: 'someday' }), /This week or Next week/);
  fails(() => validateCapture({ ...base, dueWeek: 'this', dueDate: '2026-12-18' }), /not both/);
  fails(() => validateCapture({ ...base, effort: 'huge' }), /Small, Medium or Large/);
  const note = validateCapture({ id: ID, kind: 'note', body: 'x', dueWeek: 'this', effort: 'small' });
  assert.deepEqual([note.dueWeek, note.effort], [null, null]);
});

test('editing: a week and a day replace each other, and the history says so', () => {
  const dated = item({ due_date: '2026-12-18' });
  const toWeek = planEdit(dated, { dueWeek: 'this' }, '2026-12-16');
  assert.deepEqual([toWeek.changes.due_date, toWeek.changes.due_week_start], [null, SUN]);
  assert.equal(toWeek.notes[0].text, 'Changed due date to this week');

  const weekly = item({ due_week_start: SUN });
  const toDay = planEdit(weekly, { dueDate: '2026-12-19' }, '2026-12-16');
  assert.deepEqual([toDay.changes.due_date, toDay.changes.due_week_start], ['2026-12-19', null]);

  const toNext = planEdit(weekly, { dueWeek: 'next' }, '2026-12-16');
  assert.equal(toNext.changes.due_week_start, NEXT_SUN);
  assert.equal(toNext.notes[0].text, 'Changed due date to next week');

  assert.equal(planEdit(weekly, { dueWeek: 'this' }, '2026-12-16').notes.length, 0);
  assert.equal(planEdit(weekly, { dueDate: null, dueWeek: null }, '2026-12-16').notes[0].text, 'Removed the due date');
  assert.equal(planEdit(weekly, { title: 'New title' }, '2026-12-16').changes.due_week_start, undefined);
  fails(() => planEdit(weekly, { dueWeek: 'this', dueDate: '2026-12-19' }, '2026-12-16'), /not both/);
  fails(() => planEdit(weekly, { dueWeek: 'later' }, '2026-12-16'), /This week or Next week/);
  fails(() => planEdit(item({ kind: 'note' }), { dueWeek: 'this' }, '2026-12-16'), /due week/);
});

test('editing: effort is set, changed, cleared and only for actions', () => {
  const task = item();
  const set = planEdit(task, { effort: 'medium' });
  assert.deepEqual([set.changes.effort, set.notes[0].text], ['medium', 'Set effort to Medium']);
  assert.equal(planEdit(item({ effort: 'medium' }), { effort: 'medium' }).notes.length, 0);
  assert.equal(planEdit(item({ effort: 'medium' }), { effort: '' }).notes[0].text, 'Removed the effort');
  fails(() => planEdit(task, { effort: 'tiny' }), /Small, Medium or Large/);
  fails(() => planEdit(item({ kind: 'link', url: 'https://a.example/' }), { effort: 'small' }), /Effort/);
});

test('Needs attention: a week task counts as due this week, after the dated ones, and is never late', () => {
  const opts = { now: WED, timeZone: TZ, nudgeDays: 5 };
  const rows = needsAttention(
    [
      item({ title: 'Week task', due_week_start: SUN, effort: 'small' }),
      item({ title: 'Friday', due_date: '2026-12-18' }),
      item({ title: 'Late', due_date: '2026-12-14' }),
      item({ title: 'Next week', due_week_start: NEXT_SUN }),
      item({ title: 'Stale week', due_week_start: '2026-12-06' }),
    ],
    opts
  );
  assert.deepEqual(rows.map((r) => r.title), ['Late', 'Friday', 'Stale week', 'Week task']);
  const week = rows.find((r) => r.title === 'Week task');
  assert.deepEqual([week.due.label, week.dueWeek, week.dueDate, week.effort], ['This week', 'this', null, 'small']);
  assert.equal(rows.find((r) => r.title === 'Stale week').due.label, 'This week');
});

test('Next week tasks appear once their week starts', () => {
  const nextWeekTask = item({ title: 'Later', due_week_start: NEXT_SUN });
  assert.equal(needsAttention([nextWeekTask], { now: WED, timeZone: TZ, nudgeDays: 5 }).length, 0);
  const sunday = new Date('2026-12-20T15:00:00Z');
  assert.deepEqual(needsAttention([nextWeekTask], { now: sunday, timeZone: TZ, nudgeDays: 5 }).map((r) => r.due.label), ['This week']);
});

test('Home: week tasks sit in Rest of the week after dated ones, labelled This week, with their effort', () => {
  const s = attentionSections(
    [
      item({ title: 'Week task', due_week_start: SUN, effort: 'large' }),
      item({ title: 'Friday', due_date: '2026-12-18' }),
      item({ title: 'Next', due_week_start: NEXT_SUN }),
      item({ title: 'Plain' }),
      item({ title: 'Back', state: 'snoozed', snoozed_until: '2026-12-16', due_week_start: SUN }),
    ],
    { now: WED, timeZone: TZ }
  );
  assert.deepEqual(s.restOfWeek.map((r) => [r.title, r.label]), [['Friday', 'Fri'], ['Week task', 'This week']]);
  assert.equal(s.restOfWeek[1].effort, 'large');
  assert.deepEqual(s.today.map((r) => [r.title, r.label]), [['Back', 'Back from snooze']]);
  assert.deepEqual(s.overdue, []);
});

test('Home: on Saturday a week task still shows and a stale one never shows as late', () => {
  const sat = new Date('2026-12-19T15:00:00Z');
  const s = attentionSections([item({ title: 'Week task', due_week_start: SUN })], { now: sat, timeZone: TZ });
  assert.equal(s.restOfWeek[0].label, 'This week');
  const later = attentionSections([item({ title: 'Stale', due_week_start: SUN })], { now: new Date('2026-12-23T15:00:00Z'), timeZone: TZ });
  assert.deepEqual([later.overdue.length, later.restOfWeek[0].label], [0, 'This week']);
});

test('the email lists a week task under Due this week and keeps the afternoon and evening emails coming', () => {
  const input = (items) => ({
    openItems: items, doneItems: [], inboxCount: 0, user: SAMPLE_USER, household: { ...SAMPLE_HOUSEHOLD, timeZone: TZ }, now: WED, appUrl: 'https://example.github.io/radar', slot: 'afternoon',
  });
  const m = buildDigest(input([item({ title: 'Write the report', due_week_start: SUN }), item({ title: 'Friday', due_date: '2026-12-18' })]));
  assert.deepEqual(m.thisWeek.map((r) => [r.title, r.label]), [['Friday', 'Fri'], ['Write the report', 'This week']]);
  assert.equal(m.overdue.length, 0);
  assert.equal(m.needsYou, 2);
  const only = buildDigest(input([item({ title: 'Write the report', due_week_start: SUN })]));
  assert.equal(only.needsYou, 1);
  assert.equal(only.variant, 'normal');
  assert.match(renderText(only), /Write the report/);
  assert.match(renderText(only), /This week/);
  assert.doesNotMatch(renderText(only), /late/i);
  assert.equal(buildDigest(input([item({ due_week_start: NEXT_SUN })])).needsYou, 0);
});

test('segment page: This week and Next week tags, sorted after dated tasks and before undated', () => {
  const segment = { id: 's1', name: 'Health', color: 'rose' };
  const v = buildSegmentView({
    segment,
    items: [item({ title: 'Undated' }), item({ title: 'Next', due_week_start: NEXT_SUN }), item({ title: 'Week', due_week_start: SUN, effort: 'medium' }), item({ title: 'Fri', due_date: '2026-12-18' })],
    doneCount: 0, doneItems: [], now: WED, timeZone: TZ,
  });
  assert.deepEqual(v.active.map((r) => [r.title, r.tag.label]), [['Fri', 'Due Fri'], ['Week', 'This week'], ['Next', 'Next week'], ['Undated', 'No date']]);
  assert.equal(v.active[1].effort, 'medium');
  assert.equal(v.stats.nextDue, 'Fri');
});

test('item detail reports the week and the effort', () => {
  const d = buildDetail({ item: item({ due_week_start: NEXT_SUN, effort: 'small' }), events: [], now: WED, timeZone: TZ });
  assert.deepEqual([d.item.dueWeek, d.item.effort, d.item.tag.label], ['next', 'small', 'Next week']);
  assert.ok(dueSortKey(item({ due_week_start: SUN }), '2026-12-16') < dueSortKey(item({ due_week_start: NEXT_SUN }), '2026-12-16'));
});

let pg, db, ctx;
before(async () => {
  pg = new PGlite({ parsers: { 1082: (v) => v } });
  const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'db', 'migrations');
  for (const f of fs.readdirSync(dir).sort()) await pg.exec(fs.readFileSync(path.join(dir, f), 'utf8'));
  const seed = buildSeed({ now: WED });
  const insert = async (table, row) => {
    const cols = Object.keys(row);
    const vals = cols.map((c) => (row[c] !== null && typeof row[c] === 'object' && !(row[c] instanceof Date) ? JSON.stringify(row[c]) : row[c]));
    await pg.query(`insert into ${table} (${cols.join(', ')}) values (${cols.map((_, i) => '$' + (i + 1)).join(', ')})`, vals);
  };
  await insert('households', seed.household);
  for (const u of seed.users) {
    const { key, ...row } = u;
    await insert('users', { ...row, password_hash: 'x' });
  }
  for (const s of seed.segments) await insert('segments', s);
  db = { query: (s, p) => pg.query(s, p), connect: async () => ({ query: (s, p) => pg.query(s, p), release() {} }) };
  ctx = { householdId: seed.household.id, actorId: seed.users[0].id, timeZone: seed.household.time_zone, segmentId: seed.segments[0].id };
});

const row = async (id) => (await pg.query('select due_date, due_week_start, effort from items where id = $1', [id])).rows[0];
const uid = (k) => `00000000-0000-4000-8000-0000000000${k}`;

test('database: a task saved for next week stores the next Sunday and its effort', async () => {
  await createItem(db, ctx, { id: uid('01'), kind: 'action', title: 'Plan the trip', segmentId: ctx.segmentId, dueWeek: 'next', effort: 'large' }, WED);
  assert.deepEqual(await row(uid('01')), { due_date: null, due_week_start: NEXT_SUN, effort: 'large' });
  await createItem(db, ctx, { id: uid('02'), kind: 'action', title: 'Tidy up', segmentId: ctx.segmentId, dueWeek: 'this' }, WED);
  assert.deepEqual(await row(uid('02')), { due_date: null, due_week_start: SUN, effort: null });
});

test('database: editing swaps a week for a day and writes one history line', async () => {
  await updateItem(db, ctx, uid('02'), { dueDate: '2026-12-18' }, WED);
  assert.deepEqual(await row(uid('02')), { due_date: '2026-12-18', due_week_start: null, effort: null });
  await updateItem(db, ctx, uid('02'), { effort: 'small' }, WED);
  await updateItem(db, ctx, uid('02'), { dueWeek: 'next' }, WED);
  assert.deepEqual(await row(uid('02')), { due_date: null, due_week_start: NEXT_SUN, effort: 'small' });
  const notes = (await pg.query(`select note from item_events where item_id = $1 and type = 'edited' order by created_at, id`, [uid('02')])).rows.map((r) => r.note);
  assert.deepEqual(notes, ['Changed due date to Fri Dec 18', 'Set effort to Small', 'Changed due date to next week']);
});

test('database: sorting from the Inbox can set a week and an effort', async () => {
  await createItem(db, ctx, { id: uid('03'), kind: 'action', title: 'Unsorted' }, WED);
  await sortItem(db, { ...ctx, itemId: uid('03'), segmentId: ctx.segmentId, dueWeek: 'this', effort: 'medium', now: WED });
  assert.deepEqual(await row(uid('03')), { due_date: null, due_week_start: SUN, effort: 'medium' });
  await assert.rejects(sortItem(db, { ...ctx, itemId: uid('03'), segmentId: ctx.segmentId, dueWeek: 'this', dueDate: '2026-12-18', now: WED }), /not both/);
});

test('database: a day and a week together, or a week that is not a Sunday, are refused', async () => {
  await assert.rejects(pg.query(`update items set due_date = '2026-12-18', due_week_start = '2026-12-13' where id = $1`, [uid('01')]), /items_day_or_week/);
  await assert.rejects(pg.query(`update items set due_week_start = '2026-12-16' where id = $1`, [uid('01')]), /items_week_starts_sunday/);
  await assert.rejects(pg.query(`update items set effort = 'huge' where id = $1`, [uid('01')]));
});
