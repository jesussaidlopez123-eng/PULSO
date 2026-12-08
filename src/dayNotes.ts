import { isCheckList, isMark, type CheckItem, type MarkId } from './marks.ts';
import { isSpaceId } from './spaces.ts';

export type DayNote = {
  id: string;
  date: string;
  text: string;
  alarm: string | null;
  createdAt: number;
  updatedAt: number;
  mark?: MarkId | null;
  checks?: CheckItem[] | null;
  spaceId?: string | null;
};

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;

export function isClock(value: unknown): value is string {
  return typeof value === 'string' && CLOCK.test(value);
}

export function isDayNote(value: unknown): value is DayNote {
  if (!value || typeof value !== 'object') return false;
  const row = value as Record<string, unknown>;
  return (
    typeof row.id === 'string' &&
    row.id.length > 0 &&
    typeof row.date === 'string' &&
    DATE.test(row.date) &&
    typeof row.text === 'string' &&
    (row.alarm === null || isClock(row.alarm)) &&
    typeof row.createdAt === 'number' &&
    typeof row.updatedAt === 'number' &&
    (row.mark === undefined || row.mark === null || isMark(row.mark)) &&
    (row.checks === undefined || row.checks === null || isCheckList(row.checks)) &&
    (row.spaceId === undefined || row.spaceId === null || isSpaceId(row.spaceId))
  );
}

export function createDayNote(input: {
  date: string;
  text: string;
  alarm?: string | null;
  mark?: MarkId | null;
  checks?: CheckItem[] | null;
  spaceId?: string | null;
  now?: number;
  id?: string;
}): DayNote | null {
  const text = input.text.trim();
  if (!text || !DATE.test(input.date)) return null;
  const alarm = input.alarm && CLOCK.test(input.alarm) ? input.alarm : null;
  const now = input.now ?? Date.now();
  return {
    id: input.id ?? crypto.randomUUID(),
    date: input.date,
    text,
    alarm,
    createdAt: now,
    updatedAt: now,
    mark: input.mark ?? null,
    checks: input.checks ?? null,
    spaceId: isSpaceId(input.spaceId) ? input.spaceId : null,
  };
}

export function notesOnDate(notes: DayNote[], date: string): DayNote[] {
  return notes.filter((note) => note.date === date).sort((a, b) => a.createdAt - b.createdAt);
}

export function datesWithNotes(notes: DayNote[]): Set<string> {
  return new Set(notes.map((note) => note.date));
}

export function sameNotes(left: DayNote[], right: DayNote[]): boolean {
  if (left.length !== right.length) return false;
  const updated = new Map(right.map((note) => [note.id, note.updatedAt]));
  return left.every((note) => updated.get(note.id) === note.updatedAt);
}

export function mergeNotes(local: DayNote[], incoming: DayNote[]): DayNote[] {
  const map = new Map(local.map((note) => [note.id, note]));
  for (const note of incoming) {
    const previous = map.get(note.id);
    if (!previous || note.updatedAt >= previous.updatedAt) map.set(note.id, note);
  }
  return [...map.values()];
}

export function reconcileNotes(local: DayNote[], remote: DayNote[] | null): { notes: DayNote[]; push: boolean } {
  if (!remote) return { notes: local, push: true };
  const notes = mergeNotes(local, remote);
  return { notes, push: !sameNotes(notes, remote) };
}

export function readRemoteNotes(value: unknown): DayNote[] | null {
  if (!value || typeof value !== 'object' || !('notes' in value)) return null;
  const notes = (value as { notes?: unknown }).notes;
  if (!Array.isArray(notes)) return null;
  return notes.filter(isDayNote);
}

export function clockNow(date = new Date()): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

export function dueAlarms(notes: DayNote[], today: string, now: string, fired: ReadonlySet<string>): DayNote[] {
  return notes.filter((note) => note.date === today && note.alarm !== null && note.alarm <= now && !fired.has(note.id));
}
