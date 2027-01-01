/* Hält die App für den Start bereit und zeigt Push-Nachrichten an. Aufgaben kommen immer vom Server.
   Die Dateien der App liegen je Fassung in einem eigenen Speicher. Die App startet daraus, ohne auf das Netz zu warten.
   Eine neue Fassung wird erst vollständig geladen und Datei für Datei gegen die Stückliste (teile.json, erzeugt mit teile.js) geprüft.
   Umgeschaltet wird nur beim Start der App oder wenn die Seite es verlangt: So gibt es nie ein Gemisch aus alt und neu. */
try { importScripts('config.js'); } catch (e) {}
const VOR = 'hausmeister-', MERKER = 'hm-einstellung', REST = 'hm-rest', ORT = self.registration.scope, WURZEL = new URL(ORT).pathname;
const SCHALE = /^(index\.html|[\w-]+\.(js|css|webmanifest)|icon-192\.png)$/; // was zur App selbst gehören kann
const ART = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', webmanifest: 'application/manifest+json', png: 'image/png' };
/* Namen der Speicher: Aus „aktiv“ wird ausgeliefert, aber nur, solange er vollständig ist („voll“).
   „bereit“ ist die zuletzt vollständig geladene Fassung. Sie gilt ab dem nächsten Start. */
let aktiv = '', bereit = '', voll = false, gelesen = null;
const lies = k => caches.match(k, { cacheName: MERKER }).then(r => r ? r.text() : '').catch(() => '');
const merke = async (k, v) => (await caches.open(MERKER)).put(k, new Response(v));
const liegtVor = name => caches.match('fertig', { cacheName: name }).then(r => !!r, () => false); // „fertig“ wird als Letztes abgelegt
const namen = () => gelesen || (gelesen = (async () => { aktiv = await lies('schale'); bereit = await lies('bereit') || aktiv; voll = !!aktiv && await liegtVor(aktiv); })());
const raeume = async () => { for (const n of await caches.keys()) if (n.startsWith(VOR) && n !== aktiv && n !== bereit) await caches.delete(n); };
async function schalte() {
  await namen();
  if (!bereit || bereit === aktiv) return;
  if (!await liegtVor(bereit)) { bereit = aktiv; return; } // der Speicher ist nicht mehr da
  await merke('schale', bereit); aktiv = bereit; voll = true;
  await raeume();
}
/* Legt die Fassung bereit, die der Server gerade anbietet. Ergebnis: ihre Nummer. Geht etwas schief, bleibt alles beim Alten. */
let laedt = null;
const hole = () => laedt || (laedt = holeJetzt().finally(() => { laedt = null; }));
const pruefsumme = async b => [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].slice(0, 10).map(x => x.toString(16).padStart(2, '0')).join('');
async function holeJetzt() {
  await namen();
  const t = await (await fetch('version.js?t=' + Date.now(), { cache: 'no-store' })).text();
  const v = (/APP_VERSION\s*=\s*'([^']+)'/.exec(t) || [])[1];
  if (!v) throw new Error('Fassung unbekannt');
  const name = VOR + v.replace(/\s+/g, '').toLowerCase();
  if ((name === bereit || name === aktiv) && await liegtVor(name)) { // liegt schon bereit
    if (bereit !== name) { await merke('bereit', name); bereit = name; }
    await raeume(); // Reste früherer Fassungen
    return v;
  }
  // Die Stückliste nennt jede Datei dieser Fassung mit Prüfsumme. Fehlt sie oder gehört sie zu einer anderen Fassung
  // (die Dateien wurden von Hand veröffentlicht), nennt die Seite selbst, was zu ihr gehört; dann zählt, dass version.js dazu passt.
  let liste = null;
  try { const r = await fetch('teile.json?t=' + Date.now(), { cache: 'no-store' }); if (r.ok) liste = await r.json(); } catch (e) {}
  const jetzt = Date.now(), text = b => new TextDecoder().decode(b);
  // Holt eine Datei an allen Zwischenspeichern vorbei. Mit Prüfsumme muss der Inhalt dazu passen; lag unterwegs noch die alte Fassung, hilft der zweite Versuch.
  const lade = async (d, soll) => {
    for (const zusatz of soll ? ['?v=' + soll, '?v=' + soll + '&f=' + jetzt] : ['?f=' + jetzt]) {
      const r = await fetch(d + zusatz, { cache: 'no-store' }), b = r.ok && await r.arrayBuffer();
      if (b && (!soll || await pruefsumme(b) === soll)) return [d, b, r.headers.get('content-type') || ART[d.split('.').pop()] || 'application/octet-stream'];
    }
    throw new Error('Datei fehlt oder passt nicht zur Stückliste: ' + d);
  };
  let teile;
  if (liste && liste.version === v && liste.dateien && liste.dateien['index.html']) teile = await Promise.all(Object.entries(liste.dateien).map(([d, soll]) => lade(d, soll)));
  else {
    const seite = await lade('index.html');
    const weitere = [...new Set(['manifest.webmanifest', 'icon-192.png', ...[...text(seite[1]).matchAll(/(?:src|href)="([\w-]+\.(?:js|css))"/g)].map(m => m[1])])];
    teile = [seite, ...await Promise.all(weitere.map(d => lade(d)))];
    const vj = teile.find(x => x[0] === 'version.js');
    if (!vj || !text(vj[1]).includes("'" + v + "'")) throw new Error('Fassung unvollständig'); // mitten in einer Veröffentlichung: später noch einmal
  }
  if (name === aktiv) voll = false; // der laufende Speicher war unvollständig und wird neu gefüllt: so lange kommt alles aus dem Netz
  await caches.delete(name); // Reste eines abgebrochenen Versuchs
  const c = await caches.open(name);
  for (const [d, b, art] of teile) await c.put(d, new Response(b, { headers: { 'content-type': art } }));
  await c.put('fertig', new Response(v));
  await merke('bereit', name); bereit = name;
  if (name === aktiv) voll = true; else if (!aktiv) await schalte(); // allererste Einrichtung: gleich verwenden
  // Bescheid an offene Seiten: Hängt eine beim Start fest (etwa wegen einer fehlerhaften Fassung), lädt sie sich damit selbst neu
  for (const k of await self.clients.matchAll({ type: 'window' })) k.postMessage({ typ: 'bereit', version: v });
  return v;
}
// Klappt das Bereitlegen bei der Einrichtung nicht, holt es der nächste Start der App nach. Bis dahin kommt alles aus dem Netz.
self.addEventListener('install', e => { e.waitUntil(hole().catch(() => {})); self.skipWaiting(); });
self.addEventListener('activate', e => e.waitUntil((async () => { await namen(); await raeume(); await self.clients.claim(); })()));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url), start = e.request.mode === 'navigate';
  // Adressen mit Zusatz (version.js?t=…) gehen immer ans Netz, nur der Start der App nicht
  if (e.request.method !== 'GET' || !url.href.startsWith(ORT) || (url.search && !start)) return;
  const pfad = url.pathname.slice(WURZEL.length) || 'index.html';
  e.respondWith(pfad === 'sw-stand' ? auskunft() : SCHALE.test(pfad) ? schale(e, pfad, start && pfad === 'index.html') : rest(e, url));
});
/* Für die Fehlersuche: Die Adresse der App mit „sw-stand“ am Ende zeigt, welche Fassung auf diesem Gerät bereitliegt. */
async function auskunft() {
  let zeilen = ['Haken dran: Stand auf diesem Gerät', ''];
  try {
    await namen();
    const alle = await caches.keys(), zahl = async n => alle.includes(n) ? (await (await caches.open(n)).keys()).length - 1 : 0;
    zeilen.push('In Gebrauch: ' + (aktiv ? aktiv.slice(VOR.length) + ' (' + (voll ? 'vollständig, ' + await zahl(aktiv) + ' Dateien' : 'unvollständig, die App kommt aus dem Netz') + ')' : 'noch nichts, die App kommt aus dem Netz'));
    zeilen.push('Bereitgelegt für den nächsten Start: ' + (bereit && bereit !== aktiv ? bereit.slice(VOR.length) : 'nichts Neues'));
    zeilen.push('Speicher: ' + (alle.join(', ') || 'keine'));
  } catch (f) { zeilen.push('Der Speicher des Geräts lässt sich nicht lesen.'); }
  return new Response(zeilen.join('\n'), { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });
}
/* Die App selbst: aus dem geprüften Speicher. */
async function schale(e, pfad, start) {
  try {
    if (start) {
      await schalte(); // eine fertig geladene neue Fassung gilt ab diesem Start
      // Im Hintergrund nachsehen, ob es eine neuere gibt. So kommt ein Update auch dann an, wenn die Seite selbst nicht danach fragt.
      e.waitUntil(hole().catch(() => {}));
    } else await namen();
    const r = voll && await caches.match(pfad, { cacheName: aktiv });
    if (r) return r;
  } catch (f) {}
  return fetch(e.request); // noch nichts bereitgelegt, oder das Gerät hat den Speicher geräumt: unverändert aus dem Netz
}
/* Alles andere (Handbuch, Bilder): erst das Netz, damit es aktuell ist. Ohne Netz die zuletzt geladene Fassung. */
async function rest(e, url) {
  const ziel = url.origin + url.pathname;
  try {
    const r = await fetch(url.href, { cache: 'no-cache' });
    if (r.ok && !ziel.endsWith('.pdf')) { const k = r.clone(); e.waitUntil(caches.open(REST).then(c => c.put(ziel, k)).catch(() => {})); }
    return r;
  } catch (f) { return (await caches.match(ziel, { cacheName: REST })) || Response.error(); }
}
/* Nachrichten der Seite. „update“: Die Seite hat eine neue Fassung bemerkt – bereitlegen, umschalten, Bescheid geben; erst danach lädt sie sich neu.
   „pruefe“: Die Seite kommt nicht in Gang – nachsehen, ob es eine neuere Fassung gibt. */
self.addEventListener('message', e => {
  const d = e.data || {}, p = e.ports && e.ports[0];
  if (d.typ === 'pruefe') e.waitUntil(hole().catch(() => {}));
  if (!p) return;
  if (d.typ === 'kann') p.postMessage({ kann: 1 });
  if (d.typ === 'update') e.waitUntil(hole().then(async v => { await schalte(); p.postMessage({ ok: true, version: v }); }).catch(() => p.postMessage({ ok: false })));
});
// Push kommt ohne Inhalt an: Die Einzelheiten stehen nach dem Antippen in der App
// Den Namen der App legt die Seite nach der Anmeldung im Zwischenspeicher ab
const appName = () => caches.open(MERKER).then(c => c.match('appname')).then(r => r ? r.text() : '').catch(() => '').then(n => !n || n === 'Hausmeister' ? 'Haken dran' : n);
// Fragt beim Server nach, ob ein Termin überfällig ist. Klappt das nicht in sechs Sekunden, kommt der allgemeine Hinweis.
async function istSpaet() {
  try {
    const abo = await self.registration.pushManager.getSubscription(), ab = new AbortController(), uhr = setTimeout(() => ab.abort(), 6000);
    const r = await (await fetch(self.SERVER_URL, { method: 'POST', body: JSON.stringify({ aktion: 'pushArt', endpoint: abo.endpoint }), signal: ab.signal })).json();
    clearTimeout(uhr);
    return r.spaet === true;
  } catch { return false; }
}
// Rote Zahl am App-Symbol: Android zeigt sie von selbst, auf iPhone, iPad und PC muss die App sie setzen
const zahl = an => { try { const p = an ? self.navigator.setAppBadge?.(1) : self.navigator.clearAppBadge?.(); return Promise.resolve(p).catch(() => {}); } catch { return Promise.resolve(); } };
self.addEventListener('push', e => e.waitUntil((async () => {
  await zahl(true);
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
  e.notification.close(); e.waitUntil(zahl(false));
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(l => l.length ? l[0].focus() : self.clients.openWindow('./')));
});
