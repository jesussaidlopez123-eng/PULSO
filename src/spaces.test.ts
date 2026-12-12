import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_SPACES,
  inSpace,
  mergeSpaces,
  withSpaceColor,
  withSpaceName,
} from './spaces.ts';

test('the folders survive and the newer name wins', () => {
  const local = withSpaceName(DEFAULT_SPACES, 'credicel', 'Credicel Centro', 5)!;
  const remote = withSpaceName(DEFAULT_SPACES, 'credicel', 'Tienda', 2)!;
  const merged = mergeSpaces(local, remote);
  assert.equal(merged.spaces.find((space) => space.id === 'credicel')?.name, 'Credicel Centro');
  assert.equal(merged.spaces.find((space) => space.id === 'fusion')?.color, '#0D9488');
  assert.equal(merged.push, true);
  const again = mergeSpaces(merged.spaces, merged.spaces);
  assert.equal(again.push, false);
});

test('a missing cloud list uploads the defaults and the filter stays local', () => {
  const created = mergeSpaces(DEFAULT_SPACES, null);
  assert.equal(created.push, true);
  assert.deepEqual(created.spaces.map((space) => space.id), ['casa', 'fusion', 'credicel', 'prestamos', 'dart', 'lobo', 'reparaciones']);
  const rows = [{ id: 'a', spaceId: 'fusion' }, { id: 'b', spaceId: null }, { id: 'c' }];
  assert.deepEqual(inSpace(rows, 'all').map((row) => row.id), ['a', 'b', 'c']);
  assert.deepEqual(inSpace(rows, 'fusion').map((row) => row.id), ['a']);
  assert.equal(withSpaceColor(DEFAULT_SPACES, 'casa', 'rojo', 1), null);
});
