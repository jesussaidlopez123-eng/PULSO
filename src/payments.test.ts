import assert from 'node:assert/strict';
import test from 'node:test';
import type { Item } from './logic.ts';
import { buildPayment, daysUntil, nextDue, planPaymentPushes, projectPaymentsForMonth, reminderKeys } from './payments.ts';

function pay(partial: Partial<Item> & { due: string; title: string }): Item {
  const built = buildPayment({
    title: partial.title,
    due: partial.due,
    spaceId: partial.spaceId ?? 'fusion',
    amountCents: partial.amountCents ?? 150000,
    payMethod: 'transferencia',
    recurrence: partial.recurrence ?? 'monthly',
    anchorDay: partial.anchorDay ?? Number(partial.due.slice(-2)),
    notifyDaysBefore: partial.notifyDaysBefore ?? [3, 1, 0],
    now: 1,
    id: partial.id ?? 'p1',
  })!;
  return { ...built, ...partial, id: built.id, seriesId: partial.seriesId ?? built.seriesId };
}

test('quincenal in February lands on the 15th and the last day', () => {
  const item = pay({ title: 'Nómina', due: '2024-02-15', recurrence: 'semimonthly', anchorDay: 15, id: 'nom' });
  const rows = projectPaymentsForMonth([item], 2024, 2, '2024-02-01');
  assert.deepEqual(rows.map((row) => [row.date, row.tone]), [
    ['2024-02-15', 'pending'],
    ['2024-02-29', 'projected'],
  ]);
  const plain = projectPaymentsForMonth([pay({ title: 'CFE', due: '2026-02-15', recurrence: 'semimonthly', id: 'cfe' })], 2026, 2, '2026-02-01');
  assert.deepEqual(plain.map((row) => row.date), ['2026-02-15', '2026-02-28']);
});

test('monthly anchor 31 clamps in February and returns to 31 in March', () => {
  assert.equal(nextDue('2026-01-31', 'monthly', 31), '2026-02-28');
  assert.equal(nextDue('2026-02-28', 'monthly', 31), '2026-03-31');
  const item = pay({ title: 'Renta', due: '2026-01-31', recurrence: 'monthly', anchorDay: 31, id: 'rent' });
  const february = projectPaymentsForMonth([item], 2026, 2, '2026-02-01');
  const march = projectPaymentsForMonth([item], 2026, 3, '2026-02-01');
  assert.deepEqual(february.map((row) => [row.date, row.tone]), [['2026-02-28', 'projected']]);
  assert.deepEqual(march.map((row) => [row.date, row.tone]), [['2026-03-31', 'projected']]);
});

test('a notify window is sent once for the same due date', () => {
  const item = pay({ title: 'Renta', due: '2026-12-15', notifyDaysBefore: [3, 1, 0], id: 'rent' });
  assert.deepEqual(reminderKeys(item, '2026-12-12'), ['2026-12-15:3']);
  assert.equal(daysUntil('2026-12-12', '2026-12-15'), 3);
  const seen = { ...item, notifiedOffsets: ['2026-12-15:3'] };
  assert.deepEqual(reminderKeys(seen, '2026-12-12'), []);
  const late = { ...item, notifiedOffsets: [] };
  assert.deepEqual(reminderKeys(late, '2026-12-16'), ['2026-12-15:overdue:2026-12-16']);
  assert.deepEqual(reminderKeys({ ...late, notifiedOffsets: ['2026-12-15:overdue:2026-12-16'] }, '2026-12-16'), []);
  const plans = planPaymentPushes([item], '2026-12-12', () => 'Fusión');
  assert.equal(plans.length, 1);
  assert.match(plans[0]?.title ?? '', /Fusión · Renta/);
});
