import { doc, getFirestore, setDoc } from 'firebase/firestore';
import { activeConfig } from './firebaseLink';
import { pulsoClient } from './firebaseLink';

/** Saves this browser's FCM token when a VAPID key and Firebase config exist. */
export async function registerDeviceToken(): Promise<void> {
  const vapidKey = import.meta.env.VITE_FIREBASE_VAPID_KEY;
  if (!vapidKey || typeof vapidKey !== 'string' || !activeConfig()) return;
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  if (!('serviceWorker' in navigator)) return;
  const client = pulsoClient();
  if (!client) return;
  try {
    const { getMessaging, getToken, isSupported } = await import('firebase/messaging');
    if (!(await isSupported())) return;
    const registration = await navigator.serviceWorker.ready;
    const messaging = getMessaging(client.app);
    const token = await getToken(messaging, { vapidKey, serviceWorkerRegistration: registration });
    if (!token) return;
    const id = await sha(token);
    await setDoc(doc(getFirestore(client.app), 'deviceTokens', id), {
      token,
      platform: navigator.userAgent.slice(0, 180),
      updatedAt: Date.now(),
      workspaceId: client.workspaceId,
    });
  } catch {
    // Missing VAPID or blocked push leaves the in-app bell working.
  }
}

async function sha(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('').slice(0, 32);
}
