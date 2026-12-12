import { getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import { getAuth, signInAnonymously } from 'firebase/auth';
import { doc, getFirestore, onSnapshot, setDoc } from 'firebase/firestore';
import { mergeSpaces, readSpaceList } from './spaces';
import { readSpaces, replaceSpaces, setSpacesWriteHook } from './spacesStore';
import {
  cloudErrorMessage,
  configFromEnv,
  createWorkspaceId,
  normalizeWorkspaceId,
  readFirebaseConfig,
  readRemoteItems,
  reconcile,
  type CloudStatus,
  type FirebasePublicConfig,
} from './cloud';
import { readRemoteNotes, reconcileNotes } from './dayNotes';
import { readNotes, replaceNotes, setNotesWriteHook } from './notesStore';
import { replaceItems, readItems, setLocalWriteHook, setCloudSnapshot, type CloudSnapshot } from './store';

const CONFIG_KEY = 'pulso.firebase';
const WORKSPACE_KEY = 'pulso.workspace';

let app: FirebaseApp | null = null;
let stopSnapshot: (() => void) | null = null;
let pushTimer: ReturnType<typeof setTimeout> | null = null;
let applyingRemote = false;
let sawSnapshot = false;
let workspaceId = '';

function emit(status: CloudStatus, detail = '') {
  const snapshot: CloudSnapshot = {
    status,
    detail,
    configured: status !== 'local' || loadStoredConfig() !== null || configFromEnv(import.meta.env) !== null,
    workspaceId,
  };
  if (status === 'local' && !snapshot.configured) snapshot.workspaceId = '';
  setCloudSnapshot(snapshot);
}

export function loadStoredConfig(): FirebasePublicConfig | null {
  try {
    const raw = localStorage.getItem(CONFIG_KEY);
    if (!raw) return null;
    return readFirebaseConfig(JSON.parse(raw) as unknown);
  } catch {
    return null;
  }
}

export function activeConfig(): FirebasePublicConfig | null {
  return configFromEnv(import.meta.env) ?? loadStoredConfig();
}

export function loadWorkspaceId(): string {
  const stored = normalizeWorkspaceId(localStorage.getItem(WORKSPACE_KEY) ?? '');
  if (stored) return stored;
  const created = createWorkspaceId();
  localStorage.setItem(WORKSPACE_KEY, created);
  return created;
}

export function saveFirebaseConfig(config: FirebasePublicConfig) {
  localStorage.setItem(CONFIG_KEY, JSON.stringify(config));
  void connect();
}

export function joinWorkspace(raw: string): boolean {
  const id = normalizeWorkspaceId(raw);
  if (!id) return false;
  localStorage.setItem(WORKSPACE_KEY, id);
  void connect();
  return true;
}

async function pushSpaces() {
  if (!app || !workspaceId) return;
  const db = getFirestore(app);
  try {
    await setDoc(doc(db, 'pulso', workspaceId), { spaces: readSpaces() }, { merge: true });
  } catch (error) {
    const code = String((error as { code?: string })?.code || error);
    if (/permission-denied/i.test(code)) return;
    throw error;
  }
}

async function push(items = readItems(), notes = readNotes()) {
  if (!app || !workspaceId || applyingRemote) return;
  const db = getFirestore(app);
  await setDoc(doc(db, 'pulso', workspaceId), { items, notes, updatedAt: Date.now() }, { merge: true });
  await pushSpaces();
}

function schedulePush() {
  if (!app || !sawSnapshot || applyingRemote) return;
  if (pushTimer) clearTimeout(pushTimer);
  pushTimer = setTimeout(() => {
    pushTimer = null;
    void push().catch((error: unknown) => {
      emit('error', cloudErrorMessage(String((error as { code?: string })?.code || error)));
    });
  }, 400);
}

export async function connect() {
  stopSnapshot?.();
  stopSnapshot = null;
  sawSnapshot = false;
  const config = activeConfig();
  workspaceId = loadWorkspaceId();
  if (!config) {
    emit('local');
    return;
  }
  emit('connecting', 'Conectando con Firebase…');
  try {
    app = getApps().find((item) => item.name === 'pulso') ?? initializeApp(config, 'pulso');
    const auth = getAuth(app);
    if (!auth.currentUser) await signInAnonymously(auth);
    const db = getFirestore(app);
    const ref = doc(db, 'pulso', workspaceId);
    stopSnapshot = onSnapshot(
      ref,
      (snap) => {
        const data = snap.exists() ? snap.data() : null;
        const remoteItems = data ? readRemoteItems(data) : null;
        const remoteNotes = data ? readRemoteNotes(data) : null;
        const next = reconcile(readItems(), remoteItems);
        const nextNotes = reconcileNotes(readNotes(), remoteNotes);
        const nextSpaces = mergeSpaces(readSpaces(), data ? readSpaceList(data) : null);
        applyingRemote = true;
        replaceItems(next.items);
        replaceNotes(nextNotes.notes);
        replaceSpaces(nextSpaces.spaces);
        applyingRemote = false;
        sawSnapshot = true;
        emit('live', 'Lista compartida en Firebase');
        if (next.push || nextNotes.push) {
          void push(next.items, nextNotes.notes).catch((error: unknown) => {
            emit('error', cloudErrorMessage(String((error as { code?: string })?.code || error)));
          });
        } else if (nextSpaces.push) {
          void pushSpaces().catch((error: unknown) => {
            emit('error', cloudErrorMessage(String((error as { code?: string })?.code || error)));
          });
        }
      },
      (error) => {
        emit('error', cloudErrorMessage(error.code || error.message));
      },
    );
  } catch (error) {
    const code = String((error as { code?: string })?.code || error);
    emit('error', cloudErrorMessage(code));
  }
}

let attached = false;

export function pulsoClient(): { app: FirebaseApp; workspaceId: string } | null {
  if (!app || !workspaceId) return null;
  return { app, workspaceId };
}

export function attachCloud() {
  if (attached || typeof window === 'undefined') return;
  attached = true;
  setLocalWriteHook(() => schedulePush());
  setNotesWriteHook(() => schedulePush());
  setSpacesWriteHook(() => schedulePush());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void connect();
  });
  window.addEventListener('online', () => void connect());
  void connect();
}
