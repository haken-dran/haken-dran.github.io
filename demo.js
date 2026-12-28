/* Demo-Speicher: Beispieldaten nur in diesem Browser. */
/* Rolle, Name, Kennung (sonst die Rolle), Beschriftung des Knopfs (sonst die Rolle) */
var DEMO_NUTZER = [['admin', 'Andrea Admin'], ['hausmeister', 'Hans Hausmeister'], ['mitarbeiter', 'Mia Mitarbeiterin'], ['mitarbeiter', 'Britta Büro', 'buero', 'Ausführende']];
var DEMO_PIN = '482913';
function demoDb() {
  var K = 'hm-demo4', d;
  try { d = JSON.parse(localStorage.getItem(K)); } catch (e) {}
  function zufall() { return 'xxxxxxxx-xxxx-4xxx-xxxx-xxxxxxxxxxxx'.replace(/x/g, function () { return (Math.random() * 16 | 0).toString(16); }); }
  function tag(iso) { return new Date(iso).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' }); }
  function heute() { return tag(Date.now()); }
  function plus(t) { return terminNr(heute(), 'tage', 1, t); }
  function neu() {
    d = { rev: 1, fotos: {}, Benutzer: [], Aufgaben: [], Rueckfragen: [], Sitzungen: [], Orte: [], Anlagen: [], Einstellungen: [], Links: [], Abos: [] };
    DEMO_NUTZER.forEach(function (n) { if (!n[2]) d.Benutzer.push({ id: 'demo-' + n[0], name: n[1], rolle: n[0], aktiv: true, salz: '', pin: ':' + DEMO_PIN }); });
    [['eingang', 'Haupteingang', 'EG', 'Klinik'], ['empfang', 'Empfang', 'EG', 'Klinik'], ['flur2', 'Flur 2. OG', '2. OG', 'Klinik'],
      ['kueche1', 'Teeküche 1. OG', '1. OG', 'Klinik'], ['gips', 'Gipsraum Labor', 'UG', 'Labor'], ['hof', 'Hof', 'Außenbereich', 'Außenanlagen'],
      ['garage', 'Tiefgarage', 'Tiefgarage', 'Fuhrpark']].forEach(function (o) { d.Orte.push({ id: 'ort-' + o[0], name: o[1], etage: o[2], bereich: o[3] }); });
    function a(nr, titel, ort, text, tage, von, w, dringend, vorStd, fertigVorStd, mehr) {
      var am = new Date(Date.now() - vorStd * 36e5).toISOString(), f = tage === null ? '' : plus(tage);
      var o = d.Orte.filter(function (x) { return x.id === 'ort-' + ort; })[0];
      var x = { id: 'aufgabe-' + nr, titel: titel, ort: o ? o.name : ort, ortId: o ? o.id : '', bereich: o ? o.bereich : 'Klinik', beschreibung: text, faellig: f, serienstart: f,
        erstelltVon: 'demo-' + von, erstelltAm: am, geaendertAm: am, wiederholung: w, dringend: dringend, fotos: [], art: '', punkte: [], folge: '',
        status: fertigVorStd ? 'erledigt' : 'offen', erledigtVon: fertigVorStd ? 'demo-hausmeister' : '',
        erledigtAm: fertigVorStd ? new Date(Date.now() - fertigVorStd * 36e5).toISOString() : '' };
      Object.keys(mehr || {}).forEach(function (k) { x[k] = mehr[k]; });
      d.Aufgaben.push(x);
    }
    a(1, 'Deckenleuchte flackert', 'flur2', 'Die zweite Leuchte vom Aufzug aus flackert und geht zeitweise ganz aus.', -1, 'mitarbeiter', null, true, 50);
    a(2, 'Laub vor dem Eingang entfernen', 'eingang', 'Bei Nässe rutschig. Bitte auch die Ablaufrinne prüfen.', 0, 'admin', { n: 1, einheit: 'wochen' }, false, 170);
    a(3, 'Unrat neben den Mülltonnen', 'hof', 'Kartons und ein alter Stuhl.', 2, 'mitarbeiter', null, false, 20);
    a(4, 'Notbeleuchtung und Fluchtwege', 'Alle Stockwerke', 'Monatlicher Rundgang.', 0, 'admin', { n: 1, einheit: 'monate' }, false, 400, 0,
      { art: 'rundgang', punkte: ['Rettungszeichen leuchten', 'Notleuchten beim Test in Ordnung', 'Fluchtwege frei', 'Notausgänge lassen sich öffnen'] });
    a(5, 'Türschließer nachstellen', 'Personaleingang', 'Die Tür fällt zu schnell zu.', null, 'mitarbeiter', null, false, 90, 0, { zustand: 'wartet', zustandText: 'Ersatzteil bestellt' });
    a(6, 'Wasserhahn tropft', 'kueche1', '', -3, 'mitarbeiter', null, false, 130, 70, { erledigtNotiz: 'Dichtung getauscht.' });
    a(7, 'Reifenwechsel Praxisfahrzeuge', 'garage', 'Winterreifen liegen im Lager.', 9, 'admin', null, false, 30);
    fahrtBeispiel(); bueroBeispiel();
    d.Rueckfragen.push({ id: 'frage-0001', aufgabe: 'aufgabe-3', von: 'demo-hausmeister', am: new Date(Date.now() - 5 * 36e5).toISOString(), text: 'Kann der Stuhl auch weg?' });
    d.Anlagen.push({ id: 'anlage-1', name: 'Aufzug', ort: 'Treppenhaus', firma: 'Beispiel Aufzüge GmbH', telefon: '06157 555-0100', intervall: 12, naechste: plus(20), letzte: '', notiz: 'Notruf steht im Aufzug.' },
      { id: 'anlage-2', name: 'Heizung', ort: 'Keller', firma: 'Muster Heizungsbau', telefon: '06157 555-0134', intervall: 12, naechste: plus(-5), letzte: '', notiz: '' },
      { id: 'anlage-3', name: 'Klimaanlage', ort: 'Dach', firma: 'Beispiel Klimatechnik', telefon: '06157 555-0178', intervall: 6, naechste: plus(120), letzte: '', notiz: '' });
  }
  /* Ein Fahrdienst als Beispiel, mit erfundenem Namen */
  function fahrtBeispiel() {
    var am = new Date(Date.now() - 6 * 36e5).toISOString(), f = plus(1);
    d.Aufgaben.push({ id: 'aufgabe-fahrt', titel: 'Fahrdienst', ort: '', ortId: '', bereich: '', beschreibung: 'Bitte klingeln, der Fahrgast braucht etwas Zeit.', faellig: f, uhrzeit: '09:30', serienstart: f,
      erstelltVon: 'demo-admin', erstelltAm: am, geaendertAm: am, wiederholung: null, dringend: false, fotos: [], art: 'fahrt', punkte: [], folge: '', status: 'offen', erledigtVon: '', erledigtAm: '',
      fahrt: { gast: 'Martin Mustermann', von: 'Musterstraße 123, Frankfurt', nach: 'Klinik', tel: '069 555-0142' } });
    d.mitFahrt = 1;
  }
  /* Eine Ausführende aus dem Büro mit zwei zugewiesenen Aufgaben, eine davon verspätet erledigt */
  function bueroBeispiel() {
    function vor(std) { return new Date(Date.now() - std * 36e5).toISOString(); }
    function b(nr, titel, text, tage, fertigVorStd) {
      var f = plus(tage);
      d.Aufgaben.push({ id: 'aufgabe-buero' + nr, titel: titel, ort: '', ortId: '', bereich: '', beschreibung: text, faellig: f, uhrzeit: '', serienstart: f, fuer: 'demo-buero',
        erstelltVon: 'demo-admin', erstelltAm: vor(100), geaendertAm: vor(100), wiederholung: null, dringend: false, fotos: [], art: '', punkte: [], folge: '',
        status: fertigVorStd ? 'erledigt' : 'offen', erledigtVon: fertigVorStd ? 'demo-buero' : '', erledigtAm: fertigVorStd ? vor(fertigVorStd) : '' });
    }
    d.Benutzer.push({ id: 'demo-buero', name: 'Britta Büro', rolle: 'mitarbeiter', ausfuehrend: true, aktiv: true, salz: '', pin: ':' + DEMO_PIN });
    b(1, 'Druckerpapier und Toner besorgen', 'Zwei Kartons A4, Toner für den Drucker am Empfang.', 1);
    b(2, 'Blumen für den Empfang abholen', 'Bestellt beim Blumenladen um die Ecke.', -3, 30);
    d.mitBuero = 1;
  }
  if (!d || !d.Benutzer || !d.Orte) neu();
  else { if (!d.mitFahrt) fahrtBeispiel(); if (!d.mitBuero) bueroBeispiel(); sichern(); }
  function sichern() { try { localStorage.setItem(K, JSON.stringify(d)); } catch (e) {} }
  function stelle(n, id) { return d[n].map(function (o) { return o.id; }).indexOf(id); }
  return {
    alle: function (n) { return JSON.parse(JSON.stringify(d[n])); },
    setze: function (n, o) { var i = stelle(n, o.id); o = JSON.parse(JSON.stringify(o)); if (i < 0) d[n].push(o); else d[n][i] = o; sichern(); },
    loesche: function (n, id) { var i = stelle(n, id); if (i >= 0) { d[n].splice(i, 1); sichern(); } },
    loescheViele: function (n, ids) { d[n] = d[n].filter(function (o) { return !ids[o.id]; }); sichern(); },
    fotoSpeichern: function (b) { var id = zufall(); d.fotos[id] = b; sichern(); return id; },
    fotoLesen: function (id) { return d.fotos[id]; },
    fotoLoeschen: function (id) { delete d.fotos[id]; sichern(); },
    hash: function (t) { return t; }, zufall: zufall, heute: heute, tag: tag,
    jetzt: function () { return new Date().toISOString(); },
    mail: function () {}, adresse: function () { return location.origin + location.pathname; }, push: function () {}, pushKey: function () { return ''; },
    rev: function () { return d.rev; }, revPlus: function () { d.rev++; sichern(); },
    sperre: function (fn) { return fn(); }
  };
}
