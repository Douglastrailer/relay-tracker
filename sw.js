// RelayFleet service worker — lets Relay install to the home screen and
// open without a signal, and opens it quickly. The page is always asked for
// from the network first, so an upload to GitHub reaches everyone right away.
// App code and styles carry a fingerprint of their contents (?v=…): a saved copy
// with the same fingerprint is served straight from the device. Never stores
// Supabase data or other sites.
const CACHE = 'relay-shell-a4845a4417';
const SHELL = ['/', '/index.html', '/admin-v3.css', '/glass.css', '/look.js', '/design2.js', '/design.css', '/glass2.css', '/glass2.js', '/wo2.js', '/wo2.css', '/voice-admin.js', '/sales-admin.js', '/demo-cal.js', '/human-call.js', '/crm.js', '/sales-hub.js', '/mailconnect.js', '/qbo.js', '/admin-console.js', '/admin-shops.js', '/admin-overview.js', '/admin-money.js', '/admin-money.css', '/admin-accounts.js', '/fmcsa-form.js', '/fmcsa.css', '/phoneline.js', '/demo-admin.js', '/live.js', '/schedule.js', '/dom-patch.js', '/route.js', '/nav-subs.js', '/header.js', '/tour.js', '/board-plus.js', '/wo-side.js', '/track-share.js', '/setup-gate.js', '/ui-dialogs.js', '/vin.js', '/subs.js', '/nav.js', '/safety.js', '/offline.js', '/account.js', '/terms.html', '/privacy.html', '/lang.js', '/completed.js', '/docs.js', '/shop-tools.js', '/lang-es.js', '/lang-ru.js', '/lang-pt.js', '/lang-fr.js', '/pwa.js', '/style.css', '/site.css', '/script.js', '/ro.js', '/wo3.js', '/wo3cv.js', '/rewrite.js', '/wo5.js', '/wo6.js', '/shoppages.js', '/timecards.js', '/custprices.js', '/wopage.js', '/wodocs.js', '/wo4.js', '/insp.js', '/est.js', '/multi.js', '/credit.js', '/tech.js', '/fleet.js', '/unit.js',
               '/inv.js', '/partcat.js', '/share.js', '/analytics.js', '/comms.js', '/roles.js', '/shop.js', '/insights.js', '/overview.js', '/pagehead.js', '/sale.js', '/navrail.js', '/custpick.js', '/ops.js', '/pay.js', '/mechpay.js', '/story.js', '/finbank.js', '/finance.js', '/docstyle.js', '/inbox.js', '/trash.js', '/shopkit.js', '/fleetcare.js', '/dispatch.js', '/r4.js', '/assist.js', '/landing.js', '/scan.js', '/r6.js', '/profit.js', '/loc.js', '/voice.js', '/pdfview.js', '/senddoc.js', '/map.js', '/sheet.js', '/parts.js', '/migrate.js', '/training.js', '/ux.js', '/settings.js', '/natasha.js', '/plans.js', '/manifest.webmanifest', '/vendor-supabase-2.119.0.js', '/vendor-leaflet-1.9.4.js', '/vendor-leaflet-1.9.4.css', '/icon-192.png', '/icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => Promise.allSettled(SHELL.map((u) => c.add(u)))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;   // Supabase, maps, CDNs: untouched
  if ((req.headers && req.headers.has('range')) || /\.(mp4|webm)$/.test(url.pathname)) return;   // video: streamed by the browser, never cached here
  if (url.pathname.startsWith('/approve') || url.pathname.startsWith('/review') || url.pathname.startsWith('/track')) return;   // customer links: always live
  // App code and styles carry their own fingerprint (?v=…), which changes whenever the file changes.
  // So a saved copy with the same fingerprint is exactly right: it opens instantly, with no network trip.
  if (url.searchParams.has('v') && /\.(js|css)$/.test(url.pathname)) {
    e.respondWith(caches.open(CACHE).then((c) => c.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok && res.type === 'basic') c.put(req, res.clone());
      return res;
    }))).catch(() => fetch(req)));
    return;
  }
  // The page itself (and anything without a fingerprint): network first, so an upload reaches everyone right away;
  // the saved copy is used only when there is no connection.
  e.respondWith(
    fetch(req).then((res) => {
      if (res.ok && res.type === 'basic') { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: true }).then((hit) => hit || (req.mode === 'navigate' ? caches.match('/index.html') : Response.error())))
  );
});

// ---- Web push (Redesign R4c): show alerts even when Relay is closed ----
self.addEventListener('push', (e) => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch (_) { d = { title: 'Relay', body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'Relay', {
    body: d.body || '', tag: d.tag, icon: '/icon-192.png', badge: '/icon-192.png', data: { url: d.url || '/' },
    requireInteraction: !!d.urgent, renotify: !!d.urgent, vibrate: d.urgent ? [400, 100, 400, 100, 400] : undefined }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || '/', self.location.origin).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    for (const c of list) { if (c.url.startsWith(self.location.origin) && 'focus' in c) { c.navigate(url).catch(() => {}); return c.focus(); } }
    return self.clients.openWindow(url);
  }));
});

