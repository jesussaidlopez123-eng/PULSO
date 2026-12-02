import { useSyncExternalStore } from 'react';
import { isItem, type Item } from './logic';

const KEY = 'pulso.v1';

let memory: Item[] | null = null;
const listeners = new Set<() => void>();

function load(): Item[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isItem);
  } catch {
    return [];
  }
}

function read(): Item[] {
  if (!memory) memory = load();
  return memory;
}

function write(next: Item[]) {
  memory = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Private mode keeps the day in memory for this tab.
  }
  listeners.forEach((listener) => listener());
}

export function useItems(): [Item[], (updater: Item[] | ((prev: Item[]) => Item[])) => void] {
  const items = useSyncExternalStore(
    (callback) => {
      listeners.add(callback);
      return () => listeners.delete(callback);
    },
    read,
    read,
  );

  const update = (updater: Item[] | ((prev: Item[]) => Item[])) => {
    const previous = read();
    write(typeof updater === 'function' ? updater(previous) : updater);
  };

  return [items, update];
}
