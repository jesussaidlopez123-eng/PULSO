import { useSyncExternalStore } from 'react';
import { DEFAULT_SPACES, isSpace, isSpaceFilter, type Space, type SpaceFilter } from './spaces';

const KEY = 'pulso.spaces.v1';
const FILTER_KEY = 'pulso.spaceFilter';

let memory: Space[] | null = null;
let silent = false;
let onLocalWrite: ((spaces: Space[]) => void) | null = null;
const listeners = new Set<() => void>();

let filterMemory: SpaceFilter | null = null;
const filterListeners = new Set<() => void>();

function load(): Space[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return DEFAULT_SPACES;
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return DEFAULT_SPACES;
    const saved = parsed.filter(isSpace);
    return saved.length > 0 ? saved : DEFAULT_SPACES;
  } catch {
    return DEFAULT_SPACES;
  }
}

function loadFilter(): SpaceFilter {
  try {
    const raw = localStorage.getItem(FILTER_KEY);
    return isSpaceFilter(raw) ? raw : 'all';
  } catch {
    return 'all';
  }
}

export function readSpaces(): Space[] {
  if (!memory) memory = load();
  return memory;
}

export function readSpaceFilter(): SpaceFilter {
  if (!filterMemory) filterMemory = loadFilter();
  return filterMemory;
}

export function setSpacesWriteHook(hook: (spaces: Space[]) => void) {
  onLocalWrite = hook;
}

function write(next: Space[]) {
  memory = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // The names stay in memory for this tab.
  }
  listeners.forEach((listener) => listener());
  if (!silent) onLocalWrite?.(next);
}

export function replaceSpaces(next: Space[]) {
  silent = true;
  write(next);
  silent = false;
}

export function setSpaceFilter(next: SpaceFilter) {
  filterMemory = next;
  try {
    localStorage.setItem(FILTER_KEY, next);
  } catch {
    // This device keeps the filter in memory.
  }
  filterListeners.forEach((listener) => listener());
}

export function useSpaces(): [Space[], (updater: Space[] | ((prev: Space[]) => Space[])) => void] {
  const spaces = useSyncExternalStore(
    (callback) => {
      listeners.add(callback);
      return () => listeners.delete(callback);
    },
    readSpaces,
    readSpaces,
  );
  const update = (updater: Space[] | ((prev: Space[]) => Space[])) => {
    const previous = readSpaces();
    write(typeof updater === 'function' ? updater(previous) : updater);
  };
  return [spaces, update];
}

export function useSpaceFilter(): [SpaceFilter, (next: SpaceFilter) => void] {
  const filter = useSyncExternalStore(
    (callback) => {
      filterListeners.add(callback);
      return () => filterListeners.delete(callback);
    },
    readSpaceFilter,
    readSpaceFilter,
  );
  return [filter, setSpaceFilter];
}
