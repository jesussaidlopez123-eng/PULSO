import assert from 'node:assert/strict';
import test from 'node:test';
import { notePreview, sanitizeNote } from './richText.ts';

test('writing marks stay and unknown tags drop', () => {
  assert.equal(sanitizeNote('texto'), 'texto');
  assert.equal(sanitizeNote('<b class="x">hola</b><script>no</script>'), '<b>hola</b>no');
  assert.equal(sanitizeNote('<ul><li>uno</li></ul>'), '<ul><li>uno</li></ul>');
});

test('a note preview is a single plain line', () => {
  assert.equal(notePreview('<p>Llamar <b>hoy</b></p><p>al taller</p>'), 'Llamar hoy al taller');
  assert.equal(notePreview(''), '');
});
