// Shows a notification when the table is waiting for this player. It does nothing else: no caching, no requests.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('push', (e) => {
  let m = {};
  try { m = e.data.json(); } catch (x) {}
  e.waitUntil(self.registration.showNotification(m.title || 'Permuta', { body: m.body || '', tag: m.code || 'permuta', renotify: true, icon: '/icon-192.png', badge: '/badge.png', data: { code: m.code || '' } }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const code = String(e.notification.data.code).toLowerCase();
  e.waitUntil((async () => {
    const open = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const here = open.find((c) => new URL(c.url).hash.slice(1) === code);
    return here ? here.focus() : self.clients.openWindow('/#' + code);
  })());
});
