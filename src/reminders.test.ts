import assert from 'node:assert/strict';
import test from 'node:test';
import { createDayNote } from './dayNotes.ts';
import { createItem } from './logic.ts';
import { collectReminders, localInstant } from './reminders.ts';

test('a local reminder is the wall clock on that calendar day', () => {
  const at = localInstant('2026-12-08', '09:30');
  assert.equal(at, new Date(2026, 11, 8, 9, 30, 0, 0).getTime());
  assert.equal(localInstant('2026-12-08', '9:30'), null);
});

test('only future task and almanac reminders are kept', () => {
  const now = new Date(2026, 11, 8, 10, 0, 0, 0);
  const later = createItem({ title: 'Taller', kind: 'task', due: '2026-12-08', now: 1, id: 't1' })!;
  later.alarm = '18:00';
  const passed = createItem({ title: 'Ya pasó', kind: 'task', due: '2026-12-08', now: 2, id: 't2' })!;
  passed.alarm = '08:00';
  const done = createItem({ title: 'Hecha', kind: 'task', due: '2026-12-09', now: 3, id: 't3' })!;
  done.alarm = '11:00';
  done.done = true;
  const note = createDayNote({ date: '2026-12-09', text: 'Banco', alarm: '09:00', now: 4, id: 'n1' })!;
  const reminders = collectReminders([later, passed, done], [note], now);
  assert.deepEqual(reminders.map((reminder) => reminder.id), ['task:t1', 'nota:n1']);
  assert.equal(reminders[0]?.body, 'Aviso a las 18:00');
});
