import type { Space, SpaceFilter } from './spaces';

const THEME_KEY = 'pulso.theme';
const FOCUS_KEY = 'pulso.focus';

export type ThemeName = 'dark' | 'light';

export function readTheme(): ThemeName {
  try {
    return localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

export function applyTheme(theme: ThemeName): void {
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
  const meta = document.querySelector('meta[name="theme-color"]');
  meta?.setAttribute('content', theme === 'light' ? '#F6F7F9' : '#090B10');
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // The choice stays for this visit.
  }
}

export function readFocus(): boolean {
  try {
    return localStorage.getItem(FOCUS_KEY) === 'on';
  } catch {
    return false;
  }
}

export function applyFocus(on: boolean): void {
  document.documentElement.dataset.focus = on ? 'on' : 'off';
  try {
    localStorage.setItem(FOCUS_KEY, on ? 'on' : 'off');
  } catch {
    // Focus stays for this visit.
  }
}

/** Todos uses indigo. A chosen folder uses its own color. */
export function accentFor(filter: SpaceFilter, spaces: Space[]): string {
  if (filter === 'all') return '#6366F1';
  return spaces.find((space) => space.id === filter)?.color ?? '#6366F1';
}

export function applyAccent(color: string): void {
  const root = document.documentElement;
  root.style.setProperty('--ws-accent', color);
  root.style.setProperty('--accent', color);
  root.style.setProperty('--accent-soft', `color-mix(in srgb, ${color} 16%, transparent)`);
}
