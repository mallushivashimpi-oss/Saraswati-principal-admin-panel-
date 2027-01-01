/* SARASWATI service worker (v8) - made for slow internet.
   - App pages: try the network for max 3 seconds, then use the saved copy (so the app opens fast on weak data).
   - Logo, icons and the supabase library: saved copy opens instantly, refreshed quietly in the background.
   - Supabase API calls (data) are never cached. */
const CACHE = 'saraswati-shell-v8';
const SLOW_MS = 3000;
const STATIC_HOSTS = ['cdn.jsdelivr.net', 'unpkg.com'];

self.addEventListener('install', () => { self.skipWaiting(); });

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

const put = (req, res) => {
  if (res && (res.ok || res.type === 'opaque')) {
    const copy = res.clone();
    caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
  }
  return res;
};

// saved copy first, refresh in background
function staleWhileRevalidate(req) {
  return caches.match(req).then((hit) => {
    const net = fetch(req).then((res) => put(req, res)).catch(() => hit);
    return hit || net;
  });
}

// network first, but give up after SLOW_MS and use the saved copy
function networkFirstWithTimeout(req) {
  return caches.match(req).then((hit) => {
    const net = fetch(req, { cache: 'no-cache' }).then((res) => put(req, res));
    if (!hit) return net;
    const timeout = new Promise((resolve) => setTimeout(() => resolve(hit), SLOW_MS));
    return Promise.race([net.catch(() => hit), timeout]);
  });
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (url.origin !== self.location.origin) {
    if (STATIC_HOSTS.includes(url.hostname)) event.respondWith(staleWhileRevalidate(req));
    return; // Supabase API and everything else: never touched
  }

  if (/\.(png|jpg|jpeg|svg|ico|webp)$/i.test(url.pathname)) {
    event.respondWith(staleWhileRevalidate(req));
    return;
  }
  event.respondWith(
    networkFirstWithTimeout(req).catch(() => caches.match(req).then((hit) => hit || caches.match('./')))
  );
});

/* ---- Phone notifications (push) ---- */
self.addEventListener('push', (event) => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch (e) { d = { title: 'SARASWATI', body: event.data ? event.data.text() : '' }; }
  const ctWords = (v) => String(v || '').replace(/Saturday Test/g, 'Class Test').replace(/Saturday test/g, 'class test');
  event.waitUntil(self.registration.showNotification(ctWords(d.title) || 'SARASWATI', {
    body: ctWords(d.body),
    icon: 'icon-round-192.png',
    badge: 'badge-72.png',
    tag: d.tag || 'saraswati',
    renotify: true,
    vibrate: [200, 100, 200],
    data: { url: d.url || './' }
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL((event.notification.data && event.notification.data.url) || './', self.registration.scope).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if ('focus' in c) { return c.focus().then(() => ('navigate' in c ? c.navigate(target).catch(() => c) : c)); }
      }
      return self.clients.openWindow(target);
    })
  );
});
