/* Hält die App-Dateien für Starts ohne Netz bereit und zeigt Push-Nachrichten an. Aufgaben kommen immer vom Server. */
try { importScripts('version.js', 'config.js'); } catch (e) {}
const NAME = 'hausmeister-' + String(self.APP_VERSION || 'app').replace(/\s+/g, '').toLowerCase();
const DATEIEN = ['./', 'index.html', 'style.css', 'anzeige.js', 'version.js', 'config.js', 'kern.js', 'demo.js', 'qr.js', 'app1.js', 'app2.js', 'app3.js', 'manifest.webmanifest', 'icon-192.png'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(NAME).then(c => c.addAll(DATEIEN.map(d => new Request(d, { cache: 'reload' })))));
  self.skipWaiting();
});
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('hausmeister-') && n !== NAME).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.search) return;
  // Immer beim Server nachfragen (kostet bei unveränderten Dateien fast nichts), nur ohne Netz aus dem Speicher
  e.respondWith(fetch(url.href, { cache: 'no-cache' }).then(r => {
    if (r.ok) { const k = r.clone(); e.waitUntil(caches.open(NAME).then(c => c.put(e.request, k))); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || Response.error())));
});
// Push kommt ohne Inhalt an: Die Einzelheiten stehen nach dem Antippen in der App
// Den Namen der App legt die Seite nach der Anmeldung im Zwischenspeicher ab
const appName = () => caches.open('hm-einstellung').then(c => c.match('appname')).then(r => r ? r.text() : '').catch(() => '').then(n => !n || n === 'Hausmeister' ? 'Haken dran' : n);
// Fragt beim Server nach, ob ein Termin überfällig ist. Klappt das nicht in sechs Sekunden, kommt der allgemeine Hinweis.
async function istSpaet() {
  try {
    const abo = await self.registration.pushManager.getSubscription(), ab = new AbortController(), uhr = setTimeout(() => ab.abort(), 6000);
    const r = await (await fetch(self.SERVER_URL, { method: 'POST', body: JSON.stringify({ aktion: 'pushArt', endpoint: abo.endpoint }), signal: ab.signal })).json();
    clearTimeout(uhr);
    return r.spaet === true;
  } catch { return false; }
}
self.addEventListener('push', e => e.waitUntil((async () => {
  const n = await appName(), bild = { icon: 'icon-192.png', badge: 'icon-192.png' };
  if (!await istSpaet()) return self.registration.showNotification(n, { ...bild, body: 'Es gibt etwas Neues für Dich. Zum Ansehen antippen.', tag: 'hausmeister' });
  // Android bestimmt das Vibrationsmuster selbst. Damit es rund fünf Sekunden lang spürbar bleibt, meldet sich dieselbe Nachricht dreimal.
  const zeige = () => self.registration.showNotification(n, { ...bild, body: 'Ein Termin ist überfällig. Zum Ansehen antippen.', tag: 'spaet', renotify: true, requireInteraction: true, vibrate: [5000] });
  await zeige();
  if (/Android/.test(navigator.userAgent)) for (let i = 0; i < 2; i++) {
    await new Promise(f => setTimeout(f, 2200));
    if (!(await self.registration.getNotifications({ tag: 'spaet' })).length) return; // schon angetippt oder weggewischt
    await zeige();
  }
})()));
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(l => l.length ? l[0].focus() : self.clients.openWindow('./')));
});
