import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addDays,
  areaCounts,
  createItem,
  dateKey,
  demoteToIdea,
  dueLabel,
  emptyTrash,
  isItem,
  mergeItems,
  monthCells,
  openIdeas,
  parseImport,
  promoteIdea,
  purgeItem,
  restoreItem,
  softDelete,
  tasksOnDate,
  todayBoard,
  type AreaId,
} from './logic.ts';

const today = '2026-12-02';

function task(partial: { id: string; title: string; due?: string | null; areaId?: AreaId | null; now?: number }) {
  const item = createItem({ kind: 'task', now: 1, due: today, ...partial });
  if (!item) throw new Error('expected item');
  return item;
}

test('date helpers stay in local calendar days', () => {
  assert.equal(dateKey(new Date(2026, 11, 2, 23, 30)), '2026-12-02');
  assert.equal(addDays('2026-12-02', 1), '2026-12-03');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(dueLabel('2026-12-02', today), 'Hoy');
  assert.equal(dueLabel('2026-12-03', today), 'Mañana');
  assert.equal(dueLabel('2026-12-01', today), 'Atrasada');
  assert.equal(dueLabel(null, today), null);
});

test('December 2026 starts on Tuesday, so Monday-first grid has one blank', () => {
  const cells = monthCells(2026, 11);
  assert.equal(cells[0], null);
  assert.equal(cells[1], '2026-12-01');
  assert.equal(cells.filter(Boolean).length, 31);
  assert.equal(cells.length % 7, 0);
});

test('today board keeps tasks and leaves ideas out', () => {
  const items = [
    task({ id: 'late', title: 'Cobrar factura', due: '2026-12-01' }),
    task({ id: 'now', title: 'Llamar al proveedor', due: today }),
    task({ id: 'later', title: 'Revisar contrato', due: '2026-12-09' }),
    task({ id: 'loose', title: 'Definir precio', due: null }),
    task({ id: 'done', title: 'Abrir caja', due: today }),
    createItem({ id: 'idea', title: 'App de fidelización', kind: 'idea', now: 2 })!,
  ];
  items[4] = { ...items[4], done: true };
  const board = todayBoard(items, today);
  assert.deepEqual(board.overdue.map((item) => item.id), ['late']);
  assert.deepEqual(board.today.map((item) => item.id), ['now']);
  assert.deepEqual(board.undated.map((item) => item.id), ['loose']);
  assert.deepEqual(board.done.map((item) => item.id), ['done']);
  assert.equal(tasksOnDate(items, '2026-12-09')[0]?.id, 'later');
  assert.equal(openIdeas(items)[0]?.id, 'idea');
});

test('trash, restore, purge and empty keep the rest of the day', () => {
  const original = [task({ id: 'a', title: 'Una' }), task({ id: 'b', title: 'Dos' })];
  const trashed = softDelete(original, 'a', 50);
  assert.equal(trashed[0]?.deletedAt, 50);
  assert.equal(todayBoard(trashed, today).today.length, 1);
  const restored = restoreItem(trashed, 'a', 60);
  assert.equal(restored[0]?.deletedAt, null);
  assert.equal(restored[0]?.updatedAt, 60);
  const purged = purgeItem(trashed, 'a');
  assert.equal(purged.length, 1);
  assert.deepEqual(emptyTrash(trashed).map((item) => item.id), ['b']);
});

test('an idea becomes a task and a task can go back to the rain', () => {
  const idea = createItem({ id: 'idea', title: 'Stand en la feria', kind: 'idea', now: 3, areaId: 'ventas' })!;
  const promoted = promoteIdea([idea], 'idea', 9);
  assert.equal(promoted[0]?.kind, 'task');
  assert.equal(promoted[0]?.areaId, 'ventas');
  assert.equal(openIdeas(promoted).length, 0);
  const demoted = demoteToIdea(promoted, 'idea', 12);
  assert.equal(demoted[0]?.kind, 'idea');
  assert.equal(demoted[0]?.due, null);
});

test('blank titles are refused and areas count only open work', () => {
  assert.equal(createItem({ title: '   ', kind: 'task' }), null);
  const items = [
    task({ id: 'v', title: 'Cerrar venta', areaId: 'ventas' }),
    task({ id: 'd', title: 'Pagar renta', areaId: 'dinero' }),
    createItem({ id: 'i', title: 'Socio nuevo', kind: 'idea', areaId: 'equipo', now: 4 })!,
  ];
  items[1] = { ...items[1], done: true };
  const counts = areaCounts(items);
  assert.equal(counts.ventas, 1);
  assert.equal(counts.dinero, 0);
  assert.equal(counts.equipo, 1);
});

test('import merges by newest edit and ignores junk', () => {
  const local = [task({ id: 'a', title: 'Local' })];
  const remote = task({ id: 'a', title: 'Remoto' });
  remote.updatedAt = 20;
  const extra = task({ id: 'b', title: 'Otra máquina' });
  const merged = mergeItems(local, [remote, extra]);
  assert.equal(merged.find((item) => item.id === 'a')?.title, 'Remoto');
  assert.equal(merged.find((item) => item.id === 'b')?.title, 'Otra máquina');
  const parsed = parseImport({ items: [extra, { title: 'roto' }, null] });
  assert.equal(parsed.length, 1);
  assert.equal(parseImport({ no: true }).length, 0);
});

test('a task from an older folder still syncs', () => {
  const item = createItem({ title: 'Vieja', kind: 'task', now: 1, id: 'old' });
  if (!item) throw new Error('tarea');
  item.spaceId = 'carro';
  assert.equal(isItem(item), true);
  assert.equal(parseImport({ items: [item] }).length, 1);
});
