import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createDayNote,
  dueAlarms,
  notesOnDate,
  reconcileNotes,
} from './dayNotes.ts';

test('a day note keeps its text and an optional alarm', () => {
  assert.equal(createDayNote({ date: '2026-12-03', text: '   ' }), null);
  const note = createDayNote({ date: '2026-12-03', text: ' Llamar al banco ', alarm: '09:30', now: 5, id: 'n1' });
  assert.equal(note?.text, 'Llamar al banco');
  assert.equal(note?.alarm, '09:30');
  assert.equal(createDayNote({ date: '2026-12-03', text: 'Sin hora', alarm: '9:30' })?.alarm, null);
  assert.deepEqual(notesOnDate([note!], '2026-12-03').map((item) => item.id), ['n1']);
});

test('cloud notes merge by newest edit and alarms ring once', () => {
  const older = createDayNote({ date: '2026-12-03', text: 'Vieja', alarm: '08:00', now: 1, id: 'n1' })!;
  const newer = { ...older, text: 'Nueva', updatedAt: 9 };
  const merged = reconcileNotes([older], [newer]);
  assert.equal(merged.notes[0]?.text, 'Nueva');
  assert.equal(merged.push, false);
  const local = createDayNote({ date: '2026-12-03', text: 'Aquí', alarm: '10:00', now: 4, id: 'n2' })!;
  assert.equal(reconcileNotes([local], [newer]).push, true);

  const due = dueAlarms([newer, local], '2026-12-03', '09:00', new Set());
  assert.deepEqual(due.map((note) => note.id), ['n1']);
  assert.equal(dueAlarms([newer], '2026-12-03', '09:00', new Set(['n1'])).length, 0);
  assert.equal(dueAlarms([newer], '2026-12-04', '09:00', new Set()).length, 0);
});
