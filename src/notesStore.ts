import { useSyncExternalStore } from 'react';
import { isDayNote, type DayNote } from './dayNotes';

const KEY = 'pulso.notes.v1';

let memory: DayNote[] | null = null;
let silent = false;
let onLocalWrite: ((notes: DayNote[]) => void) | null = null;
const listeners = new Set<() => void>();

function load(): DayNote[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isDayNote);
  } catch {
    return [];
  }
}

export function readNotes(): DayNote[] {
  if (!memory) memory = load();
  return memory;
}

export function setNotesWriteHook(hook: (notes: DayNote[]) => void) {
  onLocalWrite = hook;
}

function write(next: DayNote[]) {
  memory = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // The note stays in memory for this tab.
  }
  listeners.forEach((listener) => listener());
  if (!silent) onLocalWrite?.(next);
}

export function replaceNotes(next: DayNote[]) {
  silent = true;
  write(next);
  silent = false;
}

export function useNotes(): [DayNote[], (updater: DayNote[] | ((prev: DayNote[]) => DayNote[])) => void] {
  const notes = useSyncExternalStore(
    (callback) => {
      listeners.add(callback);
      return () => listeners.delete(callback);
    },
    readNotes,
    readNotes,
  );
  const update = (updater: DayNote[] | ((prev: DayNote[]) => DayNote[])) => {
    const previous = readNotes();
    write(typeof updater === 'function' ? updater(previous) : updater);
  };
  return [notes, update];
}
