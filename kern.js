/* Kern von Haken dran: alle Regeln und Rechte.
   Läuft unverändert im Google-Skript (Server) und im Browser (Demo-Modus).
   "db" ist die austauschbare Speicherschicht (Google, Demo, später z. B. Synology). */

var ROLLEN = ['admin', 'hausmeister', 'mitarbeiter'];
var MAX_FOTOS = 4, ARCHIV_TAGE = 45, LINK_TAGE = 14, LOESCH_PAKET = 40;
var ETAGEN = ['Dach', '5. OG', '4. OG', '3. OG', '2. OG', '1. OG', 'EG', 'UG', 'Tiefgarage', 'Außenbereich'];
var STANDARD = {
  bereiche: ['Klinik', 'Labor', 'MVZ', 'Außenanlagen', 'Fuhrpark'],
  schnell: ['Leuchte defekt', 'WC verstopft', 'Heizung kalt', 'Tür schließt nicht', 'Wasserhahn tropft', 'Verschmutzung', 'Müll abholen'],
  tagesmail: true,      // Übersicht für Administratoren: was liegen bleibt
  neuMeldung: 'alle',   // Hausmeister benachrichtigen: bei jeder neuen Meldung ('alle') oder nur bei dringenden ('dringend')
  morgens: true,        // Morgenübersicht für den Hausmeister, montags bis freitags
  qrText: 'Etwas defekt? Code scannen und melden.', qrZusatz: '',
  fahrtLoeschen: 0,     // Angaben zu Fahrdiensten so viele Tage nach der Erledigung löschen (0 = behalten)
  erinnern: true,       // an Fristen erinnern: vorab die Zuständigen, bei Überfälligkeit den Auftraggeber
  sperreNach: 15,       // nach so vielen Minuten ohne Bedienung geht die App in den Stand-by, 0 = nie
  ruheSa: true, ruheSo: true, ruheFeier: true, // Ruhetage: An ihnen und außerhalb der Arbeitszeit ruhen Nachrichten bis zum nächsten Arbeitstag
  freieTage: [],        // weitere freie Tage, z. B. „24.12. Heiligabend“ (jedes Jahr) oder „27.12.2027 - 31.12.2027 Betriebsferien“
  ruhe: 'dringend',     // in der Ruhezeit: nur Dringendes melden ('dringend') oder nichts ('nichts')
  appName: 'Haken dran' // Name im Kopf der App, auf Zetteln und in Nachrichten
};
var MAX_TEILE = 30;
var MAX_SCHNELL = 12;
var JPEG = /^\/9j\/[A-Za-z0-9+\/]+=*$/;
var UHRZEIT = /^([01]\d|2[0-3]):[0-5]\d$/;

function Abbruch(text, code) { this.text = text; this.code = code || 'FEHLER'; }
function pruefe(ok, text, code) { if (!ok) throw new Abbruch(text, code); }
function text_(v, max) { return String(v === undefined || v === null ? '' : v).trim().slice(0, max); }
function id_(v) { v = String(v || ''); pruefe(/^[A-Za-z0-9-]{8,64}$/.test(v), 'Ungültige Kennung.'); return v; }
function zwei_(n) { return (n < 10 ? '0' : '') + n; }
function liste_(v, max, laenge) { return (Array.isArray(v) ? v : []).map(function (x) { return text_(x, laenge); }).filter(Boolean).slice(0, max); }
function intern_(ich) { return ich.rolle !== 'mitarbeiter'; }
/* Ausführende erledigen Aufgaben: der Hausmeister immer, alle anderen mit dem Haken beim Benutzer */
function fuehrtAus_(b) { return b.rolle === 'hausmeister' || !!b.ausfuehrend; }
/* Zuständig ist die Person, der die Aufgabe zugewiesen wurde. Ohne Zuweisung ist es der Hausmeister. */
function zustaendigSelbst_(a, wer) { return a.fuer ? a.fuer === wer.id : wer.rolle === 'hausmeister'; }
/* Wer jemanden vertritt, der gerade abwesend ist, ist für dessen Aufgaben mit zuständig (ich.vertritt, siehe mitVertretung_). */
function zustaendig_(a, ich) { return zustaendigSelbst_(a, ich) || (ich.vertritt || []).some(function (x) { return zustaendigSelbst_(a, x); }); }
function abwesend_(b, tag) { return !!b.abwBis && b.abwBis >= tag && (!b.abwVon || b.abwVon <= tag); }
/* Hängt an den Benutzer, wen er heute vertritt. Die Angabe wird nicht gespeichert (nicht aufzählbar). */
function mitVertretung_(db, b) {
  var heute = db.heute(), l = db.alle('Benutzer').filter(function (x) { return x.aktiv && x.id !== b.id && x.vertretung === b.id && abwesend_(x, heute); })
    .map(function (x) { return { id: x.id, rolle: x.rolle }; });
  Object.defineProperty(b, 'vertritt', { value: l, enumerable: false, configurable: true, writable: true });
  return b;
}
/* Name der App in Nachrichten */
function appName_(db) { return einstellungen_(db).appName || STANDARD.appName; }
function sende_(db, an, betreff, text, aufgabeId) { db.mail(an, betreff, text, aufgabeId, appName_(db)); }
/* Status setzen, rückfragen, erledigt melden: wer zuständig ist, dazu jeder Administrator */
function darf_(a, ich) { return ich.rolle === 'admin' || zustaendig_(a, ich); }
/* Wer benachrichtigt wird: die Zuständigen und, solange einer von ihnen abwesend ist, dessen Vertretung */
function zustaendige_(db, a) {
  var heute = db.heute(), alle = db.alle('Benutzer'), ids = a.fuer ? [a.fuer] : rolle_(db, ['hausmeister']);
  alle.forEach(function (b) {
    if (ids.indexOf(b.id) >= 0 && b.aktiv && b.vertretung && abwesend_(b, heute) && ids.indexOf(b.vertretung) < 0 &&
      alle.some(function (v) { return v.id === b.vertretung && v.aktiv; })) ids.push(b.vertretung);
  });
  return ids;
}
/* Fahrdienste nennen Personen und Adressen. Sie sieht nur, wer sie fährt, verwaltet oder eingetragen hat. */
function sieht_(a, ich) { return a.art !== 'fahrt' || ich.rolle === 'admin' || a.erstelltVon === ich.id || zustaendig_(a, ich); }
/* Fristgerecht? Nur Aufgaben mit Termin haben eine Frist. Es zählt der Tag, nicht die Uhrzeit.
   erledigtTag: Tag der Erledigung (JJJJ-MM-TT) oder leer, solange die Aufgabe offen ist. */
function frist_(a, erledigtTag, heute) {
  if (!a.faellig) return { art: '', tage: 0 };
  var bis = a.status === 'erledigt' ? erledigtTag : heute;
  var tage = Math.round((Date.parse(bis + 'T12:00:00Z') - Date.parse(a.faellig + 'T12:00:00Z')) / 864e5);
  if (a.status === 'erledigt') return tage > 0 ? { art: 'spaet', tage: tage } : { art: 'puenktlich', tage: 0 };
  return tage > 0 ? { art: 'ueberfaellig', tage: tage } : { art: '', tage: 0 };
}
function datumDe_(s) { return String(s || '').split('-').reverse().join('.'); }
function wann_(a) { return datumDe_(a.faellig) + (a.uhrzeit ? ' um ' + a.uhrzeit + ' Uhr' : ''); }
/* Bezeichnung einer Aufgabe in Nachrichten. E-Mails verlassen das Haus, deshalb steht bei Fahrdiensten nur der Termin darin. */
function kurz_(a) { return a.art === 'fahrt' ? 'Fahrdienst am ' + wann_(a) : a.titel; }

function istDatum(s) {
  var m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(s);
  if (!m) return false;
  var d = new Date(Date.UTC(+m[1], m[2] - 1, +m[3]));
  return d.getUTCMonth() === m[2] - 1 && d.getUTCDate() === +m[3];
}

/* k-ter Termin einer Serie, immer vom ersten Termin aus gerechnet:
   So bleibt "monatlich am 31." nach dem Februar wieder am 31. */
function terminNr(start, einheit, n, k) {
  var p = start.split('-').map(Number), d;
  if (einheit === 'monate') {
    var monat = p[1] - 1 + n * k;
    var letzter = new Date(Date.UTC(p[0], monat + 1, 0)).getUTCDate();
    d = new Date(Date.UTC(p[0], monat, Math.min(p[2], letzter)));
  } else {
    d = new Date(Date.UTC(p[0], p[1] - 1, p[2] + n * k * (einheit === 'wochen' ? 7 : 1)));
  }
  return d.getUTCFullYear() + '-' + zwei_(d.getUTCMonth() + 1) + '-' + zwei_(d.getUTCDate());
}
/* „arbeitstage“: jeder Tag mit Betrieb. Ruhetage, Feiertage und freie Tage aus den Einstellungen fallen aus. */
function naechsterTermin(a, heute, es) {
  var nach = a.faellig > heute ? a.faellig : heute, k = 1, t;
  if (a.wiederholung.einheit === 'arbeitstage') return arbeitstagAb_(es, terminNr(nach, 'tage', 1, 1));
  while ((t = terminNr(a.serienstart, a.wiederholung.einheit, a.wiederholung.n, k)) <= nach) k++;
  return t;
}

function mail_(v) {
  v = text_(v, 120);
  pruefe(!v || /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/.test(v), 'Die E-Mail-Adresse ist ungültig.');
  return v;
}
function jpegs_(liste, max) {
  var l = Array.isArray(liste) ? liste : [];
  pruefe(l.length <= max, 'Höchstens ' + max + ' Fotos.');
  l.forEach(function (f) { pruefe(f && JPEG.test(f.jpeg || '') && f.jpeg.length < 4e6, 'Ein Foto konnte nicht gelesen werden.'); });
  return l;
}
/* Einstellungen des Hauses. Was eine ältere Fassung noch nicht gespeichert hat, kommt aus STANDARD. */
function einstellungen_(db) {
  var e = db.alle('Einstellungen').filter(function (x) { return x.id !== 'weg' && x.id.indexOf('post-') !== 0; })[0] || {}, o = { id: 'haus' }; // „weg“ ist die Liste gelöschter Aufgaben, „post-“ sind aufgeschobene Nachrichten
  Object.keys(STANDARD).forEach(function (k) { o[k] = e[k] === undefined ? STANDARD[k] : e[k]; });
  if (o.appName === 'Hausmeister') o.appName = STANDARD.appName; // so hieß die App bis Beta 23
  return o;
}
function ohneDoppelte_(l) {
  var da = {};
  return l.filter(function (x) { var k = x.toLowerCase(); if (da[k]) return false; da[k] = 1; return true; });
}
/* Zufällige Start-PIN, die auch die Regeln für eigene PINs erfüllt */
function startPin_(db) {
  for (;;) {
    var pin = String(100000 + parseInt(db.zufall().replace(/[^0-9a-f]/g, '').slice(0, 8), 16) % 900000);
    if (!/^(\d)\1+$/.test(pin) && '0123456789012'.indexOf(pin) < 0) return pin;
  }
}
function alleFotos_(a) { return a.fotos.concat(a.erledigtFotos || [], a.externFotos || []); }
function rolle_(db, rollen) {
  return db.alle('Benutzer').filter(function (b) { return rollen.indexOf(b.rolle) >= 0; }).map(function (b) { return b.id; });
}
/* E-Mail und Push an die genannten Benutzer, nie an den Auslöser selbst */
function benachrichtige_(db, ids, betreff, text, aufgabeId, ausser, art) {
  var ziel = db.alle('Benutzer').filter(function (b) { return b.aktiv && b.id !== ausser && ids.indexOf(b.id) >= 0; });
  if (ziel.length && wartet_(db, aufgabeId)) { // Ruhezeit: für den nächsten Arbeitstag aufheben, je Empfänger eine Zeile
    ziel.forEach(function (b) {
      var mail = !!b.email && will_(b, art, 'ohneMail'), push = will_(b, art, 'ohnePush');
      if (mail || push) db.setze('Einstellungen', { id: 'post-' + db.zufall(), an: b.id, betreff: betreff, text: text, aufgabe: aufgabeId || '', von: ausser || '', art: art, mail: mail, push: push, am: db.jetzt() });
    });
    return;
  }
  ziel.forEach(function (b) { if (b.email && will_(b, art, 'ohneMail')) sende_(db, b.email, betreff, text, aufgabeId); });
  ziel = ziel.filter(function (b) { return will_(b, art, 'ohnePush'); });
  if (ziel.length) db.push(ziel.map(function (b) { return b.id; }));
}
/* ---------- Arbeitstage und Ruhezeit ---------- */
var ARBEIT = ['07:00', '19:00'];
/* Gesetzliche Feiertage in Hessen (§ 1 HFeiertagsG und Tag der Deutschen Einheit) */
function feiertag_(tag) {
  var fest = { '01-01': 'Neujahr', '05-01': 'Tag der Arbeit', '10-03': 'Tag der Deutschen Einheit', '12-25': '1. Weihnachtstag', '12-26': '2. Weihnachtstag' }[tag.slice(5)];
  if (fest) return fest;
  var j = Number(tag.slice(0, 4)), a = j % 19, b = Math.floor(j / 100), c = j % 100, h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  var l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - c % 4) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), n = h + l - 7 * m + 114;
  var ostern = j + '-' + zwei_(Math.floor(n / 31)) + '-' + zwei_(n % 31 + 1);
  var um = { '-2': 'Karfreitag', '1': 'Ostermontag', '39': 'Christi Himmelfahrt', '50': 'Pfingstmontag', '60': 'Fronleichnam' };
  return um[Math.round((Date.parse(tag) - Date.parse(ostern)) / 864e5)] || '';
}
/* Liest einen weiteren freien Tag: „24.12.“, „24.12.2027“ oder „27.12.2027 - 31.12.2027“, dahinter wahlweise ein Name */
function freierTag_(zeile) {
  var D = '(\\d{1,2})\\.\\s?(\\d{1,2})\\.\\s?(\\d{4})?', m = new RegExp('^' + D + '(?:\\s*(?:-|–|bis)\\s*' + D + ')?\\s*[-–:,]?\\s*(\\D.*)?$').exec(String(zeile).trim());
  if (!m) return null;
  var j1 = m[3] || m[6] || '', j2 = m[4] ? m[6] || m[3] || '' : j1;
  if (m[4] && m[3] && !m[6] && zwei_(+m[5]) + zwei_(+m[4]) < zwei_(+m[2]) + zwei_(+m[1])) j2 = String(Number(m[3]) + 1); // 24.12.2027 - 02.01.
  var t1 = zwei_(+m[2]) + '-' + zwei_(+m[1]), t2 = m[4] ? zwei_(+m[5]) + '-' + zwei_(+m[4]) : t1;
  if (!istDatum((j1 || '2024') + '-' + t1) || !istDatum((j2 || '2024') + '-' + t2) || (j1 && j1 + t1 > j2 + t2)) return null;
  return { jahr: !!j1, von: j1 ? j1 + '-' + t1 : t1, bis: j1 ? j2 + '-' + t2 : t2, name: text_(m[7], 40) };
}
/* Warum ist an dem Tag frei? Leer, wenn es ein Arbeitstag ist. */
function frei_(es, tag) {
  var w = new Date(tag + 'T12:00:00Z').getUTCDay(), f = es.ruheFeier !== false ? feiertag_(tag) : '';
  if (f) return f;
  var t = (es.freieTage || []).map(freierTag_).filter(function (x) {
    var k = tag.slice(5);
    return x && (x.jahr ? tag >= x.von && tag <= x.bis : x.von <= x.bis ? k >= x.von && k <= x.bis : k >= x.von || k <= x.bis);
  })[0];
  if (t) return t.name || 'freier Tag';
  return w === 6 && es.ruheSa !== false ? 'Samstag' : w === 0 && es.ruheSo !== false ? 'Sonntag' : '';
}
function arbeitstagAb_(es, tag) { for (var i = 0; i < 400 && frei_(es, tag); i++) tag = terminNr(tag, 'tage', 1, 1); return tag; }
function ruht_(es, tag, uhr) { return uhr < ARBEIT[0] || uhr >= ARBEIT[1] || !!frei_(es, tag); }
/* An welchem Tag kommt an, was jetzt aufgeschoben wird? */
function naechstePost_(es, tag, uhr) { return arbeitstagAb_(es, uhr < ARBEIT[0] ? tag : terminNr(tag, 'tage', 1, 1)); }
function wartet_(db, aufgabeId) {
  if (!db.uhr) return false; // Demo
  var es = einstellungen_(db);
  if (!ruht_(es, db.heute(), db.uhr())) return false;
  return es.ruhe === 'nichts' || !aufgabeId || !db.alle('Aufgaben').some(function (a) { return a.id === aufgabeId && a.dringend; });
}
/* Holt die aufgeschobenen Nachrichten in die Morgenpost. Was sich inzwischen erledigt hat, entfällt. */
function aufgeschoben_(db, d, post) {
  return db.sperre(function () {
    var alle = db.alle('Einstellungen').filter(function (x) { return x.id.indexOf('post-') === 0; }), weg = {}, auf = {}, je = {};
    if (!alle.length) return 0;
    var fragen = db.alle('Rueckfragen');
    db.alle('Aufgaben').forEach(function (a) { auf[a.id] = a; });
    alle.forEach(function (x) {
      weg[x.id] = 1;
      if (x.aufgabe && !auf[x.aufgabe]) return;
      if (x.art === 'aufgaben' && x.aufgabe && auf[x.aufgabe].status !== 'offen') return;
      if (x.art === 'fragen' && !fragen.some(function (n) { return n.aufgabe === x.aufgabe && (n.an || []).indexOf(x.an) >= 0 && !(n.gelesen || {})[x.an]; })) return;
      (je[x.an] = je[x.an] || []).push(x);
    });
    db.alle('Benutzer').forEach(function (b) {
      var l = je[b.id], mit = (l || []).filter(function (x) { return x.mail; });
      if (!l || !b.aktiv) return;
      var p = post[b.id] = post[b.id] || { mail: [], push: false, ids: {} };
      if (l.some(function (x) { return x.push; })) p.push = true;
      if (mit.length && b.email) p.mail.push({ betreff: mit.length === 1 ? (p.mail.length ? '1 neue Nachricht' : mit[0].betreff) : mit.length + ' neue Nachrichten', ids: mit.length === 1 && mit[0].aufgabe ? [mit[0].aufgabe] : [],
        text: 'In der Ruhezeit eingegangen (' + mit.length + '):\n\n' + mit.map(function (x) { return x.betreff + ' (' + d(db.tag(x.am)) + ')\n' + x.text.replace(/\n\n+/g, '\n'); }).join('\n\n') });
    });
    db.loescheViele('Einstellungen', weg);
    return alle.length;
  });
}
/* Eine geänderte oder gelöschte Rückfrage darf nicht mit dem alten Text nachkommen */
function postWeg_(db, aufgabeId, von, text) {
  db.alle('Einstellungen').forEach(function (x) { if (x.id.indexOf('post-') === 0 && x.art === 'fragen' && x.aufgabe === aufgabeId && x.von === von && x.text.indexOf(text) >= 0) db.loesche('Einstellungen', x.id); });
}
/* Welche Nachrichten jemand bekommt: Gespeichert ist nur, was abgewählt wurde, getrennt nach E-Mail und Push. Ohne Angabe kommt alles.
   E-Mails zu „PIN vergessen“ gehören nicht dazu, sie kommen immer. */
var NACHRICHTEN = ['aufgaben', 'stand', 'fragen', 'fristen', 'morgen', 'firma', 'tages'];
function ohne_(v) { return NACHRICHTEN.filter(function (k) { return Array.isArray(v) && v.indexOf(k) >= 0; }); }
function will_(b, art, weg) { return !art || (b[weg] || []).indexOf(art) < 0; }
function setzeNachrichten_(b, e) { // ältere Fassungen der App schicken die Felder nicht
  if (e.ohneMail !== undefined) b.ohneMail = ohne_(e.ohneMail);
  if (e.ohnePush !== undefined) b.ohnePush = ohne_(e.ohnePush);
  if (e.pushWunsch !== undefined) b.pushWunsch = e.pushWunsch === true;
  if (e.fingerWunsch !== undefined) b.fingerWunsch = e.fingerWunsch === true; // die App bietet auf dem Gerät der Person das Einrichten des Fingerabdrucks an
}
/* Was bei einer nur zum Teil erledigten Aufgabe offen blieb und warum, für die Nachricht */
function teilText_(a, grund) {
  var offen = (a.teile || []).filter(function (x) { return !x.ok; });
  return !offen.length ? '' : '\n\nNicht alles erledigt, offen geblieben (' + offen.length + ' von ' + a.teile.length + '):\n' + offen.map(function (x) { return '- ' + x.t; }).join('\n') + (grund ? '\nHinweis: ' + grund : '');
}

/* ---------- Abgleich: nur übertragen, was sich geändert hat ----------
   Jede Aufgabe und jede Rückfrage merkt sich in „rev“, mit welchem Stand sie zuletzt geschrieben wurde. Nennt ein Gerät seinen Stand
   (req.ab), bekommt es nur, was seither geschrieben oder gelöscht wurde, statt jedes Mal alles. Eine Prüfsumme über alles, was es
   sehen darf, zeigt dem Gerät, ob es danach vollständig ist. Stimmt sie nicht, holt es einmal den ganzen Stand. Das fängt auch ab,
   was sich ohne Schreiben ändert: eine Vertretung beginnt, eine Rolle wechselt, die Tabelle wurde von Hand zurückgespielt. */
function mitRev_(db) {
  if (db.mitRev) return db;
  var o = Object.create(db), neu = null, weg = [], still = false;
  function naechste() { if (neu === null) neu = db.rev() + 1; return neu; }
  o.mitRev = true;
  o.sperre = function (fn) { return db.sperre(function () { neu = null; try { return fn(); } finally { neu = null; } }); }; // der Stand zählt erst unter der Sperre
  o.setze = function (tab, x) { if (!still && (tab === 'Aufgaben' || tab === 'Rueckfragen')) x.rev = naechste(); return db.setze(tab, x); };
  // Vermerke, die nur der Server braucht (schon gemahnt, schon gemeldet), ändern für die Geräte nichts
  o.setzeStill = function (tab, x) { still = true; try { return o.setze(tab, x); } finally { still = false; } };
  o.loesche = function (tab, id) { if (tab === 'Aufgaben') weg.push(id); return db.loesche(tab, id); };
  o.loescheViele = function (tab, ids) { if (tab === 'Aufgaben') Object.keys(ids).forEach(function (id) { weg.push(id); }); return db.loescheViele(tab, ids); };
  o.revPlus = function () {
    merkeGeloeschte_(db, weg, naechste()); weg = [];
    db.revPlus(); neu = null;
  };
  return o;
}
/* Gelöschte Aufgaben: die letzten 300 mit dem Stand, bei dem sie gelöscht wurden. „seit“ sagt, ab welchem Stand die Liste vollständig ist
   und jede Änderung ihren Stempel trägt: Die Liste entsteht mit der ersten Änderung durch diese Fassung des Servers. Wer einen älteren
   Stand nennt, bekommt alles; frühere Fassungen haben weder gestempelt noch Buch geführt. */
var MAX_WEG = 300;
function geloeschte_(db) { return db.alle('Einstellungen').filter(function (x) { return x.id === 'weg'; })[0] || null; }
function merkeGeloeschte_(db, ids, rev) {
  var g = geloeschte_(db);
  if (g && !ids.length) return;
  g = g || { id: 'weg', seit: rev - 1, liste: [] };
  ids.forEach(function (id) { g.liste.push([rev, id]); });
  if (g.liste.length > MAX_WEG) { var zuviel = g.liste.splice(0, g.liste.length - MAX_WEG); g.seit = zuviel[zuviel.length - 1][0]; }
  db.setze('Einstellungen', g);
}
/* Prüfsumme über Kennung und Stand aller Aufgaben und Rückfragen, unabhängig von der Reihenfolge. Server und Gerät rechnen gleich. */
function pruefsumme(aufgaben, fragen) {
  function h(s) { var x = 2166136261; for (var i = 0; i < s.length; i++) x = Math.imul(x ^ s.charCodeAt(i), 16777619); return x >>> 0; }
  var summe = 0;
  aufgaben.forEach(function (a) { summe = (summe + h(a.id + ':' + (a.rev || 0))) >>> 0; });
  fragen.forEach(function (n) { summe = (summe + h(n.id + '/' + (n.rev || 0))) >>> 0; });
  return aufgaben.length + '.' + fragen.length + '.' + summe.toString(36);
}
/* Führt einen Teil-Stand mit dem zusammen, was das Gerät schon hat. Ergebnis: der neue Stand, oder null, wenn er nicht dazu passt
   (dann holt das Gerät einmal alles). Läuft auf dem Gerät und steht hier, damit beide Seiten nach denselben Regeln rechnen. */
function fuegeZusammen(alt, neu) {
  if (!alt || !neu.teil || neu.ab > alt.rev || neu.rev < alt.rev || (neu.ich && neu.ich.id !== alt.ich.id)) return null;
  var weg = {}, frisch = {}, drin = {}, da = {}, fragen = {};
  neu.weg.forEach(function (id) { weg[id] = 1; });
  neu.aufgaben.forEach(function (a) { frisch[a.id] = a; });
  // Erledigtes, das älter ist als die Grenze des Servers, liegt jetzt im Archiv. Was noch auf die Übertragung wartet, bleibt.
  var aufgaben = alt.aufgaben.filter(function (a) { return !weg[a.id] && (frisch[a.id] || a.status === 'offen' || a.vorgemerkt || a.erledigtAm >= neu.grenze); })
    .map(function (a) { if (!frisch[a.id]) return a; drin[a.id] = 1; return frisch[a.id]; });
  neu.aufgaben.forEach(function (a) { if (!drin[a.id]) aufgaben.push(a); });
  aufgaben.forEach(function (a) { da[a.id] = 1; });
  neu.nachrichten.forEach(function (n) { fragen[n.id] = 1; });
  var nachrichten = alt.nachrichten.filter(function (n) { return da[n.aufgabe] && !frisch[n.aufgabe] && !fragen[n.id]; }).concat(neu.nachrichten);
  if (pruefsumme(aufgaben, nachrichten) !== neu.pruef) return null;
  var s = {};
  Object.keys(alt).forEach(function (k) { s[k] = alt[k]; });
  Object.keys(neu).forEach(function (k) { if (['teil', 'ab', 'weg', 'pruef', 'grenze'].indexOf(k) < 0) s[k] = neu[k]; });
  s.aufgaben = aufgaben; s.nachrichten = nachrichten;
  return s;
}
function kurzHash_(s) {
  var a = 2166136261, b = 5381;
  for (var i = 0; i < s.length; i++) { var c = s.charCodeAt(i); a = Math.imul(a ^ c, 16777619); b = (Math.imul(b, 33) + c) | 0; }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}
/* Der Stand für ein Gerät. Mit req.ab nur das seither Geänderte (teil: true), sonst alles. Benutzer, Orte, Anlagen und Einstellungen
   sind klein und kommen im Ganzen, aber nur, wenn das Gerät sie noch nicht in dieser Fassung hat (req.kh). */
function stand_(db, ich, req) {
  if (!ich.vertritt) mitVertretung_(db, ich);
  var rev = db.rev(); // zuerst lesen, damit nie neuere Daten als "alt" gelten
  var grenze = new Date(Date.parse(db.jetzt()) - ARCHIV_TAGE * 864e5).toISOString(), da = {}, alle = db.alle('Aufgaben');
  // Ältere erledigte Aufgaben liegen im Archiv und werden nur auf Wunsch geladen
  var aufgaben = alle.filter(function (a) { return (a.status === 'offen' || a.erledigtAm >= grenze) && sieht_(a, ich); });
  aufgaben.forEach(function (a) { da[a.id] = 1; delete a.gemahnt; delete a.spaetGemeldet; }); // Vermerke des Servers bleiben hier
  var nachrichten = db.alle('Rueckfragen').filter(function (n) { return da[n.aufgabe]; });
  var klein = {
    ich: { id: ich.id, name: ich.name, rolle: ich.rolle, email: ich.email || '', ausfuehrend: fuehrtAus_(ich), ohneMail: ich.ohneMail || [], ohnePush: ich.ohnePush || [], pushWunsch: !!ich.pushWunsch, fingerWunsch: !!ich.fingerWunsch },
    benutzer: db.alle('Benutzer').map(function (b) {
      var o = { id: b.id, name: b.name, rolle: b.rolle, aktiv: b.aktiv, geloescht: !!b.geloescht, ausfuehrend: fuehrtAus_(b), abwVon: b.abwVon || '', abwBis: b.abwBis || '', vertretung: b.vertretung || '' };
      if (ich.rolle === 'admin') { o.email = b.email || ''; o.ohneMail = b.ohneMail || []; o.ohnePush = b.ohnePush || []; o.fingerWunsch = !!b.fingerWunsch; } // sieht nur der Administrator
      return o;
    }),
    orte: db.alle('Orte'),
    // Mitarbeiter sehen von einer Anlage nur, was sie für eine Störungsmeldung brauchen
    anlagen: intern_(ich) ? db.alle('Anlagen') : db.alle('Anlagen').map(function (x) { return { id: x.id, name: x.name, ort: x.ort }; }),
    einstellungen: einstellungen_(db),
    sicherung: ich.rolle === 'admin' && db.sicherung ? db.sicherung() : '',
    pushKey: db.pushKey()
  };
  var s = { rev: rev, kh: kurzHash_(JSON.stringify(klein)) };
  var ab = req && typeof req.ab === 'number' && req.ab >= 0 && req.ab <= rev ? req.ab : -1, g = ab < 0 ? null : geloeschte_(db);
  if (ab >= 0 && g && ab >= g.seit) {
    var neu = {}, weg = (g ? g.liste : []).filter(function (x) { return x[0] > ab; }).map(function (x) { return x[1]; });
    // Geändert und sichtbar: mitschicken. Geändert und nicht (mehr) sichtbar: Das Gerät soll es vergessen.
    alle.forEach(function (a) { if ((a.rev || 0) > ab) { if (da[a.id]) neu[a.id] = 1; else weg.push(a.id); } });
    s.teil = true; s.ab = ab; s.grenze = grenze; s.pruef = pruefsumme(aufgaben, nachrichten);
    s.aufgaben = aufgaben.filter(function (a) { return neu[a.id]; });
    // Zu einer geänderten Aufgabe kommen alle ihre Rückfragen (sie kann gerade erst sichtbar geworden sein), sonst nur die neuen
    s.nachrichten = nachrichten.filter(function (n) { return neu[n.aufgabe] || (n.rev || 0) > ab; });
    s.weg = weg.filter(function (id) { return !da[id]; });
    if (req.kh === s.kh) return s;
  } else { s.aufgaben = aufgaben; s.nachrichten = nachrichten; }
  Object.keys(klein).forEach(function (k) { s[k] = klein[k]; });
  return s;
}

function pinOk_(pin) {
  pin = String(pin || '');
  pruefe(/^\d{6,12}$/.test(pin), 'Die PIN braucht 6 bis 12 Ziffern.');
  pruefe(!/^(\d)\1+$/.test(pin) && '0123456789012'.indexOf(pin) < 0, 'Diese PIN ist zu leicht zu erraten.');
  return pin;
}
function setzePin_(db, b, pin) { b.salz = db.zufall(); b.pin = db.hash(b.salz + ':' + pin); }
function pinStimmt_(db, b, pin) { return db.hash(b.salz + ':' + String(pin || '')) === b.pin; }
/* Zählt Fehlversuche; nach fünf ist der Benutzer 15 Minuten gesperrt. Gibt true zurück, wenn die PIN stimmt. */
function pinVersuch_(db, b, pin) {
  var jetzt = db.jetzt();
  pruefe(!(b.gesperrtBis && b.gesperrtBis > jetzt), 'Zu viele Fehlversuche. Bitte in 15 Minuten erneut versuchen.');
  if (pinStimmt_(db, b, pin)) {
    if (b.fehlversuche || b.gesperrtBis) { b.fehlversuche = 0; b.gesperrtBis = ''; db.setze('Benutzer', b); }
    return true;
  }
  b.fehlversuche = (b.fehlversuche || 0) + 1;
  if (b.fehlversuche >= 5) {
    b.fehlversuche = 0;
    b.gesperrtBis = new Date(Date.parse(jetzt) + 15 * 60000).toISOString();
  }
  db.setze('Benutzer', b);
  return false;
}
/* Was einen Administrator-Zugang schafft oder in andere Hände geben kann, verlangt die eigene PIN noch einmal.
   So kann niemand an einem entsperrten Gerät einen zweiten Administrator anlegen und damit die PIN-Abfrage vor dem Löschen umgehen. */
function pinNoetig_(db, ich, pin) {
  pruefe(pin !== undefined && pin !== null && pin !== '', 'Dafür bitte die eigene PIN eingeben.', 'PIN');
  if (pinVersuch_(db, ich, pin)) return;
  if (ich.gesperrtBis) { sitzungenLoeschen_(db, ich.id); throw new Abbruch('Zu viele Fehlversuche. Du wurdest abgemeldet. Bitte in 15 Minuten erneut versuchen.'); }
  throw new Abbruch('Die PIN stimmt nicht. Es wurde nichts geändert.', 'PIN');
}
function sitzungenLoeschen_(db, benutzerId, ausser) {
  db.alle('Sitzungen').forEach(function (s) {
    if (s.benutzer === benutzerId && s.id !== ausser) db.loesche('Sitzungen', s.id);
  });
}
function fotoFrei_(db, fotoIds) {
  var belegt = {};
  db.alle('Aufgaben').forEach(function (a) { alleFotos_(a).forEach(function (f) { belegt[f] = 1; }); });
  fotoIds.forEach(function (f) { if (!belegt[f]) db.fotoLoeschen(f); });
}
/* Rückfragen: Hat ein Empfänger die Nachricht noch vor sich? Vor Version 23 gab es keine Lesevermerke; solche Nachrichten bleiben, wie sie sind. */
function liest_(n, ich) { return !!n.an && n.an.indexOf(ich.id) >= 0 && !(n.gelesen = n.gelesen || {})[ich.id]; }
function frageOffen_(n) { return !!n.an && !n.an.some(function (x) { return (n.gelesen || {})[x]; }); }
function eigeneFrage_(req, db, ich) {
  var n = finde_(db, 'Rueckfragen', req.id, 'Diese Nachricht gibt es nicht mehr.');
  pruefe(n.von === ich.id && sieht_(finde_(db, 'Aufgaben', n.aufgabe), ich), 'Ändern und löschen kann nur, wer die Nachricht geschrieben hat.');
  pruefe(frageOffen_(n), 'Die Nachricht wurde schon gelesen und lässt sich nicht mehr ändern oder löschen.');
  return n;
}
function finde_(db, tab, id, text) {
  var x = db.alle(tab).filter(function (o) { return o.id === id; })[0];
  pruefe(x, text || 'Diese Aufgabe gibt es nicht mehr.');
  return x;
}
function linkWeg_(db, a) {
  db.alle('Links').forEach(function (l) { if (l.aufgabe === a.id) db.loesche('Links', l.id); });
  a.externBis = '';
}
/* Teilaufgaben für die Fremdfirma: ohne Namen, „firma“ heißt von ihr selbst abgehakt */
function externTeile_(a) { return (a.teile || []).map(function (x) { return { t: x.t, ok: !!x.ok, firma: !!(x.ok && x.firma) }; }); }
/* Zugriff einer Fremdfirma: Der Link gilt für genau eine Aufgabe und läuft ab */
function extern_(req, db) {
  var h = db.hash(String(req.link || '')), jetzt = db.jetzt();
  var l = db.alle('Links').filter(function (x) { return x.id === h && x.bis > jetzt; })[0];
  var a = l && db.alle('Aufgaben').filter(function (x) { return x.id === l.aufgabe; })[0];
  pruefe(a, 'Dieser Link ist nicht mehr gültig.', 'LINK');
  return { l: l, a: a };
}

function anmelden_(req, db) {
  var name = text_(req.name, 80).toLowerCase(), falsch = 'Name oder PIN stimmt nicht.';
  var b = db.alle('Benutzer').filter(function (x) { return x.aktiv && x.name.toLowerCase() === name; })[0];
  pruefe(b, falsch);
  pruefe(pinVersuch_(db, b, req.pin), falsch);
  return { token: sitzung_(db, b), pinNeu: !!b.pinNeu, name: b.name, stand: b.pinNeu ? null : stand_(db, b) };
}
function sitzung_(db, b) {
  var jetzt = db.jetzt(), token = db.zufall() + db.zufall();
  db.alle('Sitzungen').forEach(function (s) { if (s.bis < jetzt) db.loesche('Sitzungen', s.id); });
  db.setze('Sitzungen', { id: db.hash(token), benutzer: b.id, bis: new Date(Date.parse(jetzt) + 90 * 864e5).toISOString() });
  return token;
}
/* PIN vergessen: Wer eine E-Mail-Adresse hinterlegt hat, bekommt einen Link, über den er eine neue PIN festlegt.
   Die bisherige PIN gilt weiter, bis das geschehen ist. So kann niemand einen anderen aussperren, nur weil er dessen Namen kennt.
   Die Antwort ist immer dieselbe und verrät nicht, ob es den Namen gibt. Grenzen: je Person alle 10 Minuten und dreimal am Tag,
   insgesamt 15 Personen am Tag, damit das Tageskontingent für E-Mails nicht aufgebraucht wird. */
var RESET_MINUTEN = 60;
function pinVergessen_(req, db) {
  var name = text_(req.name, 80).toLowerCase(), jetzt = db.jetzt(), heute = db.tag(jetzt), alle = db.alle('Benutzer');
  var b = alle.filter(function (x) { return x.aktiv && x.name.toLowerCase() === name; })[0];
  if (!b || !b.email || !db.adresse) return;
  var zahl = b.resetZahl && b.resetZahl.tag === heute ? b.resetZahl.n : 0;
  var heuteSchon = alle.filter(function (x) { return x.resetZahl && x.resetZahl.tag === heute; }).length;
  if (zahl >= 3 || (!zahl && heuteSchon >= 15) || (b.resetAm && Date.parse(jetzt) - Date.parse(b.resetAm) < 10 * 60000)) return;
  var code = db.zufall() + db.zufall();
  b.resetHash = db.hash(code); b.resetBis = new Date(Date.parse(jetzt) + RESET_MINUTEN * 60000).toISOString(); b.resetAm = jetzt; b.resetZahl = { tag: heute, n: zahl + 1 };
  db.setze('Benutzer', b);
  sende_(db, b.email, appName_(db) + ': Neue PIN festlegen', 'Hallo ' + b.name + ',\n\nfür Deinen Zugang wurde eine neue PIN angefordert. Über diesen Link legst Du sie fest:\n\n' +
    db.adresse() + '#pin-' + code + '\n\nDer Link gilt ' + RESET_MINUTEN + ' Minuten und nur einmal. Deine bisherige PIN bleibt gültig, bis Du eine neue festgelegt hast.' +
    '\nWenn Du das nicht warst, musst Du nichts tun.', '');
}
function pinNeuSetzen_(req, db) {
  var h = db.hash(String(req.code || '')), jetzt = db.jetzt();
  var b = db.alle('Benutzer').filter(function (x) { return x.aktiv && x.resetHash && x.resetHash === h && x.resetBis > jetzt; })[0];
  pruefe(b, 'Dieser Link ist nicht mehr gültig. Bitte „PIN vergessen“ noch einmal wählen.', 'LINK');
  setzePin_(db, b, pinOk_(req.neu)); b.pinNeu = false; b.fehlversuche = 0; b.gesperrtBis = ''; b.resetHash = ''; b.resetBis = '';
  db.setze('Benutzer', b);
  sitzungenLoeschen_(db, b.id);
  return { ok: true, token: sitzung_(db, b), name: b.name, stand: stand_(db, b) };
}

/* Abwesenheit und Vertretung eines Ausführenden. Ein leeres „bis“ beendet die Abwesenheit. */
function setzeAbwesenheit_(db, b, von, bis, vertretung) {
  von = text_(von, 10); bis = text_(bis, 10); vertretung = text_(vertretung, 64);
  if (!bis) { b.abwVon = ''; b.abwBis = ''; b.vertretung = ''; return; }
  pruefe(istDatum(bis) && (!von || istDatum(von)), 'Das Datum ist ungültig.');
  pruefe(!von || von <= bis, 'Das Ende der Abwesenheit liegt vor dem Anfang.');
  pruefe(!vertretung || (vertretung !== b.id && db.alle('Benutzer').some(function (x) { return x.id === vertretung && x.aktiv && fuehrtAus_(x); })),
    'Als Vertretung geht nur jemand, der selbst Aufgaben erledigt.');
  b.abwVon = von; b.abwBis = bis; b.vertretung = vertretung;
}
/* Teilaufgaben: Texte übernehmen; was schon abgehakt war und unverändert heißt, bleibt abgehakt */
function teile_(liste, bisher) {
  var alt = (bisher || []).slice();
  return liste_(liste, MAX_TEILE, 120).map(function (t) {
    var i = alt.map(function (x) { return x.t; }).indexOf(t), x = i >= 0 ? alt.splice(i, 1)[0] : null;
    return x || { t: t, ok: false, am: '', von: '' };
  });
}
/* Die Aufgabe hat den Zuständigen gewechselt: Der neue erfährt es immer, der bisherige, wenn ein Termin mit Uhrzeit dranhängt. */
function uebergeben_(db, a, bisher, ich) {
  var neu = zustaendige_(db, a), app = '\n\nDie Einzelheiten stehen in der App.';
  benachrichtige_(db, neu.filter(function (x) { return bisher.indexOf(x) < 0; }), 'Neue Aufgabe: ' + kurz_(a),
    ich.name + ' hat Dir eine Aufgabe übergeben:\n\n' + kurz_(a) + (a.art !== 'fahrt' && a.faellig ? '\nTermin: ' + wann_(a) : '') + (a.art !== 'fahrt' && a.ort ? '\nOrt: ' + a.ort : '') + app, a.id, ich.id, 'aufgaben');
  if (a.uhrzeit && a.faellig >= db.heute()) {
    benachrichtige_(db, bisher.filter(function (x) { return neu.indexOf(x) < 0; }), 'Abgegeben: ' + kurz_(a) + (a.art === 'fahrt' ? '' : ' am ' + wann_(a)),
      ich.name + ' hat ' + (a.art === 'fahrt' ? 'den Fahrdienst am ' + wann_(a) : 'den Termin „' + a.titel + '“ am ' + wann_(a)) + ' an jemand anderen übergeben. Du musst Dich nicht mehr darum kümmern.', '', ich.id, 'aufgaben');
  }
}

var AKTIONEN = {
  aufgabeSpeichern: function (req, db, ich) {
    var e = req.aufgabe || {}, id = id_(e.id), jetzt = db.jetzt();
    var alt = db.alle('Aufgaben').filter(function (a) { return a.id === id; })[0];
    if (req.neu && alt) return; // Wiederholung nach Verbindungsabbruch
    pruefe(req.neu || alt, 'Diese Aufgabe gibt es nicht mehr.');
    if (alt) {
      pruefe(ich.rolle === 'admin' || alt.erstelltVon === ich.id, 'Ändern kann nur der Ersteller oder ein Administrator.');
      pruefe(alt.status === 'offen', 'Erledigte Aufgaben lassen sich nicht ändern.');
      pruefe(alt.geaendertAm === req.basis, 'Die Aufgabe wurde inzwischen geändert. Bitte neu öffnen.');
    }
    var a = alt || { id: id, erstelltVon: ich.id, erstelltAm: jetzt, status: 'offen', erledigtVon: '', erledigtAm: '', folge: '', serienstart: '' };
    var vorher = alt ? { wann: wann_(alt), fahrt: JSON.stringify(alt.fahrt || null), termin: !!alt.uhrzeit, fuer: alt.fuer || '', ziel: zustaendige_(db, alt) } : null;
    // Zuständig: leer heißt Hausmeister. Fassungen der App ohne dieses Feld lassen die Zuweisung, wie sie ist.
    var fuer = e.fuer === undefined ? (alt ? alt.fuer || '' : '') : text_(e.fuer, 64);
    if (fuer && !(alt && alt.fuer === fuer)) {
      pruefe(db.alle('Benutzer').some(function (b) { return b.id === fuer && b.aktiv && fuehrtAus_(b); }), 'Diese Person kann keine Aufgaben übernehmen. Bitte jemand anderen wählen.');
    }
    var titel = text_(e.titel, 120) || (e.fahrt ? 'Fahrdienst' : ''), faellig = text_(e.faellig, 10), uhrzeit = text_(e.uhrzeit, 5), w = null, fahrt = null;
    pruefe(titel, 'Bitte kurz angeben, was zu tun ist.');
    pruefe(!faellig || istDatum(faellig), 'Das Datum ist ungültig.');
    pruefe(!uhrzeit || UHRZEIT.test(uhrzeit), 'Die Uhrzeit ist ungültig.');
    pruefe(!uhrzeit || faellig, 'Zur Uhrzeit fehlt das Datum.');
    if (e.fahrt) {
      fahrt = { gast: text_(e.fahrt.gast, 80), von: text_(e.fahrt.von, 160), nach: text_(e.fahrt.nach, 160), tel: text_(e.fahrt.tel, 40) };
      pruefe(faellig && uhrzeit, 'Für einen Fahrdienst bitte Datum und Uhrzeit angeben.');
      pruefe(fahrt.von, 'Bitte angeben, wo abgeholt wird.');
    }
    if (e.wiederholung) {
      w = { n: Math.floor(Number(e.wiederholung.n)), einheit: String(e.wiederholung.einheit) };
      pruefe(w.n >= 1 && w.n <= 365 && ['tage', 'wochen', 'monate', 'arbeitstage'].indexOf(w.einheit) >= 0, 'Der Zeitraum ist ungültig.');
      pruefe(faellig, 'Für eine wiederkehrende Aufgabe fehlt der erste Termin.');
      if (w.einheit === 'arbeitstage') { w.n = 1; faellig = arbeitstagAb_(einstellungen_(db), faellig); } // beginnt am ersten Arbeitstag
    }
    var punkte = liste_(e.punkte, 40, 200);
    pruefe(!Array.isArray(e.teile) || liste_(e.teile, 99, 120).length <= MAX_TEILE, 'Höchstens ' + MAX_TEILE + ' Teilaufgaben.');
    var teile = e.teile === undefined ? (alt ? alt.teile || [] : []) : teile_(e.teile, alt ? alt.teile : []);
    if (e.fahrt || punkte.length) teile = [];
    pruefe(!punkte.length || intern_(ich), 'Rundgänge legt der Hausmeister oder ein Administrator an.');
    pruefe(!(fahrt && punkte.length), 'Ein Fahrdienst kann nicht zugleich ein Rundgang sein.');
    var wunsch = Array.isArray(e.fotos) ? e.fotos : [], fotosVorher = alt ? alt.fotos : [];
    pruefe(wunsch.length <= MAX_FOTOS, 'Höchstens ' + MAX_FOTOS + ' Fotos je Aufgabe.');
    wunsch.forEach(function (f) {
      pruefe(f && (f.id ? fotosVorher.indexOf(f.id) >= 0 : JPEG.test(f.jpeg || '') && f.jpeg.length < 4e6), 'Ein Foto konnte nicht gelesen werden.');
    });
    var ort = e.ortId ? db.alle('Orte').filter(function (o) { return o.id === e.ortId; })[0] : null;
    if (!alt || alt.faellig !== faellig || JSON.stringify(alt.wiederholung) !== JSON.stringify(w)) a.serienstart = faellig;
    if (!alt) {
      a.anlageId = db.alle('Anlagen').some(function (x) { return x.id === e.anlageId; }) ? e.anlageId : '';
      a.wartung = !!(a.anlageId && e.wartung && intern_(ich)); // nur eine Wartung rückt den Termin der Anlage weiter
    }
    a.fotos = wunsch.map(function (f) { return f.id || db.fotoSpeichern(f.jpeg, titel); });
    a.titel = titel; a.beschreibung = text_(e.beschreibung, 2000);
    a.ortId = ort ? ort.id : ''; a.ort = text_(e.ort, 120) || (ort ? ort.name : '');
    a.bereich = text_(e.bereich, 40) || (ort ? ort.bereich : '');
    a.art = fahrt ? 'fahrt' : punkte.length ? 'rundgang' : ''; a.punkte = punkte; a.fahrt = fahrt;
    if (fahrt) linkWeg_(db, a); // ein Link für Fremdfirmen passt nicht zu einem Fahrdienst
    a.dringend = !!e.dringend; a.faellig = faellig; a.uhrzeit = uhrzeit; a.wiederholung = w; a.geaendertAm = jetzt; a.fuer = fuer; a.teile = teile;
    if (!alt || vorher.fuer !== fuer) { a.gesehenAm = ''; a.gesehenVon = ''; }
    db.setze('Aufgaben', a);
    fotoFrei_(db, fotosVorher);
    var hm = zustaendige_(db, a), app = '\n\nDie Einzelheiten stehen in der App.';
    if (!alt) {
      if (fahrt) benachrichtige_(db, hm, 'Neuer ' + kurz_(a), ich.name + ' hat einen Fahrdienst eingetragen: ' + wann_(a) + '.' + app, a.id, ich.id, 'aufgaben');
      // Ein Termin mit Uhrzeit wird immer gemeldet, auch wenn sonst nur Dringendes gemeldet wird
      // Eine persönlich zugewiesene Aufgabe auch
      else if (fuer || uhrzeit || a.dringend || einstellungen_(db).neuMeldung !== 'dringend') {
        benachrichtige_(db, hm, (a.dringend ? 'Dringend: ' : uhrzeit ? 'Neuer Termin: ' : fuer ? 'Neue Aufgabe: ' : 'Neue Meldung: ') + titel,
          ich.name + (fuer ? ' hat Dir eine Aufgabe zugewiesen' + (a.dringend ? ', sie ist dringend:' : ':') : a.dringend ? ' meldet dringend:' : ' meldet:') + '\n\n' + titel + (uhrzeit ? '\nTermin: ' + wann_(a) : '') + (a.ort ? '\nOrt: ' + a.ort : '') + (a.beschreibung ? '\n\n' + a.beschreibung : ''), a.id, ich.id, 'aufgaben');
      }
    } else if (vorher.fuer !== fuer) {
      uebergeben_(db, a, vorher.ziel, ich);
    } else if ((vorher.termin || uhrzeit) && (vorher.wann !== wann_(a) || vorher.fahrt !== JSON.stringify(fahrt))) {
      // Verschobene Termine und geänderte Fahrten müssen beim Hausmeister ankommen
      var bisher = vorher.wann !== wann_(a) ? ' Bisher: ' + vorher.wann + '.' : '';
      if (fahrt || vorher.fahrt !== 'null') benachrichtige_(db, hm, 'Geändert: ' + kurz_(a), ich.name + ' hat den Fahrdienst geändert. Er ist jetzt am ' + wann_(a) + '.' + bisher + app, a.id, ich.id, 'aufgaben');
      else benachrichtige_(db, hm, 'Termin geändert: ' + titel, ich.name + ' hat den Termin geändert:\n\n' + titel + '\nJetzt: ' + wann_(a) + '.' + bisher, a.id, ich.id, 'aufgaben');
    }
  },

  aufgabeLoeschen: function (req, db, ich) {
    var a = finde_(db, 'Aufgaben', req.id);
    pruefe(ich.rolle === 'admin' || (a.erstelltVon === ich.id && a.status === 'offen'), 'Löschen kann nur der Ersteller (solange offen) oder ein Administrator.');
    // Ein abgesagter Termin, der noch bevorsteht, muss beim Hausmeister ankommen
    if (a.status === 'offen' && a.uhrzeit && a.faellig >= db.heute()) {
      benachrichtige_(db, zustaendige_(db, a), 'Abgesagt: ' + kurz_(a) + (a.art === 'fahrt' ? '' : ' am ' + wann_(a)),
        ich.name + ' hat ' + (a.art === 'fahrt' ? 'den Fahrdienst am ' + wann_(a) : 'den Termin „' + a.titel + '“ am ' + wann_(a)) + ' gelöscht.', '', ich.id, 'aufgaben');
    }
    linkWeg_(db, a);
    db.loesche('Aufgaben', a.id);
    db.alle('Rueckfragen').forEach(function (n) { if (n.aufgabe === a.id) db.loesche('Rueckfragen', n.id); });
    fotoFrei_(db, alleFotos_(a));
  },

  /* Weitergeben: Wer zuständig ist, wer die Aufgabe eingetragen hat oder ein Administrator gibt sie an jemand anderen */
  zuweisen: function (req, db, ich) {
    var a = finde_(db, 'Aufgaben', req.id), fuer = text_(req.fuer, 64), bisher = zustaendige_(db, a);
    pruefe(sieht_(a, ich) && (darf_(a, ich) || a.erstelltVon === ich.id), 'Weitergeben kann nur, wer zuständig ist, wer die Aufgabe eingetragen hat oder ein Administrator.');
    pruefe(a.status === 'offen', 'Die Aufgabe ist bereits erledigt.');
    if ((a.fuer || '') === fuer) return;
    pruefe(!fuer || db.alle('Benutzer').some(function (b) { return b.id === fuer && b.aktiv && fuehrtAus_(b); }), 'Diese Person kann keine Aufgaben übernehmen. Bitte jemand anderen wählen.');
    a.fuer = fuer; a.zustand = ''; a.zustandText = ''; a.geaendertAm = db.jetzt(); a.gesehenAm = ''; a.gesehenVon = '';
    if (a.art === 'fahrt') linkWeg_(db, a);
    db.setze('Aufgaben', a);
    uebergeben_(db, a, bisher, ich);
  },

  /* Gesehen: Die zuständige Person hat die Aufgabe geöffnet. Der Auftraggeber sieht das in der Aufgabe. */
  gesehen: function (req, db, ich) {
    var a = finde_(db, 'Aufgaben', req.id);
    if (a.status !== 'offen' || a.gesehenAm || !zustaendig_(a, ich)) return { still: true };
    a.gesehenAm = db.jetzt(); a.gesehenVon = ich.id;
    db.setze('Aufgaben', a);
  },

  /* Teilaufgabe abhaken oder wieder öffnen */
  teil: function (req, db, ich) {
    var a = finde_(db, 'Aufgaben', req.id), nr = Math.floor(Number(req.nr)), x = (a.teile || [])[nr];
    pruefe(darf_(a, ich), 'Abhaken kann nur, wer für die Aufgabe zuständig ist, oder ein Administrator.');
    pruefe(a.status === 'offen', 'Die Aufgabe ist bereits erledigt.');
    pruefe(x && x.t === text_(req.text, 120), 'Die Teilaufgaben wurden inzwischen geändert. Bitte noch einmal ansehen.');
    x.ok = req.ok === true; x.am = x.ok ? db.jetzt() : ''; x.von = x.ok ? ich.id : ''; delete x.firma;
    db.setze('Aufgaben', a);
  },

  /* Eigene Abwesenheit und Vertretung eintragen */
  abwesenheit: function (req, db, ich) {
    pruefe(fuehrtAus_(ich), 'Eine Abwesenheit trägt ein, wer Aufgaben erledigt.');
    setzeAbwesenheit_(db, ich, req.von, req.bis, req.vertretung);
    db.setze('Benutzer', ich);
  },

  erledigen: function (req, db, ich) {
    var a = finde_(db, 'Aufgaben', req.id), jetzt = db.jetzt(), heute = db.heute(), zeit = jetzt;
    pruefe(darf_(a, ich), 'Als erledigt melden kann nur, wer für die Aufgabe zuständig ist, oder ein Administrator.');
    // Ohne Netz vorgemerkt: Es zählt der Zeitpunkt am Gerät, höchstens sieben Tage zurück und nie in der Zukunft
    var am = req.am ? Date.parse(String(req.am)) : NaN;
    if (am <= Date.parse(jetzt) && am >= Date.parse(jetzt) - 7 * 864e5) zeit = new Date(am).toISOString();
    if (a.status === 'erledigt') {
      pruefe(a.erledigtVon === ich.id, 'Die Aufgabe wurde bereits als erledigt gemeldet.');
      return;
    }
    var punkte = a.punkte || [], erg = [];
    if (punkte.length) {
      pruefe(Array.isArray(req.ergebnis) && req.ergebnis.length === punkte.length &&
        req.ergebnis.every(function (x) { return x && typeof x.ok === 'boolean'; }), 'Bitte jeden Punkt des Rundgangs bewerten.');
      erg = req.ergebnis.map(function (x) { return { ok: x.ok, notiz: text_(x.notiz, 300) }; });
    }
    var bilder = jpegs_(req.fotos, 2);
    if (a.wiederholung) {
      var f = JSON.parse(JSON.stringify(a));
      ['erledigtNotiz', 'teilGrund', 'erledigtFotos', 'ergebnis', 'zustand', 'zustandText', 'externBis', 'externName', 'externNotiz', 'externGrund', 'externAm', 'externFotos', 'gesehenAm', 'gesehenVon', 'gemahnt', 'spaetGemeldet']
        .forEach(function (k) { delete f[k]; });
      f.teile = (f.teile || []).map(function (x) { return { t: x.t, ok: false, am: '', von: '' }; });
      f.id = db.zufall(); f.faellig = naechsterTermin(a, heute, einstellungen_(db));
      f.erstelltAm = f.geaendertAm = jetzt; f.folge = '';
      db.setze('Aufgaben', f);
      a.folge = f.id;
    }
    linkWeg_(db, a);
    a.erledigtNotiz = text_(req.notiz, 1000);
    var teilweise = (a.teile || []).some(function (x) { return !x.ok; });
    a.teilGrund = teilweise ? text_(req.grund, 500) : '';
    a.erledigtFotos = bilder.map(function (b) { return db.fotoSpeichern(b.jpeg, a.titel + ' erledigt'); });
    a.ergebnis = erg; a.zustand = ''; a.zustandText = '';
    a.status = 'erledigt'; a.erledigtVon = ich.id; a.erledigtAm = zeit; a.geaendertAm = jetzt;
    db.setze('Aufgaben', a);
    // Aus jedem Mangel eines Rundgangs wird eine eigene Aufgabe
    erg.forEach(function (x, i) {
      if (x.ok) return;
      db.setze('Aufgaben', {
        id: db.zufall(), titel: text_('Mangel: ' + punkte[i], 120),
        beschreibung: (x.notiz ? x.notiz + '\n\n' : '') + 'Festgestellt beim Rundgang „' + a.titel + '“.',
        ort: a.ort, ortId: a.ortId || '', bereich: a.bereich || '', faellig: '', serienstart: '', wiederholung: null, dringend: false,
        fotos: [], art: '', punkte: [], fuer: '', ausRundgang: a.id, erstelltVon: ich.id, erstelltAm: jetzt, geaendertAm: jetzt,
        status: 'offen', erledigtVon: '', erledigtAm: '', folge: ''
      });
    });
    // Eine erledigte Wartung setzt den nächsten Termin der Anlage weiter
    if (a.wartung && a.anlageId) {
      var an = db.alle('Anlagen').filter(function (x) { return x.id === a.anlageId; })[0];
      if (an) {
        an.letzte = db.tag(zeit); an.naechste = an.intervall ? terminNr(an.letzte, 'monate', an.intervall, 1) : '';
        db.setze('Anlagen', an);
      }
    }
    // Wer gemeldet hat, erfährt, dass es erledigt ist. Bei Serien wäre das jedes Mal dieselbe Nachricht, außer es blieb etwas offen.
    if (!a.wiederholung || teilweise) {
      benachrichtige_(db, [a.erstelltVon], (teilweise ? 'Teilweise erledigt: ' : 'Erledigt: ') + kurz_(a), a.art === 'fahrt' ? ich.name + ' hat den Fahrdienst am ' + wann_(a) + ' als erledigt gemeldet.'
        : ich.name + ' hat Deine Meldung ' + (teilweise ? 'zum Teil ' : '') + 'erledigt:\n\n' + a.titel + (a.ort ? '\nOrt: ' + a.ort : '') + teilText_(a, a.teilGrund) + (a.erledigtNotiz ? '\n\n' + a.erledigtNotiz : ''), a.id, ich.id, 'stand');
    }
  },

  wiederOeffnen: function (req, db, ich) {
    var a = finde_(db, 'Aufgaben', req.id);
    if (a.status === 'offen') return;
    pruefe(ich.rolle === 'admin' || a.erledigtVon === ich.id, 'Zurücknehmen kann nur, wer erledigt gemeldet hat, oder ein Administrator.');
    if (a.wiederholung) {
      var f = db.alle('Aufgaben').filter(function (x) { return x.id === a.folge; })[0];
      var unberuehrt = f && f.status === 'offen' && f.geaendertAm === f.erstelltAm &&
        !db.alle('Rueckfragen').some(function (n) { return n.aufgabe === f.id; });
      if (unberuehrt) db.loesche('Aufgaben', f.id);
      else a.wiederholung = null; // Die Serie läuft im Folgetermin weiter bzw. wurde beendet
    }
    var weg = a.erledigtFotos || [];
    if (a.fuer && !db.alle('Benutzer').some(function (b) { return b.id === a.fuer && b.aktiv; })) a.fuer = ''; // nicht mehr da: an den Hausmeister
    a.erledigtFotos = []; a.erledigtNotiz = ''; a.teilGrund = ''; a.ergebnis = [];
    a.status = 'offen'; a.erledigtVon = a.erledigtAm = a.folge = ''; a.geaendertAm = db.jetzt();
    db.setze('Aufgaben', a);
    fotoFrei_(db, weg);
  },

  zustand: function (req, db, ich) {
    var a = finde_(db, 'Aufgaben', req.id);
    pruefe(darf_(a, ich), 'Den Status setzt, wer für die Aufgabe zuständig ist, oder ein Administrator.');
    pruefe(a.status === 'offen', 'Die Aufgabe ist bereits erledigt.');
    pruefe(['', 'arbeit', 'wartet'].indexOf(req.zustand) >= 0, 'Unbekannter Status.');
    var worauf = req.zustand === 'wartet' ? text_(req.text, 120) : '';
    var neuWartet = req.zustand === 'wartet' && (a.zustand !== 'wartet' || a.zustandText !== worauf);
    a.zustand = req.zustand; a.zustandText = worauf;
    a.geaendertAm = db.jetzt();
    db.setze('Aufgaben', a);
    if (neuWartet) {
      benachrichtige_(db, [a.erstelltVon], 'Wartet: ' + kurz_(a),
        ich.name + ' kann Deine Meldung noch nicht erledigen' + (worauf && a.art !== 'fahrt' ? '. Es wird gewartet auf: ' + worauf : '.') +
          '\n\nAufgabe: ' + kurz_(a) + (a.ort && a.art !== 'fahrt' ? '\nOrt: ' + a.ort : ''), a.id, ich.id, 'stand');
    }
  },

  rueckfrage: function (req, db, ich) {
    var a = finde_(db, 'Aufgaben', req.aufgabe), id = id_(req.id), t = text_(req.text, 1000);
    pruefe(t, 'Bitte einen Text eingeben.');
    var verlauf = db.alle('Rueckfragen').filter(function (n) { return n.aufgabe === a.id; });
    if (verlauf.some(function (n) { return n.id === id; })) return;
    pruefe(sieht_(a, ich) && (darf_(a, ich) || (a.erstelltVon === ich.id && verlauf.length)), 'Rückfragen stellt, wer für die Aufgabe zuständig ist. Antworten kann, wer sie eingetragen hat.');
    verlauf.forEach(function (n) { if (liest_(n, ich)) { n.gelesen[ich.id] = db.jetzt(); db.setze('Rueckfragen', n); } }); // wer antwortet, hat gelesen
    // Die Frage geht an den Ersteller, dessen Antwort an alle, die gefragt haben
    // Ist der Ersteller nicht mehr aktiv, springen die Administratoren ein
    var ersteller = db.alle('Benutzer').filter(function (b) { return b.id === a.erstelltVon; })[0], fehlt = !ersteller || !ersteller.aktiv;
    var antwort = ich.id === a.erstelltVon || (fehlt && ich.rolle === 'admin' && verlauf.some(function (n) { return n.von !== ich.id; }));
    var an = (antwort ? verlauf.map(function (n) { return n.von; }) : fehlt ? rolle_(db, ['admin']) : [a.erstelltVon]).filter(function (x, i, l) { return x !== ich.id && l.indexOf(x) === i; });
    // „an“ und „gelesen“: Solange kein Empfänger die Nachricht geöffnet hat, kann der Absender sie ändern oder löschen
    db.setze('Rueckfragen', { id: id, aufgabe: a.id, von: ich.id, am: db.jetzt(), text: t, an: an, gelesen: {} });
    benachrichtige_(db, an,
      (antwort ? 'Antwort' : 'Rückfrage') + ' zu: ' + kurz_(a),
      ich.name + (antwort ? ' hat auf Deine Rückfrage geantwortet' : fehlt ? ' hat eine Rückfrage zu einer Aufgabe von ' + (ersteller ? ersteller.name : 'jemandem') + '. Der Zugang ist nicht mehr aktiv, deshalb bekommst Du sie' : ' hat eine Rückfrage zu Deiner Aufgabe') +
        (a.art === 'fahrt' ? '. Der Text steht in der App.\n\nAufgabe: ' + kurz_(a) : ':\n\n' + t + '\n\nAufgabe: ' + a.titel + (a.ort ? '\nOrt: ' + a.ort : '')), a.id, ich.id, 'fragen');
  },

  /* Ein Empfänger hat die Aufgabe mit den Rückfragen geöffnet. „ids“ nennt je Nachricht den Stand, den er gesehen hat:
     Wurde sie gerade geändert, gilt sie erst als gelesen, wenn auch der neue Text angezeigt wurde. */
  fragenGelesen: function (req, db, ich) {
    var a = finde_(db, 'Aufgaben', req.aufgabe), ids = req.ids || {}, neu = 0;
    if (sieht_(a, ich)) db.alle('Rueckfragen').forEach(function (n) {
      if (n.aufgabe !== a.id || !liest_(n, ich) || !Object.prototype.hasOwnProperty.call(ids, n.id) || ids[n.id] !== (n.rev || 0)) return;
      n.gelesen[ich.id] = db.jetzt(); db.setze('Rueckfragen', n); neu++;
    });
    if (!neu) return { still: true };
  },
  rueckfrageAendern: function (req, db, ich) {
    var n = eigeneFrage_(req, db, ich), a = finde_(db, 'Aufgaben', n.aufgabe), t = text_(req.text, 1000);
    pruefe(t, 'Bitte einen Text eingeben.');
    if (t === n.text) return { still: true };
    postWeg_(db, a.id, ich.id, a.art === 'fahrt' ? '' : n.text);
    n.text = t; n.geaendert = db.jetzt();
    db.setze('Rueckfragen', n);
    // Der alte Text steht womöglich schon in einer E-Mail, deshalb erfahren die Empfänger die Änderung
    benachrichtige_(db, n.an, 'Geändert: ' + (n.von === a.erstelltVon ? 'Antwort' : 'Rückfrage') + ' zu: ' + kurz_(a),
      ich.name + ' hat den Text geändert' + (a.art === 'fahrt' ? '. Er steht in der App.\n\nAufgabe: ' + kurz_(a) : ':\n\n' + t + '\n\nAufgabe: ' + a.titel + (a.ort ? '\nOrt: ' + a.ort : '')), a.id, ich.id, 'fragen');
  },
  rueckfrageLoeschen: function (req, db, ich) {
    var n = eigeneFrage_(req, db, ich), a = finde_(db, 'Aufgaben', n.aufgabe);
    postWeg_(db, a.id, ich.id, a.art === 'fahrt' ? '' : n.text);
    db.loesche('Rueckfragen', n.id);
    db.setze('Aufgaben', a); // neuer Stempel: Die Geräte übernehmen damit alle Rückfragen dieser Aufgabe neu, ohne die gelöschte
  },

  linkErstellen: function (req, db, ich) {
    var a = finde_(db, 'Aufgaben', req.id);
    pruefe(intern_(ich) && darf_(a, ich), 'Links für Fremdfirmen erstellt der Hausmeister oder ein Administrator.');
    pruefe(a.status === 'offen', 'Die Aufgabe ist bereits erledigt.');
    pruefe(a.art !== 'fahrt', 'Für Fahrdienste gibt es keinen Link für Fremdfirmen.');
    linkWeg_(db, a);
    var token = db.zufall() + db.zufall(), bis = new Date(Date.parse(db.jetzt()) + LINK_TAGE * 864e5).toISOString();
    db.setze('Links', { id: db.hash(token), aufgabe: a.id, bis: bis, von: ich.id });
    a.externBis = bis;
    db.setze('Aufgaben', a);
    return { link: token };
  },

  linkLoeschen: function (req, db, ich) {
    var a = finde_(db, 'Aufgaben', req.id);
    pruefe(intern_(ich) && darf_(a, ich), 'Das darf nur der Hausmeister oder ein Administrator.');
    linkWeg_(db, a);
    db.setze('Aufgaben', a);
  },

  ortSpeichern: function (req, db, ich) {
    pruefe(ich.rolle === 'admin', 'Das darf nur ein Administrator.');
    var e = req.ort || {}, name = text_(e.name, 80);
    var o = e.id ? finde_(db, 'Orte', e.id, 'Diesen Ort gibt es nicht mehr.') : { id: db.zufall() };
    pruefe(name, 'Bitte einen Namen eingeben.');
    pruefe(ETAGEN.indexOf(e.etage) >= 0, 'Bitte ein Stockwerk wählen.');
    pruefe(!db.alle('Orte').some(function (x) { return x.id !== o.id && x.name.toLowerCase() === name.toLowerCase(); }), 'Diesen Ort gibt es schon.');
    o.name = name; o.etage = e.etage; o.bereich = text_(e.bereich, 40);
    db.setze('Orte', o);
  },

  ortLoeschen: function (req, db, ich) {
    pruefe(ich.rolle === 'admin', 'Das darf nur ein Administrator.');
    db.loesche('Orte', String(req.id || ''));
  },

  anlageSpeichern: function (req, db, ich) {
    pruefe(intern_(ich), 'Anlagen pflegt der Hausmeister oder ein Administrator.');
    var e = req.anlage || {}, name = text_(e.name, 80), n = text_(e.naechste, 10), iv = Math.floor(Number(e.intervall)) || 0;
    var x = e.id ? finde_(db, 'Anlagen', e.id, 'Diese Anlage gibt es nicht mehr.') : { id: db.zufall(), letzte: '' };
    pruefe(name, 'Bitte einen Namen eingeben.');
    pruefe(!n || istDatum(n), 'Das Datum ist ungültig.');
    pruefe(iv >= 0 && iv <= 120, 'Das Intervall ist ungültig.');
    x.name = name; x.ort = text_(e.ort, 120); x.firma = text_(e.firma, 120); x.telefon = text_(e.telefon, 40);
    x.intervall = iv; x.naechste = n; x.notiz = text_(e.notiz, 1000);
    db.setze('Anlagen', x);
  },

  anlageLoeschen: function (req, db, ich) {
    pruefe(ich.rolle === 'admin', 'Das darf nur ein Administrator.');
    db.loesche('Anlagen', String(req.id || ''));
  },

  einstellungenSpeichern: function (req, db, ich) {
    pruefe(ich.rolle === 'admin', 'Das darf nur ein Administrator.');
    // Nur was mitgeschickt wird, ändert sich
    var e = einstellungen_(db);
    if (req.bereiche !== undefined) e.bereiche = ohneDoppelte_(liste_(req.bereiche, 20, 40));
    if (req.schnell !== undefined) {
      pruefe(liste_(req.schnell, 99, 40).length <= MAX_SCHNELL, 'Mehr als ' + MAX_SCHNELL + ' Schnellmeldungen passen nicht. Bitte zuerst eine entfernen.');
      e.schnell = ohneDoppelte_(liste_(req.schnell, MAX_SCHNELL, 40));
    }
    if (req.tagesmail !== undefined) e.tagesmail = req.tagesmail !== false;
    if (req.morgens !== undefined) e.morgens = req.morgens !== false;
    if (req.neuMeldung !== undefined) {
      pruefe(req.neuMeldung === 'alle' || req.neuMeldung === 'dringend', 'Unbekannte Einstellung.');
      e.neuMeldung = req.neuMeldung;
    }
    if (req.qrText !== undefined) e.qrText = text_(req.qrText, 60) || STANDARD.qrText;
    if (req.qrZusatz !== undefined) e.qrZusatz = text_(req.qrZusatz, 40);
    if (req.fahrtLoeschen !== undefined) {
      pruefe([0, 30, 90].indexOf(Number(req.fahrtLoeschen)) >= 0, 'Unbekannte Einstellung.');
      e.fahrtLoeschen = Number(req.fahrtLoeschen);
    }
    ['ruheSa', 'ruheSo', 'ruheFeier'].forEach(function (k) { if (req[k] !== undefined) e[k] = req[k] !== false; });
    if (req.ruhe !== undefined) {
      pruefe(req.ruhe === 'dringend' || req.ruhe === 'nichts', 'Unbekannte Einstellung.');
      e.ruhe = req.ruhe;
    }
    if (req.freieTage !== undefined) {
      var tage = liste_(req.freieTage, 99, 90);
      pruefe(tage.length <= 40, 'Mehr als 40 freie Tage passen nicht. Zusammenhängende Tage lassen sich als Zeitraum eintragen.');
      tage.forEach(function (z) { pruefe(freierTag_(z), '„' + z + '“ ist kein gültiger freier Tag. Zum Beispiel: 24.12. oder 27.12.2027 - 31.12.2027'); });
      e.freieTage = tage;
    }
    if (req.erinnern !== undefined) e.erinnern = req.erinnern !== false;
    if (req.sperreNach !== undefined) {
      pruefe([0, 15, 30, 60].indexOf(Number(req.sperreNach)) >= 0, 'Unbekannte Einstellung.');
      e.sperreNach = Number(req.sperreNach);
    }
    if (req.appName !== undefined) e.appName = text_(req.appName, 30) || STANDARD.appName;
    db.setze('Einstellungen', e);
    // Kommen freie Tage dazu, rücken arbeitstägliche Aufgaben, die darauf fallen, auf den nächsten Arbeitstag
    var heute = db.heute(), jetzt = db.jetzt();
    db.alle('Aufgaben').forEach(function (a) {
      if (a.status !== 'offen' || !a.wiederholung || a.wiederholung.einheit !== 'arbeitstage' || a.faellig < heute || !frei_(e, a.faellig)) return;
      a.faellig = a.serienstart = arbeitstagAb_(e, a.faellig); a.geaendertAm = jetzt; db.setze('Aufgaben', a);
    });
  },

  pushAn: function (req, db, ich) {
    var e = String(req.endpoint || '');
    pruefe(e.length < 1000 && /^https:\/\/([a-z0-9-]+\.)*(googleapis\.com|push\.apple\.com|mozilla\.com|notify\.windows\.com)\//.test(e),
      'Dieses Gerät kann keine Push-Nachrichten empfangen.');
    db.setze('Abos', { id: db.hash(e), benutzer: ich.id, endpoint: e, am: db.jetzt() });
    if (ich.pushWunsch) { ich.pushWunsch = false; db.setze('Benutzer', ich); }
    return { still: true };
  },

  pushAus: function (req, db) {
    db.loesche('Abos', db.hash(String(req.endpoint || '')));
    return { still: true };
  },

  /* Alte Daten löschen: nur Administratoren und nur mit erneuter Eingabe der PIN */
  bereinigen: function (req, db, ich) {
    pruefe(ich.rolle === 'admin', 'Das darf nur ein Administrator.');
    var alles = req.alles === true, bis = text_(req.bis, 10);
    pruefe(alles || istDatum(bis), 'Bitte ein Datum wählen.');
    var alle = db.alle('Aufgaben');
    var weg = alle.filter(function (a) {
      if (req.nachweise && a.art === 'rundgang' && a.status === 'erledigt') return false;
      return alles || (a.status === 'erledigt' && db.tag(a.erledigtAm) <= bis);
    });
    if (req.zaehlen) {
      return { still: true, anzahl: weg.length, fotos: weg.reduce(function (s, a) { return s + alleFotos_(a).length; }, 0) };
    }
    if (!pinVersuch_(db, ich, req.pin)) {
      if (ich.gesperrtBis) sitzungenLoeschen_(db, ich.id);
      throw new Abbruch('Die PIN stimmt nicht. Es wurde nichts gelöscht.');
    }
    var teil = weg.slice(0, LOESCH_PAKET), ids = {}, belegt = {};
    teil.forEach(function (a) { ids[a.id] = 1; });
    alle.forEach(function (a) { if (!ids[a.id]) alleFotos_(a).forEach(function (f) { belegt[f] = 1; }); });
    teil.forEach(function (a) {
      alleFotos_(a).forEach(function (f) { if (!belegt[f]) { belegt[f] = 1; db.fotoLoeschen(f); } });
    });
    var fragen = {}, links = {};
    db.alle('Rueckfragen').forEach(function (n) { if (ids[n.aufgabe]) fragen[n.id] = 1; });
    db.alle('Links').forEach(function (l) { if (ids[l.aufgabe]) links[l.id] = 1; });
    db.loescheViele('Aufgaben', ids); db.loescheViele('Rueckfragen', fragen); db.loescheViele('Links', links);
    if (teil.length === weg.length) namenAufraeumen_(db);
    return { geloescht: teil.length, rest: weg.length - teil.length };
  },

  mailAendern: function (req, db, ich) {
    var neu = mail_(req.email);
    // Über die Adresse lässt sich eine vergessene PIN neu festlegen: Bei Administratoren schützt die PIN deshalb auch die Adresse
    if (ich.rolle === 'admin' && neu !== (ich.email || '')) { pinNoetig_(db, ich, req.eigenePin); ich.fehlversuche = 0; ich.gesperrtBis = ''; }
    ich.email = neu; db.setze('Benutzer', ich);
  },

  /* Eigene Auswahl, welche Nachrichten per E-Mail und als Push kommen */
  nachrichten: function (req, db, ich) {
    setzeNachrichten_(ich, req);
    db.setze('Benutzer', ich);
  },

  benutzerSpeichern: function (req, db, ich) {
    pruefe(ich.rolle === 'admin', 'Das darf nur ein Administrator.');
    var e = req.benutzer || {}, alle = db.alle('Benutzer'), name = text_(e.name, 80);
    var b = e.id ? finde_(db, 'Benutzer', e.id, 'Diesen Benutzer gibt es nicht.') : { id: db.zufall(), fehlversuche: 0, gesperrtBis: '' };
    pruefe(!b.geloescht, 'Diesen Benutzer gibt es nicht mehr.');
    pruefe(name, 'Bitte einen Namen eingeben.');
    pruefe(ROLLEN.indexOf(e.rolle) >= 0, 'Unbekannte Rolle.');
    pruefe(!alle.some(function (x) { return x.id !== b.id && !x.geloescht && x.name.toLowerCase() === name.toLowerCase(); }), 'Diesen Namen gibt es schon.');
    // Die eigene PIN nie auf diesem Weg ersetzen: Die Sitzung endet dabei, die neue Start-PIN käme nicht mehr an, und an einem
    // entsperrten Gerät könnte sich sonst jemand ohne Kenntnis der PIN einen dauerhaften Zugang verschaffen.
    pruefe(!(e.pinZurueck && b.id === ich.id), 'Die eigene PIN lässt sich hier nicht zurücksetzen. Ändere sie unter Deinem Namen bei „PIN ändern“. Ist sie vergessen, hilft „PIN vergessen?“ auf der Anmeldeseite oder ein anderer Administrator.');
    var vorRolle = b.rolle, vorMail = b.email || '', vorAktiv = b.aktiv;
    b.name = name; b.rolle = e.rolle; b.aktiv = e.aktiv !== false; b.email = mail_(e.email);
    if (e.ausfuehrend !== undefined) b.ausfuehrend = !!e.ausfuehrend; // ältere Fassungen der App schicken das Feld nicht
    setzeNachrichten_(b, e);
    if (e.abwBis !== undefined) setzeAbwesenheit_(db, b, e.abwVon, fuehrtAus_(b) ? e.abwBis : '', e.vertretung);
    pruefe((b.rolle === 'admin' && b.aktiv) || alle.some(function (x) { return x.id !== b.id && x.rolle === 'admin' && x.aktiv; }),
      'Mindestens ein aktiver Administrator muss bleiben.');
    // Neue Benutzer und zurückgesetzte Zugänge bekommen eine zufällige Start-PIN. Sie steht nur in dieser einen Antwort.
    var pin = e.pin ? pinOk_(e.pin) : !e.id || e.pinZurueck ? startPin_(db) : '';
    // Neuer Administrator, Aufstieg zum Administrator, neue Start-PIN oder andere E-Mail-Adresse für einen Administrator: nur mit der eigenen PIN
    if (b.rolle === 'admin' && (vorRolle !== 'admin' || pin || b.email !== vorMail || (b.aktiv && !vorAktiv))) {
      pinNoetig_(db, ich, req.eigenePin);
      if (b.id === ich.id) { b.fehlversuche = 0; b.gesperrtBis = ''; }
    }
    if (pin) { setzePin_(db, b, pin); b.pinNeu = true; b.fehlversuche = 0; b.gesperrtBis = ''; b.resetHash = ''; b.resetBis = ''; }
    db.setze('Benutzer', b);
    if (pin || !b.aktiv) sitzungenLoeschen_(db, b.id);
    if (pin && !e.pin) return { pin: pin, name: b.name };
  },

  /* Benutzer vorübergehend auf inaktiv setzen, wieder aktivieren oder löschen. Der Grund wird bewusst nicht erfasst.
     Offene Aufgaben gehen dabei an req.an, leer bedeutet an den Hausmeister. Beim Löschen bleibt nur der Name stehen,
     solange er in Aufgaben vorkommt: So ist weiter zu sehen, wer etwas eingetragen oder erledigt hat. */
  benutzerStatus: function (req, db, ich) {
    pruefe(ich.rolle === 'admin', 'Das darf nur ein Administrator.');
    pruefe(['aktiv', 'inaktiv', 'loeschen'].indexOf(req.art) >= 0, 'Unbekannte Änderung.');
    var b = finde_(db, 'Benutzer', req.id, 'Diesen Benutzer gibt es nicht.'), an = text_(req.an, 64);
    pruefe(!b.geloescht, 'Diesen Benutzer gibt es nicht mehr.');
    pruefe(b.id !== ich.id, 'Den eigenen Zugang kann nur ein anderer Administrator ändern.');
    pruefe(!an || (an !== b.id && db.alle('Benutzer').some(function (x) { return x.id === an && x.aktiv && fuehrtAus_(x); })), 'Diese Person kann keine Aufgaben übernehmen. Bitte jemand anderen wählen.');
    if (req.art === 'loeschen' || b.rolle === 'admin') pinNoetig_(db, ich, req.eigenePin);
    if (req.art === 'aktiv') { b.aktiv = true; b.fehlversuche = 0; b.gesperrtBis = ''; db.setze('Benutzer', b); return; }
    var offen = db.alle('Aufgaben').filter(function (a) { return a.status === 'offen' && a.fuer === b.id; });
    offen.forEach(function (a) {
      a.fuer = an; a.zustand = ''; a.zustandText = ''; a.geaendertAm = db.jetzt(); a.gesehenAm = ''; a.gesehenVon = '';
      if (a.art === 'fahrt') linkWeg_(db, a);
      db.setze('Aufgaben', a);
    });
    sitzungenLoeschen_(db, b.id);
    db.alle('Abos').forEach(function (x) { if (x.benutzer === b.id) db.loesche('Abos', x.id); });
    db.alle('Benutzer').forEach(function (x) { if (x.vertretung === b.id && x.id !== b.id) { x.vertretung = ''; db.setze('Benutzer', x); } });
    if (req.art === 'inaktiv') { b.aktiv = false; b.resetHash = ''; b.resetBis = ''; db.setze('Benutzer', b); }
    else {
      db.setze('Benutzer', { id: b.id, name: b.name, rolle: 'mitarbeiter', aktiv: false, geloescht: true });
      namenAufraeumen_(db);
    }
    if (offen.length) {
      benachrichtige_(db, an ? [an] : rolle_(db, ['hausmeister']), offen.length === 1 ? 'Aufgabe übernommen: ' + kurz_(offen[0]) : offen.length + ' Aufgaben übernommen',
        ich.name + ' hat Dir ' + (offen.length === 1 ? 'eine Aufgabe' : offen.length + ' Aufgaben') + ' von ' + b.name + ' übertragen:\n\n' +
          offen.slice(0, 40).map(function (a) { return '- ' + kurz_(a); }).join('\n') + (offen.length > 40 ? '\n- und weitere' : ''), offen.length === 1 ? offen[0].id : '', ich.id, 'aufgaben');
    }
    return { uebertragen: offen.length };
  },

  /* Viele Benutzer auf einmal: je Name eine zufällige Start-PIN, die nur in dieser Antwort steht */
  benutzerViele: function (req, db, ich) {
    pruefe(ich.rolle === 'admin', 'Das darf nur ein Administrator.');
    pruefe(ROLLEN.indexOf(req.rolle) >= 0, 'Unbekannte Rolle.');
    pruefe(Array.isArray(req.namen) && req.namen.length <= 100, 'Höchstens 100 Namen auf einmal.');
    if (req.rolle === 'admin') pinNoetig_(db, ich, req.eigenePin);
    var namen = ohneDoppelte_(liste_(req.namen, 100, 80)), da = {}, neu = [], gab = [];
    pruefe(namen.length, 'Bitte mindestens einen Namen eingeben.');
    db.alle('Benutzer').forEach(function (b) { if (!b.geloescht) da[b.name.toLowerCase()] = 1; });
    namen.forEach(function (name) {
      if (da[name.toLowerCase()]) { gab.push(name); return; }
      var pin = startPin_(db), b = { id: db.zufall(), name: name, rolle: req.rolle, aktiv: true, ausfuehrend: !!req.ausfuehrend, email: '', pinNeu: true, fehlversuche: 0, gesperrtBis: '' };
      setzeNachrichten_(b, req);
      setzePin_(db, b, pin);
      db.setze('Benutzer', b);
      neu.push({ name: name, pin: pin });
    });
    return { neu: neu, gab: gab };
  }
};

/* Namen gelöschter Benutzer bleiben nur, solange sie in einer Aufgabe oder Rückfrage vorkommen */
function namenAufraeumen_(db) {
  var weg = db.alle('Benutzer').filter(function (b) { return b.geloescht; }), da = {};
  if (!weg.length) return;
  db.alle('Aufgaben').forEach(function (a) {
    [a.fuer, a.erstelltVon, a.erledigtVon, a.gesehenVon].concat((a.teile || []).map(function (t) { return t.von; })).forEach(function (id) { if (id) da[id] = 1; });
  });
  db.alle('Rueckfragen').forEach(function (n) { da[n.von] = 1; });
  weg.forEach(function (b) { if (!da[b.id]) db.loesche('Benutzer', b.id); });
}

function bericht_(db, monat) {
  pruefe(/^\d{4}-(0[1-9]|1[0-2])$/.test(monat), 'Bitte einen Monat wählen, zum Beispiel 2026-12.');
  var von = monat + '-01', bis = terminNr(von, 'monate', 1, 1), heute = db.heute(), alle = db.alle('Aufgaben'), namen = {};
  db.alle('Benutzer').forEach(function (b) { namen[b.id] = b.name; });
  function im(iso) { var t = iso ? db.tag(iso) : ''; return t >= von && t < bis; }
  function zaehle(l, f) {
    var z = {};
    l.forEach(function (a) { var k = f(a); z[k] = (z[k] || 0) + 1; });
    return Object.keys(z).map(function (k) { return [k, z[k]]; }).sort(function (x, y) { return y[1] - x[1]; }).slice(0, 8);
  }
  var neu = alle.filter(function (a) { return im(a.erstelltAm); });
  var fertig = alle.filter(function (a) { return a.status === 'erledigt' && im(a.erledigtAm); });
  // Wiederkehrende Aufgaben entstehen lange vor ihrem Termin und würden die Dauer verfälschen
  var tage = fertig.filter(function (a) { return !a.wiederholung; })
    .map(function (a) { return (Date.parse(a.erledigtAm) - Date.parse(a.erstelltAm)) / 864e5; }).sort(function (x, y) { return x - y; });
  var rund = fertig.filter(function (a) { return a.art === 'rundgang'; });
  /* Aufstellung je zuständiger Person: was im Monat erledigt wurde und was bis zum Monatsende eingetragen wurde und heute noch offen ist.
     Nicht fristgerecht Erledigtes und Überfälliges ist gekennzeichnet. Fahrdienste stehen ohne Fahrgast und Adresse darin. */
  var gruppen = {}, personen = [];
  alle.forEach(function (a) {
    var fertigIm = a.status === 'erledigt' && im(a.erledigtAm);
    if (!fertigIm && !(a.status === 'offen' && db.tag(a.erstelltAm) < bis)) return;
    var k = a.fuer || '', g = gruppen[k], tag = a.erledigtAm ? db.tag(a.erledigtAm) : '', f = frist_(a, tag, heute);
    if (!g) personen.push(g = gruppen[k] = { id: k, name: k ? namen[k] || 'Unbekannt' : 'Hausmeister', erledigt: 0, puenktlich: 0, spaet: 0, offen: 0, ueberfaellig: 0, zeilen: [] });
    if (fertigIm) { g.erledigt++; if (f.art === 'spaet') g.spaet++; else if (f.art === 'puenktlich') g.puenktlich++; }
    else { g.offen++; if (f.art === 'ueberfaellig') g.ueberfaellig++; }
    g.zeilen.push({ titel: a.art === 'fahrt' ? 'Fahrdienst' : a.titel, ort: a.art === 'fahrt' ? '' : a.ort || '', faellig: a.faellig || '', uhrzeit: a.uhrzeit || '',
      erledigt: fertigIm ? tag : '', von: fertigIm ? namen[a.erledigtVon] || 'Unbekannt' : '', frist: f.art, tage: f.tage, dringend: !!a.dringend });
  });
  personen.sort(function (x, y) { return x.id === '' ? -1 : y.id === '' ? 1 : x.name < y.name ? -1 : 1; });
  personen.forEach(function (g) {
    // Erledigtes nach Datum, danach das Offene nach Termin
    g.zeilen.sort(function (x, y) { var p = (x.erledigt || '9') + (x.faellig || '9'), q = (y.erledigt || '9') + (y.faellig || '9'); return p < q ? -1 : p > q ? 1 : 0; });
    g.mehr = Math.max(0, g.zeilen.length - 400); g.zeilen = g.zeilen.slice(0, 400);
  });
  function summe(k) { return personen.reduce(function (n, g) { return n + g[k]; }, 0); }
  return {
    personen: personen, puenktlich: summe('puenktlich'), spaet: summe('spaet'),
    monat: monat, neu: neu.length, erledigt: fertig.length,
    offen: alle.filter(function (a) { return a.status === 'offen'; }).length,
    ueberfaellig: alle.filter(function (a) { return a.status === 'offen' && a.faellig && a.faellig < heute; }).length,
    median: tage.length ? Math.round(tage[Math.floor((tage.length - 1) / 2)] * 10) / 10 : null,
    orte: zaehle(neu, function (a) { return a.ort || 'Ohne Ort'; }),
    bereiche: zaehle(neu, function (a) { return a.bereich || 'Ohne Bereich'; }),
    wer: zaehle(fertig, function (a) { return namen[a.erledigtVon] || 'Unbekannt'; }),
    rundgaenge: rund.length,
    maengel: rund.reduce(function (s, a) { return s + (a.ergebnis || []).filter(function (x) { return !x.ok; }).length; }, 0)
  };
}

/* Läuft einmal täglich. Alles, was morgens ansteht, kommt je Person in einer einzigen E-Mail (und höchstens einer Push-Nachricht):
   Morgenübersicht, überfällige eigene Meldungen und für Administratoren, was liegen bleibt. Wer eine Art abgewählt hat, bekommt den Abschnitt nicht. */
function taeglich_(db) {
  db = mitRev_(db);
  var es = einstellungen_(db), heute = db.heute(), post = {}, text = '';
  function d(s) { return s.split('-').reverse().join('.'); }
  function versuche(f) { try { return f(); } catch (g) { if (typeof console !== 'undefined') console.error(g && g.stack || g); return ''; } }
  versuche(function () { fahrtenAufraeumen_(db, es, heute); });
  var frei = !!frei_(es, heute); // an freien Tagen kommt morgens nichts, der nächste Arbeitstag holt es nach
  if (!frei) {
    versuche(function () { morgens_(db, es, heute, d, post); });
    versuche(function () { aufgeschoben_(db, d, post); });
    versuche(function () { mahnen_(db, es, heute, d, post); });
  }
  // Beginnt oder endet eine Abwesenheit, ändert sich, wer zuständig ist: Die Geräte sollen den Stand neu holen
  if (db.alle('Benutzer').some(function (b) { return b.abwBis && b.abwBis >= terminNr(heute, 'tage', 1, -1); })) db.revPlus();
  if (frei) return '';
  text = versuche(function () { return liegt_(db, es, heute, d, post); });
  sendePost_(db, post);
  return text;
}
/* Sammelt einen Abschnitt für die Morgenpost einer Person. „ids“ sind die darin genannten Aufgaben. */
function lege_(post, b, art, betreff, text, ids) {
  var p = post[b.id] = post[b.id] || { mail: [], push: false, ids: {} };
  if (b.email && will_(b, art, 'ohneMail')) { p.mail.push({ betreff: betreff, text: text, ids: ids }); ids.forEach(function (x) { p.ids[x] = 1; }); }
  if (art !== 'tages' && will_(b, art, 'ohnePush')) p.push = true;
}
function sendePost_(db, post, spaeter) {
  var push = [];
  db.alle('Benutzer').forEach(function (b) {
    var p = post[b.id];
    if (!p || !b.aktiv) return;
    var betreff = p.mail.map(function (x) { return x.betreff; }).filter(Boolean).join(', ') || 'Tagesübersicht';
    var eine = p.mail.length === 1 && p.mail[0].ids.length === 1 ? p.mail[0].ids[0] : '';
    if (p.mail.length) sende_(db, b.email, appName_(db) + ': ' + betreff, (spaeter ? '' : 'Guten Morgen!\n\n') + p.mail.map(function (x) { return x.text; }).join('\n\n\n'), eine);
    if (p.push) push.push(b.id);
  });
  if (push.length) db.push(push);
}
/* Für Administratoren: was seit mindestens drei Tagen überfällig ist und welche Wartungen anstehen. Was in derselben E-Mail schon steht, wird nicht wiederholt. */
function liegt_(db, es, heute, d, post) {
  if (es.tagesmail === false) return '';
  var grenze = terminNr(heute, 'tage', 1, -3), bald = terminNr(heute, 'tage', 1, 14), namen = {};
  db.alle('Benutzer').forEach(function (b) { namen[b.id] = b.name; });
  var spaet = db.alle('Aufgaben').filter(function (a) { return a.status === 'offen' && a.faellig && a.faellig <= grenze; })
    .sort(function (x, y) { return x.faellig < y.faellig ? -1 : 1; });
  var wartung = db.alle('Anlagen').filter(function (x) { return x.naechste && x.naechste <= bald; })
    .sort(function (x, y) { return x.naechste < y.naechste ? -1 : 1; });
  function fasse(schon) {
    var l = spaet.filter(function (a) { return !schon[a.id]; }), teile = [];
    if (l.length) {
      teile.push((l.length < spaet.length ? 'Außerdem seit' : 'Seit') + ' mindestens drei Tagen überfällig (' + l.length + '):\n' + l.slice(0, 30).map(function (a) {
        return '- ' + (a.art === 'fahrt' ? 'Fahrdienst' : a.titel + (a.ort ? ' (' + a.ort + ')' : '')) + ', fällig am ' + d(a.faellig) + (a.fuer ? ', zuständig: ' + (namen[a.fuer] || 'unbekannt') : '');
      }).join('\n') + (l.length > 30 ? '\n- und ' + (l.length - 30) + ' weitere' : ''));
    }
    if (wartung.length) {
      teile.push('Wartungen, die fällig sind oder in den nächsten 14 Tagen anstehen:\n' + wartung.map(function (x) {
        return '- ' + x.name + ', ' + d(x.naechste) + (x.firma ? ', ' + x.firma : '');
      }).join('\n'));
    }
    return teile.join('\n\n');
  }
  db.alle('Benutzer').forEach(function (b) {
    if (!b.aktiv || b.rolle !== 'admin') return;
    var t = fasse((post[b.id] || { ids: {} }).ids);
    if (t) lege_(post, b, 'tages', '', t, []);
  });
  return fasse({});
}
/* Morgenübersicht für alle, die Aufgaben erledigen: was heute fällig, überfällig oder dringend ist, dazu die Termine der nächsten Tage.
   Jeder bekommt nur, wofür er zuständig ist. Sie kommt nur an Arbeitstagen. */
function morgens_(db, es, heute, d, post) {
  if (es.morgens === false) return;
  var alleOffen = db.alle('Aufgaben').filter(function (a) { return a.status === 'offen'; });
  function rang(a) { return (a.faellig || '9') + ' ' + (a.uhrzeit || '99'); }
  function name(a) { return a.art === 'fahrt' ? 'Fahrdienst' : a.titel + (a.ort ? ' (' + a.ort + ')' : ''); }
  // Vorschau bis einschließlich zum nächsten Arbeitstag, damit auch Termine an freien Tagen vorher angekündigt sind
  var bis = arbeitstagAb_(es, terminNr(heute, 'tage', 1, 1));
  db.alle('Benutzer').forEach(function (b) {
    if (!b.aktiv || !fuehrtAus_(b) || abwesend_(b, heute)) return;
    mitVertretung_(db, b);
    var offen = alleOffen.filter(function (a) { return zustaendig_(a, b); });
    var dran = offen.filter(function (a) { return (a.faellig && a.faellig <= heute) || a.dringend; }).sort(function (x, y) {
      return (y.dringend ? 1 : 0) - (x.dringend ? 1 : 0) || (rang(x) < rang(y) ? -1 : 1);
    });
    var bald = offen.filter(function (a) { return a.uhrzeit && a.faellig > heute && a.faellig <= bis; }).sort(function (x, y) { return rang(x) < rang(y) ? -1 : 1; });
    // Erinnerung vor Fristablauf: einmalige Aufgaben ohne Uhrzeit, die im selben Zeitraum fällig werden
    var frist = es.erinnern === false ? [] : offen.filter(function (a) { return !a.uhrzeit && !a.wiederholung && !a.dringend && a.faellig > heute && a.faellig <= bis; })
      .sort(function (x, y) { return rang(x) < rang(y) ? -1 : 1; });
    if (!dran.length && !bald.length && !frist.length) return;
    // Dazu alles Übrige, wofür die Person zuständig ist, damit die eine E-Mail vollständig ist
    var genannt = {}, rest;
    dran.concat(bald, frist).forEach(function (a) { genannt[a.id] = 1; });
    rest = offen.filter(function (a) { return !genannt[a.id]; }).sort(function (x, y) { return rang(x) < rang(y) ? -1 : 1; });
    var text = (!dran.length ? 'Für heute steht nichts an.' : 'Heute ' + (dran.length === 1 ? 'steht 1 Aufgabe' : 'stehen ' + dran.length + ' Aufgaben') + ' an:\n' + dran.slice(0, 30).map(function (a) {
      return '- ' + (a.dringend ? 'Dringend: ' : '') + (a.uhrzeit && a.faellig === heute ? a.uhrzeit + ' Uhr: ' : '') + name(a) + (a.faellig && a.faellig < heute ? ', überfällig seit ' + d(a.faellig) : '');
    }).join('\n') + (dran.length > 30 ? '\n- und ' + (dran.length - 30) + ' weitere' : '')) +
      (bald.length ? '\n\nTermine in den nächsten Tagen:\n' + bald.map(function (a) { return '- ' + wann_(a) + ': ' + name(a); }).join('\n') : '') +
      (frist.length ? '\n\nBald fällig:\n' + frist.map(function (a) { return '- ' + d(a.faellig) + ': ' + name(a); }).join('\n') : '') +
      (rest.length ? '\n\nAußerdem offen:\n' + rest.slice(0, 30).map(function (a) { return '- ' + name(a) + (a.faellig ? ', fällig am ' + d(a.faellig) : ''); }).join('\n') + (rest.length > 30 ? '\n- und ' + (rest.length - 30) + ' weitere' : '') : '') +
      '\n\nInsgesamt offen: ' + offen.length;
    lege_(post, b, 'morgen', dran.length ? 'Heute ' + (dran.length === 1 ? '1 Aufgabe' : dran.length + ' Aufgaben') : bald.length ? 'Termine in den nächsten Tagen' : 'Bald fällig', text, dran.slice(0, 30).map(function (a) { return a.id; }));
  });
}
/* Überfällig: Wer eine Aufgabe eingetragen hat, erfährt einmal, dass sie nicht fristgerecht erledigt wurde.
   Je Auftraggeber eine Nachricht für alles, was neu überfällig ist. Älteres als sieben Tage wird nicht mehr nachgemeldet. */
/* Ein Termin mit Uhrzeit ist überfällig, wenn er 15 Minuten vorbei ist und noch niemand daran arbeitet. Gilt für Server und Anzeige. */
var KULANZ = 15;
function terminSpaet(a, heute, uhr) {
  if (a.status !== 'offen' || !a.faellig || !a.uhrzeit || a.zustand === 'arbeit' || a.zustand === 'extern') return false;
  function min(s) { return Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5)); }
  return a.faellig < heute || (a.faellig === heute && min(uhr) >= min(a.uhrzeit) + KULANZ);
}
/* Falls die Morgenpost ausgefallen ist: Aufgeschobenes geht spätestens ab 8:15 Uhr allein hinaus */
function nachholen_(db, es, heute, uhr) {
  if (uhr < '08:15' || ruht_(es, heute, uhr) || !db.alle('Einstellungen').some(function (x) { return x.id.indexOf('post-') === 0; })) return;
  var post = {};
  aufgeschoben_(db, function (s) { return s.split('-').reverse().join('.'); }, post);
  sendePost_(db, post, true);
}
/* Einmal je Termin eine Push-Nachricht an die Zuständigen und an die Person, die ihn eingetragen hat. Älteres als gestern bleibt außen vor. */
function termineSpaet_(db) {
  db = mitRev_(db);
  var heute = db.heute(), uhr = db.uhr(), grenze = terminNr(heute, 'tage', 1, -1), es = einstellungen_(db), ruht = ruht_(es, heute, uhr);
  // In der Ruhezeit nur Dringendes, wenn das so eingestellt ist. Was liegen bleibt, steht in der nächsten Morgenübersicht.
  function dran(a) { return (ruht ? es.ruhe !== 'nichts' && a.dringend && a.faellig >= grenze : a.faellig === heute) && terminSpaet(a, heute, uhr) && a.spaetGemeldet !== a.faellig + ' ' + a.uhrzeit; }
  nachholen_(db, es, heute, uhr);
  if (es.erinnern === false || !db.alle('Aufgaben').some(dran)) return 0;
  return db.sperre(function () {
    var ids = [], n = 0;
    db.alle('Aufgaben').filter(dran).forEach(function (a) {
      a.spaetGemeldet = a.faellig + ' ' + a.uhrzeit; db.setzeStill('Aufgaben', a); n++;
      zustaendige_(db, a).concat([a.erstelltVon]).forEach(function (id) { if (ids.indexOf(id) < 0) ids.push(id); });
    });
    ids = db.alle('Benutzer').filter(function (b) { return b.aktiv && ids.indexOf(b.id) >= 0 && will_(b, 'fristen', 'ohnePush'); }).map(function (b) { return b.id; });
    // Push kommt ohne Inhalt an. Das Gerät fragt damit nach, ob es um einen überfälligen Termin geht (pushArt).
    db.alle('Abos').forEach(function (x) { if (ids.indexOf(x.benutzer) >= 0) { x.spaet = db.jetzt(); db.setze('Abos', x); } });
    if (ids.length) db.push(ids);
    return n;
  });
}
function mahnen_(db, es, heute, d, post) {
  db = mitRev_(db);
  if (es.erinnern === false) return 0;
  return db.sperre(function () {
    var grenze = heute, namen = {}, je = {}, n = 0, i;
    for (i = 0; i < 60 && (i < 7 || frei_(es, grenze)); i++) grenze = terminNr(grenze, 'tage', 1, -1); // nach langen Betriebsferien weiter zurück
    db.alle('Benutzer').forEach(function (b) { namen[b.id] = b.name; });
    db.alle('Aufgaben').forEach(function (a) {
      if (a.status !== 'offen' || !a.faellig || a.faellig >= heute || a.faellig < grenze || a.gemahnt === a.faellig) return;
      a.gemahnt = a.faellig;
      db.setzeStill('Aufgaben', a);
      if (zustaendige_(db, a).indexOf(a.erstelltVon) >= 0) return; // wer selbst zuständig ist, sieht es in seiner Morgenübersicht
      (je[a.erstelltVon] = je[a.erstelltVon] || []).push(a); n++;
    });
    Object.keys(je).forEach(function (wer) {
      var l = je[wer].sort(function (x, y) { return x.faellig < y.faellig ? -1 : 1; });
      var b = db.alle('Benutzer').filter(function (z) { return z.id === wer && z.aktiv; })[0];
      if (!b) return;
      lege_(post, b, 'fristen', post[wer] && post[wer].mail.length ? (l.length === 1 ? '1 eigene Meldung überfällig' : l.length + ' eigene Meldungen überfällig') : l.length === 1 ? 'Überfällig: ' + kurz_(l[0]) : l.length + ' Aufgaben sind überfällig',
        (l.length === 1 ? 'Eine Aufgabe, die Du eingetragen hast, wurde nicht fristgerecht erledigt:' : 'Diese Aufgaben, die Du eingetragen hast, wurden nicht fristgerecht erledigt:') + '\n\n' + l.map(function (a) {
          return '- ' + (a.art === 'fahrt' ? 'Fahrdienst am ' + wann_(a) : a.titel + (a.ort ? ' (' + a.ort + ')' : '') + ', fällig am ' + d(a.faellig)) + ', zuständig: ' + (a.fuer ? namen[a.fuer] || 'unbekannt' : 'Hausmeister');
        }).join('\n'), l.map(function (a) { return a.id; }));
    });
    return n;
  });
}
/* Datensparsamkeit: Ist es eingestellt, verschwinden Fahrgast, Adressen, Telefon und Texte eines Fahrdienstes einige Zeit nach der Erledigung.
   Dass die Fahrt stattfand, wann und wer sie gefahren hat, bleibt stehen. */
function fahrtenAufraeumen_(db, es, heute) {
  db = mitRev_(db);
  var tage = Number(es.fahrtLoeschen) || 0;
  if (!tage) return 0;
  return db.sperre(function () {
    var grenze = terminNr(heute, 'tage', 1, -tage), frei = [], n = 0;
    db.alle('Aufgaben').forEach(function (a) {
      if (a.art !== 'fahrt' || a.status !== 'erledigt' || (a.fahrt && a.fahrt.leer) || db.tag(a.erledigtAm) > grenze) return;
      frei = frei.concat(alleFotos_(a));
      a.fahrt = { gast: '', von: '', nach: '', tel: '', leer: true };
      a.titel = 'Fahrdienst'; a.beschreibung = ''; a.erledigtNotiz = ''; a.fotos = []; a.erledigtFotos = [];
      db.setze('Aufgaben', a);
      db.alle('Rueckfragen').forEach(function (r) { if (r.aufgabe === a.id) db.loesche('Rueckfragen', r.id); });
      n++;
    });
    if (n) { fotoFrei_(db, frei); db.revPlus(); }
    return n;
  });
}

function verarbeite(req, db) {
  try {
    db = mitRev_(db);
    var a = req.aktion;
    if (a === 'anmelden') return db.sperre(function () { var r = anmelden_(req, db); r.ok = true; return r; });
    if (a === 'pinVergessen') return db.sperre(function () { pinVergessen_(req, db); return { ok: true }; });
    if (a === 'pinNeuSetzen') return db.sperre(function () { return pinNeuSetzen_(req, db); });
    /* Das Gerät hat eine Push-Nachricht bekommen und fragt, worum es geht. Ausweis ist seine geheime Push-Adresse, die Antwort nennt nichts Näheres. */
    if (a === 'pushArt') return db.sperre(function () {
      var id = db.hash(String(req.endpoint || '')), x = db.alle('Abos').filter(function (y) { return y.id === id; })[0];
      var spaet = !!(x && x.spaet && Date.parse(db.jetzt()) - Date.parse(x.spaet) < 6e5);
      if (x && x.spaet) { x.spaet = ''; db.setze('Abos', x); }
      return { ok: true, spaet: spaet };
    });
    if (a === 'externLesen' || a === 'externFoto') {
      var x = extern_(req, db), t = x.a;
      if (a === 'externFoto') {
        pruefe(t.fotos.indexOf(req.id) >= 0, 'Dieses Foto gibt es nicht.');
        return { ok: true, jpeg: db.fotoLesen(req.id) };
      }
      return { ok: true, auftrag: { titel: t.titel, ort: t.ort, beschreibung: t.beschreibung, faellig: t.faellig, uhrzeit: t.uhrzeit || '', dringend: t.dringend,
        teile: externTeile_(t), punkte: t.punkte || [],
        fotos: t.fotos, offen: t.status === 'offen', gemeldet: t.externAm || '' } };
    }
    /* Die Firma hakt Teilaufgaben ab. Zurücknehmen kann sie nur, was sie selbst abgehakt hat. */
    if (a === 'externTeil') return db.sperre(function () {
      var x = extern_(req, db), t = x.a, y = (t.teile || [])[Math.floor(Number(req.nr))], ok = req.haken === true;
      pruefe(t.status === 'offen', 'Diese Aufgabe ist bereits abgeschlossen.');
      pruefe(y && y.t === text_(req.text, 120), 'Die Teilaufgaben wurden inzwischen geändert. Bitte die Seite neu laden.');
      pruefe(ok || !y.ok || y.firma, 'Diese Teilaufgabe hat der Auftraggeber abgehakt.');
      if (ok !== !!y.ok) {
        y.ok = ok; y.am = ok ? db.jetzt() : ''; y.von = '';
        if (ok) y.firma = true; else delete y.firma;
        db.setze('Aufgaben', t);
        db.revPlus();
      }
      return { ok: true, teile: externTeile_(t) };
    });
    if (a === 'externMelden') return db.sperre(function () {
      var x = extern_(req, db), t = x.a, name = text_(req.name, 80), bilder = jpegs_(req.fotos, 2), alt = t.externFotos || [];
      pruefe(t.status === 'offen', 'Diese Aufgabe ist bereits abgeschlossen.');
      pruefe(name, 'Bitte Firma und Namen angeben.');
      t.externFotos = bilder.map(function (f) { return db.fotoSpeichern(f.jpeg, t.titel + ' Firma'); });
      t.externName = name; t.externNotiz = text_(req.notiz, 1000); t.externGrund = (t.teile || []).some(function (y) { return !y.ok; }) ? text_(req.grund, 500) : ''; t.externAm = t.geaendertAm = db.jetzt();
      t.zustand = 'extern'; t.zustandText = '';
      db.setze('Aufgaben', t);
      fotoFrei_(db, alt);
      db.revPlus();
      benachrichtige_(db, rolle_(db, ['hausmeister']).concat([x.l.von]), 'Firma meldet fertig: ' + t.titel,
        name + ' meldet die Arbeit als fertig.' + teilText_(t, t.externGrund) + (t.externNotiz ? '\n\n' + t.externNotiz : '') + '\n\nAufgabe: ' + t.titel, t.id, '', 'firma');
      return { ok: true };
    });
    var sid = db.hash(String(req.token || '')), wer = function () {
      var s = db.alle('Sitzungen').filter(function (x) { return x.id === sid && x.bis > db.jetzt(); })[0];
      var b = s && db.alle('Benutzer').filter(function (x) { return x.id === s.benutzer && x.aktiv; })[0];
      pruefe(b, 'Bitte neu anmelden.', 'ANMELDEN');
      return mitVertretung_(db, b);
    };
    if (a === 'abmelden') return db.sperre(function () { db.loesche('Sitzungen', sid); return { ok: true }; });
    if (a === 'pinAendern') return db.sperre(function () {
      var b = wer();
      pruefe(pinStimmt_(db, b, req.alt), 'Die bisherige PIN stimmt nicht.');
      pruefe(req.alt !== req.neu, 'Bitte eine andere PIN als bisher wählen.');
      setzePin_(db, b, pinOk_(req.neu)); b.pinNeu = false; b.resetHash = ''; b.resetBis = '';
      db.setze('Benutzer', b);
      sitzungenLoeschen_(db, b.id, sid);
      return { ok: true, stand: stand_(db, b, req) };
    });
    /* Aus dem Stand-by zurück: Die Sitzung besteht noch, die PIN wird noch einmal geprüft. Fehlversuche zählen wie bei der Anmeldung. */
    if (a === 'entsperren') return db.sperre(function () {
      var b = wer();
      pruefe(!b.pinNeu, 'Bitte zuerst eine eigene PIN festlegen.', 'PIN_NEU');
      if (pinVersuch_(db, b, req.pin)) return { ok: true, stand: stand_(db, b, req) };
      if (b.gesperrtBis) { sitzungenLoeschen_(db, b.id); throw new Abbruch('Zu viele Fehlversuche. Du wurdest abgemeldet. Bitte in 15 Minuten erneut versuchen.', 'ANMELDEN'); }
      throw new Abbruch('Die PIN stimmt nicht.', 'PIN');
    });
    /* Alles, was etwas ändert: Anmeldung und Änderung in einem Zug unter der Sperre (so wird jede Tabelle nur einmal gelesen) */
    if (Object.prototype.hasOwnProperty.call(AKTIONEN, a)) return db.sperre(function () {
      var selbst = wer();
      pruefe(!selbst.pinNeu, 'Bitte zuerst eine eigene PIN festlegen.', 'PIN_NEU');
      var mehr = AKTIONEN[a](req, db, selbst) || {};
      if (!mehr.still) db.revPlus();
      mehr.ok = true; mehr.stand = stand_(db, wer(), req);
      return mehr;
    });
    var ich = wer();
    pruefe(!ich.pinNeu, 'Bitte zuerst eine eigene PIN festlegen.', 'PIN_NEU');
    if (a === 'sync') return req.rev === db.rev() ? { ok: true, gleich: true } : { ok: true, stand: stand_(db, ich, req) };
    if (a === 'foto') {
      pruefe(db.alle('Aufgaben').some(function (x) { return sieht_(x, ich) && alleFotos_(x).indexOf(req.id) >= 0; }), 'Dieses Foto gibt es nicht.');
      return { ok: true, jpeg: db.fotoLesen(req.id) };
    }
    if (a === 'vorschau') { // kleine Bilder für die Liste, mehrere auf einmal
      var frei = {}, klein = {};
      db.alle('Aufgaben').forEach(function (x) { if (sieht_(x, ich)) alleFotos_(x).forEach(function (f) { frei[f] = 1; }); });
      (Array.isArray(req.ids) ? req.ids : []).slice(0, 12).forEach(function (f) {
        if (Object.prototype.hasOwnProperty.call(frei, f)) klein[f] = db.fotoVorschau ? db.fotoVorschau(f) : '';
      });
      return { ok: true, bilder: klein };
    }
    if (a === 'archiv') {
      var grenze = text_(req.vor, 30) || new Date(Date.parse(db.jetzt()) - ARCHIV_TAGE * 864e5).toISOString(), da = {};
      var alt = db.alle('Aufgaben').filter(function (x) { return x.status === 'erledigt' && x.erledigtAm < grenze && sieht_(x, ich); })
        .sort(function (x, y) { return x.erledigtAm < y.erledigtAm ? 1 : -1; });
      var teil = alt.slice(0, 60);
      teil.forEach(function (x) { da[x.id] = 1; });
      return { ok: true, aufgaben: teil, nachrichten: db.alle('Rueckfragen').filter(function (n) { return da[n.aufgabe]; }), weiter: alt.length > teil.length };
    }
    if (a === 'bericht') {
      pruefe(ich.rolle === 'admin', 'Das darf nur ein Administrator.');
      return { ok: true, bericht: bericht_(db, text_(req.monat, 7)) };
    }
    if (a === 'export') {
      pruefe(ich.rolle === 'admin', 'Das darf nur ein Administrator.');
      var von = text_(req.von, 10), bis = text_(req.bis, 10), zahl = {};
      pruefe(istDatum(von) && istDatum(bis) && von <= bis, 'Bitte einen gültigen Zeitraum wählen.');
      db.alle('Rueckfragen').forEach(function (n) { zahl[n.aufgabe] = (zahl[n.aufgabe] || 0) + 1; });
      function drin(iso) { var t = iso ? db.tag(iso) : ''; return t >= von && t <= bis; }
      // Alles, was im Zeitraum gemeldet oder erledigt wurde
      return { ok: true, aufgaben: db.alle('Aufgaben').filter(function (x) { return drin(x.erstelltAm) || (x.status === 'erledigt' && drin(x.erledigtAm)); })
        .sort(function (x, y) { return x.erstelltAm < y.erstelltAm ? -1 : 1; }).map(function (x) { x.fragen = zahl[x.id] || 0; return x; }) };
    }
    throw new Abbruch('Unbekannte Aktion.');
  } catch (f) {
    if (f instanceof Abbruch) return { ok: false, fehler: f.text, code: f.code };
    if (typeof console !== 'undefined') console.error(f && f.stack || f);
    return { ok: false, fehler: 'Speichern oder Laden ist fehlgeschlagen. Bitte erneut versuchen.', code: 'SERVER' };
  }
}
