/* Oberfläche der Hausmeister-App, Teil 1: Verbindung, Anmeldung, Liste und Aufgabe.
   Die drei Teile app1.js bis app3.js teilen sich ihre Namen und werden in dieser Reihenfolge geladen. */
const DEMO = !SERVER_URL, db = DEMO ? demoDb() : null;
const VERSION = typeof APP_VERSION === 'string' ? APP_VERSION : '';
// Als installierbare App läuft die Seite nur von einer echten Web-Adresse mit Manifest
const ALS_APP = /^https?:$/.test(location.protocol) && !!document.querySelector('link[rel=manifest]');
const $ = (s, w = document) => w.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const lager = {
  hole(k, sonst) { try { return JSON.parse(localStorage.getItem('hm-' + k)) ?? sonst; } catch { return sonst; } },
  setze(k, v) { try { localStorage.setItem('hm-' + k, JSON.stringify(v)); } catch {} },
  weg(k) { try { localStorage.removeItem('hm-' + k); } catch {} }
};
const uuid = () => crypto.randomUUID ? crypto.randomUUID() : [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');
// Ein Server-Stand aus einer älteren Fassung kennt die neuen Listen noch nicht
const ergaenze = s => { if (s) { s.orte ||= []; s.anlagen ||= []; s.einstellungen ||= { bereiche: [], schnell: [] }; } return s; };

let token = lager.hole('token', ''), stand = token ? ergaenze(lager.hole('stand', null)) : null;
let filter = lager.hole('filter', ''), bereich = lager.hole('bereich', ''), person = lager.hole('person', ''), nurUngelesen = false;
// Lädt ein Gerät noch die Seite einer älteren Fassung (zum Beispiel aus dem Zwischenspeicher), fehlen ihr diese beiden Bedienelemente
if (!document.querySelector('[data-filter=meine]')) document.querySelector('[data-filter=offen]')?.insertAdjacentHTML('beforebegin', '<button type="button" data-filter="meine" hidden>Meine</button>');
if (!document.querySelector('#personwahl')) document.querySelector('#bereichwahl')?.insertAdjacentHTML('afterend', '<select id="personwahl" aria-label="Nach zuständiger Person filtern" hidden></select>');
if (document.querySelector('#kopf h1')) document.querySelector('#kopf h1').textContent = lager.hole('appname', '') || 'Hausmeister'; // Name der App schon vor der Anmeldung
let archiv = [], archivFragen = [], archivWeiter = true;
let formular = null, vorgabe = null, entwuerfe = {}, sicht = '', letztesBlatt = '', netzOk = true, ortInArbeit = '';
let schlange = [];
const merk = {}, pruefung = {}, abschluss = {}; // Eingaben, die ein Neuzeichnen überleben müssen
const fotoPuffer = new Map();
const ROLLE = { admin: 'Administrator', hausmeister: 'Hausmeister', mitarbeiter: 'Mitarbeiter' };
const HAKEN = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.6" aria-hidden="true"><path d="M3 8.5l3.4 3.4L13 4.8"/></svg>';
const RUNDGAENGE = {
  'Feuerlöscher (Sichtprüfung)': ['Feuerlöscher am Platz und frei zugänglich', 'Plombe und Sicherung unbeschädigt', 'Prüfplakette gültig', 'Hinweisschild vorhanden'],
  'Notbeleuchtung und Fluchtwege': ['Rettungszeichen leuchten', 'Notleuchten beim Test in Ordnung', 'Fluchtwege frei', 'Notausgänge lassen sich öffnen'],
  'Winterdienst': ['Eingänge geräumt und gestreut', 'Parkplatz geräumt', 'Streugut ausreichend vorhanden'],
  'Außenanlage': ['Wege sauber', 'Mülltonnen in Ordnung', 'Außenbeleuchtung funktioniert', 'Keine Schäden an Fassade und Zaun']
};
const Sprache = window.SpeechRecognition || window.webkitSpeechRecognition;
const istIos = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const istExtern = () => location.hash.startsWith('#extern-');
const istNeuePin = () => location.hash.startsWith('#pin-'), istZugang = () => location.hash.startsWith('#start-');

/* ---------- Verbindung ---------- */
async function ruf(req, sekunden = 45) {
  if (DEMO) { await new Promise(f => setTimeout(f, 120)); return verarbeite(JSON.parse(JSON.stringify(req)), db); }
  const ab = new AbortController(), uhr = setTimeout(() => ab.abort(), sekunden * 1000);
  try {
    // Ohne eigenen Content-Type bleibt es eine "einfache" Anfrage, die Apps Script annimmt
    const a = await fetch(SERVER_URL, { method: 'POST', body: JSON.stringify(req), signal: ab.signal });
    const r = await a.json();
    netz(true);
    return r;
  } catch { netz(false); throw Object.assign(new Error('Keine Verbindung. Bitte erneut versuchen.'), { netz: true }); }
  finally { clearTimeout(uhr); }
}
async function api(aktion, daten = {}, sekunden) {
  const req = { ...daten, aktion, token }, r = await ruf(req, sekunden);
  if (!r.ok) {
    if (r.code === 'ANMELDEN') abgemeldet(r.fehler);
    if (r.code === 'PIN_NEU') zeigePinPflicht();
    throw Object.assign(new Error(r.fehler), { code: r.code });
  }
  if (r.stand && token === req.token) uebernimm(r.stand);
  return r;
}
function netz(ok) {
  if (ok === netzOk) return;
  netzOk = ok; hinweis();
}
function hinweis() {
  const h = $('#hinweis');
  h.hidden = netzOk && !DEMO;
  h.textContent = !netzOk ? 'Keine Verbindung. Du siehst den zuletzt geladenen Stand.' : 'Demo mit Beispieldaten. Änderungen bleiben nur auf diesem Gerät.';
}
function uebernimm(neu) {
  if (stand && stand.ich.id === neu.ich.id && neu.rev < stand.rev) return;
  stand = ergaenze(neu); vormerken();
  lager.setze('stand', stand);
  if (!lager.hole('gelesen-' + stand.ich.id)) lager.setze('gelesen-' + stand.ich.id, { ab: DEMO ? '' : new Date().toISOString() });
  zeichne();
}
let laeuft = false;
async function abgleich() {
  if (!token || !stand || laeuft || document.hidden) return;
  laeuft = true;
  try { await api('sync', { rev: stand.rev }); sendeSchlange(); } catch {} finally { laeuft = false; }
}
setInterval(abgleich, 45000);
document.addEventListener('visibilitychange', abgleich);
addEventListener('online', abgleich);

/* ---------- Warteschlange für Meldungen ohne Netz ---------- */
const speicher = {
  p: null,
  oeffne() {
    return this.p ||= new Promise((ok, nein) => {
      const r = indexedDB.open('hausmeister', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => ok(r.result); r.onerror = () => nein(r.error);
    });
  },
  async hole(k) {
    try {
      const d = await this.oeffne();
      return await new Promise((ok, nein) => { const r = d.transaction('kv').objectStore('kv').get(k); r.onsuccess = () => ok(r.result); r.onerror = () => nein(r.error); });
    } catch { return undefined; }
  },
  async setze(k, v) {
    try {
      const d = await this.oeffne();
      await new Promise((ok, nein) => { const t = d.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = ok; t.onerror = () => nein(t.error); });
    } catch {}
  }
};
const meine = () => stand ? schlange.filter(x => x.benutzer === stand.ich.id) : [];
async function sichereSchlange() { await speicher.setze('schlange', schlange.map(({ unterwegs, ...x }) => x)); }
async function inSchlange(eintrag) { schlange.push(eintrag); await sichereSchlange(); }
async function ausSchlange(id) { schlange = schlange.filter(x => x.id !== id); await sichereSchlange(); if (stand) zeichneListe(); }
/* Was ohne Netz erledigt oder am Status geändert wurde, zeigt die App schon vor der Übertragung an */
const VORHER = ['status', 'erledigtVon', 'erledigtAm', 'erledigtNotiz', 'ergebnis', 'zustand', 'zustandText', 'vorgemerkt'];
function vormerken() {
  for (const x of meine()) {
    const a = !x.unterwegs && x.aufgabe && stand.aufgaben.find(y => y.id === x.aufgabe);
    if (!a || a.status !== 'offen') continue;
    if (x.art === 'erledigt') Object.assign(a, { status: 'erledigt', erledigtVon: stand.ich.id, erledigtAm: x.req.am, erledigtNotiz: x.req.notiz || '', ergebnis: x.req.ergebnis || [], zustand: '', zustandText: '', vorgemerkt: true });
    if (x.art === 'zustand') Object.assign(a, { zustand: x.req.zustand, zustandText: x.req.text || '', vorgemerkt: true });
  }
}
async function merke(art, a, aktion, req) {
  const alt = {}; VORHER.forEach(k => alt[k] = a[k]);
  await inSchlange({ id: uuid(), benutzer: stand.ich.id, titel: a.titel, art, aufgabe: a.id, aktion, req, alt });
  vormerken(); lager.setze('stand', stand); zeichne();
}
// Nimmt eine vorgemerkte Meldung zurück: aus der Schlange und aus der Anzeige
async function verwirf(x) {
  if (!x) return;
  const a = x.aufgabe && stand && stand.aufgaben.find(y => y.id === x.aufgabe);
  if (a && x.alt && a.vorgemerkt) Object.assign(a, x.alt); // nur, wenn dort noch die Vormerkung steht und nicht schon der Stand vom Server
  await ausSchlange(x.id);
  if (stand) { vormerken(); lager.setze('stand', stand); zeichne(); }
}
let sendet = false;
async function sendeSchlange() {
  if (sendet || !token || !stand) return;
  sendet = true;
  try {
    for (const x of meine()) {
      x.unterwegs = true; // die Antwort des Servers gilt, nicht mehr die Vormerkung
      try { await api(x.aktion || 'aufgabeSpeichern', x.req, 90); }
      catch (e) {
        x.unterwegs = false;
        if (e.netz || !token) break; // später noch einmal versuchen
        melde(`„${x.titel}“ konnte nicht übertragen werden: ${e.message}`);
        await verwirf(x); continue;
      }
      await ausSchlange(x.id);
    }
  } finally { sendet = false; }
}

/* ---------- Datum und Text ---------- */
const TZ = 'Europe/Berlin';
const heute = () => new Date().toLocaleDateString('sv-SE', { timeZone: TZ });
const tag = s => new Date(s + 'T12:00:00Z').toLocaleDateString('de-DE', { timeZone: TZ, weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' });
const stempel = iso => {
  const d = new Date(iso), datum = d.toLocaleDateString('de-DE', { timeZone: TZ, day: '2-digit', month: '2-digit', year: 'numeric' });
  return datum + ', ' + d.toLocaleTimeString('de-DE', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }) + ' Uhr';
};
const wer = id => stand.benutzer.find(b => b.id === id)?.name || 'Unbekannt';
function rhythmus(w) {
  if (!w) return '';
  if (w.n === 1) return { tage: 'täglich', wochen: 'wöchentlich', monate: 'monatlich' }[w.einheit];
  return 'alle ' + w.n + ' ' + { tage: 'Tage', wochen: 'Wochen', monate: 'Monate' }[w.einheit];
}
function termin(a) {
  if (!a.faellig) return 'Ohne Termin';
  const h = heute();
  return (a.faellig === h ? 'Heute' : a.faellig === terminNr(h, 'tage', 1, 1) ? 'Morgen' : tag(a.faellig)) + (a.uhrzeit ? ', ' + a.uhrzeit + ' Uhr' : '');
}
const rang = a => (a.faellig || '9') + ' ' + (a.uhrzeit || '99'); // Reihenfolge nach Tag und Uhrzeit, Termine vor Aufgaben ohne Uhrzeit
const strecke = a => a.art === 'fahrt' && a.fahrt ? [a.fahrt.von, a.fahrt.nach].filter(Boolean).join(' → ') : '';
const karte = adresse => 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(adresse);
const istAdresse = t => /\d/.test(t || '') || /,/.test(t || ''); // „Klinik“ allein führt in der Karte nirgends hin
/* Termin als Kalenderdatei. Bei Fahrdiensten ohne Namen und Telefon: Kalender liegen oft in fremden Konten. */
function kalenderDatei(a) {
  const pad = n => String(n).padStart(2, '0'), utc = d => d.getUTCFullYear() + pad(d.getUTCMonth() + 1) + pad(d.getUTCDate()) + 'T' + pad(d.getUTCHours()) + pad(d.getUTCMinutes()) + '00Z';
  // Ortszeit Berlin in Weltzeit umrechnen, auch über die Zeitumstellung hinweg
  let t = Date.parse(a.faellig + 'T' + a.uhrzeit + ':00Z');
  for (let i = 0; i < 2; i++) {
    const wand = new Date(t).toLocaleString('sv-SE', { timeZone: TZ }).replace(' ', 'T') + 'Z';
    t -= Date.parse(wand) - Date.parse(a.faellig + 'T' + a.uhrzeit + ':00Z');
  }
  const text = v => String(v || '').replace(/\\/g, '\\\\').replace(/([;,])/g, '\\$1').replace(/\r?\n/g, '\\n'), fahrt = a.art === 'fahrt';
  const titel = fahrt ? 'Fahrdienst: Abholung' : a.titel, ort = fahrt ? a.fahrt?.von : a.ort;
  const mehr = fahrt ? (a.fahrt?.nach ? 'Ziel: ' + a.fahrt.nach + '. ' : '') + `Weitere Angaben stehen in der App „${appName()}“.` : a.beschreibung;
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Hausmeister-App//DE', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'BEGIN:VEVENT', 'UID:' + a.id + '@hausmeister-app', 'DTSTAMP:' + utc(new Date()),
    'DTSTART:' + utc(new Date(t)), 'DTEND:' + utc(new Date(t + 36e5)), 'SUMMARY:' + text(titel), ort ? 'LOCATION:' + text(ort) : '', mehr ? 'DESCRIPTION:' + text(mehr) : '',
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + text(titel), 'TRIGGER:-PT60M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].filter(Boolean).join('\r\n') + '\r\n';
}
const intern = () => stand.ich.rolle !== 'mitarbeiter';
const finde = id => stand.aufgaben.find(a => a.id === id) || archiv.find(a => a.id === id);
const alleAufgaben = () => stand.aufgaben.concat(archiv.filter(a => !stand.aufgaben.some(b => b.id === a.id)));
const ortVon = a => stand.orte.find(o => o.id === a.ortId) || (a.ort ? stand.orte.find(o => o.name.toLowerCase() === a.ort.toLowerCase()) : undefined);
const etageVon = a => ortVon(a)?.etage || '';
const zustandText = a => a.zustand === 'arbeit' ? 'In Arbeit' : a.zustand === 'wartet' ? 'Wartet' + (a.zustandText ? ': ' + a.zustandText : '') : a.zustand === 'extern' ? 'Firma meldet fertig' : '';
const fragenZu = id => stand.nachrichten.concat(archivFragen).filter(n => n.aufgabe === id).sort((a, b) => a.am < b.am ? -1 : 1);
/* Zuständig ist, wem die Aufgabe zugewiesen wurde. Ohne Zuweisung ist es der Hausmeister. */
const zustSelbst = (a, w) => a.fuer ? a.fuer === w.id : w.rolle === 'hausmeister';
const abwesend = (b, t) => !!b?.abwBis && b.abwBis >= (t || heute()) && (!b.abwVon || b.abwVon <= (t || heute()));
/* Wen ich heute vertrete: Für deren Aufgaben bin ich in dieser Zeit mit zuständig. */
const vertritt = () => stand.benutzer.filter(b => b.aktiv && b.id !== stand.ich.id && b.vertretung === stand.ich.id && abwesend(b));
const zustaendig = a => zustSelbst(a, stand.ich) || vertritt().some(x => zustSelbst(a, x));
/* Hinweis beim Zuweisen: Ist die Person (oder der Hausmeister) heute oder am Termin abwesend? */
function abwHinweis(fuer, datum) {
  const d = t => t.split('-').reverse().join('.'), wen = fuer ? stand.benutzer.filter(b => b.id === fuer) : stand.benutzer.filter(b => b.aktiv && b.rolle === 'hausmeister');
  const weg = wen.filter(b => abwesend(b) || (datum && abwesend(b, datum)));
  if (!weg.length || weg.length < wen.length) return ''; // solange ein Hausmeister da ist, ist jemand zuständig
  return weg.map(b => `${b.name} ist ${b.abwVon && b.abwVon > heute() ? 'vom ' + d(b.abwVon) + ' ' : ''}bis ${d(b.abwBis)} abwesend. ` +
    (b.vertretung && stand.benutzer.some(v => v.id === b.vertretung && v.aktiv) ? `Vertretung: ${wer(b.vertretung)}, in dieser Zeit mit zuständig.` : 'Eine Vertretung ist nicht eingetragen.')).join(' ');
}
const appName = () => stand?.einstellungen?.appName || lager.hole('appname', '') || 'Hausmeister';
const appLabel = () => appName() === 'Hausmeister' ? 'Hausmeister-App' : appName(); // auf Zetteln und in Kalendereinträgen
const gesehenFrage = {};
const darf = a => stand.ich.rolle === 'admin' || zustaendig(a); // Status setzen, rückfragen, erledigt melden
const fuerName = a => a.fuer ? wer(a.fuer) : 'Hausmeister';
/* Wem sich Aufgaben zuweisen lassen. Der Hausmeister steht als „Hausmeister“ in der Auswahl, mit Namen nur, wenn es mehrere gibt. */
function leute(auch) {
  const mehrere = stand.benutzer.filter(b => b.aktiv && b.rolle === 'hausmeister').length > 1;
  return stand.benutzer.filter(b => (b.aktiv && b.ausfuehrend && (b.rolle !== 'hausmeister' || mehrere)) || (auch && b.id === auch)).sort((x, y) => x.name.localeCompare(y.name, 'de'));
}
const fuerWahl = wert => `<option value="">Hausmeister</option>` + leute(wert).map(b => `<option value="${esc(b.id)}"${b.id === wert ? ' selected' : ''}>${esc(b.name)}${abwesend(b) ? ' (abwesend)' : ''}</option>`).join('');
const darfFragen = a => darf(a) && a.erstelltVon !== stand.ich.id;
const darfSchreiben = a => darf(a) || (a.erstelltVon === stand.ich.id && fragenZu(a.id).length > 0);
function neueFragen(a) {
  const ich = stand.ich, g = lager.hole('gelesen-' + ich.id, {}), alle = fragenZu(a.id);
  if (!zustaendig(a) && a.erstelltVon !== ich.id && !alle.some(n => n.von === ich.id)) return 0;
  return alle.filter(n => n.von !== ich.id && n.am > (g[a.id] || g.ab || '')).length;
}
function alsGelesen(id) {
  const letzte = fragenZu(id).at(-1), k = 'gelesen-' + stand.ich.id, g = lager.hole(k, {});
  if (letzte && g[id] !== letzte.am) { g[id] = letzte.am; lager.setze(k, g); }
}
function ampel(x) {
  if (!x.naechste) return ['', 'Kein Termin eingetragen'];
  const t = Math.round((Date.parse(x.naechste) - Date.parse(heute())) / 864e5);
  if (t < 0) return ['rot', `Überfällig seit ${-t} ${t === -1 ? 'Tag' : 'Tagen'}`];
  if (t <= 30) return ['gelb', t === 0 ? 'Heute fällig' : `Fällig in ${t} ${t === 1 ? 'Tag' : 'Tagen'}`];
  return ['gut', 'Nächste Wartung ' + tag(x.naechste)];
}

/* ---------- Meldungen ---------- */
let uhrMeldung;
function melde(text, knopf, tun) {
  const m = $('#meldung'); clearTimeout(uhrMeldung);
  m.innerHTML = '<span></span>' + (knopf ? '<button type="button"></button>' : '');
  m.firstChild.textContent = text; m.hidden = false;
  if (knopf) { m.lastChild.textContent = knopf; m.lastChild.onclick = () => { m.hidden = true; tun(); }; }
  uhrMeldung = setTimeout(() => m.hidden = true, knopf ? 8000 : 4500);
}
function frage(text, ja, harmlos) {
  const d = $('#frage'), k = $('[value=ja]', d); $('p', d).textContent = text; k.textContent = ja; k.className = harmlos ? 'knopf' : 'gefahr'; d.returnValue = 'nein'; d.showModal();
  return new Promise(f => d.addEventListener('close', () => f(d.returnValue === 'ja'), { once: true }));
}
$('#frage').addEventListener('click', e => { if (e.target.value) $('#frage').close(e.target.value); });
$('#grossbild button').onclick = () => $('#grossbild').close();
$('#info button').onclick = () => $('#info').close();
/* Fragt die eigene PIN in einem Fenster ab. Ergebnis: die PIN oder null bei Abbruch. */
function fragePin(hinweis) {
  let d = $('#pinfrage');
  if (!d) {
    d = document.createElement('dialog'); d.id = 'pinfrage';
    d.innerHTML = '<form method="dialog" style="gap:12px"><h3>Bitte Deine PIN eingeben</h3><p class="klein">Diese Änderung schafft oder ändert einen Administrator-Zugang. Zur Sicherheit fragt die App dafür noch einmal nach Deiner PIN.</p>' +
      '<p class="fehler" role="alert"></p><input type="password" inputmode="numeric" autocomplete="off" maxlength="12" aria-label="Deine PIN" required>' +
      '<div class="reihe" style="justify-content:flex-end;margin:0"><button type="button" class="zweit" value="nein">Abbrechen</button><button class="knopf" value="ja">Bestätigen</button></div></form>';
    document.body.append(d);
    $('[value=nein]', d).onclick = () => d.close('nein');
  }
  const feld = $('input', d); feld.value = ''; $('.fehler', d).textContent = hinweis || ''; d.returnValue = 'nein'; d.showModal(); feld.focus();
  return new Promise(f => d.addEventListener('close', () => f(d.returnValue === 'ja' && feld.value ? feld.value : null), { once: true }));
}
/* Aufruf, für den der Server die eigene PIN verlangen kann: Dann fragt die App nach und wiederholt ihn. */
async function apiMitPin(aktion, daten, sekunden) {
  let eigenePin, hinweis = '';
  for (;;) {
    try { return await api(aktion, { ...daten, eigenePin }, sekunden); }
    catch (e) { if (e.code !== 'PIN') throw e; hinweis = eigenePin === undefined ? '' : e.message; }
    eigenePin = await fragePin(hinweis);
    if (eigenePin === null) throw new Error('Abgebrochen. Es wurde nichts geändert.');
  }
}
async function mitKnopf(knopf, fn) {
  if (knopf?.disabled) return;
  if (knopf) knopf.disabled = true;
  try { await fn(); } catch (e) { melde(e.message); } finally { if (knopf) knopf.disabled = false; }
}

/* ---------- Fotos ---------- */
function ladeFoto(id, link) {
  if (!fotoPuffer.has(id)) {
    const p = (link ? ruf({ aktion: 'externFoto', link, id }).then(r => { if (!r.ok) throw new Error(r.fehler); return r; }) : api('foto', { id }))
      .then(r => 'data:image/jpeg;base64,' + r.jpeg);
    fotoPuffer.set(id, p); p.catch(() => fotoPuffer.delete(id));
  }
  return fotoPuffer.get(id);
}
/* Kleine Vorschaubilder für die Liste. Sie werden gebündelt geladen und bleiben auf dem Gerät, auch für die Zeit ohne Netz. */
let vorschau = {}, vorschauLaedt = false, vorschauBereit = null;
const vorschauPause = {}; // nach einem Fehler nicht bei jedem Neuzeichnen erneut versuchen
const vorschauFoto = a => (a.status === 'erledigt' && a.erledigtFotos?.[0]) || a.fotos[0] || '';
async function mini(src) {
  const i = new Image(); i.src = src; await i.decode();
  const s = Math.min(1, 240 / Math.max(i.naturalWidth, i.naturalHeight)), c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(i.naturalWidth * s)); c.height = Math.max(1, Math.round(i.naturalHeight * s));
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(i, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', .7);
}
function setzeVorschau() {
  document.querySelectorAll('#liste [data-vorschau]').forEach(k => { const s = vorschau[k.dataset.vorschau]; if (s && !k.firstChild) { const i = new Image(); i.alt = ''; i.src = s; k.append(i); } });
}
async function ladeVorschauen() {
  if (vorschauLaedt) return;
  vorschauLaedt = true;
  const ich = stand?.ich.id;
  try {
    await (vorschauBereit ||= speicher.hole('vorschau').then(v => { if (v && v.ich === ich) vorschau = { ...v.bilder, ...vorschau }; }));
    setzeVorschau();
    for (;;) {
      const ids = [...new Set([...document.querySelectorAll('#liste [data-vorschau]')].map(k => k.dataset.vorschau))].filter(f => !vorschau[f] && !(vorschauPause[f] > Date.now())).slice(0, 12);
      if (!ids.length || navigator.onLine === false) break;
      ids.forEach(f => vorschauPause[f] = Date.now() + 60000);
      let r = {};
      try { r = (await api('vorschau', { ids })).bilder || {}; } catch (e) { if (e.netz) break; }
      for (const f of ids) {
        try { const b = await mini(r[f] || await ladeFoto(f)); if (stand?.ich.id !== ich) return; vorschau[f] = b; } catch { /* später erneut */ }
      }
      setzeVorschau();
      // Nur behalten, was noch zu einer Aufgabe gehört
      const da = new Set(alleAufgaben().map(vorschauFoto));
      Object.keys(vorschau).forEach(f => { if (!da.has(f)) delete vorschau[f]; });
      await speicher.setze('vorschau', { ich, bilder: vorschau });
    }
  } finally { vorschauLaedt = false; }
}
const bilder = (ids, was) => (ids || []).length ? `<div class="fotos block">${ids.map(f => `<button type="button" class="bild" data-foto="${esc(f)}" aria-label="${was} vergrößern">Lädt</button>`).join('')}</div>` : '';
function fuelleBilder(w, link) {
  w.querySelectorAll('[data-foto]').forEach(k => ladeFoto(k.dataset.foto, link).then(src => {
    k.innerHTML = '<img alt="Foto zur Aufgabe">'; k.firstChild.src = src;
    k.onclick = () => { $('#grossbild img').src = src; $('#grossbild').showModal(); };
  }).catch(() => k.textContent = 'Nicht geladen'));
}
/* Verkleinert auf höchstens 1600 Pixel; entfernt dabei auch Standortdaten aus dem Bild */
async function verkleinere(datei) {
  const url = URL.createObjectURL(datei);
  try {
    const i = new Image(); i.src = url; await i.decode();
    const s = Math.min(1, 1600 / Math.max(i.naturalWidth, i.naturalHeight)), c = document.createElement('canvas');
    c.width = Math.round(i.naturalWidth * s); c.height = Math.round(i.naturalHeight * s);
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(i, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', .78).split(',')[1];
  } finally { URL.revokeObjectURL(url); }
}
async function nimmFotos(input, liste, max) {
  const dateien = [...input.files]; input.value = '';
  for (const d of dateien) {
    if (liste.length >= max) { melde(`Höchstens ${max} Fotos.`); break; }
    try { const jpeg = await verkleinere(d); if (liste.length < max) liste.push({ jpeg }); }
    catch { melde('Dieses Bild kann nicht gelesen werden.'); }
  }
}
function zeigeMini(w, liste) {
  if (!w) return;
  w.innerHTML = ''; w.hidden = !liste.length;
  liste.forEach((x, i) => {
    const d = document.createElement('div'); d.className = 'bild';
    d.innerHTML = '<img alt="Ausgewähltes Foto"><button type="button" class="weg" aria-label="Foto entfernen">✕</button>';
    (x.id ? ladeFoto(x.id) : Promise.resolve('data:image/jpeg;base64,' + x.jpeg)).then(s => d.firstChild.src = s, () => {});
    d.lastChild.onclick = () => { liste.splice(i, 1); zeigeMini(w, liste); };
    w.append(d);
  });
}

/* ---------- Anmeldung ---------- */
function abgemeldet(text) {
  token = ''; stand = null; formular = null; entwuerfe = {}; archiv = []; archivFragen = []; archivWeiter = true; sicht = letztesBlatt = ''; fotoPuffer.clear();
  vorschau = {}; vorschauBereit = null; Object.keys(vorschauPause).forEach(k => delete vorschauPause[k]); speicher.setze('vorschau', null);
  lager.weg('token'); lager.weg('stand');
  if (istExtern()) return;
  document.body.classList.remove('offen'); $('#blatt').innerHTML = '';
  $('#arbeit').hidden = $('#kontoknopf').hidden = $('#extern').hidden = true;
  $('#lage').textContent = 'Aufgaben rund ums Gebäude';
  const w = $('#anmeldung'); w.hidden = false;
  w.innerHTML = `<form id="anmeldeform"><h2>Anmelden</h2>
    <label>Name<input id="a-name" autocomplete="username" autocapitalize="words" required></label>
    <label>PIN<input id="a-pin" type="password" inputmode="numeric" autocomplete="current-password" required></label>
    <p class="fehler" role="alert">${esc(text)}</p><button class="knopf">Anmelden</button>
    <button type="button" class="linkknopf" id="a-vergessen" style="justify-self:start">PIN vergessen?</button></form>` +
    (DEMO ? `<div class="demo"><h3>Demo ausprobieren als</h3><div class="reihe">${DEMO_NUTZER.map(n => `<button type="button" class="zweit" data-demo="${n[1]}">${n[3] || ROLLE[n[0]]}</button>`).join('')}</div></div>`
      : '<p class="klein" style="margin-top:20px">Name und Start-PIN bekommst Du vom Administrator.</p>') + (installKnopf() && `<div class="reihe">${installKnopf()}</div>`);
  $('#anmeldeform').onsubmit = e => { e.preventDefault(); anmelden($('#a-name').value, $('#a-pin').value, e.submitter); };
  w.querySelectorAll('[data-demo]').forEach(k => k.onclick = () => anmelden(k.dataset.demo, DEMO_PIN, k));
  $('#a-vergessen').onclick = () => zeigeVergessen($('#a-name').value);
}
/* PIN vergessen: Link per E-Mail anfordern. Die Antwort verrät nicht, ob es den Namen gibt. */
function zeigeVergessen(name) {
  const w = $('#anmeldung');
  w.innerHTML = `<form id="vergessenform"><h2>PIN vergessen</h2><p>Gib Deinen Namen ein. Ist für Dich eine E-Mail-Adresse hinterlegt, bekommst Du einen Link, über den Du eine neue PIN festlegst.</p>
    <label>Name<input id="v-name" autocomplete="username" autocapitalize="words" required value="${esc(name)}"></label>
    <p class="fehler" role="alert"></p><div class="reihe" style="margin:0"><button class="knopf">Link anfordern</button><button type="button" class="zweit" id="v-ab">Zurück</button></div>
    <p class="klein">Ohne hinterlegte E-Mail-Adresse hilft ein Administrator: Er erzeugt unter „Benutzer“ eine neue Start-PIN.</p></form>`;
  $('#v-ab').onclick = () => abgemeldet('');
  $('#vergessenform').onsubmit = async e => {
    e.preventDefault(); const k = e.submitter, f = $('#vergessenform .fehler'); f.textContent = ''; k.disabled = true;
    try {
      const r = await ruf({ aktion: 'pinVergessen', name: $('#v-name').value });
      if (!r.ok) throw new Error(r.fehler);
      w.innerHTML = `<div id="vergessenfertig"><h2>Sieh in Dein Postfach</h2><p>${DEMO ? 'In der Demo werden keine E-Mails verschickt.' : 'Wenn für diesen Namen eine E-Mail-Adresse hinterlegt ist, ist der Link jetzt unterwegs. Er gilt 60 Minuten.'}</p>
        <p class="klein" style="margin-top:8px">Nichts angekommen? Sieh im Spam-Ordner nach oder wende Dich an einen Administrator.</p><div class="reihe"><button type="button" class="knopf" id="v-ab">Zur Anmeldung</button></div></div>`;
      $('#v-ab').onclick = () => abgemeldet('');
    } catch (x) { f.textContent = x.message; k.disabled = false; }
  };
  $('#v-name').focus();
}
/* Link aus der E-Mail: neue PIN festlegen und gleich angemeldet sein */
function zeigeNeuePin() {
  const code = location.hash.slice(5);
  abgemeldet('');
  $('#lage').textContent = 'Neue PIN festlegen';
  const w = $('#anmeldung');
  w.innerHTML = `<form id="neuepin"><h2>Neue PIN festlegen</h2><p>Mit Deiner PIN werden Einträge Dir zugeordnet. Gib sie nicht weiter.</p>
    <label>Neue PIN<small>6 bis 12 Ziffern</small><input id="p-neu" type="password" inputmode="numeric" autocomplete="new-password" required></label>
    <label>Neue PIN wiederholen<input id="p-zwei" type="password" inputmode="numeric" autocomplete="new-password" required></label><p class="fehler" role="alert"></p>
    <div class="reihe" style="margin:0"><button class="knopf">Speichern und anmelden</button><button type="button" class="zweit" id="np-ab">Zur Anmeldung</button></div></form>`;
  const weg = () => history.replaceState(null, '', location.pathname + location.search);
  $('#np-ab').onclick = () => { weg(); abgemeldet(''); };
  $('#neuepin').onsubmit = async e => {
    e.preventDefault(); const k = e.submitter, f = $('#neuepin .fehler'); f.textContent = '';
    if ($('#p-neu').value !== $('#p-zwei').value) { f.textContent = 'Die beiden PINs sind verschieden.'; return; }
    k.disabled = true;
    try {
      const r = await ruf({ aktion: 'pinNeuSetzen', code, neu: $('#p-neu').value });
      if (!r.ok) throw new Error(r.fehler);
      weg(); token = r.token; lager.setze('token', token); uebernimm(r.stand); melde('Deine neue PIN ist gespeichert.');
    } catch (x) { f.textContent = x.message; k.disabled = false; }
  };
}
/* QR-Code vom Zugangszettel: Name und Start-PIN stehen hinter dem #. Sie werden sofort aus der Adresse entfernt. */
async function nutzeZugang() {
  const t = location.hash.slice(7), i = t.indexOf('-'), pin = t.slice(0, i);
  let name = ''; try { name = decodeURIComponent(t.slice(i + 1)); } catch {}
  history.replaceState(null, '', location.pathname + location.search);
  if (i < 1 || !name) return start();
  if (token && stand) {
    zeichne();
    if (stand.ich.name.toLowerCase() === name.toLowerCase() || !await frage(`Du bist als ${stand.ich.name} angemeldet. Abmelden und als ${name} anmelden?`, 'Wechseln', true)) return;
    try { await api('abmelden'); } catch {}
  }
  abgemeldet('');
  $('#a-name').value = name; $('#a-pin').value = pin;
  anmelden(name, pin, $('#anmeldeform .knopf'));
}
async function anmelden(name, pin, knopf) {
  const f = $('#anmeldung .fehler'); f.textContent = ''; knopf.disabled = true;
  try {
    token = '';
    const r = await ruf({ aktion: 'anmelden', name, pin });
    if (!r.ok) throw new Error(r.fehler);
    token = r.token; lager.setze('token', token);
    if (r.pinNeu) zeigePinPflicht(); else uebernimm(r.stand);
  } catch (e) { f.textContent = e.message; } finally { knopf.disabled = false; }
}
const pinFelder = altText => `<label>${altText}<input id="p-alt" type="password" inputmode="numeric" autocomplete="current-password" required></label>
  <label>Neue PIN<small>6 bis 12 Ziffern</small><input id="p-neu" type="password" inputmode="numeric" autocomplete="new-password" required></label>
  <label>Neue PIN wiederholen<input id="p-zwei" type="password" inputmode="numeric" autocomplete="new-password" required></label><p class="fehler" role="alert"></p>`;
function pinForm(form, fertig) {
  form.onsubmit = async e => {
    e.preventDefault(); const f = $('.fehler', form), k = e.submitter; f.textContent = '';
    if ($('#p-neu').value !== $('#p-zwei').value) { f.textContent = 'Die beiden neuen PINs sind verschieden.'; return; }
    k.disabled = true;
    try { await api('pinAendern', { alt: $('#p-alt').value, neu: $('#p-neu').value }); fertig(); }
    catch (x) { f.textContent = x.message; } finally { k.disabled = false; }
  };
}
function zeigePinPflicht() {
  $('#arbeit').hidden = $('#kontoknopf').hidden = true; document.body.classList.remove('offen');
  $('#lage').textContent = 'Eigene PIN festlegen';
  const w = $('#anmeldung'); w.hidden = false;
  w.innerHTML = `<form id="pinpflicht"><h2>Eigene PIN festlegen</h2><p>Mit Deiner PIN werden Einträge Dir zugeordnet. Gib sie nicht weiter.</p>${pinFelder('Start-PIN')}<button class="knopf">Speichern</button></form>`;
  pinForm($('#pinpflicht'), () => melde('Deine PIN ist gespeichert.'));
}

/* ---------- Liste ---------- */
function zeichne() {
  if (!stand || istExtern()) return;
  $('#anmeldung').hidden = $('#extern').hidden = true; $('#anmeldung').innerHTML = '';
  $('#arbeit').hidden = $('#kontoknopf').hidden = false;
  $('#kontoknopf').textContent = stand.ich.name;
  // Name der App: im Kopf, beim nächsten Start schon vor der Anmeldung und für die Push-Nachricht
  const name = appName();
  if (lager.hole('appname', '') !== name) { lager.setze('appname', name); try { caches.open('hm-einstellung').then(c => c.put('appname', new Response(name))).catch(() => {}); } catch {} }
  if ($('#kopf h1')) $('#kopf h1').textContent = name;
  zeichneListe(); zeichneBlatt();
}
function zeichneListe() {
  const h = heute(), offen = stand.aufgaben.filter(a => a.status === 'offen');
  const spaet = offen.filter(a => a.faellig && a.faellig < h).length;
  $('#lage').textContent = `${offen.length} offen` + (spaet ? `, ${spaet} überfällig` : '');
  const aus = !!stand.ich.ausfuehrend, admin = stand.ich.rolle === 'admin';
  if (!filter || (filter === 'tag' && !intern() && !aus) || (filter === 'meine' && !aus)) filter = aus && !admin ? 'tag' : 'offen';
  $('[data-filter=tag]').hidden = !intern() && !aus;
  $('[data-filter=meine]').hidden = !aus;
  document.querySelectorAll('[data-filter]').forEach(k => k.setAttribute('aria-pressed', !nurUngelesen && k.dataset.filter === filter));
  const bereiche = [...new Set([...stand.einstellungen.bereiche, ...stand.aufgaben.map(a => a.bereich).filter(Boolean)])];
  const bw = $('#bereichwahl'), wahl = '<option value="">Alle Bereiche</option>' + bereiche.map(b => `<option>${esc(b)}</option>`).join('');
  if (!bereiche.includes(bereich)) bereich = '';
  if (bw.dataset.stand !== wahl) { bw.innerHTML = wahl; bw.dataset.stand = wahl; }
  bw.hidden = !bereiche.length; bw.value = bereich;
  // Administratoren können die Liste auf eine zuständige Person einschränken ("-" steht für den Hausmeister)
  const pw = $('#personwahl'), wem = [...new Set(stand.aufgaben.map(a => a.fuer).filter(Boolean).concat(leute().map(b => b.id)))].map(id => [id, wer(id)]).sort((x, y) => x[1].localeCompare(y[1], 'de'));
  const pwahl = '<option value="">Alle Personen</option><option value="-">Hausmeister</option>' + wem.map(([id, n]) => `<option value="${esc(id)}">${esc(n)}</option>`).join('');
  if (!admin || !wem.length || (person && person !== '-' && !wem.some(x => x[0] === person))) person = '';
  if (pw.dataset.stand !== pwahl) { pw.innerHTML = pwahl; pw.dataset.stand = pwahl; }
  pw.hidden = !admin || !wem.length; pw.value = person;

  const mitNeuen = stand.aufgaben.filter(a => neueFragen(a)), u = $('#ungelesen');
  if (!mitNeuen.length) nurUngelesen = false;
  u.hidden = !mitNeuen.length;
  document.title = (mitNeuen.length ? `(${mitNeuen.length}) ` : '') + (appName() === 'Hausmeister' ? 'Hausmeister-Aufgaben' : appName());
  delete u.dataset.id;
  if (nurUngelesen) u.textContent = 'Wieder alle Aufgaben anzeigen';
  else if (mitNeuen.length === 1) {
    const a = mitNeuen[0], n = fragenZu(a.id).filter(x => x.von !== stand.ich.id).at(-1);
    u.innerHTML = `<span><strong>${a.erstelltVon === n.von ? 'Antwort' : 'Rückfrage'} von ${esc(wer(n.von))}</strong><br>${esc(a.titel)}: ${esc(n.text)}</span><span class="tu">${a.erstelltVon === stand.ich.id ? 'Antworten' : 'Ansehen'}</span>`;
    u.dataset.id = a.id;
  } else u.textContent = `Neue Nachrichten zu ${mitNeuen.length} Aufgaben anzeigen`;

  const q = $('#suche').value.trim().toLowerCase();
  let l = nurUngelesen ? mitNeuen : filter === 'alle' ? alleAufgaben() : offen;
  // „Meine“ zeigt, wofür ich zuständig bin. „Heute“ ist der eigene Tagesplan; nur Administratoren sehen dort den Tag aller.
  if (!nurUngelesen && (filter === 'meine' || (filter === 'tag' && !admin))) l = l.filter(zustaendig);
  if (bereich) l = l.filter(a => a.bereich === bereich);
  if (person) l = l.filter(a => (a.fuer || '-') === person);
  if (q) l = l.filter(a => [a.titel, a.ort, a.beschreibung, a.bereich, a.fahrt?.gast, a.fahrt?.von, a.fahrt?.nach, wer(a.erstelltVon), a.erledigtVon && wer(a.erledigtVon), fuerName(a)].join(' ').toLowerCase().includes(q));
  const o = l.filter(a => a.status === 'offen');
  o.sort((a, b) => rang(a) < rang(b) ? -1 : rang(a) > rang(b) ? 1 : b.dringend - a.dringend || (a.erstelltAm < b.erstelltAm ? -1 : 1));
  let gruppen;
  if (filter === 'tag' && !nurUngelesen) {
    // Mein Tag: alles, was heute ansteht, von oben nach unten durchs Haus
    const dran = o.filter(a => (a.faellig && a.faellig <= h) || a.dringend || a.zustand === 'arbeit' || a.zustand === 'extern').sort((a, b) => b.dringend - a.dringend);
    // Termine mit Uhrzeit stehen oben in der Reihenfolge des Tages, die nächsten Tage als Vorschau unten
    const jetzt = dran.filter(a => a.uhrzeit && a.faellig === h).sort((a, b) => a.uhrzeit < b.uhrzeit ? -1 : 1), rest = dran.filter(a => !jetzt.includes(a)), woche = terminNr(h, 'tage', 1, 7);
    const frei = o.filter(a => !dran.includes(a)).sort((a, b) => (a.zustand === 'wartet') - (b.zustand === 'wartet')); // sonst bleibt die Reihenfolge von oben
    gruppen = [['Termine heute', jetzt], ...[...ETAGEN, ''].map(e => [e || 'Ohne Stockwerk', rest.filter(a => etageVon(a) === e)]),
      // Danach die Arbeit für freie Zeit: erst alles ohne Termin (Ältestes zuerst, Wartendes ans Ende), dann was sich vorziehen lässt.
      // Serien nicht: Vorzeitig erledigt würde sich ihr Rhythmus verschieben.
      [dran.length ? 'Ohne Termin, wenn Zeit ist' : 'Ohne Termin, jetzt möglich', frei.filter(a => !a.faellig)],
      ['Kann vorgezogen werden', frei.filter(a => a.faellig && !a.uhrzeit && !a.wiederholung && a.faellig <= woche)],
      ['Termine der nächsten 7 Tage', o.filter(a => a.uhrzeit && a.faellig > h && a.faellig <= woche && !dran.includes(a))]];
  } else {
    const woche = terminNr(h, 'tage', 1, 7);
    const fertig = l.filter(a => a.status === 'erledigt').sort((a, b) => a.erledigtAm < b.erledigtAm ? 1 : -1);
    gruppen = [['Überfällig', o.filter(a => a.faellig && a.faellig < h), 'rot'], ['Heute', o.filter(a => a.faellig === h)],
      ['Nächste 7 Tage', o.filter(a => a.faellig > h && a.faellig <= woche)], ['Ohne Termin', o.filter(a => !a.faellig)],
      ['Später', o.filter(a => a.faellig > woche)], ['Erledigt', fertig]];
  }
  gruppen = gruppen.filter(g => g[1].length);
  const warten = meine();
  const leer = q ? 'Keine Aufgabe passt zur Suche.' : filter === 'tag' ? 'Für heute steht nichts an.' : filter === 'meine' ? 'Dir ist gerade nichts zugewiesen.' : filter === 'offen' ? 'Keine offenen Aufgaben.' : 'Noch keine Aufgaben. Trag die erste ein.';
  $('#liste').innerHTML =
    (warten.length ? `<h2 class="gruppe"><span>Wartet auf Übertragung</span><span>${warten.length}</span></h2><ul>${warten.map(x => `<li class="zeile"><span class="wartet"><strong>${x.art === 'erledigt' ? 'Erledigt: ' : x.art === 'zustand' ? 'Status: ' : ''}${esc(x.titel)}</strong><span class="klein">Wird gesendet, sobald wieder Netz da ist.</span></span><button type="button" class="zweit fragen" data-verwerfen="${esc(x.id)}">Verwerfen</button></li>`).join('')}</ul>` : '') +
    (gruppen.map(([t, x, k]) => `<h2 class="gruppe ${k || ''}"><span>${t}</span><span>${x.length}</span></h2><ul>${x.map(zeile).join('')}</ul>`).join('') || (warten.length ? '' : `<p class="leer">${leer}</p>`)) +
    (filter === 'alle' && !nurUngelesen && !q && archivWeiter ? '<button type="button" class="zweit" data-archiv style="margin-top:16px">Ältere Aufgaben aus dem Archiv laden</button>' : '');
  ladeVorschauen();
}
function zeile(a) {
  const neu = neueFragen(a), zu = a.status === 'erledigt', n = fragenZu(a.id).length, rund = (a.punkte || []).length, zs = zu ? '' : zustandText(a);
  const infos = [a.ort, strecke(a), zu ? '' : termin(a), rhythmus(a.wiederholung), rund ? `Rundgang mit ${rund} Punkten` : '', (a.teile || []).length ? `${a.teile.filter(x => x.ok).length} von ${a.teile.length} Teilaufgaben` : '',
    a.fotos.length ? (a.fotos.length === 1 ? '1 Foto' : a.fotos.length + ' Fotos') : '', n ? (n === 1 ? '1 Rückfrage' : n + ' Rückfragen') : ''].filter(Boolean);
  const bild = vorschauFoto(a), fragen = !zu && darfFragen(a) ? `<button type="button" class="zweit fragen" data-fragen="${esc(a.id)}" aria-label="Rückfrage zu ${esc(a.titel)}">Rückfrage</button>` : '';
  const marken = (a.dringend && !zu ? '<span class="marke">Dringend</span> ' : '') + (a.art === 'fahrt' ? '<span class="marke ruhig">Fahrdienst</span> ' : '') + (zs ? `<span class="marke ruhig">${esc(zs)}</span> ` : '') + (a.vorgemerkt ? '<span class="marke ruhig">Wird noch gesendet</span> ' : '') +
    (neu ? `<span class="marke">${a.erstelltVon === stand.ich.id ? 'Neue Rückfrage' : 'Neue Nachricht'}</span>` : '');
  const haken = zu ? `<span class="haken zu"><i>${HAKEN}</i></span>` : !darf(a) ? ''
    : rund ? `<a class="haken" href="#aufgabe-${esc(a.id)}" aria-label="Rundgang ${esc(a.titel)} öffnen"><i></i></a>`
    : `<button type="button" class="haken" data-erledigen="${esc(a.id)}" aria-label="${esc(a.titel)} als erledigt melden"><i></i></button>`;
  return `<li class="zeile ${sicht === 'aufgabe-' + a.id ? 'aktiv' : ''}">${haken}<a href="#aufgabe-${esc(a.id)}"><strong>${esc(a.titel)}</strong><span class="klein">${esc(infos.join(' · '))}</span>` +
    (zu ? `<span class="fertig">Erledigt ${esc(stempel(a.erledigtAm))}, ${esc(wer(a.erledigtVon))}</span>` : `<span class="klein">Von ${esc(wer(a.erstelltVon))}${a.fuer ? ' · Für ' + (a.fuer === stand.ich.id ? 'Dich' : esc(wer(a.fuer))) : ''}</span>`) +
    (marken ? `<span>${marken}</span>` : '') + '</a>' +
    (bild || fragen ? `<div class="rechts">${bild ? `<button type="button" class="vorschau" data-vorschau="${esc(bild)}" aria-label="Foto zu ${esc(a.titel)} vergrößern">${vorschau[bild] ? `<img alt="" src="${vorschau[bild]}">` : ''}</button>` : ''}${fragen}</div>` : '') + '</li>';
}
$('#links').addEventListener('click', e => {
  const z = s => e.target.closest(s), f = z('[data-filter]'), k = z('[data-erledigen]'), fr = z('[data-fragen]'), u = z('#ungelesen'), v = z('[data-verwerfen]'), ar = z('[data-archiv]');
  if (f) { filter = f.dataset.filter; nurUngelesen = false; lager.setze('filter', filter); zeichneListe(); }
  if (k) erledige(k.dataset.erledigen, k);
  if (fr) zurFrage(fr.dataset.fragen);
  const vb = z('[data-vorschau]');
  if (vb) mitKnopf(vb, async () => { const src = await ladeFoto(vb.dataset.vorschau); $('#grossbild img').src = src; if (!$('#grossbild').open) $('#grossbild').showModal(); });
  if (u) { if (u.dataset.id) zurFrage(u.dataset.id); else { nurUngelesen = !nurUngelesen; zeichneListe(); } }
  if (v) frage('Diese noch nicht gesendete Meldung verwerfen?', 'Verwerfen').then(ja => ja && verwirf(schlange.find(x => x.id === v.dataset.verwerfen)));
  if (ar) mitKnopf(ar, async () => {
    const r = await api('archiv', { vor: archiv.length ? archiv.at(-1).erledigtAm : undefined });
    archiv.push(...r.aufgaben); archivFragen.push(...r.nachrichten); archivWeiter = r.weiter;
    if (!r.aufgaben.length) melde('Im Archiv liegen keine älteren Aufgaben.');
    zeichneListe();
  });
});
$('#suche').addEventListener('input', () => stand && zeichneListe());
$('#bereichwahl').addEventListener('change', e => { bereich = e.target.value; lager.setze('bereich', bereich); zeichneListe(); });
$('#personwahl').addEventListener('change', e => { person = e.target.value; lager.setze('person', person); zeichneListe(); });
function raeumeAuf(id) {
  delete pruefung[id]; delete abschluss[id];
  Object.keys(merk).forEach(k => { if (k.endsWith('-' + id)) delete merk[k]; });
}
const erledige = (id, knopf) => mitKnopf(knopf, async () => {
  const a = finde(id), daten = { id }, ab = abschluss[id], teilOffen = (a.teile || []).filter(x => !x.ok).length;
  if (teilOffen && !await frage(`Noch ${teilOffen === 1 ? '1 Teilaufgabe' : teilOffen + ' Teilaufgaben'} offen. Trotzdem als erledigt melden?`, 'Erledigt melden', true)) return;
  if ((a.punkte || []).length) daten.ergebnis = (pruefung[id] || []).map((x, i) => ({ ok: x.ok, notiz: merk[`p${i}-${id}`] || '' }));
  else if (ab?.auf) { daten.notiz = merk['notiz-' + id] || ''; daten.fotos = ab.fotos; }
  try { await api('erledigen', daten, 90); }
  catch (e) {
    if (!e.netz || !stand.aufgaben.includes(a)) throw e;
    // Ohne Netz, zum Beispiel im Keller: vormerken, es zählt der Zeitpunkt jetzt
    await merke('erledigt', a, 'erledigen', { ...daten, am: new Date().toISOString() });
    raeumeAuf(id);
    return melde('Kein Netz. Die Meldung ist vorgemerkt und wird gesendet, sobald wieder Verbindung besteht.');
  }
  raeumeAuf(id);
  const neu = finde(id), f = neu && stand.aufgaben.find(x => x.id === neu.folge), maengel = (neu?.ergebnis || []).filter(x => !x.ok).length;
  melde(maengel ? `Rundgang abgeschlossen. ${maengel === 1 ? 'Aus 1 Mangel wurde eine Aufgabe' : 'Aus ' + maengel + ' Mängeln wurden Aufgaben'}.`
    : f ? `Erledigt. Nächster Termin: ${tag(f.faellig)}` : 'Als erledigt gemeldet.', 'Rückgängig', () => mitKnopf(null, () => api('wiederOeffnen', { id })));
});

/* ---------- Rechtes Blatt ---------- */
function zurFrage(id) {
  const da = () => { const t = $('#fragetext'); if (t) { t.scrollIntoView({ block: 'center' }); t.focus(); } };
  if (location.hash === '#aufgabe-' + id) return da();
  location.hash = 'aufgabe-' + id; zeichneBlatt(); zeichneListe(); da();
}
function geheZu(ziel) { location.replace('#' + ziel); }
const zurueck = (t, ziel) => `<div class="oben${t ? '' : ' nurklein'}"><a href="#${ziel || 'liste'}" class="knopf zweit">${t || 'Zur Liste'}</a></div>`;
const kopf = (titel, ziel, rechts) => `<div class="oben nichtdrucken"><a href="#${ziel}" class="knopf zweit">Zurück</a>${rechts || ''}</div><h2 style="margin-bottom:14px">${titel}</h2>`;
$('#blatt').addEventListener('input', e => { const k = e.target.dataset.m; if (k) merk[k] = e.target.value; });
document.addEventListener('click', e => { if (e.target.closest('[data-drucken]')) window.print(); });
const druckKnopf = () => ALS_APP ? '<button type="button" class="zweit nichtdrucken" data-drucken>Drucken oder als PDF sichern</button>' : '<p class="klein nichtdrucken">Drucken geht in der eingerichteten App, nicht in dieser Vorschau.</p>';

// neu: eintragen, melden: über den QR-Code eines Ortes, stoerung: über den QR-Code einer Anlage
const FORMULARE = ['neu', 'fahrt', 'melden', 'stoerung', 'bearbeiten'];
function zeichneBlatt() {
  let ziel = ''; try { ziel = decodeURIComponent(location.hash.slice(1)); } catch {}
  const b = $('#blatt'), neu = ziel !== sicht;
  sicht = ziel;
  const [art, ...rest] = ziel.split('-'), id = rest.join('-');
  document.body.classList.toggle('offen', [...FORMULARE, 'aufgabe', ...Object.keys(SEITEN)].includes(art));
  if (neu) b.scrollTop = 0;
  if (art !== 'qr') $('#druckformat')?.remove(); // Etikettenformat gilt nur für die QR-Seite
  if (FORMULARE.includes(art)) { if (neu || !formular) zeigeFormular(art, id); return; } // laufende Eingaben nie überschreiben
  formular = null;
  if (SEITEN[art]) { if (neu) { letztesBlatt = ''; SEITEN[art](id); } return; }
  if (art === 'aufgabe') { zeigeAufgabe(finde(id), neu); return; }
  b.innerHTML = '<p class="leer">Wähle links eine Aufgabe aus oder trag eine neue ein.</p>'; letztesBlatt = '';
}
addEventListener('hashchange', () => {
  if (istZugang()) return nutzeZugang();
  if (istNeuePin()) return zeigeNeuePin();
  if (istExtern()) return zeigeExtern();
  if (!$('#extern').hidden) { $('#extern').hidden = true; return start(); }
  if (stand) { zeichneBlatt(); zeichneListe(); }
});

function zeigeAufgabe(a, neu) {
  const b = $('#blatt');
  if (!a) { b.innerHTML = zurueck() + '<p class="leer">Diese Aufgabe gibt es nicht mehr.</p>'; letztesBlatt = ''; return; }
  if (!document.hidden) alsGelesen(a.id);
  const ich = stand.ich, id = a.id, zu = a.status === 'erledigt', fr = fragenZu(id), eigen = ich.rolle === 'admin' || a.erstelltVon === ich.id;
  const punkte = a.punkte || [], ort = ortVon(a), anlage = stand.anlagen.find(x => x.id === a.anlageId), zs = zustandText(a);
  const linkAktiv = !!a.externBis && a.externBis > new Date().toISOString();
  // Weitergeben kann, wer zuständig ist, wer die Aufgabe eingetragen hat oder ein Administrator
  const weiter = !zu && !a.vorgemerkt && (darf(a) || a.erstelltVon === ich.id) && leute(a.fuer).length > 0;
  // Gesehen: Öffnet die zuständige Person die Aufgabe, erfährt es der Auftraggeber. Ein Versuch je Aufgabe und Sitzung.
  if (!zu && !a.gesehenAm && !a.vorgemerkt && a.erstelltVon !== ich.id && zustaendig(a) && !gesehenFrage[id] && !document.hidden) {
    gesehenFrage[id] = 1; api('gesehen', { id }).catch(() => {});
  }
  const gesehen = zu || zustaendig(a) ? '' : `<span class="klein" id="a-gesehen" style="display:block">${a.gesehenAm ? 'Gesehen ' + esc(stempel(a.gesehenAm)) + (a.gesehenVon && a.gesehenVon !== a.fuer ? ', ' + esc(wer(a.gesehenVon)) : '') : 'Noch nicht geöffnet'}</span>`;
  const teile = a.teile || [], teilFertig = teile.filter(x => x.ok).length;
  const teilListe = !teile.length ? '' : `<section class="block" id="a-teile"><h3>Teilaufgaben <span class="klein" style="font-weight:400">${teilFertig} von ${teile.length} erledigt</span></h3><ul class="teile">${teile.map((x, i) =>
    !zu && darf(a) && !a.vorgemerkt ? `<li><label class="schalter"><input type="checkbox" data-teil="${i}" ${x.ok ? 'checked' : ''}><span class="${x.ok ? 'durch' : ''}">${esc(x.t)}</span></label></li>`
      : `<li class="${x.ok ? 'ok' : ''}"><span class="zeichen">${x.ok ? HAKEN : ''}</span><span class="${x.ok ? 'durch' : ''}">${esc(x.t)}</span></li>`).join('')}</ul></section>`;
  let tun = '';
  if (!zu && darf(a)) {
    if (punkte.length) {
      if (pruefung[id]?.length !== punkte.length) pruefung[id] = punkte.map(() => ({ ok: null }));
      const p = pruefung[id], fehlt = p.filter(x => x.ok === null).length;
      tun = `<section class="block kasten"><h3>Rundgang</h3><ol class="punkte">${punkte.map((t, i) => `<li><span>${esc(t)}</span>
        <span class="wahl"><button type="button" data-punkt="${i}" data-ok="1" aria-pressed="${p[i].ok === true}">In Ordnung</button><button type="button" data-punkt="${i}" data-ok="0" aria-pressed="${p[i].ok === false}">Mangel</button></span>
        ${p[i].ok === false ? `<input id="p${i}" data-m="p${i}-${esc(id)}" maxlength="300" placeholder="Was ist der Mangel?" aria-label="Mangel bei: ${esc(t)}" value="${esc(merk[`p${i}-${id}`])}">` : ''}</li>`).join('')}</ol>
        <p class="klein" style="margin-bottom:12px">${fehlt ? `Noch ${fehlt === 1 ? '1 Punkt' : fehlt + ' Punkte'} offen. ` : ''}Aus jedem Mangel entsteht automatisch eine eigene Aufgabe.</p>
        <button type="button" class="knopf" data-tun="erledigen" ${fehlt ? 'disabled' : ''}>Rundgang abschließen</button></section>`;
    } else {
      const ab = abschluss[id] ||= { fotos: [], auf: false };
      tun = `<section class="block kasten"><div class="reihe" style="margin:0"><button type="button" class="knopf" data-tun="erledigen">Als erledigt melden</button>
        <button type="button" class="zweit" data-tun="mehr" aria-expanded="${ab.auf}" style="background:var(--bg)">${ab.auf ? 'Ohne Notiz und Foto' : 'Mit Notiz oder Foto'}</button></div>
        ${ab.auf ? `<textarea id="e-notiz" data-m="notiz-${esc(id)}" maxlength="1000" placeholder="Was wurde gemacht?" aria-label="Notiz zur Erledigung" style="margin-top:12px">${esc(merk['notiz-' + id])}</textarea>
          <div class="fotos" id="e-fotos" style="margin-top:10px"></div><div class="reihe" style="margin-top:8px"><button type="button" class="zweit" data-tun="efoto" style="background:var(--bg)">Foto hinzufügen</button></div>
          <input type="file" id="e-datei" accept="image/*" hidden>` : ''}</section>
        <div class="reihe"><button type="button" class="zweit" data-zustand="arbeit" aria-pressed="${a.zustand === 'arbeit'}">In Arbeit</button>
        <button type="button" class="zweit" data-tun="wartet" aria-pressed="${a.zustand === 'wartet'}">Wartet auf …</button>
        ${a.zustand === 'arbeit' || a.zustand === 'wartet' ? '<button type="button" class="zweit" data-zustand="">Status zurücksetzen</button>' : ''}</div>
        ${merk['wz-' + id] ? `<form id="wartetform" class="reihe" style="margin-top:10px"><input id="w-text" data-m="wartet-${esc(id)}" maxlength="120" placeholder="Worauf? Zum Beispiel Material oder Firma" aria-label="Worauf wird gewartet?" value="${esc(merk['wartet-' + id])}" style="flex:1 1 200px;width:auto"><button class="knopf">Speichern</button></form>` : ''}`;
    }
    if (a.art !== 'fahrt' && intern()) tun += `<section class="block abschnitt" style="margin-top:28px"><h3>Fremdfirma</h3>
      ${merk['link-' + id] ? `<label>Link für die Firma<input readonly id="x-link" value="${esc(merk['link-' + id])}"></label>
        <p class="klein" style="margin:6px 0 10px">Die Firma sieht nur diese eine Aufgabe und kann sie mit Foto als fertig melden. Der Link gilt ${LINK_TAGE} Tage und wird nur jetzt angezeigt.</p>`
        : `<p class="klein" style="margin-bottom:10px">${linkAktiv ? `Ein Link ist aktiv bis ${esc(stempel(a.externBis))}.` : 'Ein Handwerker bekommt einen Link zu genau dieser Aufgabe, ohne Konto.'}</p>`}
      <div class="reihe" style="margin:0">${merk['link-' + id] ? '<button type="button" class="knopf" data-tun="kopieren">Link kopieren</button>' : `<button type="button" class="zweit" data-tun="link">${linkAktiv ? 'Neuen Link erstellen' : 'Link erstellen'}</button>`}
      ${linkAktiv ? '<button type="button" class="zweit" data-tun="linkweg">Link sperren</button>' : ''}</div></section>`;
  }
  const erg = a.ergebnis || [], ft = a.art === 'fahrt' ? a.fahrt || {} : null;
  const weg = t => istAdresse(t) ? ` <a class="klein" href="${esc(karte(t))}" target="_blank" rel="noopener">Route in Google Maps</a>` : '';
  const fahrt = !ft ? '' : ft.leer ? '<section class="block kasten"><h3>Fahrdienst</h3><p class="klein">Die Angaben zu dieser Fahrt wurden nach der eingestellten Frist gelöscht.</p></section>'
    : `<section class="block kasten" id="fahrtblock"><h3>Fahrdienst</h3><dl><dt>Wann</dt><dd><strong>${esc(zu ? tag(a.faellig) + ', ' + a.uhrzeit + ' Uhr' : termin(a))}</strong></dd>${ft.gast ? `<dt>Fahrgast</dt><dd>${esc(ft.gast)}</dd>` : ''}<dt>Abholen bei</dt><dd>${esc(ft.von)}${weg(ft.von)}</dd>
      ${ft.nach ? `<dt>Bringen nach</dt><dd>${esc(ft.nach)}${weg(ft.nach)}</dd>` : ''}${ft.tel ? `<dt>Telefon</dt><dd><a href="tel:${esc(ft.tel.replace(/[^0-9+]/g, ''))}">${esc(ft.tel)}</a></dd>` : ''}</dl>
      <p class="klein" style="margin-top:10px">Sichtbar nur für ${a.fuer ? esc(wer(a.fuer)) : 'den Hausmeister'}, Administratoren und ${esc(wer(a.erstelltVon))}.</p></section>`;
  const html = zurueck() + `<h2>${esc(a.titel)}</h2>${(a.dringend && !zu) || (zs && !zu) ? `<p style="margin-top:8px">${a.dringend ? '<span class="marke">Dringend</span> ' : ''}${zs ? `<span class="marke ruhig">${esc(zs)}</span>` : ''}</p>` : ''}
    ${zu ? `<div class="erledigt"><strong>Erledigt</strong><br>${esc(stempel(a.erledigtAm))}<br>von ${esc(wer(a.erledigtVon))}${a.vorgemerkt ? '<p class="klein" style="margin-top:8px">Noch nicht übertragen. Die Meldung wird gesendet, sobald wieder Netz da ist.</p>' : ''}${a.erledigtNotiz ? `<p class="vor" style="margin-top:8px">${esc(a.erledigtNotiz)}</p>` : ''}</div>${bilder(a.erledigtFotos, 'Foto der Erledigung')}` : ''}
    ${zu && punkte.length ? `<ol class="punkte fertig">${punkte.map((t, i) => `<li><span>${esc(t)}</span><strong class="${erg[i]?.ok ? 'gut' : 'schlecht'}">${erg[i]?.ok ? 'In Ordnung' : 'Mangel'}</strong>${erg[i]?.notiz ? `<span class="klein">${esc(erg[i].notiz)}</span>` : ''}</li>`).join('')}</ol>` : ''}
    ${a.externAm ? `<div class="erledigt fremd"><strong>${esc(a.externName)} meldet: fertig</strong><br>${esc(stempel(a.externAm))}${a.externNotiz ? `<p class="vor" style="margin-top:8px">${esc(a.externNotiz)}</p>` : ''}</div>${bilder(a.externFotos, 'Foto der Firma')}` : ''}
    ${fahrt}${a.beschreibung ? `<p class="vor block">${esc(a.beschreibung)}</p>` : ''}${teilListe}${bilder(a.fotos, 'Foto')}
    <dl>${a.ort ? `<dt>Ort</dt><dd>${esc(a.ort)}${ort && ort.etage !== a.ort ? `, ${esc(ort.etage)}` : ''}</dd>` : ''}${a.bereich ? `<dt>Bereich</dt><dd>${esc(a.bereich)}</dd>` : ''}
    <dt>Termin</dt><dd>${esc(zu && a.faellig ? tag(a.faellig) + (a.uhrzeit ? ', ' + a.uhrzeit + ' Uhr' : '') : termin(a))}${!zu && a.uhrzeit ? ' <button type="button" class="linkknopf" data-tun="kalender" style="min-height:0;margin-left:6px">In den Kalender eintragen</button>' : ''}</dd>${a.wiederholung ? `<dt>Wiederholung</dt><dd>${esc(rhythmus(a.wiederholung))}</dd>` : ''}
    ${anlage ? `<dt>Anlage</dt><dd>${intern() ? `<a href="#anlage-${esc(anlage.id)}">${esc(anlage.name)}</a>` : esc(anlage.name)}</dd>` : ''}
    <dt>Zuständig</dt><dd><span id="a-fuer">${esc(fuerName(a))}</span>${weiter && !merk['wg-' + id] ? ' <button type="button" class="linkknopf" data-tun="weiter" style="min-height:0;margin-left:6px">Weitergeben</button>' : ''}${gesehen}${!zu && abwHinweis(a.fuer || '', a.faellig) ? `<span class="klein" id="a-abw" style="display:block">${esc(abwHinweis(a.fuer || '', a.faellig))}</span>` : ''}</dd>
    <dt>Erstellt von</dt><dd>${esc(wer(a.erstelltVon))}, ${esc(stempel(a.erstelltAm))}</dd></dl>
    ${weiter && merk['wg-' + id] ? `<form id="weiterform" class="reihe" style="margin-top:10px"><select id="wg-wahl" aria-label="Weitergeben an" style="flex:1 1 180px;width:auto">${fuerWahl(a.fuer || '')}</select><button class="knopf">Übergeben</button><button type="button" class="zweit" data-tun="weiterab">Abbrechen</button><p class="klein" id="wg-hinweis" style="flex:1 1 100%"></p></form>` : ''}
    ${tun}
    <div class="reihe nichtdrucken">${zu && !a.vorgemerkt && (ich.rolle === 'admin' || a.erledigtVon === ich.id) ? '<button type="button" class="zweit" data-tun="oeffnen">Wieder öffnen</button>' : ''}
    ${!zu && eigen ? `<a class="knopf zweit" href="#bearbeiten-${esc(id)}">Bearbeiten</a>` : ''}
    ${ich.rolle === 'admin' || (!zu && eigen) ? '<button type="button" class="zweit" data-tun="loeschen">Löschen</button>' : ''}</div>
    ${zu && punkte.length ? `<div class="reihe">${druckKnopf()}</div>` : ''}
    ${!fr.length && !darfSchreiben(a) ? '' : `<section class="block abschnitt"><h3>${fr.length ? 'Rückfragen' : 'Rückfrage zur Aufgabe'}</h3>
    <ul class="verlauf">${fr.map(n => `<li class="${n.von === ich.id ? 'ich' : ''}"><strong>${esc(wer(n.von))}</strong> <span class="klein">${esc(stempel(n.am))}</span><p class="vor">${esc(n.text)}</p></li>`).join('')}</ul>
    ${darfSchreiben(a) ? `<form id="frageform" style="gap:10px"><textarea id="fragetext" maxlength="1000" aria-label="Rückfrage oder Antwort" placeholder="${a.erstelltVon === ich.id ? 'Antwort schreiben' : 'Rückfrage an ' + esc(wer(a.erstelltVon))}"></textarea><button class="knopf" style="justify-self:start">${a.erstelltVon === ich.id ? 'Antwort senden' : 'Rückfrage senden'}</button></form>` : ''}</section>`}`;
  if (!neu && html === letztesBlatt) return;
  const aktiv = document.activeElement, fokus = b.contains(aktiv) ? aktiv.id : '', stelle = aktiv?.selectionStart, y = b.scrollTop;
  b.innerHTML = html; letztesBlatt = html;
  const malen = () => { letztesBlatt = ''; zeigeAufgabe(finde(id), false); };
  const setzeZustand = async (zustand, text) => {
    try { await api('zustand', { id, zustand, text }); }
    catch (e) {
      if (!e.netz || !stand.aufgaben.includes(a)) throw e;
      await merke('zustand', a, 'zustand', { id, zustand, text });
      melde('Kein Netz. Der Status ist vorgemerkt und wird gesendet, sobald wieder Verbindung besteht.');
    }
  };
  const t = $('#fragetext');
  if (t) {
    t.value = entwuerfe[id]?.text || '';
    t.oninput = () => entwuerfe[id] = { id: entwuerfe[id]?.id || uuid(), text: t.value };
    $('#frageform').onsubmit = e => {
      e.preventDefault(); const w = entwuerfe[id];
      if (!w?.text.trim()) { t.focus(); return; }
      mitKnopf(e.submitter, async () => {
        t.readOnly = true;
        try { delete entwuerfe[id]; await api('rueckfrage', { aufgabe: id, id: w.id, text: w.text }); melde(a.erstelltVon === stand.ich.id ? 'Antwort gesendet.' : `Rückfrage an ${wer(a.erstelltVon)} gesendet.`); }
        catch (x) { entwuerfe[id] = w; throw x; } finally { t.readOnly = false; }
      });
    };
  }
  if (!neu) {
    b.scrollTop = y;
    const el = fokus && document.getElementById(fokus);
    if (el) { el.focus(); try { el.setSelectionRange(stelle, stelle); } catch {} }
  }
  fuelleBilder(b);
  if ($('#x-link')) $('#x-link').onfocus = e => e.target.select();
  if ($('#e-datei')) {
    zeigeMini($('#e-fotos'), abschluss[id].fotos);
    $('#e-datei').onchange = async e => { await nimmFotos(e.target, abschluss[id].fotos, 2); malen(); };
  }
  if ($('#wg-wahl')) { const h = () => $('#wg-hinweis').textContent = abwHinweis($('#wg-wahl').value, a.faellig); $('#wg-wahl').onchange = h; h(); }
  b.querySelectorAll('[data-teil]').forEach(k => k.onchange = async () => {
    const nr = +k.dataset.teil; k.disabled = true;
    try { await api('teil', { id, nr, text: teile[nr].t, ok: k.checked }); }
    catch (x) { melde(x.netz ? 'Kein Netz. Teilaufgaben lassen sich nur mit Verbindung abhaken.' : x.message); malen(); }
  });
  if ($('#weiterform')) $('#weiterform').onsubmit = e => {
    e.preventDefault(); const fuer = $('#wg-wahl').value, name = fuer ? wer(fuer) : 'den Hausmeister';
    mitKnopf(e.submitter, async () => {
      await api('zuweisen', { id, fuer }); delete merk['wg-' + id];
      // Einen Fahrdienst sieht nach der Übergabe nur noch, wer ihn fährt, verwaltet oder eingetragen hat
      if (finde(id)) malen(); else geheZu('liste');
      melde(`Übergeben an ${name}.`);
    });
  };
  if ($('#wartetform')) $('#wartetform').onsubmit = e => {
    e.preventDefault();
    mitKnopf(e.submitter, async () => { await setzeZustand('wartet', merk['wartet-' + id] || ''); delete merk['wz-' + id]; malen(); });
  };
  b.querySelectorAll('[data-punkt]').forEach(k => k.onclick = () => { pruefung[id][k.dataset.punkt].ok = k.dataset.ok === '1'; malen(); if (k.dataset.ok === '0') $('#p' + k.dataset.punkt)?.focus(); });
  b.querySelectorAll('[data-zustand]').forEach(k => k.onclick = () => mitKnopf(k, async () => { delete merk['wz-' + id]; await setzeZustand(a.zustand === k.dataset.zustand ? '' : k.dataset.zustand, ''); }));
  b.querySelectorAll('[data-tun]').forEach(k => k.onclick = async () => {
    const was = k.dataset.tun;
    if (was === 'erledigen') return erledige(id, k);
    if (was === 'mehr') { abschluss[id].auf = !abschluss[id].auf; malen(); $('#e-notiz')?.focus(); return; }
    if (was === 'efoto') return $('#e-datei').click();
    if (was === 'wartet') { merk['wz-' + id] = merk['wz-' + id] ? '' : '1'; malen(); $('#w-text')?.focus(); return; }
    if (was === 'weiter' || was === 'weiterab') { merk['wg-' + id] = was === 'weiter' ? '1' : ''; malen(); $('#wg-wahl')?.focus(); return; }
    if (was === 'oeffnen') return mitKnopf(k, () => api('wiederOeffnen', { id }));
    if (was === 'link') return mitKnopf(k, async () => { const r = await api('linkErstellen', { id }); merk['link-' + id] = location.origin + location.pathname + '#extern-' + r.link; malen(); });
    if (was === 'linkweg') return mitKnopf(k, async () => { await api('linkLoeschen', { id }); delete merk['link-' + id]; malen(); melde('Der Link ist gesperrt.'); });
    if (was === 'kopieren') {
      try { await navigator.clipboard.writeText(merk['link-' + id]); melde('Link kopiert.'); }
      catch { $('#x-link').select(); melde('Bitte den markierten Link von Hand kopieren.'); }
      return;
    }
    if (was === 'kalender') {
      const u = URL.createObjectURL(new Blob([kalenderDatei(a)], { type: 'text/calendar;charset=utf-8' })), l = document.createElement('a');
      l.href = u; l.download = `${a.art === 'fahrt' ? 'Fahrdienst' : 'Termin'} ${a.faellig}.ics`; document.body.append(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(u), 20000);
      return;
    }
    const absage = !zu && a.uhrzeit && a.faellig >= heute() ? ` ${a.fuer ? wer(a.fuer) : 'Der Hausmeister'} bekommt eine Nachricht, dass der Termin entfällt.` : '';
    const text = (a.wiederholung && !zu ? 'Diese Aufgabe und alle künftigen Termine löschen? Rückfragen und Fotos werden mitgelöscht.' : 'Diese Aufgabe mit Rückfragen und Fotos endgültig löschen?') + absage;
    if (await frage(text, 'Löschen')) mitKnopf(k, async () => { await api('aufgabeLoeschen', { id }); archiv = archiv.filter(x => x.id !== id); raeumeAuf(id); geheZu('liste'); melde('Aufgabe gelöscht.'); });
  });
}

