import { isClock } from './dayNotes.ts';
import { isCheckList, isMark, type CheckItem, type MarkId } from './marks.ts';
import { isSpaceId } from './spaces.ts';

export const AREAS = [
  { id: 'ventas', label: 'Ventas' },
  { id: 'operacion', label: 'Operación' },
  { id: 'dinero', label: 'Dinero' },
  { id: 'equipo', label: 'Equipo' },
  { id: 'personal', label: 'Personal' },
] as const;

export type AreaId = (typeof AREAS)[number]['id'];
export type ItemKind = 'task' | 'idea' | 'payment';
export type PayMethod = 'efectivo' | 'transferencia' | 'tarjeta';
export type PayRecurrence = 'weekly' | 'biweekly' | 'semimonthly' | 'monthly' | 'bimonthly';

export type Item = {
  id: string;
  kind: ItemKind;
  title: string;
  note: string;
  areaId: AreaId | null;
  due: string | null;
  done: boolean;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
  mark?: MarkId | null;
  checks?: CheckItem[] | null;
  info?: string;
  images?: ImageRef[] | null;
  spaceId?: string | null;
  /** Hora local HH:MM. Suena el día de `due`, o el próximo día si no hay fecha. */
  alarm?: string | null;
  amountCents?: number;
  payMethod?: PayMethod | null;
  recurrence?: PayRecurrence | null;
  anchorDay?: number | null;
  notifyDaysBefore?: number[] | null;
  notifiedOffsets?: string[] | null;
  seriesId?: string | null;
  spawnedNextId?: string | null;
  snoozeUntil?: string | null;
};

export type ImageRef = { id: string; name: string };

const AREA_IDS = new Set<string>(AREAS.map((area) => area.id));

export function isImageRef(value: unknown): value is ImageRef {
  if (!value || typeof value !== 'object') return false;
  const row = value as Record<string, unknown>;
  return typeof row.id === 'string' && row.id.length > 0 && typeof row.name === 'string';
}

function isImageList(value: unknown): value is ImageRef[] {
  return Array.isArray(value) && value.every(isImageRef);
}

export function dateKey(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function addDays(key: string, days: number): string {
  const [year, month, day] = key.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  date.setDate(date.getDate() + days);
  return dateKey(date);
}

export function isAreaId(value: unknown): value is AreaId {
  return typeof value === 'string' && AREA_IDS.has(value);
}

export function isItem(value: unknown): value is Item {
  if (!value || typeof value !== 'object') return false;
  const row = value as Record<string, unknown>;
  return (
    typeof row.id === 'string' &&
    row.id.length > 0 &&
    (row.kind === 'task' || row.kind === 'idea' || row.kind === 'payment') &&
    typeof row.title === 'string' &&
    typeof row.note === 'string' &&
    (row.areaId === null || isAreaId(row.areaId)) &&
    (row.due === null || (typeof row.due === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(row.due))) &&
    typeof row.done === 'boolean' &&
    typeof row.createdAt === 'number' &&
    typeof row.updatedAt === 'number' &&
    (row.deletedAt === null || typeof row.deletedAt === 'number') &&
    (row.mark === undefined || row.mark === null || isMark(row.mark)) &&
    (row.checks === undefined || row.checks === null || isCheckList(row.checks)) &&
    (row.info === undefined || typeof row.info === 'string') &&
    (row.images === undefined || row.images === null || isImageList(row.images)) &&
    (row.spaceId === undefined || row.spaceId === null || (typeof row.spaceId === 'string' && /^[a-z0-9_-]{1,40}$/i.test(row.spaceId))) &&
    (row.alarm === undefined || row.alarm === null || isClock(row.alarm)) &&
    (row.amountCents === undefined || (typeof row.amountCents === 'number' && Number.isInteger(row.amountCents) && row.amountCents >= 0)) &&
    (row.payMethod === undefined || row.payMethod === null || row.payMethod === 'efectivo' || row.payMethod === 'transferencia' || row.payMethod === 'tarjeta') &&
    (row.recurrence === undefined || row.recurrence === null || row.recurrence === 'weekly' || row.recurrence === 'biweekly' || row.recurrence === 'semimonthly' || row.recurrence === 'monthly' || row.recurrence === 'bimonthly') &&
    (row.anchorDay === undefined || row.anchorDay === null || (typeof row.anchorDay === 'number' && row.anchorDay >= 1 && row.anchorDay <= 31)) &&
    (row.notifyDaysBefore === undefined || row.notifyDaysBefore === null || (Array.isArray(row.notifyDaysBefore) && row.notifyDaysBefore.every((day) => typeof day === 'number' && day >= 0 && day <= 60))) &&
    (row.notifiedOffsets === undefined || row.notifiedOffsets === null || (Array.isArray(row.notifiedOffsets) && row.notifiedOffsets.every((key) => typeof key === 'string'))) &&
    (row.seriesId === undefined || row.seriesId === null || typeof row.seriesId === 'string') &&
    (row.spawnedNextId === undefined || row.spawnedNextId === null || typeof row.spawnedNextId === 'string') &&
    (row.snoozeUntil === undefined || row.snoozeUntil === null || (typeof row.snoozeUntil === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(row.snoozeUntil)))
  );
}

export function areaLabel(areaId: AreaId | null): string {
  return AREAS.find((area) => area.id === areaId)?.label ?? 'Sin área';
}

export function createItem(input: {
  title: string;
  kind: ItemKind;
  due?: string | null;
  areaId?: AreaId | null;
  mark?: MarkId | null;
  checks?: CheckItem[] | null;
  spaceId?: string | null;
  now?: number;
  id?: string;
}): Item | null {
  const title = input.title.trim();
  if (!title) return null;
  const now = input.now ?? Date.now();
  return {
    id: input.id ?? crypto.randomUUID(),
    kind: input.kind,
    title,
    note: '',
    areaId: input.areaId ?? null,
    due: input.due ?? null,
    done: false,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    mark: input.mark ?? null,
    checks: input.checks ?? null,
    info: '',
    images: null,
    spaceId: isSpaceId(input.spaceId) ? input.spaceId : null,
  };
}

function touch(item: Item, now: number, patch: Partial<Item>): Item {
  return { ...item, ...patch, id: item.id, createdAt: item.createdAt, updatedAt: now };
}

export function updateItem(items: Item[], id: string, patch: Partial<Item>, now = Date.now()): Item[] {
  return items.map((item) => (item.id === id ? touch(item, now, patch) : item));
}

export function softDelete(items: Item[], id: string, now = Date.now()): Item[] {
  return updateItem(items, id, { deletedAt: now }, now);
}

export function restoreItem(items: Item[], id: string, now = Date.now()): Item[] {
  return updateItem(items, id, { deletedAt: null }, now);
}

export function purgeItem(items: Item[], id: string): Item[] {
  return items.filter((item) => item.id !== id);
}

export function emptyTrash(items: Item[]): Item[] {
  return items.filter((item) => item.deletedAt == null);
}

export function promoteIdea(items: Item[], id: string, now = Date.now()): Item[] {
  return items.map((item) =>
    item.id === id && item.kind === 'idea' ? touch(item, now, { kind: 'task', done: false }) : item,
  );
}

export function demoteToIdea(items: Item[], id: string, now = Date.now()): Item[] {
  return items.map((item) =>
    item.id === id && item.kind === 'task'
      ? touch(item, now, { kind: 'idea', done: false, due: null })
      : item,
  );
}

export function activeItems(items: Item[]): Item[] {
  return items.filter((item) => item.deletedAt == null);
}

export function trashItems(items: Item[]): Item[] {
  return items
    .filter((item) => item.deletedAt != null)
    .sort((a, b) => (b.deletedAt ?? 0) - (a.deletedAt ?? 0));
}

export type TodayBoard = {
  overdue: Item[];
  today: Item[];
  undated: Item[];
  done: Item[];
};

function byNewest(a: Item, b: Item): number {
  return b.createdAt - a.createdAt;
}

export function todayBoard(items: Item[], today: string): TodayBoard {
  const tasks = activeItems(items).filter((item) => item.kind === 'task');
  return {
    overdue: tasks.filter((item) => !item.done && item.due != null && item.due < today).sort(byNewest),
    today: tasks.filter((item) => !item.done && item.due === today).sort(byNewest),
    undated: tasks.filter((item) => !item.done && item.due == null).sort(byNewest),
    done: tasks.filter((item) => item.done && (item.due == null || item.due === today)).sort(byNewest),
  };
}

export function openIdeas(items: Item[]): Item[] {
  return activeItems(items)
    .filter((item) => item.kind === 'idea')
    .sort(byNewest);
}

export function tasksOnDate(items: Item[], date: string): Item[] {
  return activeItems(items)
    .filter((item) => item.kind === 'task' && item.due === date)
    .sort(byNewest);
}

export function itemsInArea(items: Item[], areaId: AreaId | 'none'): Item[] {
  return activeItems(items)
    .filter((item) => (areaId === 'none' ? item.areaId == null : item.areaId === areaId))
    .sort(byNewest);
}

export function areaCounts(items: Item[]): Record<AreaId | 'none', number> {
  const counts: Record<AreaId | 'none', number> = {
    ventas: 0,
    operacion: 0,
    dinero: 0,
    equipo: 0,
    personal: 0,
    none: 0,
  };
  for (const item of activeItems(items)) {
    if (item.done) continue;
    if (item.areaId == null) counts.none += 1;
    else counts[item.areaId] += 1;
  }
  return counts;
}

export function dueLabel(due: string | null, today: string): string | null {
  if (!due) return null;
  if (due === today) return 'Hoy';
  if (due === addDays(today, 1)) return 'Mañana';
  if (due < today) return 'Atrasada';
  const [year, month, day] = due.split('-').map(Number);
  return new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short' }).format(
    new Date(year, month - 1, day),
  );
}

export function monthCells(year: number, monthIndex: number): Array<string | null> {
  const first = new Date(year, monthIndex, 1);
  const pad = (first.getDay() + 6) % 7;
  const days = new Date(year, monthIndex + 1, 0).getDate();
  const cells: Array<string | null> = [];
  for (let index = 0; index < pad; index += 1) cells.push(null);
  for (let day = 1; day <= days; day += 1) cells.push(dateKey(new Date(year, monthIndex, day)));
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

export function datesWithTasks(items: Item[]): Set<string> {
  const dates = new Set<string>();
  for (const item of activeItems(items)) {
    if (item.kind === 'task' && item.due && !item.done) dates.add(item.due);
  }
  return dates;
}

export function mergeItems(local: Item[], incoming: Item[]): Item[] {
  const map = new Map(local.map((item) => [item.id, item]));
  for (const item of incoming) {
    const previous = map.get(item.id);
    if (!previous || item.updatedAt >= previous.updatedAt) map.set(item.id, item);
  }
  return [...map.values()];
}

export function parseImport(raw: unknown): Item[] {
  const list = Array.isArray(raw) ? raw : raw && typeof raw === 'object' && Array.isArray((raw as { items?: unknown }).items)
    ? (raw as { items: unknown[] }).items
    : [];
  return list.filter(isItem);
}

export function openTaskCount(items: Item[], today: string): number {
  const board = todayBoard(items, today);
  return board.overdue.length + board.today.length + board.undated.length;
}
