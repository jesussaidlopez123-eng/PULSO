import { addDays, dateKey, type Item, type PayMethod, type PayRecurrence } from './logic.ts';

export const PAY_METHODS: Array<{ id: PayMethod; label: string }> = [
  { id: 'efectivo', label: 'Efectivo de caja' },
  { id: 'transferencia', label: 'Transferencia' },
  { id: 'tarjeta', label: 'Tarjeta' },
];

export const RECURRENCES: Array<{ id: PayRecurrence; label: string }> = [
  { id: 'weekly', label: 'Semanal' },
  { id: 'biweekly', label: 'Catorcenal' },
  { id: 'semimonthly', label: 'Quincenal' },
  { id: 'monthly', label: 'Mensual' },
  { id: 'bimonthly', label: 'Bimestral' },
];

export const DEFAULT_NOTIFY = [3, 1, 0];

export type PayTone = 'paid' | 'overdue' | 'soon' | 'pending' | 'projected';

export type PayOccurrence = {
  id: string;
  seriesId: string;
  sourceId: string;
  date: string;
  title: string;
  spaceId: string | null;
  amountCents: number;
  tone: PayTone;
};

export type PaymentAlert = {
  id: string;
  title: string;
  spaceId: string | null;
  due: string;
  amountCents: number;
  bucket: 'vencido' | 'hoy' | 'proximo';
  days: number;
};

export type PushPlan = {
  id: string;
  keys: string[];
  title: string;
  body: string;
};

function parts(key: string): [number, number, number] {
  const [year, month, day] = key.split('-').map(Number);
  return [year ?? 0, month ?? 1, day ?? 1];
}

export function daysUntil(today: string, due: string): number {
  const [y1, m1, d1] = parts(today);
  const [y2, m2, d2] = parts(due);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000);
}

function lastDay(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

function stamp(year: number, month: number, day: number): string {
  return dateKey(new Date(year, month - 1, day));
}

export function nextDue(due: string, recurrence: PayRecurrence, anchorDay?: number | null): string | null {
  const [year, month, day] = parts(due);
  if (recurrence === 'weekly') return addDays(due, 7);
  if (recurrence === 'biweekly') return addDays(due, 14);
  if (recurrence === 'semimonthly') {
    const end = lastDay(year, month);
    if (day < 15) return stamp(year, month, 15);
    if (day < end) return stamp(year, month, end);
    const next = new Date(year, month - 1 + 1, 15);
    return dateKey(next);
  }
  const step = recurrence === 'bimonthly' ? 2 : 1;
  const anchor = anchorDay && anchorDay >= 1 && anchorDay <= 31 ? anchorDay : day;
  const cursor = new Date(year, month - 1 + step, 1);
  const end = lastDay(cursor.getFullYear(), cursor.getMonth() + 1);
  return stamp(cursor.getFullYear(), cursor.getMonth() + 1, Math.min(anchor, end));
}

export function paymentTone(due: string, today: string, done: boolean): PayTone {
  if (done) return 'paid';
  const delta = daysUntil(today, due);
  if (delta < 0) return 'overdue';
  if (delta <= 3) return 'soon';
  return 'pending';
}

export function moneyShort(cents: number): string {
  const pesos = cents / 100;
  if (Math.abs(pesos) >= 1000) {
    const thousands = pesos / 1000;
    const text = Math.abs(thousands) >= 10 ? thousands.toFixed(0) : thousands.toFixed(1).replace(/\.0$/, '');
    return `$${text}k`;
  }
  return new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 0 }).format(pesos);
}

export function moneyFull(cents: number): string {
  return new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(cents / 100);
}

function monthBounds(year: number, month: number): { start: string; end: string } {
  const endDay = lastDay(year, month);
  const start = `${year}-${String(month).padStart(2, '0')}-01`;
  const end = `${year}-${String(month).padStart(2, '0')}-${String(endDay).padStart(2, '0')}`;
  return { start, end };
}

function occurrence(item: Item, date: string, tone: PayTone): PayOccurrence {
  return {
    id: `${item.seriesId || item.id}:${date}:${tone}`,
    seriesId: item.seriesId || item.id,
    sourceId: item.id,
    date,
    title: item.title,
    spaceId: item.spaceId ?? null,
    amountCents: item.amountCents ?? 0,
    tone,
  };
}

/** Real rows stay in the list. Later dates in the visible month are drawn in memory. */
export function projectPaymentsForMonth(payments: Item[], year: number, month: number, today: string): PayOccurrence[] {
  const { start, end } = monthBounds(year, month);
  const inMonth = (date: string) => date >= start && date <= end;
  const rows = payments.filter((item) => item.kind === 'payment' && item.deletedAt == null && item.due);
  const seen = new Set<string>();
  const result: PayOccurrence[] = [];
  for (const item of rows) {
    if (!item.due || !inMonth(item.due)) continue;
    const tone = paymentTone(item.due, today, item.done);
    const series = item.seriesId || item.id;
    seen.add(`${series}:${item.due}`);
    result.push(occurrence(item, item.due, tone === 'paid' ? 'paid' : tone));
  }
  for (const item of rows) {
    if (item.done || !item.due || !item.recurrence) continue;
    const series = item.seriesId || item.id;
    let cursor = item.due;
    for (let step = 0; step < 36; step += 1) {
      const next = nextDue(cursor, item.recurrence, item.anchorDay ?? parts(item.due)[2]);
      if (!next || next <= cursor) break;
      cursor = next;
      if (cursor > end) break;
      const key = `${series}:${cursor}`;
      if (inMonth(cursor) && !seen.has(key)) {
        seen.add(key);
        result.push(occurrence(item, cursor, 'projected'));
      }
    }
  }
  return result.sort((left, right) => left.date.localeCompare(right.date) || left.title.localeCompare(right.title));
}

export function monthFlow(rows: PayOccurrence[]): { paid: number; pending: number; projected: number; total: number } {
  const paid = rows.filter((row) => row.tone === 'paid').reduce((sum, row) => sum + row.amountCents, 0);
  const pending = rows.filter((row) => row.tone === 'pending' || row.tone === 'soon' || row.tone === 'overdue').reduce((sum, row) => sum + row.amountCents, 0);
  const projected = rows.filter((row) => row.tone === 'projected').reduce((sum, row) => sum + row.amountCents, 0);
  return { paid, pending, projected, total: paid + pending + projected };
}

export function reminderKeys(item: Item, today: string): string[] {
  if (item.kind !== 'payment' || item.done || item.deletedAt || !item.due) return [];
  const delta = daysUntil(today, item.due);
  const seen = new Set(item.notifiedOffsets ?? []);
  const keys: string[] = [];
  if (delta < 0) {
    const key = `${item.due}:overdue:${today}`;
    if (!seen.has(key)) keys.push(key);
  }
  const windows = item.notifyDaysBefore && item.notifyDaysBefore.length > 0 ? item.notifyDaysBefore : DEFAULT_NOTIFY;
  for (const offset of windows) {
    if (delta !== offset) continue;
    const key = `${item.due}:${offset}`;
    if (!seen.has(key)) keys.push(key);
  }
  return keys;
}

export function paymentAlerts(items: Item[], today: string): PaymentAlert[] {
  return items
    .filter((item) => item.kind === 'payment' && !item.done && item.deletedAt == null && item.due && (!item.snoozeUntil || item.snoozeUntil <= today))
    .flatMap((item) => {
      const due = item.due as string;
      const days = daysUntil(today, due);
      const windows = item.notifyDaysBefore && item.notifyDaysBefore.length > 0 ? item.notifyDaysBefore : DEFAULT_NOTIFY;
      const inWindow = days < 0 || windows.includes(days);
      if (!inWindow) return [];
      const bucket = days < 0 ? 'vencido' : days === 0 ? 'hoy' : 'proximo';
      return [{
        id: item.id,
        title: item.title,
        spaceId: item.spaceId ?? null,
        due,
        amountCents: item.amountCents ?? 0,
        bucket,
        days,
      } satisfies PaymentAlert];
    })
    .sort((left, right) => left.days - right.days);
}

export function planPaymentPushes(items: Item[], today: string, spaceName: (id: string | null) => string): PushPlan[] {
  const plans: PushPlan[] = [];
  for (const item of items) {
    const keys = reminderKeys(item, today);
    if (keys.length === 0 || !item.due) continue;
    const days = daysUntil(today, item.due);
    const when = days < 0 ? 'venció' : days === 0 ? 'vence hoy' : `vence en ${days} días`;
    const space = spaceName(item.spaceId ?? null);
    plans.push({
      id: item.id,
      keys,
      title: `${space} · ${item.title}`,
      body: `${item.title} ${when} (${moneyFull(item.amountCents ?? 0)})`,
    });
  }
  return plans;
}

export function withNotified(items: Item[], plans: PushPlan[], now = Date.now()): Item[] {
  const extra = new Map(plans.map((plan) => [plan.id, plan.keys]));
  return items.map((item) => {
    const keys = extra.get(item.id);
    if (!keys) return item;
    return { ...item, notifiedOffsets: [...(item.notifiedOffsets ?? []), ...keys], updatedAt: now };
  });
}

export function buildPayment(input: {
  title: string;
  due: string;
  spaceId: string | null;
  amountCents: number;
  payMethod: PayMethod;
  recurrence: PayRecurrence;
  anchorDay: number;
  notifyDaysBefore: number[];
  now?: number;
  id?: string;
}): Item | null {
  const title = input.title.trim();
  if (!title || !Number.isInteger(input.amountCents) || input.amountCents < 0) return null;
  const now = input.now ?? Date.now();
  const id = input.id ?? crypto.randomUUID();
  return {
    id,
    kind: 'payment',
    title,
    note: '',
    areaId: null,
    due: input.due,
    done: false,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    spaceId: input.spaceId,
    amountCents: input.amountCents,
    payMethod: input.payMethod,
    recurrence: input.recurrence,
    anchorDay: input.anchorDay,
    notifyDaysBefore: [...input.notifyDaysBefore].sort((left, right) => right - left),
    notifiedOffsets: [],
    seriesId: id,
    spawnedNextId: null,
  };
}

export function settlePayment(items: Item[], id: string, now = Date.now()): Item[] {
  const current = items.find((item) => item.id === id);
  if (!current || current.kind !== 'payment' || current.done) return items;
  let next = items.map((item) => (item.id === id ? { ...item, done: true, updatedAt: now } : item));
  if (!current.recurrence || !current.due || current.spawnedNextId) return next;
  const due = nextDue(current.due, current.recurrence, current.anchorDay);
  if (!due) return next;
  const spawnedId = crypto.randomUUID();
  const spawned: Item = {
    ...current,
    id: spawnedId,
    due,
    done: false,
    note: '',
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    notifiedOffsets: [],
    seriesId: current.seriesId || current.id,
    spawnedNextId: null,
    snoozeUntil: null,
  };
  next = next.map((item) => (item.id === id ? { ...item, spawnedNextId: spawnedId } : item));
  return [spawned, ...next];
}

export function snoozePayment(items: Item[], id: string, until: string, now = Date.now()): Item[] {
  return items.map((item) => (item.id === id ? { ...item, snoozeUntil: until, updatedAt: now } : item));
}
