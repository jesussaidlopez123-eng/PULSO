import assert from 'node:assert/strict';
import test from 'node:test';
import { addCheck, checkSummary, isMark, removeCheck, toggleCheck } from './marks.ts';

test('marks are the three named options', () => {
  assert.equal(isMark('urgente'), true);
  assert.equal(isMark('oro'), false);
});

test('a checklist adds, toggles and summarizes lines', () => {
  const first = addCheck(null, ' Llamar ', 'a');
  const both = addCheck(first, 'Enviar', 'b');
  assert.deepEqual(both?.map((item) => item.text), ['Llamar', 'Enviar']);
  assert.equal(checkSummary(toggleCheck(both ?? [], 'a')), '1/2');
  assert.equal(removeCheck(both ?? [], 'b')?.length, 1);
  assert.equal(removeCheck([{ id: 'a', text: 'Llamar', done: false }], 'a'), null);
  assert.equal(addCheck(null, '   '), null);
});
