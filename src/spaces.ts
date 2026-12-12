export const SPACE_IDS = ['casa', 'fusion', 'credicel', 'prestamos', 'dart', 'lobo', 'reparaciones'] as const;

export type SpaceId = (typeof SPACE_IDS)[number];
export type SpaceFilter = 'all' | SpaceId;

export type Space = {
  id: SpaceId;
  name: string;
  color: string;
  updatedAt: number;
};

const HEX = /^#[0-9A-Fa-f]{6}$/;

export const DEFAULT_SPACES: Space[] = [
  { id: 'casa', name: 'Casa', color: '#C4A574', updatedAt: 0 },
  { id: 'fusion', name: 'Fusión', color: '#0D9488', updatedAt: 0 },
  { id: 'credicel', name: 'Credicel', color: '#2563EB', updatedAt: 0 },
  { id: 'prestamos', name: 'Préstamos', color: '#7C3AED', updatedAt: 0 },
  { id: 'dart', name: 'Dart', color: '#DB2777', updatedAt: 0 },
  { id: 'lobo', name: 'Ford Lobo', color: '#475569', updatedAt: 0 },
  { id: 'reparaciones', name: 'Reparaciones', color: '#0284C7', updatedAt: 0 },
];

export function isSpaceId(value: unknown): value is SpaceId {
  return typeof value === 'string' && (SPACE_IDS as readonly string[]).includes(value);
}

export function isSpaceFilter(value: unknown): value is SpaceFilter {
  return value === 'all' || isSpaceId(value);
}

export function isSpace(value: unknown): value is Space {
  if (!value || typeof value !== 'object') return false;
  const row = value as Record<string, unknown>;
  return (
    isSpaceId(row.id) &&
    typeof row.name === 'string' &&
    row.name.trim().length > 0 &&
    row.name.trim().length <= 40 &&
    typeof row.color === 'string' &&
    HEX.test(row.color) &&
    typeof row.updatedAt === 'number'
  );
}

export function readSpaceList(value: unknown): Space[] | null {
  if (!value || typeof value !== 'object' || !('spaces' in value)) return null;
  const spaces = (value as { spaces?: unknown }).spaces;
  if (!Array.isArray(spaces)) return null;
  return spaces.filter(isSpace);
}

function newer(current: Space | undefined, incoming: Space): Space {
  if (!current || incoming.updatedAt >= current.updatedAt) return incoming;
  return current;
}

export function sameSpaces(left: Space[], right: Space[]): boolean {
  if (left.length !== right.length) return false;
  const byId = new Map(right.map((space) => [space.id, space]));
  return left.every((space) => {
    const other = byId.get(space.id);
    return other?.name === space.name && other.color.toLowerCase() === space.color.toLowerCase() && other.updatedAt === space.updatedAt;
  });
}

/** Estas carpetas siempre existen. Gana el nombre o color con updatedAt más nuevo. */
export function mergeSpaces(local: Space[], remote: Space[] | null): { spaces: Space[]; push: boolean } {
  const map = new Map(DEFAULT_SPACES.map((space) => [space.id, space]));
  for (const space of local.filter(isSpace)) map.set(space.id, newer(map.get(space.id), space));
  if (remote) {
    for (const space of remote.filter(isSpace)) map.set(space.id, newer(map.get(space.id), space));
  }
  const spaces = SPACE_IDS.map((id) => map.get(id) ?? DEFAULT_SPACES.find((space) => space.id === id)!);
  const push = remote == null || !sameSpaces(spaces, remote.filter(isSpace));
  return { spaces, push };
}

export function inSpace<T extends { spaceId?: string | null }>(rows: T[], filter: SpaceFilter): T[] {
  if (filter === 'all') return rows;
  return rows.filter((row) => row.spaceId === filter);
}

export function withSpaceName(spaces: Space[], id: SpaceId, name: string, now: number): Space[] | null {
  const next = name.trim();
  if (!next || next.length > 40) return null;
  return spaces.map((space) => (space.id === id ? { ...space, name: next, updatedAt: now } : space));
}

export function withSpaceColor(spaces: Space[], id: SpaceId, color: string, now: number): Space[] | null {
  if (!HEX.test(color)) return null;
  return spaces.map((space) => (space.id === id ? { ...space, color, updatedAt: now } : space));
}
