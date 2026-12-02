import assert from 'node:assert/strict';
import test from 'node:test';
import {
  cloudErrorMessage,
  configFromEnv,
  createWorkspaceId,
  isWorkspaceId,
  normalizeWorkspaceId,
  readFirebaseConfig,
  readRemoteItems,
  reconcile,
  sameItems,
} from './cloud.ts';
import { createItem, type Item } from './logic.ts';

function task(id: string, title: string, updatedAt: number): Item {
  const item = createItem({ id, title, kind: 'task', now: updatedAt });
  if (!item) throw new Error('item');
  return item;
}

test('workspace ids are 32 hex characters', () => {
  const id = createWorkspaceId();
  assert.equal(isWorkspaceId(id), true);
  assert.equal(normalizeWorkspaceId(`  ${id.toUpperCase()}  `), id);
  assert.equal(normalizeWorkspaceId('corto'), null);
  assert.equal(normalizeWorkspaceId('../../etc'), null);
});

test('firebase config needs the four public fields', () => {
  assert.equal(readFirebaseConfig({ apiKey: 'a', authDomain: 'b', projectId: 'c' }), null);
  assert.deepEqual(
    configFromEnv({
      VITE_FIREBASE_API_KEY: 'key',
      VITE_FIREBASE_AUTH_DOMAIN: 'pulso.firebaseapp.com',
      VITE_FIREBASE_PROJECT_ID: 'pulso',
      VITE_FIREBASE_APP_ID: '1:1:web:abc',
    }),
    {
      apiKey: 'key',
      authDomain: 'pulso.firebaseapp.com',
      projectId: 'pulso',
      appId: '1:1:web:abc',
    },
  );
});

test('a new cloud list uploads this device, and newer edits win', () => {
  const local = [task('a', 'Local', 1)];
  const created = reconcile(local, null);
  assert.equal(created.push, true);
  assert.deepEqual(created.items, local);

  const remote = [task('a', 'Nube', 5), task('b', 'Otra', 4)];
  const merged = reconcile(local, remote);
  assert.equal(merged.items.find((item) => item.id === 'a')?.title, 'Nube');
  assert.equal(merged.items.find((item) => item.id === 'b')?.title, 'Otra');
  assert.equal(merged.push, false);
  assert.equal(sameItems(merged.items, remote), true);
});

test('a local edit newer than the cloud is pushed back', () => {
  const local = [task('a', 'Editada aquí', 9)];
  const remote = [task('a', 'Vieja', 2)];
  const merged = reconcile(local, remote);
  assert.equal(merged.items[0]?.title, 'Editada aquí');
  assert.equal(merged.push, true);
});

test('remote payloads ignore junk and firebase errors stay in Spanish', () => {
  assert.deepEqual(readRemoteItems({ items: [task('a', 'Ok', 1), { no: true }] })?.map((item) => item.id), ['a']);
  assert.equal(readRemoteItems({ items: 'no' }), null);
  assert.match(cloudErrorMessage('auth/operation-not-allowed'), /anónima/);
  assert.match(cloudErrorMessage('permission-denied'), /reglas/);
});
