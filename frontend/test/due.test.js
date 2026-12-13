import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EFFORTS, EFFORT_HELP, NO_DUE, duePayload, effortOf, weekLabel } from '../src/lib/due.js';

test('a week choice and a day choice never travel together', () => {
  assert.deepEqual(duePayload({ week: 'this', date: '' }), { dueDate: null, dueWeek: 'this' });
  assert.deepEqual(duePayload({ week: '', date: '2026-12-18' }), { dueDate: '2026-12-18', dueWeek: null });
  assert.deepEqual(duePayload(NO_DUE), { dueDate: null, dueWeek: null });
});

test('effort has three sizes with short tags, and week labels read naturally', () => {
  assert.deepEqual(EFFORTS.map((e) => e.short), ['SM', 'MD', 'LG']);
  assert.equal(effortOf('medium').label, 'Medium');
  assert.equal(effortOf('huge'), null);
  assert.equal(effortOf(null), null);
  assert.match(EFFORT_HELP, /Small: a few minutes/);
  assert.deepEqual([weekLabel('this'), weekLabel('next'), weekLabel('')], ['This week', 'Next week', null]);
});
