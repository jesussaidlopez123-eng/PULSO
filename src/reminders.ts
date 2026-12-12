import { clockNow, isClock, type DayNote } from './dayNotes.ts';
import { activeItems, addDays, dateKey, type Item } from './logic.ts';
import { notePreview } from './richText.ts';

export type Reminder = {
  id: string;
  title: string;
  body: string;
  at: number;
};

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Local wall time. Returns epoch milliseconds, or null if the pieces are not a real date. */
export function localInstant(date: string, time: string): number | null {
  if (!DATE.test(date) || !isClock(time)) return null;
  const [year, month, day] = date.split('-').map(Number);
  const [hour, minute] = time.split(':').map(Number);
  const when = new Date(year, month - 1, day, hour, minute, 0, 0);
  if (when.getFullYear() !== year || when.getMonth() !== month - 1 || when.getDate() !== day) return null;
  return when.getTime();
}

/** Future reminders only, soonest first, capped so Android accepts the batch. */
export function collectReminders(items: Item[], notes: DayNote[], now = new Date()): Reminder[] {
  const today = dateKey(now);
  const clock = clockNow(now);
  const list: Reminder[] = [];
  for (const item of activeItems(items)) {
    if (item.kind !== 'task' || item.done || !item.alarm) continue;
    const date = item.due ?? (item.alarm > clock ? today : addDays(today, 1));
    const at = localInstant(date, item.alarm);
    if (at == null || at <= now.getTime()) continue;
    list.push({
      id: `task:${item.id}`,
      title: item.title,
      body: notePreview(item.note) || `Aviso a las ${item.alarm}`,
      at,
    });
  }
  for (const note of notes) {
    if (!note.alarm) continue;
    const at = localInstant(note.date, note.alarm);
    if (at == null || at <= now.getTime()) continue;
    list.push({
      id: `nota:${note.id}`,
      title: 'Almanaque',
      body: note.text.trim() || `Aviso a las ${note.alarm}`,
      at,
    });
  }
  return list.sort((left, right) => left.at - right.at).slice(0, 24);
}

let scheduledNatively = false;

export function canScheduleReminders(): boolean {
  return scheduledNatively;
}

function watchReminderReplies(): void {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.addEventListener('message', (event) => {
    const data = event.data as { type?: string; trigger?: boolean } | null;
    if (data?.type === 'pulso-reminders-set') scheduledNatively = data.trigger === true;
  });
}

watchReminderReplies();

export async function syncReminders(items: Item[], notes: DayNote[]): Promise<void> {
  if (!('serviceWorker' in navigator) || !('Notification' in window)) return;
  const registration = await navigator.serviceWorker.register('/firebase-messaging-sw.js', { scope: '/', updateViaCache: 'none' });
  if (Notification.permission !== 'granted') return;
  const ready = registration.active ? registration : await navigator.serviceWorker.ready;
  ready.active?.postMessage({ type: 'pulso-reminders', reminders: collectReminders(items, notes) });
}

export async function allowNotifications(items: Item[], notes: DayNote[]): Promise<NotificationPermission | 'unsupported'> {
  if (!('Notification' in window)) return 'unsupported';
  const result = await Notification.requestPermission();
  if (result === 'granted') await syncReminders(items, notes);
  return result;
}
