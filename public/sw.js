// The service worker, only for Web Push (2026-12-05): lib/push.js sends { title, body, url }, assets/push.js subscribes.
// No caching and no fetch handler: pages load exactly as without it.

// Only links into this site; anything else opens the home page.
function siteUrl(raw) {
  try {
    const url = new URL(raw || '/', self.location.origin);
    if (url.origin === self.location.origin) return url.href;
  } catch {}
  return new URL('/', self.location.origin).href;
}

self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data?.json() || {}; } catch {}
  event.waitUntil(self.registration.showNotification(data.title || 'Voice Gift', {
    body: data.body || '',
    icon: '/favicon.svg',
    data: { url: siteUrl(data.url) }
  }));
});

// Focus a tab already showing that page, else open it in a new one (never navigate a tab away: it may be mid-recording).
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = siteUrl(event.notification.data?.url);
  event.waitUntil((async () => {
    const tabs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const open = tabs.find((tab) => tab.url === url);
    return open ? open.focus() : self.clients.openWindow(url);
  })());
});
