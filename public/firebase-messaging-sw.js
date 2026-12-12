self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || data.type !== 'pulso-reminders' || !Array.isArray(data.reminders)) return;
  event.waitUntil(scheduleReminders(data.reminders));
});

self.addEventListener('push', (event) => {
  let title = 'Pulso';
  let body = '';
  try {
    const payload = event.data ? event.data.json() : {};
    title = payload.notification?.title || payload.data?.title || title;
    body = payload.notification?.body || payload.data?.body || '';
  } catch {
    body = '';
  }
  event.waitUntil(self.registration.showNotification(title, { body, lang: 'es' }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(focusPulso());
});

async function scheduleReminders(reminders) {
  const Trigger = self.TimestampTrigger;
  let scheduled = 0;
  if (typeof Trigger === 'function') {
    const shown = await self.registration.getNotifications();
    for (const notification of shown) {
      if (typeof notification.tag === 'string' && notification.tag.startsWith('pulso:')) notification.close();
    }
    for (const reminder of reminders) {
      if (!reminder || typeof reminder.at !== 'number' || reminder.at <= Date.now()) continue;
      if (typeof reminder.title !== 'string' || typeof reminder.id !== 'string') continue;
      await self.registration.showNotification(reminder.title, {
        body: typeof reminder.body === 'string' ? reminder.body : '',
        lang: 'es',
        tag: `pulso:${reminder.id}`,
        data: { id: reminder.id, at: reminder.at },
        showTrigger: new Trigger(reminder.at),
      });
      scheduled += 1;
    }
  }
  const windows = await self.clients.matchAll({ includeUncontrolled: true });
  for (const windowClient of windows) {
    windowClient.postMessage({ type: 'pulso-reminders-set', trigger: typeof Trigger === 'function', count: scheduled });
  }
}

async function focusPulso() {
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  for (const windowClient of windows) {
    if ('focus' in windowClient) return windowClient.focus();
  }
  if (self.clients.openWindow) return self.clients.openWindow('/');
  return undefined;
}
