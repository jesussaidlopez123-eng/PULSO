import { useSyncExternalStore } from 'react';
import type { CloudStatus } from './cloud';
import { isItem, type Item } from './logic';

export type CloudSnapshot = {
  status: CloudStatus;
  detail: string;
  configured: boolean;
  workspaceId: string;
};

const KEY = 'pulso.v1';

let memory: Item[] | null = null;
let silent = false;
let onLocalWrite: ((items: Item[]) => void) | null = null;
const listeners = new Set<() => void>();
let cloud: CloudSnapshot = { status: 'local', detail: '', configured: false, workspaceId: '' };
const cloudListeners = new Set<() => void>();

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

export function readItems(): Item[] {
  if (!memory) memory = load();
  return memory;
}

export function setLocalWriteHook(hook: (items: Item[]) => void) {
  onLocalWrite = hook;
}

export function setCloudSnapshot(next: CloudSnapshot) {
  cloud = next;
  cloudListeners.forEach((listener) => listener());
}

function write(next: Item[]) {
  memory = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Private mode keeps the day in memory for this tab.
  }
  listeners.forEach((listener) => listener());
  if (!silent) onLocalWrite?.(next);
}

export function replaceItems(next: Item[]) {
  silent = true;
  write(next);
  silent = false;
}

export function useItems(): [Item[], (updater: Item[] | ((prev: Item[]) => Item[])) => void] {
  const items = useSyncExternalStore(
    (callback) => {
      listeners.add(callback);
      return () => listeners.delete(callback);
    },
    readItems,
    readItems,
  );

  const update = (updater: Item[] | ((prev: Item[]) => Item[])) => {
    const previous = readItems();
    write(typeof updater === 'function' ? updater(previous) : updater);
  };

  return [items, update];
}

export function useCloud(): CloudSnapshot {
  return useSyncExternalStore(
    (callback) => {
      cloudListeners.add(callback);
      return () => cloudListeners.delete(callback);
    },
    () => cloud,
    () => cloud,
  );
}
