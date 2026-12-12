import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';
import { planPaymentPushes, withNotified, type PushPlan } from '../../src/payments.ts';
import type { Item } from '../../src/logic.ts';

export const config = { runtime: 'nodejs' };

type Account = { project_id: string; client_email: string; private_key: string };

function account(): Account | null {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Account;
    if (!parsed.project_id || !parsed.client_email || !parsed.private_key) return null;
    parsed.private_key = parsed.private_key.replace(/\\n/g, '\n');
    return parsed;
  } catch {
    return null;
  }
}

function todayInHermosillo(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Hermosillo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

function spaceName(spaces: unknown, id: string | null): string {
  if (!id || !Array.isArray(spaces)) return 'Pulso';
  const found = spaces.find((space) => space && typeof space === 'object' && (space as { id?: string }).id === id) as { name?: string } | undefined;
  return found?.name || 'Pulso';
}

export default async function handler(request: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get('authorization') !== `Bearer ${secret}`) {
    return Response.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  }
  const credentials = account();
  if (!credentials) {
    return Response.json({ ok: true, skipped: 'FIREBASE_SERVICE_ACCOUNT' });
  }
  if (getApps().length === 0) initializeApp({ credential: cert(credentials) });
  const db = getFirestore();
  const messaging = getMessaging();
  const today = todayInHermosillo();
  const lists = await db.collection('pulso').get();
  const tokens = await db.collection('deviceTokens').get();
  const byWorkspace = new Map<string, string[]>();
  for (const row of tokens.docs) {
    const data = row.data() as { token?: string; workspaceId?: string; updatedAt?: number };
    if (!data.token || !data.workspaceId) continue;
    const age = Date.now() - (data.updatedAt ?? 0);
    if (age > 1000 * 60 * 60 * 24 * 60) continue;
    const list = byWorkspace.get(data.workspaceId) ?? [];
    list.push(data.token);
    byWorkspace.set(data.workspaceId, list);
  }
  let sent = 0;
  for (const list of lists.docs) {
    const data = list.data() as { items?: Item[]; spaces?: unknown };
    const items = Array.isArray(data.items) ? data.items : [];
    const plans = planPaymentPushes(items, today, (id) => spaceName(data.spaces, id));
    const deviceTokens = byWorkspace.get(list.id) ?? [];
    if (plans.length === 0 || deviceTokens.length === 0) continue;
    const title = plans.length === 1 ? plans[0].title : `Pulso · ${plans.length} avisos de pago`;
    const body = plans.map((plan) => plan.body).slice(0, 5).join('\n');
    await messaging.sendEachForMulticast({
      tokens: deviceTokens,
      data: { title, body },
      webpush: { fcmOptions: { link: '/' }, headers: { Urgency: 'high' } },
    });
    await list.ref.set({ items: withNotified(items, plans as PushPlan[]), updatedAt: Date.now() }, { merge: true });
    sent += 1;
  }
  return Response.json({ ok: true, today, sent });
}
