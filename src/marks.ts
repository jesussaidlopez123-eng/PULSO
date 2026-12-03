export const MARKS = [
  { id: 'importante', label: 'Importante' },
  { id: 'urgente', label: 'Urgente' },
  { id: 'espera', label: 'En espera' },
] as const;

export type MarkId = (typeof MARKS)[number]['id'];

export type CheckItem = {
  id: string;
  text: string;
  done: boolean;
};

const MARK_IDS = new Set<string>(MARKS.map((mark) => mark.id));

export function isMark(value: unknown): value is MarkId {
  return typeof value === 'string' && MARK_IDS.has(value);
}

export function markLabel(mark: MarkId | null | undefined): string | null {
  return MARKS.find((item) => item.id === mark)?.label ?? null;
}

function isCheckItem(value: unknown): value is CheckItem {
  if (!value || typeof value !== 'object') return false;
  const row = value as Record<string, unknown>;
  return typeof row.id === 'string' && row.id.length > 0 && typeof row.text === 'string' && typeof row.done === 'boolean';
}

export function isCheckList(value: unknown): value is CheckItem[] {
  return Array.isArray(value) && value.every(isCheckItem);
}

export function addCheck(checks: CheckItem[] | null | undefined, text: string, id?: string): CheckItem[] | null {
  const line = text.trim();
  if (!line) return checks ?? null;
  return [...(checks ?? []), { id: id ?? crypto.randomUUID(), text: line, done: false }];
}

export function toggleCheck(checks: CheckItem[], id: string): CheckItem[] {
  return checks.map((item) => (item.id === id ? { ...item, done: !item.done } : item));
}

export function removeCheck(checks: CheckItem[], id: string): CheckItem[] | null {
  const next = checks.filter((item) => item.id !== id);
  return next.length > 0 ? next : null;
}

export function checkSummary(checks: CheckItem[] | null | undefined): string | null {
  if (!checks || checks.length === 0) return null;
  const done = checks.filter((item) => item.done).length;
  return `${done}/${checks.length}`;
}
