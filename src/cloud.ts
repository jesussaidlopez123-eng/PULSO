import { isItem, mergeItems, type Item } from './logic.ts';

export type FirebasePublicConfig = {
  apiKey: string;
  authDomain: string;
  projectId: string;
  appId: string;
};

export type CloudStatus = 'local' | 'connecting' | 'live' | 'error';

const WORKSPACE_PATTERN = /^[a-f0-9]{32}$/;

export const FIRESTORE_RULES = `rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /pulso/{code} {
      allow get, create, update: if request.auth != null
        && code.matches('^[a-f0-9]{32}$')
        && request.resource.data.keys().hasOnly(['items', 'notes', 'spaces', 'updatedAt'])
        && request.resource.data.items is list
        && request.resource.data.notes is list
        && (!('spaces' in request.resource.data) || request.resource.data.spaces is list);
      allow list, delete: if false;
    }
    match /deviceTokens/{id} {
      allow create, update: if request.auth != null
        && request.resource.data.keys().hasOnly(['token', 'platform', 'updatedAt', 'workspaceId'])
        && request.resource.data.token is string
        && request.resource.data.platform is string
        && request.resource.data.updatedAt is number
        && request.resource.data.workspaceId is string;
      allow read, delete: if false;
    }
  }
}`;

export function createWorkspaceId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function isWorkspaceId(value: string): boolean {
  return WORKSPACE_PATTERN.test(value.trim().toLowerCase());
}

export function normalizeWorkspaceId(value: string): string | null {
  const id = value.trim().toLowerCase().replace(/\s+/g, '');
  return isWorkspaceId(id) ? id : null;
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

export function readFirebaseConfig(value: unknown): FirebasePublicConfig | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Record<string, unknown>;
  const config = {
    apiKey: text(row.apiKey),
    authDomain: text(row.authDomain),
    projectId: text(row.projectId),
    appId: text(row.appId),
  };
  if (!config.apiKey || !config.authDomain || !config.projectId || !config.appId) return null;
  return config;
}

export function configFromEnv(env: Record<string, string | undefined>): FirebasePublicConfig | null {
  return readFirebaseConfig({
    apiKey: env.VITE_FIREBASE_API_KEY,
    authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: env.VITE_FIREBASE_PROJECT_ID,
    appId: env.VITE_FIREBASE_APP_ID,
  });
}

export function sameItems(left: Item[], right: Item[]): boolean {
  if (left.length !== right.length) return false;
  const updated = new Map(right.map((item) => [item.id, item.updatedAt]));
  return left.every((item) => updated.get(item.id) === item.updatedAt);
}

export function readRemoteItems(value: unknown): Item[] | null {
  if (!value || typeof value !== 'object') return null;
  const items = (value as { items?: unknown }).items;
  if (!Array.isArray(items)) return null;
  return items.filter(isItem);
}

/** Une lo de este equipo con la nube. Si la nube no tiene el cambio, hay que subirlo. */
export function reconcile(local: Item[], remote: Item[] | null): { items: Item[]; push: boolean } {
  if (!remote) return { items: local, push: true };
  const items = mergeItems(local, remote);
  return { items, push: !sameItems(items, remote) };
}

export function cloudErrorMessage(code: string): string {
  if (/operation-not-allowed/i.test(code)) {
    return 'En Firebase falta activar Authentication anónima.';
  }
  if (/permission-denied/i.test(code)) {
    return 'Firestore rechazó la lista. Publica las reglas de Pulso.';
  }
  if (/unavailable|network/i.test(code)) {
    return 'Sin conexión con Firebase. La lista sigue en este equipo.';
  }
  return 'No se pudo conectar con Firebase.';
}
