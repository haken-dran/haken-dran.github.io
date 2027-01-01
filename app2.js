/* Oberfläche von Haken dran, Teil 2: Eintragen, Konto, Benutzer, Anlagen und Orte */
/* ---------- Aufgabe eintragen ---------- */
/* ---------- Schnellmeldungen: Knöpfe mit häufigen Mängeln. Administratoren ändern sie gleich hier im Formular. ---------- */
let schnellModus = false, schnellAlt = null, zieht = null;
function zeichneSchnell(behalte) {
  const w = $('#f-schnellfeld');
  if (!w || zieht) return;
  const l = stand.einstellungen.schnell, admin = stand.ich.rolle === 'admin', zeile = $('#f-schnellzeile');
  // Kommt die Antwort des Servers, während schon der nächste Knopf getippt wird, bleibt die Eingabe stehen
  const offen = behalte && zeile && !zeile.hidden ? { alt: schnellAlt, text: $('#f-schnellneu').value } : null;
  if (!admin) schnellModus = false;
  schnellAlt = null;
  w.hidden = (!l.length && !admin) || !!$('#f-fahrt')?.checked; // bei einem Fahrdienst passen die Vorschläge nicht
  w.innerHTML = `<div class="chips" id="f-schnell" role="group" aria-label="Schnellmeldungen">${l.map((s, i) => schnellModus
      ? `<span class="chip teil"><button type="button" data-aendern="${i}" aria-label="${esc(s)} ändern">${esc(s)}</button><button type="button" class="x" data-weg="${i}" aria-label="${esc(s)} löschen"><span aria-hidden="true">×</span></button></span>`
      : `<button type="button" class="zweit" data-nimm="${i}">${esc(s)}</button>`).join('')}${admin && !schnellModus ? '<button type="button" class="leerchip" id="f-schnellplus">+ Neu</button>' : ''}</div>
    <div class="reihe" id="f-schnellzeile" hidden style="margin-top:2px"><input id="f-schnellneu" maxlength="40" placeholder="Text des Knopfes" aria-label="Text des Knopfes" enterkeyhint="done" style="flex:1 1 160px;width:auto"><button type="button" class="knopf" id="f-schnellok">Hinzufügen</button><button type="button" class="zweit" id="f-schnellab">Abbrechen</button></div>
    ${admin && (l.length || schnellModus) ? `<div class="klein schnellfuss"><button type="button" class="linkknopf" id="f-schnelledit">${schnellModus ? 'Fertig' : 'Knöpfe bearbeiten'}</button>${schnellModus ? '<span>Text antippen zum Ändern, × zum Löschen, lange drücken und ziehen zum Sortieren.</span>' : ''}</div>` : ''}`;
  if (!w.dataset.bereit) { w.dataset.bereit = 1; w.addEventListener('click', schnellKlick); w.addEventListener('keydown', schnellTaste); sortierbar(w); }
  if (offen && admin && (offen.alt === null ? !schnellModus : schnellModus && l.includes(offen.alt))) { schnellZeile(offen.alt); $('#f-schnellneu').value = offen.text; }
}
function schnellZeile(alt) {
  schnellAlt = alt;
  $('#f-schnellzeile').hidden = false; $('#f-schnellok').textContent = alt === null ? 'Hinzufügen' : 'Übernehmen';
  document.querySelectorAll('#f-schnell .teil').forEach((c, i) => c.classList.toggle('an', stand.einstellungen.schnell[i] === alt));
  const e = $('#f-schnellneu'); e.value = alt || ''; e.focus();
}
function schnellKlick(e) {
  const z = s => e.target.closest(s), l = stand.einstellungen.schnell;
  if (z('[data-nimm]')) { $('#f-titel').value = l[z('[data-nimm]').dataset.nimm]; ($('#f-ort').value ? $('#f-text') : $('#f-ort')).focus(); }
  else if (z('#f-schnellplus')) schnellZeile(null);
  else if (z('[data-aendern]')) schnellZeile(l[z('[data-aendern]').dataset.aendern]);
  else if (z('#f-schnelledit')) { schnellModus = !schnellModus; zeichneSchnell(); }
  else if (z('#f-schnellab')) zeichneSchnell();
  else if (z('#f-schnellok')) schnellFertig();
  else if (z('[data-weg]')) {
    const i = +z('[data-weg]').dataset.weg, weg = l[i];
    speichereSchnell(l.filter((_, k) => k !== i)).then(ok => ok && melde('Knopf entfernt.', 'Rückgängig', () => {
      const jetzt = [...stand.einstellungen.schnell];
      if (!jetzt.some(s => s.toLowerCase() === weg.toLowerCase())) { jetzt.splice(Math.min(i, jetzt.length), 0, weg); speichereSchnell(jetzt); }
    }));
  }
}
// Eingabetaste im Textfeld darf nicht das ganze Formular absenden
function schnellTaste(e) {
  if (e.target.id !== 'f-schnellneu') return;
  if (e.key === 'Enter') { e.preventDefault(); schnellFertig(); }
  if (e.key === 'Escape') { e.preventDefault(); zeichneSchnell(); }
}
function schnellFertig() {
  const text = $('#f-schnellneu').value.replace(/\s+/g, ' ').trim(), l = [...stand.einstellungen.schnell], i = schnellAlt === null ? -1 : l.indexOf(schnellAlt);
  if (!text) return $('#f-schnellneu').focus();
  if (l.some((s, k) => k !== i && s.toLowerCase() === text.toLowerCase())) return melde('Diesen Knopf gibt es schon.');
  if (i < 0 && l.length >= MAX_SCHNELL) return melde(`Mehr als ${MAX_SCHNELL} Knöpfe passen nicht. Bitte zuerst einen entfernen.`);
  if (i < 0) l.push(text); else l[i] = text;
  speichereSchnell(l).then(ok => ok && melde(i < 0 ? 'Knopf hinzugefügt.' : 'Knopf geändert.'));
}
// Zeigt die neue Liste sofort und speichert sie für alle. Schlägt das fehl, kommt die alte zurück.
async function speichereSchnell(liste) {
  const es = stand.einstellungen, alt = es.schnell;
  es.schnell = liste; zeichneSchnell();
  try { await api('einstellungenSpeichern', { schnell: liste }); } // nur die Knöpfe: Alles andere könnte gerade jemand anders geändert haben
  catch (e) { if (stand) { stand.einstellungen.schnell = alt; zeichneSchnell(); } melde(e.message); return false; }
  zeichneSchnell(true);
  return true;
}
/* Sortieren im Bearbeiten-Modus: lange drücken, ziehen, loslassen (mit der Maus genügt Ziehen) */
function sortierbar(w) {
  let druck = null, losgelassen = 0;
  const kasten = () => $('#f-schnell'), chips = () => [...kasten().children].filter(c => c.classList.contains('teil'));
  const massstab = () => parseFloat(document.documentElement.style.zoom) || 1; // siehe anzeige.js
  const hebe = () => {
    clearTimeout(druck.uhr);
    if (!chips().includes(druck.chip)) { druck = null; return; }
    const r = druck.chip.getBoundingClientRect(), namen = [...stand.einstellungen.schnell];
    chips().forEach((c, k) => { c._name = namen[k]; });
    zieht = { chip: druck.chip, namen, dx: druck.x - r.left, dy: druck.y - r.top, zuletzt: null };
    zieht.chip.classList.add('gehoben');
    try { navigator.vibrate && navigator.vibrate(15); } catch {}
  };
  const setze = () => {
    const c = zieht.chip, m = massstab();
    c.style.transform = 'none';
    const r = c.getBoundingClientRect();
    c.style.transform = `translate(${(druck.x - zieht.dx - r.left) / m}px,${(druck.y - zieht.dy - r.top) / m}px)`;
  };
  const rueckeZu = ziel => {
    const l = chips(), von = l.indexOf(zieht.chip), nach = l.indexOf(ziel);
    if (von === nach || nach < 0) return;
    const andere = l.filter(c => c !== zieht.chip), alt = new Map(andere.map(c => [c, [c.offsetLeft, c.offsetTop]]));
    // Der gehaltene Knopf bleibt im Dokument an seinem Platz, die anderen wandern um ihn herum
    if (nach > von) for (let k = von + 1; k <= nach; k++) kasten().insertBefore(l[k], zieht.chip);
    else { const vor = zieht.chip.nextSibling; for (let k = nach; k < von; k++) kasten().insertBefore(l[k], vor); }
    if (!matchMedia('(prefers-reduced-motion:reduce)').matches) for (const c of andere) {
      const [x, y] = alt.get(c), mx = x - c.offsetLeft, my = y - c.offsetTop;
      if ((mx || my) && c.animate) c.animate([{ transform: `translate(${mx}px,${my}px)` }, { transform: 'none' }], { duration: 160, easing: 'ease-out' });
    }
  };
  const bewege = ev => {
    if (!druck || ev.pointerId !== druck.id) return;
    const weit = Math.hypot(ev.clientX - druck.sx, ev.clientY - druck.sy);
    druck.x = ev.clientX; druck.y = ev.clientY;
    if (!zieht) {
      if (weit > (ev.pointerType === 'mouse' ? 6 : 10)) { if (ev.pointerType === 'mouse') hebe(); else return ende(ev); } // Finger bewegt sich vor dem Anheben: Das ist Blättern
      if (!zieht) return;
    }
    const ueber = chips().find(c => { if (c === zieht.chip) return false; const r = c.getBoundingClientRect(); return druck.x >= r.left && druck.x <= r.right && druck.y >= r.top && druck.y <= r.bottom; }) || null;
    if (ueber && ueber !== zieht.zuletzt) rueckeZu(ueber);
    zieht.zuletzt = ueber;
    setze();
  };
  const ende = ev => {
    if (!druck || (ev && ev.pointerId !== druck.id)) return;
    clearTimeout(druck.uhr); druck = null;
    removeEventListener('pointermove', bewege); removeEventListener('pointerup', ende); removeEventListener('pointercancel', ende);
    if (!zieht) return;
    const d = zieht, folge = chips().map(c => c._name);
    d.chip.classList.remove('gehoben'); d.chip.style.transform = '';
    zieht = null; losgelassen = Date.now();
    if (ev && ev.type === 'pointerup' && folge.join('\n') !== d.namen.join('\n')) {
      // Was während des Ziehens von einem anderen Gerät dazukam, bleibt am Ende stehen
      const jetzt = stand.einstellungen.schnell;
      speichereSchnell([...folge.filter(n => jetzt.includes(n)), ...jetzt.filter(n => !folge.includes(n))]);
    } else zeichneSchnell();
  };
  w.addEventListener('pointerdown', ev => {
    const chip = ev.target.closest('.teil');
    if (druck || zieht || !schnellModus || !ev.isPrimary || ev.button || !chip) return;
    druck = { chip, id: ev.pointerId, sx: ev.clientX, sy: ev.clientY, x: ev.clientX, y: ev.clientY, uhr: 0 };
    druck.uhr = setTimeout(() => { if (druck && !zieht) hebe(); }, 400);
    addEventListener('pointermove', bewege); addEventListener('pointerup', ende); addEventListener('pointercancel', ende);
  });
  w.addEventListener('touchmove', ev => { if (zieht && ev.cancelable) ev.preventDefault(); }, { passive: false });
  w.addEventListener('contextmenu', ev => { if (druck || zieht || Date.now() - losgelassen < 400) ev.preventDefault(); });
  w.addEventListener('click', ev => { if (Date.now() - losgelassen < 400 && ev.target.closest('.teil')) { ev.stopPropagation(); ev.preventDefault(); } }, true); // der Klick, der dem Loslassen folgt
}

function zeigeFormular(art, zielId) {
  const b = $('#blatt'); letztesBlatt = '';
  const a = art === 'bearbeiten' ? stand.aufgaben.find(x => x.id === zielId) : null, ft = a?.fahrt || {};
  if (art === 'bearbeiten' && !a) { formular = null; b.innerHTML = zurueck() + '<p class="leer">Diese Aufgabe gibt es nicht mehr.</p>'; return; }
  const v = (art === 'neu' && vorgabe) || {}; vorgabe = null;
  const qrOrt = art === 'melden' ? stand.orte.find(o => o.id === zielId) : null;
  const stoer = art === 'stoerung' ? stand.anlagen.find(x => x.id === zielId) : null; // über den QR-Code an einer Anlage
  if (art === 'stoerung' && !stoer) { formular = null; b.innerHTML = zurueck() + '<p class="leer">Diese Anlage gibt es nicht mehr.</p>'; return; }
  const vFuer = v.fuer && leute().some(x => x.id === v.fuer) ? v.fuer : '', vorTeile = a?.teile?.map(x => x.t) || v.teile || [];
  const f = formular = { id: a?.id || uuid(), neu: !a, basis: a?.geaendertAm, fotos: (a?.fotos || []).map(id => ({ id })), anlageId: stoer?.id || v.anlageId || '', wartung: !!v.wartung, arbeitet: 0, ortId: '', bereichFest: !!a || !!v.bereich, teileAuf: vorTeile.length > 0 };
  const w = a?.wiederholung, wahl = !w ? '' : w.n === 1 ? w.einheit : 'frei', es = stand.einstellungen;
  const orte = [...new Set([...stand.orte.map(o => o.name), ...stand.aufgaben.map(x => x.ort).filter(Boolean)])].sort((x, y) => x.localeCompare(y, 'de'));
  const bereiche = [...new Set([...es.bereiche, a?.bereich, v.bereich].filter(Boolean))], punkte = (a?.punkte || (intern() && v.punkte) || []).join('\n');
  const anlage = stand.anlagen.find(x => x.id === f.anlageId);
  const mitFahrt = !stoer && !qrOrt; // Fahrdienste gehören nicht zu einer Meldung an Ort oder Anlage
  const mitFuer = !stoer && leute(a?.fuer).length > 0;
  // Wer und in welchem Bereich: nebeneinander, wenn es beides gibt
  const werWo = [mitFuer ? `<label>Zuständig<select id="f-fuer">${fuerWahl(a?.fuer || vFuer)}</select></label>` : '',
    bereiche.length ? `<label>Bereich<select id="f-bereich"><option value="">Kein Bereich</option>${bereiche.map(x => `<option>${esc(x)}</option>`).join('')}</select></label>` : ''].filter(Boolean);
  // Reihenfolge: erst die Meldung selbst (was, wo, Beschreibung, Foto), dann die Planung (wer, wann, wie oft)
  b.innerHTML = zurueck('Abbrechen') + `<form id="aufgabenform"><h2 id="f-kopf">${a ? 'Aufgabe bearbeiten' : stoer ? 'Störung melden: ' + esc(stoer.name) : qrOrt ? 'Mangel melden' : 'Aufgabe eintragen'}</h2>
    ${mitFahrt ? `<label class="schalter"><input type="checkbox" id="f-fahrt" ${art === 'fahrt' || a?.art === 'fahrt' ? 'checked' : ''}>Fahrdienst: jemanden abholen oder bringen</label>` : ''}
    ${!a && !stoer ? '<div id="f-schnellfeld" class="feld" style="font-weight:400"></div>' : ''}
    <label><span id="f-titeltext">${stoer ? 'Was ist das Problem?' : 'Was ist zu tun?'}</span><input id="f-titel" maxlength="${stoer ? 120 - stoer.name.length - 2 : 120}" required value="${esc(a?.art === 'fahrt' && a.titel === 'Fahrdienst' ? '' : a?.titel ?? v.titel)}"></label>
    ${mitFahrt ? `<div id="f-fahrtfeld" class="kasten" style="display:grid;gap:14px">
      <label>Wen abholen?<small>Für Patienten genügt ein Kürzel oder die Patientennummer.</small><input id="f-gast" maxlength="80" autocomplete="off" value="${esc(ft.gast)}"></label>
      <label>Abholen bei<input id="f-von" maxlength="160" autocomplete="off" placeholder="Straße, Hausnummer, Ort" value="${esc(ft.von)}"></label>
      <label>Bringen nach<input id="f-nach" maxlength="160" autocomplete="off" value="${esc(a?.art === 'fahrt' ? ft.nach : 'Klinik')}"></label>
      <label>Telefon für Rückfragen unterwegs<input id="f-tel" type="tel" maxlength="40" autocomplete="off" value="${esc(ft.tel)}"></label>
      <p class="klein">Einen Fahrdienst sieht nur, wer dafür zuständig ist, dazu die Administratoren und wer ihn eingetragen hat. In E-Mails steht nur der Termin.</p></div>` : ''}
    <label id="f-ortfeld">Ort<input id="f-ort" maxlength="120" list="orte" value="${esc(a?.ort ?? qrOrt?.name ?? stoer?.ort ?? v.ort)}"><datalist id="orte">${orte.map(o => `<option value="${esc(o)}">`).join('')}</datalist><small id="f-orthinweis" aria-live="polite"></small></label>
    <label>Beschreibung<textarea id="f-text" maxlength="2000">${esc(a?.beschreibung ?? v.beschreibung)}</textarea></label>
    ${Sprache && ALS_APP ? `<button type="button" class="zweit" id="f-mic" style="justify-self:start;margin-top:-8px">${ic('mikro')}Diktieren</button>` : ''}
    <div class="feld"><span>Fotos</span><div class="fotos" id="f-fotos"></div>
      <div class="paar" style="margin-top:4px"><button type="button" class="zweit" id="nurhandy">${ic('kamera')}Foto aufnehmen</button><button type="button" class="zweit" id="f-waehlen">${ic('bild')}Bild auswählen</button></div>
      <input type="file" id="f-kamera" accept="image/*" capture="environment" hidden><input type="file" id="f-datei" accept="image/*" multiple hidden></div>
    <label class="schalter"><input type="checkbox" id="f-dringend" ${a?.dringend ? 'checked' : ''}>Dringend</label>
    <h3 class="abschnitt" style="margin-top:6px">${mitFuer ? 'Zuständig und Termin' : 'Termin'}</h3>
    ${werWo.length ? `<div class="zwei eng">${werWo.join('')}</div>` : ''}${mitFuer ? '<p class="klein" id="f-abwhinweis" aria-live="polite" style="color:var(--warntext);margin-top:-10px"></p>' : ''}
    <div class="zwei eng"><label><span id="f-datumtext">Termin</span><input id="f-datum" type="date" value="${esc(a?.faellig ?? v.faellig)}"></label>
    <label><span id="f-zeittext">Uhrzeit (optional)</span><input id="f-zeit" type="time" value="${esc(a?.uhrzeit)}"></label></div>
    <div class="schnelltag" id="f-schnelltag" role="group" aria-label="Termin schnell wählen"><button type="button" class="zweit" data-tag="0">Heute</button><button type="button" class="zweit" data-tag="1">Morgen</button><button type="button" class="zweit" data-tag="7">In einer Woche</button></div>
    <p class="klein" id="f-terminhinweis" aria-live="polite" style="margin-top:-8px" hidden></p>
    <p class="achtung" id="f-ruhe" role="status" hidden></p>
    <label>Wiederholung<select id="f-wdh"><option value="">Einmalig</option><option value="tage">Täglich</option><option value="arbeitstage">Arbeitstäglich</option><option value="wochen">Wöchentlich</option><option value="monate">Monatlich</option><option value="frei">Eigener Zeitraum</option></select></label>
    <p class="klein" id="f-wdhhinweis" aria-live="polite" style="margin-top:-8px" hidden></p>
    <div class="serie" id="f-frei"><span>Alle</span><input id="f-n" type="number" inputmode="numeric" min="1" max="365" aria-label="Anzahl" value="${w?.n || 2}"><select id="f-einheit" aria-label="Einheit"><option value="tage">Tage</option><option value="wochen">Wochen</option><option value="monate">Monate</option></select></div>
    ${stoer ? '' : `<button type="button" class="linkknopf" id="f-teilauf" style="justify-self:start;margin:-8px 0">+ Teilaufgaben zum Abhaken</button>
      <label id="f-teilfeld">Teilaufgaben<small>Eine je Zeile, zum einzelnen Abhaken. Zum Beispiel eine Einkaufsliste.</small><textarea id="f-teile" maxlength="4000" style="min-height:76px">${esc(vorTeile.join('\n'))}</textarea></label>`}
    ${intern() ? `<label class="schalter" id="f-rundwahl"><input type="checkbox" id="f-rund" ${punkte ? 'checked' : ''}>Rundgang mit Checkliste</label>
      <div id="f-rundfeld" class="kasten" style="display:grid;gap:14px"><label>Prüfpunkte<small>Ein Punkt je Zeile. Beim Rundgang wird jeder Punkt mit „In Ordnung“ oder „Mangel“ bewertet.</small><textarea id="f-punkte" maxlength="6000" style="min-height:130px">${esc(punkte)}</textarea></label>
      <label>Beispiel einfügen<select id="f-beispiel"><option value="">Auswählen</option>${Object.keys(RUNDGAENGE).map(n => `<option>${esc(n)}</option>`).join('')}</select></label></div>` : ''}
    ${anlage && f.wartung ? `<p class="klein">Wartung für die Anlage „${esc(anlage.name)}“. Mit der Erledigung rückt deren nächster Termin automatisch weiter.</p>` : ''}
    <p class="klein">Ersteller: ${esc(a ? wer(a.erstelltVon) : stand.ich.name)}</p>
    <div class="leiste"><p class="fehler" role="alert"></p><button class="knopf" id="f-los">${a ? 'Änderungen speichern' : 'Aufgabe speichern'}</button></div></form>`;
  $('#f-wdh').value = wahl; $('#f-einheit').value = w && w.einheit !== 'arbeitstage' ? w.einheit : 'wochen';
  const bw = $('#f-bereich');
  if (bw) { bw.value = a?.bereich || v.bereich || qrOrt?.bereich || ''; bw.onchange = () => f.bereichFest = true; }
  // Teilaufgaben sind selten: Das Feld erscheint erst auf Wunsch (oder wenn es schon welche gibt)
  const teilAnsicht = () => {
    if (!$('#f-teilfeld')) return;
    const passt = !istFahrt() && !$('#f-rund')?.checked;
    $('#f-teilfeld').hidden = !passt || !f.teileAuf; $('#f-teilauf').hidden = !passt || f.teileAuf;
  };
  if ($('#f-teilauf')) $('#f-teilauf').onclick = () => { f.teileAuf = true; teilAnsicht(); $('#f-teile').focus(); };
  const istFahrt = () => !!$('#f-fahrt')?.checked;
  const serie = () => {
    const x = $('#f-wdh').value, fahrt = istFahrt(), zeit = $('#f-zeit').value;
    $('#f-frei').hidden = x !== 'frei'; $('#f-datumtext').textContent = x ? 'Erster Termin' : fahrt || zeit ? 'Termin' : 'Termin (optional)';
    $('#f-zeittext').textContent = fahrt ? 'Uhrzeit der Abholung' : 'Uhrzeit (optional)';
    $('#f-datum').required = !!x || fahrt || !!zeit; $('#f-zeit').required = fahrt; if (x && !$('#f-datum').value) $('#f-datum').value = heute();
    const h = $('#f-wdhhinweis'), es = stand.einstellungen;
    h.hidden = x !== 'tage' && x !== 'arbeitstage';
    h.textContent = x === 'tage' ? 'Jeden Tag, auch an Wochenenden, Feiertagen und freien Tagen.'
      : `An jedem Arbeitstag. Es entfallen ${[[es.ruheSa, 'Samstage'], [es.ruheSo, 'Sonntage'], [es.ruheFeier, 'Feiertage in Hessen']].filter(t => t[0] !== false).map(t => t[1]).concat('die freien Tage aus den Einstellungen').join(', ').replace(/, ([^,]*)$/, ' und $1')}.`;
  };
  // Zeigt, was an dem Tag schon mit Uhrzeit eingetragen ist, damit sich nichts überschneidet
  const terminHinweis = () => {
    const d = $('#f-datum').value, h = $('#f-terminhinweis');
    const da = d ? stand.aufgaben.filter(x => x.status === 'offen' && x.id !== f.id && x.uhrzeit && x.faellig === d).sort((x, y) => x.uhrzeit < y.uhrzeit ? -1 : 1) : [];
    h.hidden = !da.length || !(istFahrt() || $('#f-zeit').value);
    h.textContent = 'An diesem Tag schon eingetragen: ' + da.slice(0, 6).map(x => x.uhrzeit + ' Uhr ' + (x.art === 'fahrt' ? 'Fahrdienst' : x.titel)).join(', ');
  };
  // Warnt, wenn der Termin auf einen freien Tag oder außerhalb der Arbeitszeit fällt, und sagt in der Ruhezeit, wann die Nachricht ankommt
  const ruheHinweis = () => {
    const es = stand.einstellungen, d = $('#f-datum').value, z = $('#f-zeit').value, h = $('#f-ruhe'), nur = es.ruhe !== 'nichts', eilt = nur && $('#f-dringend').checked, t = [];
    const w = x => new Date(x + 'T12:00:00Z').toLocaleDateString('de-DE', { weekday: 'long', timeZone: 'UTC' }) + ', ' + datumDe_(x), warum = d && frei_(es, d), jetzt = heute(), uhr = uhrJetzt(), ruht = ruht_(es, jetzt, uhr), post = ruht ? naechstePost_(es, jetzt, uhr) : '';
    const serieArbeit = $('#f-wdh').value === 'arbeitstage';
    if (warum && serieArbeit) t.push(`<b>Kein Arbeitstag:</b> ${esc(w(d))}${w(d).startsWith(warum) ? '' : ' (' + esc(warum) + ')'}. Die Aufgabe beginnt am ${esc(w(arbeitstagAb_(es, d)))}.`);
    else if (warum) t.push(`<b>Achtung, kein Arbeitstag:</b> ${esc(w(d))}${w(d).startsWith(warum) ? '' : ' (' + esc(warum) + ')'}. An diesem Tag ${eilt ? 'kommt die Morgenübersicht nicht' : 'kommen keine Benachrichtigungen'}${$('#f-wdh').value ? '. Auch spätere Termine der Serie können auf freie Tage fallen' : ''}.`);
    else if (z && (z < ARBEIT[0] || z >= ARBEIT[1])) t.push(`<b>Achtung:</b> ${esc(z)} Uhr liegt außerhalb der Arbeitszeit (7 bis 19 Uhr).${eilt ? '' : ' Um diese Zeit kommen keine Benachrichtigungen.'}`);
    if (ruht && !eilt) {
      if (d && d >= jetzt && (d < post || (d === post && z && z < ARBEIT[0]))) t.push(`Gerade ist Ruhezeit: Die Nachricht kommt erst am ${esc(w(post))} ab 7 Uhr an, also <b>nach dem Termin</b>. Bitte sag direkt Bescheid${nur ? ' oder hake „Dringend“ an' : ''}.`);
      else t.push(`Gerade ist Ruhezeit. Die Nachricht kommt am ${esc(w(post))} ab 7 Uhr an${nur ? ', mit „Dringend“ sofort' : ', auch wenn es dringend ist. Bei Gefahr bitte anrufen'}.`);
    }
    h.hidden = !t.length; if (h.innerHTML !== t.join('<br>')) h.innerHTML = t.join('<br>');
  };
  const fahrtAnsicht = () => {
    const fahrt = istFahrt(), aus = (sel, weg) => { const e = $(sel); if (e) e.hidden = weg; };
    aus('#f-fahrtfeld', !fahrt); aus('#f-ortfeld', fahrt); aus('#f-rundwahl', fahrt);
    if (fahrt && $('#f-rund')) { $('#f-rund').checked = false; $('#f-rundfeld').hidden = true; }
    teilAnsicht();
    zeichneSchnell();
    if ($('#f-von')) $('#f-von').required = fahrt;
    $('#f-titel').required = !fahrt; $('#f-titel').placeholder = fahrt ? 'Fahrdienst' : '';
    $('#f-titeltext').textContent = fahrt ? 'Bezeichnung (optional)' : stoer ? 'Was ist das Problem?' : 'Was ist zu tun?';
    if (mitFahrt) $('#f-kopf').textContent = a ? (fahrt ? 'Fahrdienst bearbeiten' : 'Aufgabe bearbeiten') : fahrt ? 'Fahrdienst eintragen' : 'Aufgabe eintragen';
    if (!a && !$('#f-los').disabled) $('#f-los').textContent = fahrt ? 'Fahrdienst speichern' : 'Aufgabe speichern';
    serie(); terminHinweis(); ruheHinweis();
  };
  const abwAnsicht = () => { if ($('#f-abwhinweis')) $('#f-abwhinweis').textContent = abwHinweis($('#f-fuer').value, $('#f-datum').value); };
  if ($('#f-fuer')) $('#f-fuer').onchange = abwAnsicht;
  abwAnsicht();
  $('#f-wdh').onchange = () => {
    serie(); const d = $('#f-datum');
    if ($('#f-wdh').value === 'arbeitstage' && d.value) d.value = arbeitstagAb_(stand.einstellungen, d.value);
    terminHinweis(); abwAnsicht(); ruheHinweis();
  }; $('#f-dringend').onchange = ruheHinweis; $('#f-datum').oninput = $('#f-zeit').oninput = () => { serie(); terminHinweis(); ruheHinweis(); abwAnsicht(); };
  $('#f-schnelltag').onclick = e => { const k = e.target.closest('[data-tag]'); if (k) { $('#f-datum').value = terminNr(heute(), 'tage', 1, +k.dataset.tag); $('#f-datum').oninput(); } };
  if ($('#f-fahrt')) $('#f-fahrt').onchange = fahrtAnsicht;
  // Ort erkennen: Stockwerk und Bereich übernehmen, auf schon offene Meldungen hinweisen
  const ortHinweis = () => {
    const t = $('#f-ort').value.trim().toLowerCase(), o = stand.orte.find(x => x.name.toLowerCase() === t);
    f.ortId = o?.id || '';
    if (o && bw && !f.bereichFest && [...bw.options].some(x => x.value === o.bereich)) bw.value = o.bereich;
    const gleich = t ? stand.aufgaben.filter(x => x.status === 'offen' && x.id !== f.id && (x.ort || '').toLowerCase() === t) : [];
    $('#f-orthinweis').textContent = [o ? o.etage : '', gleich.length ? `Hier ${gleich.length === 1 ? 'ist schon 1 Meldung' : 'sind schon ' + gleich.length + ' Meldungen'} offen: ${gleich.slice(0, 3).map(x => x.titel).join(', ')}` : ''].filter(Boolean).join(' · ');
  };
  $('#f-ort').oninput = ortHinweis; ortHinweis();
  schnellModus = false; zeichneSchnell(); fahrtAnsicht();
  if ($('#f-rund')) {
    const rund = () => { $('#f-rundfeld').hidden = !$('#f-rund').checked; teilAnsicht(); };
    $('#f-rund').onchange = rund; rund();
    $('#f-beispiel').onchange = e => {
      const n = e.target.value; e.target.value = '';
      if (!n) return;
      $('#f-punkte').value = RUNDGAENGE[n].join('\n');
      if (!$('#f-titel').value) $('#f-titel').value = n;
    };
  }
  if ($('#f-mic')) $('#f-mic').onclick = e => diktiere(e.currentTarget, ortHinweis);
  zeigeMini($('#f-fotos'), f.fotos);
  if (v.kopie) melde('Angaben übernommen. Bitte prüfen und speichern.');
  $('#nurhandy').onclick = () => $('#f-kamera').click(); $('#f-waehlen').onclick = () => $('#f-datei').click();
  $('#f-kamera').onchange = $('#f-datei').onchange = async e => {
    f.arbeitet++;
    try { await nimmFotos(e.target, f.fotos, MAX_FOTOS); } finally { f.arbeitet--; }
    if (formular === f) zeigeMini($('#f-fotos'), f.fotos);
  };
  $('#aufgabenform').onsubmit = async e => {
    e.preventDefault(); const k = e.submitter || $('#f-los'), fe = $('#aufgabenform .leiste .fehler'), x = $('#f-wdh').value;
    if (f.arbeitet) { fe.textContent = 'Bitte einen Moment, ein Foto wird noch verarbeitet.'; return; }
    fe.textContent = ''; const t = k.textContent; arbeite(k, true, 'Wird gespeichert');
    // Bei einer Störung steht die Anlage vorn im Titel, damit die Liste für sich spricht
    const fahrt = istFahrt(), eingabe = $('#f-titel').value.trim() || (fahrt ? 'Fahrdienst' : ''), titel = stoer && !eingabe.toLowerCase().startsWith(stoer.name.toLowerCase()) ? stoer.name + ': ' + eingabe : eingabe;
    const aufgabe = { id: f.id, titel, ort: fahrt ? '' : $('#f-ort').value, ortId: fahrt ? '' : f.ortId, bereich: bw ? bw.value : '', beschreibung: $('#f-text').value, faellig: $('#f-datum').value, uhrzeit: $('#f-zeit').value,
      dringend: $('#f-dringend').checked, fotos: f.fotos, anlageId: f.anlageId, wartung: f.wartung, fuer: $('#f-fuer')?.value,
      fahrt: fahrt ? { gast: $('#f-gast').value, von: $('#f-von').value, nach: $('#f-nach').value, tel: $('#f-tel').value } : null,
      punkte: !fahrt && $('#f-rund')?.checked ? $('#f-punkte').value.split('\n') : [],
      teile: !$('#f-teile') ? undefined : fahrt || $('#f-rund')?.checked ? [] : $('#f-teile').value.split('\n'),
      wiederholung: !x ? null : x === 'frei' ? { n: +$('#f-n').value, einheit: $('#f-einheit').value } : { n: 1, einheit: x } };
    try {
      await api('aufgabeSpeichern', { neu: f.neu, basis: f.basis, aufgabe }, 90);
      melde(fahrt ? 'Fahrdienst gespeichert.' : 'Aufgabe gespeichert.');
      if (formular === f) geheZu('aufgabe-' + f.id);
    } catch (fehler) {
      if (fehler.netz && f.neu) { // ohne Netz merken und später senden
        await inSchlange({ id: f.id, benutzer: stand.ich.id, titel: aufgabe.titel.trim(), req: { neu: true, aufgabe } });
        if (formular === f) { formular = null; geheZu('liste'); }
        zeichneListe();
        melde('Kein Netz. Die Aufgabe wird gesendet, sobald wieder Verbindung besteht.');
      } else fe.textContent = fehler.message;
    } finally { arbeite(k, false); k.textContent = t; }
  };
}
/* Diktat über die Spracherkennung des Geräts. Erkennt Dringlichkeit und bekannte Orte im gesprochenen Text. */
function diktiere(knopf, ortHinweis) {
  let rec;
  try { rec = new Sprache(); } catch { melde('Diktieren steht auf diesem Gerät nicht zur Verfügung.'); return; }
  rec.lang = 'de-DE'; rec.interimResults = false;
  knopf.disabled = true; knopf.innerHTML = ic('mikro') + 'Ich höre zu …';
  rec.onresult = e => {
    const t = [...e.results].map(r => r[0].transcript).join(' ').trim();
    if (!t || !$('#f-text')) return;
    $('#f-text').value = ($('#f-text').value ? $('#f-text').value + ' ' : '') + t;
    if (!$('#f-titel').value) { const satz = t.split(/[.!?]/)[0].trim(); $('#f-titel').value = (satz.length > 70 ? satz.slice(0, 70).replace(/\s+\S*$/, '') : satz).replace(/^./, c => c.toUpperCase()); }
    if (/\b(dringend|sofort|eilig|gefahr|notfall)\b/i.test(t)) { $('#f-dringend').checked = true; ruheHinweis(); }
    if (!$('#f-ort').value) {
      const o = stand.orte.filter(x => t.toLowerCase().includes(x.name.toLowerCase())).sort((x, y) => y.name.length - x.name.length)[0];
      if (o) { $('#f-ort').value = o.name; ortHinweis(); }
    }
  };
  rec.onerror = e => melde(e.error === 'not-allowed' ? 'Das Mikrofon ist für diese App gesperrt.' : 'Das Diktat hat nicht geklappt. Bitte noch einmal versuchen.');
  rec.onend = () => { knopf.disabled = false; knopf.innerHTML = ic('mikro') + 'Diktieren'; };
  try { rec.start(); } catch { rec.onend(); }
}

/* ---------- Konto und Benutzer ---------- */
// Maße der Anzeige für Rückfragen. Legt der Browser die breite PC-Ansicht auf ein kleines Display, gleicht anzeige.js das aus.
function anzeigeHinweis() {
  if (!window.hmAnzeige) return '';
  const m = hmAnzeige.anwenden(), masse = `<p class="klein" style="margin-top:14px">Anzeige: Fenster ${m.breite} × ${m.hoehe} Punkte, Display ${screen.width} × ${screen.height}, Dichte ${String(Math.round((devicePixelRatio || 1) * 100) / 100).replace('.', ',')}</p>`;
  if (!m.aktiv && !m.abgeschaltet) return masse;
  return masse + `<p class="klein" style="margin-top:6px">Dein Browser zeigt auf diesem Display die breite PC-Ansicht. ${m.aktiv ? 'Die App vergrößert deshalb alles um den Faktor ' + String(Math.round(m.faktor * 10) / 10).replace('.', ',') + '.' : 'Die Vergrößerung ist abgeschaltet.'}</p>
    <div class="reihe" style="margin-top:10px"><button type="button" class="zweit" id="k-anzeige">${m.aktiv ? 'Vergrößerung abschalten' : 'Vergrößerung einschalten'}</button></div>`;
}
/* Felder für Abwesenheit und Vertretung, auf der eigenen Seite (k) und beim Benutzer (n) */
function abwFelder(vor, n, selbst) {
  const wahl = stand.benutzer.filter(b => b.aktiv && b.ausfuehrend && b.id !== selbst).sort((x, y) => x.name.localeCompare(y.name, 'de'));
  return `<div class="zwei eng"><label>Abwesend von<input type="date" id="${vor}-abwvon" value="${esc(n.abwVon)}"></label><label>bis einschließlich<input type="date" id="${vor}-abwbis" value="${esc(n.abwBis)}"></label></div>
    <label>Vertretung<select id="${vor}-vertretung"><option value="">Keine Vertretung</option>${wahl.map(b => `<option value="${esc(b.id)}"${b.id === n.vertretung ? ' selected' : ''}>${esc(b.name)}</option>`).join('')}</select></label>`;
}
/* Darstellung hell oder dunkel: ohne eigene Wahl entscheidet das Gerät. Beim Start setzt anzeige.js die Wahl, noch bevor etwas zu sehen ist. */
function setzeThema() {
  const t = lager.hole('thema', ''), h = document.documentElement;
  if (t === 'light' || t === 'dark') h.dataset.theme = t; else delete h.dataset.theme;
}
function zeigeKonto() {
  const b = $('#blatt'), ich = stand.ich, admin = ich.rolle === 'admin'; letztesBlatt = '';
  const faellig = stand.anlagen.filter(x => ['rot', 'gelb'].includes(ampel(x)[0])).length;
  const menue = [intern() && ['anlagen', 'Anlagen und Wartung', faellig ? (faellig === 1 ? '1 Wartung steht an' : faellig + ' Wartungen stehen an') : ''], admin && ['orte', 'Orte und QR-Codes', stand.orte.length ? (stand.orte.length === 1 ? '1 Ort' : stand.orte.length + ' Orte') : ''],
    admin && ['benutzer', 'Benutzer', (n => n.length ? `${stand.benutzer.filter(x => x.aktiv).length} aktiv, ${n.length} inaktiv` : stand.benutzer.filter(x => x.aktiv).length + ' angelegt')(stand.benutzer.filter(x => !x.aktiv && !x.geloescht))],
    admin && ['bericht', 'Auswertung', 'Monatsbericht'], admin && ['export', 'Export für Excel'], admin && ['einstellungen', 'Einstellungen'], admin && ['loeschen', 'Alte Daten löschen']].filter(Boolean);
  const kurz = ich.name.trim().split(/\s+/).map(t => t[0]).filter(Boolean), thema = lager.hole('thema', '');
  b.innerHTML = zurueck() + `<div class="profil"><span class="rund" aria-hidden="true">${esc(((kurz[0] || '') + (kurz.length > 1 ? kurz.at(-1) : '')).toUpperCase())}</span>
    <div><h2>${esc(ich.name)}</h2><p class="klein">${ROLLE[ich.rolle]}${ich.ausfuehrend && ich.rolle !== 'hausmeister' ? ', erledigt Aufgaben' : ''}</p></div><button type="button" class="zweit" id="k-ab">${ic('aus')}Abmelden</button></div>
    ${menue.length ? `<section class="abschnitt"><h3>Verwaltung</h3><ul class="menue">${menue.map(m => `<li><a href="#${m[0]}">${ic(m[0])}<span>${m[1]}</span><span class="klein">${esc(m[2])}</span></a></li>`).join('')}</ul></section>` : ''}
    <section class="abschnitt"><h3>Benachrichtigungen</h3><form id="k-mail"><label>E-Mail-Adresse<small>Für Nachrichten und um eine vergessene PIN neu festzulegen. Leer lassen für keine E-Mails.</small><input id="k-email" type="email" maxlength="120" autocomplete="email" value="${esc(ich.email)}"></label><button class="knopf" style="justify-self:start">E-Mail speichern</button></form><div id="k-push" style="margin-top:18px"></div>
      <form id="k-nachr" style="margin-top:18px">${nachrFelder(ich)}<div class="leiste"><button class="knopf">Auswahl speichern</button></div></form></section>
    ${ich.ausfuehrend ? `<section class="abschnitt" id="k-abw"><h3>Abwesenheit</h3><form id="k-abwform">
      <p class="klein">Bist Du im Urlaub oder krank, warnt die App beim Zuweisen. Deine Vertretung ist in dieser Zeit für Deine Aufgaben mit zuständig und wird benachrichtigt.</p>
      ${abwFelder('k', stand.benutzer.find(n => n.id === ich.id) || {}, ich.id)}
      ${stand.benutzer.find(n => n.id === ich.id)?.abwBis ? '<button type="button" class="zweit" id="k-abwende" style="justify-self:start">Abwesenheit beenden</button>' : ''}<div class="leiste"><p class="fehler" role="alert"></p><button class="knopf">Abwesenheit speichern</button></div></form></section>` : ''}
    <section class="abschnitt" id="k-sperre"><h3>Stand-by</h3><p class="klein">${sperrMin() ? `Nach ${sperrMin()} Minuten ohne Bedienung sperrt sich die App. Du bleibst angemeldet und entsperrst sie mit Deiner PIN.` : 'Der Stand-by ist ausgeschaltet. Die App sperrt sich nicht von selbst.'}</p><div id="k-finger"></div></section>
    <section class="abschnitt"><h3>PIN ändern</h3><form id="k-pin">${pinFelder('Bisherige PIN')}<button class="knopf" style="justify-self:start">PIN speichern</button></form>
      <p class="klein" id="k-pinhilfe" style="margin-top:10px">Bisherige PIN vergessen? Abmelden und auf der Anmeldeseite „PIN vergessen?“ wählen, dafür muss oben eine E-Mail-Adresse gespeichert sein. ${admin ? 'Sonst kann ein anderer Administrator unter „Benutzer“ eine neue Start-PIN für Dich erzeugen.' : 'Sonst erzeugt ein Administrator eine neue Start-PIN für Dich.'}</p></section>
    ${VERSION ? `<section class="abschnitt"><h3>App</h3>
      <div class="feld"><span id="k-thematext">Darstellung</span><div class="wahl" id="k-thema" role="group" aria-labelledby="k-thematext" style="justify-self:start">${[['', 'Automatisch'], ['light', 'Hell'], ['dark', 'Dunkel']].map(t => `<button type="button" data-thema="${t[0]}" aria-pressed="${thema === t[0]}">${t[1]}</button>`).join('')}</div>
      <span class="klein">„Automatisch“ richtet sich nach der Einstellung des Geräts. Gilt nur auf diesem Gerät.</span></div>
      <p class="klein" style="margin-top:16px">Version ${esc(VERSION.replace(/^V/, ''))}${/^V0\./.test(VERSION) ? ' (Beta)' : ''}${DEMO ? ', Demo' : ''}</p><div class="reihe" style="margin-top:10px">${installKnopf()}${ALS_APP ? '<button type="button" class="zweit" id="k-update">Nach Updates suchen</button>' : ''}</div>${anzeigeHinweis()}</section>` : ''}`;
  if ($('#k-thema')) $('#k-thema').onclick = e => {
    const k = e.target.closest('[data-thema]'); if (!k) return;
    if (k.dataset.thema) lager.setze('thema', k.dataset.thema); else lager.weg('thema');
    setzeThema(); $('#k-thema').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === k)); // nicht neu zeichnen: Angefangene Eingaben bleiben stehen
  };
  if ($('#k-anzeige')) $('#k-anzeige').onclick = () => { if (hmAnzeige.anwenden().aktiv) lager.setze('ohneausgleich', true); else lager.weg('ohneausgleich'); hmAnzeige.anwenden(); zeigeKonto(); };
  if ($('#k-update')) $('#k-update').onclick = e => mitKnopf(e.target, () => pruefeUpdate('manuell'));
  $('#k-ab').onclick = e => mitKnopf(e.target, async () => { try { await api('abmelden'); } finally { geheZu('liste'); abgemeldet(''); } });
  $('#k-mail').onsubmit = e => { e.preventDefault(); mitKnopf(e.submitter, async () => { await apiMitPin('mailAendern', { email: $('#k-email').value }); melde('E-Mail-Einstellung gespeichert.'); }); };
  nachrZeilen($('#k-nachr'), ich.rolle, ich.ausfuehrend);
  $('#k-nachr').onsubmit = e => { e.preventDefault(); mitKnopf(e.submitter, async () => { await api('nachrichten', nachrWerte($('#k-nachr'))); melde('Auswahl gespeichert.'); }); };
  pinForm($('#k-pin'), () => { $('#k-pin').reset(); melde('Deine PIN ist geändert.'); });
  if ($('#k-abwform')) {
    const sende = (daten, text) => async e => { const f = $('#k-abwform .fehler'); f.textContent = ''; try { await api('abwesenheit', daten()); if (sicht === 'konto' && !ungesichert().length) zeigeKonto(); melde(text); } catch (x) { f.textContent = x.message; } };
    $('#k-abwform').onsubmit = e => { e.preventDefault(); if (!$('#k-abwbis').value) { $('#k-abwform .fehler').textContent = 'Bitte angeben, bis wann Du abwesend bist.'; return; } mitKnopf(e.submitter, sende(() => ({ von: $('#k-abwvon').value, bis: $('#k-abwbis').value, vertretung: $('#k-vertretung').value }), 'Abwesenheit gespeichert.')); };
    if ($('#k-abwende')) $('#k-abwende').onclick = e => mitKnopf(e.target, sende(() => ({ bis: '' }), 'Abwesenheit beendet.'));
  }
  zeigePush(); zeigeFinger();
}
/* Dieselbe Einrichtung an zwei Stellen: unter dem eigenen Namen (für alle) und in der Benutzerverwaltung beim eigenen Eintrag */
async function zeigeFinger(w = $('#k-finger')) {
  const da = await fingerMoeglich(); if (!w?.isConnected) return;
  if (!sperrMin() || !da) {
    w.innerHTML = w.id === 'k-finger' ? '' : `<p class="klein">${sperrMin() ? 'Auf diesem Gerät nicht möglich: Es bietet der App weder Fingerabdruck noch Gesichtserkennung an.' : 'Der Stand-by ist in den Einstellungen ausgeschaltet, deshalb wird kein Fingerabdruck gebraucht.'}</p>`;
    return;
  }
  const an = !!fingerId();
  w.innerHTML = `<p class="klein" style="margin-top:8px">${an ? '<b>Auf diesem Gerät eingerichtet.</b> Aus dem Stand-by geht es mit Fingerabdruck oder Gesicht oder mit der PIN.' : `Aus dem Stand-by geht es schneller mit dem Fingerabdruck oder Gesicht, das in diesem Gerät hinterlegt ist. <b>Nur auf Deinem eigenen Gerät einrichten:</b> Jeder, der dieses Gerät entsperren kann, kommt dann auch in Deinen Zugang.`}</p>
    <button type="button" class="${an ? 'zweit' : 'knopf'}" style="margin-top:10px">${ic('finger')}${an ? 'Ausschalten' : 'Einrichten'}</button>`;
  $('button', w).onclick = e => mitKnopf(e.currentTarget, async () => { if (an) fingerAus(); else await fingerEin(); zeigeFinger(w); });
}
const fingerFeld = n => `<label class="schalter"><input type="checkbox" id="n-finger" ${n?.fingerWunsch ? 'checked' : ''}>Fingerabdruck anbieten</label>
    <p class="klein" style="margin-top:-8px">Der Abdruck bleibt im Gerät und lässt sich nicht aus der Ferne einrichten. Mit Haken steht auf dem Gerät der Person über der Aufgabenliste der Knopf „Einrichten“, bis sie ihn benutzt oder ablehnt.${sperrMin() ? '' : ' <b>Zurzeit ohne Wirkung:</b> Der Stand-by ist ausgeschaltet.'}</p>`;
/* Benutzerverwaltung als eigene Seite: anlegen, ändern, Start-PIN erneuern, dazu der QR-Code zum Weitergeben der App */
function zeigeBenutzer() {
  if (stand.ich.rolle !== 'admin') return gesperrt();
  const adresse = location.origin + location.pathname;
  $('#blatt').innerHTML = kopf('Benutzer', 'konto') + `<div class="reihe nichtdrucken" style="margin:0 0 14px"><button type="button" class="knopf" id="k-neu">Benutzer anlegen</button><button type="button" class="zweit" id="k-viele">Mehrere anlegen</button></div>
    <div id="k-form"></div><ul class="nutzer" id="k-liste"></ul>
    <section class="abschnitt" id="k-teilen"><h3>App weitergeben</h3><div class="teilen"><div class="zq">${qrBild(adresse)}</div>
      <div><p>Dieser Code öffnet die App auf dem Handy, zum Beispiel direkt vom Bildschirm gescannt. Dort lässt sie sich über „Als App installieren“ einrichten.</p>
      <p class="klein" style="margin-top:6px;overflow-wrap:anywhere">${esc(adresse)}</p>
      <p class="klein" style="margin-top:6px">Einen Zugang mit Name und Start-PIN bekommt jeder über seinen eigenen Zettel: beim Anlegen oder unter „Bearbeiten“ mit „Neue Start-PIN erzeugen“.</p></div></div></section>`;
  $('#k-neu').onclick = () => nutzerForm(null); $('#k-viele').onclick = nutzerVieleForm; nutzerListe();
}
function nutzerListe() {
  const l = $('#k-liste');
  const liste = stand.benutzer.filter(n => !n.geloescht).sort((a, b) => b.aktiv - a.aktiv || a.name.localeCompare(b.name, 'de'));
  l.innerHTML = liste.map((n, i) =>
    (!n.aktiv && (!i || liste[i - 1].aktiv) ? `<li class="trenner"><h3>Inaktiv</h3></li>` : '') + `<li><span class="${n.aktiv ? '' : 'aus'}">${esc(n.name)}<br><span class="klein">${ROLLE[n.rolle]}${n.ausfuehrend && n.rolle !== 'hausmeister' ? ', erledigt Aufgaben' : ''}${n.aktiv ? '' : ', inaktiv'}${n.abwBis && n.abwBis >= heute() ? `, abwesend ${n.abwVon && n.abwVon > heute() ? 'ab ' + esc(n.abwVon.split('-').reverse().join('.')) + ' ' : ''}bis ${esc(n.abwBis.split('-').reverse().join('.'))}` : ''}</span></span><button type="button" class="zweit" data-nutzer="${esc(n.id)}">${ic('stift')}Bearbeiten</button></li>`).join('');
  l.onclick = e => { const id = e.target.closest('[data-nutzer]')?.dataset.nutzer; if (id) nutzerForm(stand.benutzer.find(n => n.id === id)); };
}
function nutzerForm(n) {
  const w = $('#k-form'), selbst = n?.id === stand.ich.id;
  w.innerHTML = `<form class="kasten" style="margin-bottom:14px"><h3>${n ? 'Benutzer bearbeiten' : 'Neuer Benutzer'}</h3>
    <label>Name<input id="n-name" maxlength="80" required autocomplete="off" value="${esc(n?.name)}"></label>
    <label>Rolle<select id="n-rolle"><option value="mitarbeiter">Mitarbeiter: eintragen und rückfragen</option><option value="hausmeister">Hausmeister: zusätzlich erledigt melden</option><option value="admin">Administrator: alles und Benutzer verwalten</option></select></label>
    <label>E-Mail (optional)<small>Für Benachrichtigungen und für „PIN vergessen“</small><input id="n-mail" type="email" maxlength="120" autocomplete="off" value="${esc(n?.email)}"></label>
    <label class="schalter"><input type="checkbox" id="n-aus" ${n?.ausfuehrend ? 'checked' : ''}>Erledigt Aufgaben (Ausführende)</label>
    <p class="klein" id="n-aushinweis" style="margin-top:-8px"></p>
    ${selbst ? '<div id="n-fingerich"><h4>Fingerabdruck oder Gesicht</h4><div id="n-fingerort"></div></div>' : fingerFeld(n)}
    ${nachrFelder(n)}<p class="klein" style="margin-top:-6px">E-Mails kommen nur mit hinterlegter Adresse. ${PUSHTEXT}</p>
    ${n ? `<div id="n-abwfeld" style="display:grid;gap:14px">${abwFelder('n', n, n.id)}<p class="klein" style="margin-top:-8px">„bis“ leer lassen, wenn die Person da ist.</p></div>` : ''}
    ${n ? (n.aktiv ? '' : '<p class="klein" id="n-inaktiv"><b>Zurzeit inaktiv.</b> Eine Anmeldung ist nicht möglich.</p>')
      : '<p class="klein">Die Start-PIN erzeugt die App. Nach dem Speichern erscheint ein Zettel mit QR-Code für die erste Anmeldung.</p>'}
    <div class="leiste"><p class="fehler" role="alert"></p><div class="reihe"><button type="button" class="zweit" id="n-ab">Abbrechen</button><button class="knopf">${n ? 'Speichern' : 'Anlegen'}</button></div></div>
    ${!n ? '' : selbst ? '<div style="border-top:1px solid var(--linie);padding-top:12px"><p class="klein" id="n-selbst">Das bist Du selbst. Deine PIN änderst Du unter Deinem Namen bei „PIN ändern“. Ist sie vergessen, hilft „PIN vergessen?“ auf der Anmeldeseite oder ein anderer Administrator mit einer neuen Start-PIN für Dich.</p></div>'
      : `<div style="border-top:1px solid var(--linie);padding-top:12px"><p class="klein" style="margin-bottom:8px">PIN vergessen? Die neue Start-PIN ersetzt die bisherige PIN und meldet ${esc(n.name)} auf allen Geräten ab. Bei der nächsten Anmeldung legt ${esc(n.name)} wieder eine eigene PIN fest.</p>
      <button type="button" class="zweit" id="n-zurueck">Neue Start-PIN erzeugen</button></div>
      <div id="n-zugang" style="border-top:1px solid var(--linie);padding-top:12px"></div>`}</form>`;
  if (n && !selbst) nutzerZugang(n);
  if (selbst) zeigeFinger($('#n-fingerort'));
  if (n) $('#n-rolle').value = n.rolle;
  // Der Hausmeister erledigt immer Aufgaben. Bei allen anderen entscheidet der Haken, ob man ihnen Aufgaben zuweisen kann.
  const ausAnsicht = () => {
    const hm = $('#n-rolle').value === 'hausmeister', k = $('#n-aus');
    if (hm) { k.dataset.wahl ??= k.checked ? '1' : ''; k.checked = true; } else if (k.dataset.wahl !== undefined) { k.checked = !!k.dataset.wahl; delete k.dataset.wahl; }
    k.disabled = hm;
    nachrZeilen(w, $('#n-rolle').value, k.checked);
    if ($('#n-abwfeld')) $('#n-abwfeld').style.display = hm || k.checked ? 'grid' : 'none';
    $('#n-aushinweis').textContent = hm ? 'Der Hausmeister erledigt immer Aufgaben. Alles ohne eigene Zuweisung geht an ihn.' : 'Mit Haken lassen sich dieser Person Aufgaben zuweisen. Sie bekommt dafür die Ansichten „Heute“ und „Für mich“.';
  };
  $('#n-rolle').onchange = $('#n-aus').onchange = ausAnsicht; ausAnsicht();
  $('#n-ab').onclick = () => w.innerHTML = '';
  $('form', w).onsubmit = async e => {
    e.preventDefault(); const k = e.submitter, f = $('.fehler', w); f.textContent = ''; arbeite(k);
    try {
      const r = await apiMitPin('benutzerSpeichern', { benutzer: { id: n?.id, name: $('#n-name').value, rolle: $('#n-rolle').value, email: $('#n-mail').value, aktiv: n ? n.aktiv : true, ausfuehrend: $('#n-rolle').value !== 'hausmeister' && $('#n-aus').checked,
        ...nachrWerte(w), ...(n ? {} : { pushWunsch: pushGewaehlt(w) }), ...(selbst ? {} : { fingerWunsch: $('#n-finger').checked }), ...(n ? { abwVon: $('#n-abwvon').value, abwBis: $('#n-abwbis').value, vertretung: $('#n-vertretung').value } : {}) } });
      if (r.pin) return zeigeZugaenge([{ name: r.name, pin: r.pin }], [], 'Benutzer angelegt');
      if (sicht === 'benutzer') zeigeBenutzer();
      melde('Benutzer gespeichert.');
    } catch (x) { f.textContent = x.message; arbeite(k, false); }
  };
  if (n && !selbst) $('#n-zurueck').onclick = async e => {
    if (!await frage(`Neue Start-PIN für ${n.name} erzeugen? Die bisherige PIN gilt dann nicht mehr.`, 'Erzeugen', true)) return;
    mitKnopf(e.target, async () => {
      const r = await apiMitPin('benutzerSpeichern', { benutzer: { id: n.id, name: n.name, rolle: n.rolle, email: n.email, aktiv: n.aktiv, ausfuehrend: n.rolle !== 'hausmeister' && n.ausfuehrend, pinZurueck: true } });
      if (r.pin) zeigeZugaenge([{ name: r.name, pin: r.pin }], [], 'Neue Start-PIN für ' + r.name);
    });
  };
  $('#n-name').focus();
}
/* Inaktiv setzen, wieder aktivieren, löschen. Offene Aufgaben übernimmt dabei jemand anderes. */
function nutzerZugang(n) {
  const w = $('#n-zugang');
  w.innerHTML = `<p class="klein" style="margin-bottom:8px">${n.aktiv ? 'Vorübergehend nicht da, zum Beispiel für mehrere Monate? Dann auf inaktiv setzen. Für Urlaub oder Krankheit genügt die Abwesenheit.' : 'Wieder da? Nach dem Aktivieren gilt die bisherige PIN weiter.'} Scheidet jemand aus, den Benutzer löschen.</p>
    <div class="reihe" style="margin:0"><button type="button" class="zweit" id="n-um">${n.aktiv ? 'Auf inaktiv setzen' : 'Wieder aktivieren'}</button><button type="button" class="zweit rot" id="n-weg">Benutzer löschen</button></div>`;
  const fertig = text => { if (sicht === 'benutzer') zeigeBenutzer(); melde(text); };
  const schritt = art => {
    const weg = art === 'loeschen', offen = stand.aufgaben.filter(a => a.status === 'offen' && a.fuer === n.id).length, hm = stand.benutzer.some(b => b.aktiv && b.rolle === 'hausmeister' && b.id !== n.id);
    const l = leute().filter(b => b.id !== n.id), letzter = n.aktiv && n.rolle === 'hausmeister' && !hm;
    w.innerHTML = `<h3 style="margin-bottom:6px">${weg ? `${esc(n.name)} löschen?` : `${esc(n.name)} auf inaktiv setzen?`}</h3>
      <p class="klein">${weg ? 'Zugang, PIN und E-Mail-Adresse werden gelöscht. In bisherigen Aufgaben bleibt der Name stehen, damit zu sehen ist, wer sie eingetragen oder erledigt hat. Das lässt sich nicht rückgängig machen.'
        : 'Die Person wird überall abgemeldet, bekommt keine Nachrichten mehr und steht nicht mehr zur Auswahl. Das lässt sich jederzeit wieder ändern. Den Grund speichert die App nicht.'}</p>
      ${letzter ? '<p class="klein" id="n-letzter" style="margin-top:8px"><b>Achtung:</b> Danach gibt es keinen aktiven Hausmeister. Aufgaben ohne eigene Zuweisung sind dann bei niemandem.</p>' : ''}
      ${offen ? `<label style="margin-top:12px">${offen === 1 ? '1 offene Aufgabe' : offen + ' offene Aufgaben'} übernimmt<select id="n-an">${hm || !l.length ? '<option value="">Hausmeister</option>' : ''}${l.map(b => `<option value="${esc(b.id)}">${esc(b.name)}</option>`).join('')}</select></label>` : ''}
      <p class="fehler" role="alert"></p><div class="reihe" style="margin:10px 0 0"><button type="button" class="${weg ? 'gefahr' : 'knopf'}" id="n-ja">${weg ? 'Endgültig löschen' : 'Auf inaktiv setzen'}</button><button type="button" class="zweit" id="n-nein">Abbrechen</button></div>`;
    $('#n-nein').onclick = () => nutzerZugang(n);
    $('#n-ja').onclick = async e => {
      const f = $('.fehler', w), k = e.target; f.textContent = ''; arbeite(k);
      try {
        await apiMitPin('benutzerStatus', { id: n.id, art, an: $('#n-an')?.value || '' }, 120, weg ? `Zum Löschen von ${n.name} fragt die App zur Sicherheit noch einmal nach Deiner PIN.` : '');
        fertig(weg ? `${n.name} ist gelöscht.` : `${n.name} ist jetzt inaktiv.`);
      } catch (x) { f.textContent = x.message; arbeite(k, false); }
    };
    w.scrollIntoView({ block: 'nearest' });
  };
  $('#n-weg').onclick = () => schritt('loeschen');
  $('#n-um').onclick = n.aktiv ? () => schritt('inaktiv') : e => mitKnopf(e.target, async () => { await apiMitPin('benutzerStatus', { id: n.id, art: 'aktiv' }); fertig(`${n.name} ist wieder aktiv.`); });
}
/* Viele Benutzer in einem Schwung: Namensliste einfügen, danach einmalig die Zettel mit den Start-PINs */
function nutzerVieleForm() {
  const w = $('#k-form');
  w.innerHTML = `<form class="kasten" style="margin-bottom:14px"><h3>Mehrere Benutzer anlegen</h3>
    <label>Namen<small>Ein Name je Zeile, zum Beispiel aus einer Liste kopiert. Höchstens 100 auf einmal.</small><textarea id="nv-namen" required autocomplete="off" style="min-height:160px"></textarea></label>
    <label>Rolle für alle<select id="nv-rolle"><option value="mitarbeiter">Mitarbeiter: eintragen und rückfragen</option><option value="hausmeister">Hausmeister: zusätzlich erledigt melden</option><option value="admin">Administrator: alles und Benutzer verwalten</option></select></label>
    <label class="schalter"><input type="checkbox" id="nv-aus">Erledigen Aufgaben (Ausführende)</label>
    ${nachrFelder()}<p class="klein" style="margin-top:-6px">Gilt für alle, die hier angelegt werden. E-Mails kommen erst, wenn eine Adresse eingetragen ist. ${PUSHTEXT}</p>
    ${fingerFeld()}
    <p class="klein">Jeder bekommt eine eigene zufällige Start-PIN. Die Zettel mit den PINs werden danach einmal angezeigt und lassen sich drucken.</p>
    <div class="leiste"><p class="fehler" role="alert"></p><div class="reihe"><button type="button" class="zweit" id="nv-ab">Abbrechen</button><button class="knopf">Anlegen</button></div></div></form>`;
  $('#nv-rolle').onchange = $('#nv-aus').onchange = () => nachrZeilen(w, $('#nv-rolle').value, $('#nv-aus').checked); $('#nv-rolle').onchange();
  $('#nv-ab').onclick = () => w.innerHTML = '';
  $('form', w).onsubmit = async e => {
    e.preventDefault(); const k = e.submitter, f = $('.fehler', w), namen = $('#nv-namen').value.split('\n').map(x => x.trim()).filter(Boolean); f.textContent = '';
    if (namen.length > 100) { f.textContent = `Das sind ${namen.length} Namen. Bitte höchstens 100 auf einmal.`; return; }
    arbeite(k, true, 'Wird angelegt');
    try { const r = await apiMitPin('benutzerViele', { namen, rolle: $('#nv-rolle').value, ausfuehrend: $('#nv-aus').checked, ...nachrWerte(w), pushWunsch: pushGewaehlt(w), fingerWunsch: $('#n-finger').checked }, 240); zeigeZugaenge(r.neu || [], r.gab || []); }
    catch (x) { f.textContent = x.message; arbeite(k, false); k.textContent = 'Anlegen'; }
  };
  $('#nv-namen').focus();
}
/* Zugangszettel: Der QR-Code öffnet die App und meldet mit Name und Start-PIN an. Beides steht hinter dem # und geht so nicht an den Server der Seite. */
const zugangAdresse = n => location.origin + location.pathname + '#start-' + n.pin + '-' + encodeURIComponent(n.name);
function zeigeZugaenge(neu, gab, titel) {
  const b = $('#blatt'), adresse = location.origin + location.pathname;
  b.scrollTop = 0;
  b.innerHTML = `<div class="oben nichtdrucken"><button type="button" class="zweit" id="z-zurueck">Zurück</button></div><h2 class="nichtdrucken" style="margin-bottom:14px">${esc(titel) || neu.length + ' Benutzer angelegt'}</h2>
    <div class="nichtdrucken">${neu.length ? '<p>Der QR-Code öffnet die App und meldet gleich an, danach legt jeder seine eigene PIN fest. Die Start-PINs stehen nur jetzt hier: Bitte die Zettel drucken oder den Code direkt vom Bildschirm scannen lassen, bevor Du diese Seite verlässt.</p>' : ''}
    ${gab.length ? `<p class="klein" style="margin-top:8px">Schon vorhanden und deshalb nicht neu angelegt: ${esc(gab.join(', '))}</p>` : ''}${neu.length ? `<div class="reihe">${druckKnopf()}</div>` : ''}</div>
    <div class="zettel">${neu.map(n => `<div><div class="zq">${qrBild(zugangAdresse(n))}</div><div><strong>${esc(appLabel())}</strong><span class="klein">Code mit der Handykamera scannen. Oder von Hand: ${esc(adresse)}</span>
      <dl><dt>Name</dt><dd>${esc(n.name)}</dd><dt>Start-PIN</dt><dd><b>${esc(n.pin)}</b></dd></dl><span class="klein">Bei der ersten Anmeldung legst Du Deine eigene PIN fest.</span></div></div>`).join('')}</div>`;
  $('#z-zurueck').onclick = zeigeBenutzer;
}
/* Auswahl der Nachrichten: eine Zeile je Art, je ein Kästchen für E-Mail und Push. Es erscheint nur, was zur Rolle passt. */
const NACHR = [['aufgaben', 'Neue Aufgaben und Termine', 'auch Änderungen und Übergaben', 'aus'], ['stand', 'Stand eigener Meldungen', 'erledigt oder wartet auf etwas'], ['fragen', 'Rückfragen und Antworten', ''],
  ['fristen', 'Überfälliges', 'Termine und eigene Meldungen'], ['morgen', 'Morgenübersicht', 'was heute ansteht', 'aus'], ['firma', 'Fremdfirma meldet fertig', '', 'intern'], ['tages', 'Tagesübersicht', 'lange Überfälliges und Wartungen', 'admin']];
const nachrFelder = u => `<table class="nachr"><thead><tr><th scope="col">Nachrichten</th><th scope="col">E-Mail</th><th scope="col">Push</th></tr></thead><tbody>${NACHR.map(([k, t, s, wer]) => `<tr data-wer="${wer || ''}"><th scope="row">${t}${s ? `<span class="klein">${s}</span>` : ''}</th>${[['ohneMail', 'E-Mail'], ['ohnePush', 'Push']].map(([w, n]) =>
  `<td>${k === 'tages' && w === 'ohnePush' ? '' : `<label><input type="checkbox" data-n="${w}" value="${k}" aria-label="${t} per ${n}" ${(u?.[w] || []).includes(k) ? '' : 'checked'}></label>`}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
const nachrZeilen = (w, rolle, aus) => w.querySelectorAll('.nachr [data-wer]').forEach(z => { const r = z.dataset.wer; z.hidden = r === 'aus' ? !(aus || rolle === 'hausmeister') : r === 'intern' ? rolle === 'mitarbeiter' : r === 'admin' ? rolle !== 'admin' : false; });
// Gemeldet wird, was abgewählt ist; „pushWunsch“ heißt: Mindestens eine sichtbare Art soll als Push kommen
const nachrWerte = w => { const l = [...w.querySelectorAll('.nachr input')], aus = k => l.filter(x => x.dataset.n === k && !x.checked).map(x => x.value); return { ohneMail: aus('ohneMail'), ohnePush: aus('ohnePush') }; };
const pushGewaehlt = w => [...w.querySelectorAll('.nachr tr:not([hidden]) [data-n=ohnePush]')].some(x => x.checked);
const PUSHTEXT = 'Push muss jeder auf dem eigenen Gerät einmal einschalten, das lässt sich nicht aus der Ferne tun. Die App bietet es nach der ersten Anmeldung an.';
async function pushEin() {
  if (await Notification.requestPermission() !== 'granted') throw new Error('Benachrichtigungen sind für diese App gesperrt. Bitte in den Einstellungen des Geräts erlauben.');
  const key = Uint8Array.from(atob(stand.pushKey.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  const neu = await (await navigator.serviceWorker.ready).pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  await api('pushAn', { endpoint: neu.endpoint });
  stand.ich.pushWunsch = false; zeigePushHinweis();
  melde('Push-Nachrichten sind eingeschaltet.');
}
/* Hat der Administrator beim Anlegen Push vorgesehen, bietet die Liste das Einschalten an, bis es geschehen oder abgelehnt ist */
function zeigePushHinweis() {
  const h = $('#pushhinweis'), geht = 'PushManager' in window && 'serviceWorker' in navigator && 'Notification' in window;
  h.hidden = !(stand.ich.pushWunsch && ALS_APP && stand.pushKey && geht);
  if (h.hidden || h.dataset.an) return;
  h.dataset.an = '1';
  $('.knopf', h).onclick = e => mitKnopf(e.target, pushEin);
  $('.zweit', h).onclick = e => mitKnopf(e.target, async () => { await api('nachrichten', { pushWunsch: false }); melde('In Ordnung. Einschalten geht jederzeit unter Deinem Namen.'); });
}
async function zeigePush() {
  const w = $('#k-push');
  if (!w || !ALS_APP || !stand.pushKey) return;
  if (!('PushManager' in window) || !('serviceWorker' in navigator) || !('Notification' in window)) {
    w.innerHTML = `<p class="klein">${istIos() && !istInstalliert() ? 'Push-Nachrichten gehen auf iPhone und iPad nur in der installierten App.' : 'Dieser Browser unterstützt keine Push-Nachrichten.'}</p>`;
    return;
  }
  let abo = null;
  try { abo = await (await navigator.serviceWorker.ready).pushManager.getSubscription(); } catch {}
  if ($('#k-push') !== w) return;
  w.innerHTML = `<p class="klein" style="margin-bottom:8px">${abo ? 'Push-Nachrichten sind auf diesem Gerät eingeschaltet.' : 'Neues für Dich sofort auf diesem Gerät anzeigen, auch wenn die App geschlossen ist.'}</p><button type="button" class="zweit" id="k-pushknopf">${abo ? 'Push ausschalten' : 'Push einschalten'}</button>`;
  $('#k-pushknopf').onclick = e => mitKnopf(e.target, async () => {
    if (abo) { await api('pushAus', { endpoint: abo.endpoint }); await abo.unsubscribe(); melde('Push-Nachrichten sind ausgeschaltet.'); }
    else await pushEin();
    zeigePush();
  });
}

/* ---------- Anlagen und Wartung ---------- */
const gesperrt = () => { $('#blatt').innerHTML = zurueck() + '<p class="leer">Dafür fehlt Dir die Berechtigung.</p>'; };
function zeigeAnlagen() {
  if (!intern()) return gesperrt();
  const l = [...stand.anlagen].sort((x, y) => (x.naechste || '9') < (y.naechste || '9') ? -1 : 1);
  $('#blatt').innerHTML = kopf('Anlagen und Wartung', 'konto') + `<div class="reihe" style="margin:0 0 14px"><a class="knopf" href="#anlage-neu">Anlage anlegen</a>${l.length ? '<a class="knopf zweit" href="#qr-anlagen">Alle QR-Codes</a>' : ''}</div>` + (l.length
    ? `<ul class="karten">${l.map(x => { const [k, t] = ampel(x); return `<li><a href="#anlage-${esc(x.id)}"><strong>${esc(x.name)}</strong><span class="klein">${esc([x.ort, x.firma].filter(Boolean).join(' · '))}</span><span class="stufe ${k}">${esc(t)}</span></a></li>`; }).join('')}</ul>`
    : '<p class="leer">Noch keine Anlagen. Lege zum Beispiel Aufzug, Heizung oder Klimaanlage mit ihrer Wartungsfrist an.</p>');
}
function zeigeAnlage(id) {
  if (!intern()) return gesperrt();
  const b = $('#blatt'), x = stand.anlagen.find(y => y.id === id), neu = id === 'neu';
  if (!x && !neu) { b.innerHTML = kopf('Anlage', 'anlagen') + '<p class="leer">Diese Anlage gibt es nicht mehr.</p>'; return; }
  const verlauf = x ? alleAufgaben().filter(a => a.anlageId === x.id).sort((p, q) => (p.erledigtAm || '9') < (q.erledigtAm || '9') ? 1 : -1) : [];
  const [k, t] = x ? ampel(x) : ['', ''], tel = (x?.telefon || '').replace(/[^\d+]/g, '');
  b.innerHTML = kopf(neu ? 'Anlage anlegen' : esc(x.name), 'anlagen') + (x ? `<p class="stufe ${k}">${esc(t)}</p>${x.letzte ? `<p class="klein">Zuletzt gewartet am ${esc(tag(x.letzte))}</p>` : ''}
    ${x.telefon ? `<p style="margin-top:8px">${esc(x.firma || 'Firma')}: <a href="tel:${esc(tel)}">${esc(x.telefon)}</a></p>` : ''}
    <div class="reihe"><button type="button" class="knopf" id="an-aufgabe">Wartung als Aufgabe anlegen</button><a class="knopf zweit" href="#qr-anlage-${esc(x.id)}">QR-Code</a></div>
    <p class="klein" style="margin-top:8px">Der QR-Code gehört an die Anlage. Wer ihn scannt, meldet eine Störung an genau diesem Gerät.</p>
    ${verlauf.length ? `<section class="abschnitt"><h3>Verlauf</h3><ul class="karten">${verlauf.map(a => `<li><a href="#aufgabe-${esc(a.id)}"><strong>${esc(a.titel)}</strong><span class="klein">${a.status === 'erledigt' ? 'Erledigt ' + esc(stempel(a.erledigtAm)) + ', ' + esc(wer(a.erledigtVon)) : 'Offen, ' + esc(termin(a))}</span></a></li>`).join('')}</ul></section>` : ''}
    <h3 class="abschnitt">Angaben</h3>` : '') + `<form id="anlageform" style="margin-top:12px">
    <label>Name<input id="an-name" maxlength="80" required value="${esc(x?.name)}"></label>
    <label>Standort<input id="an-ort" maxlength="120" value="${esc(x?.ort)}"></label>
    <div class="zwei"><label>Wartungsfirma<input id="an-firma" maxlength="120" value="${esc(x?.firma)}"></label><label>Telefon<input id="an-tel" type="tel" maxlength="40" value="${esc(x?.telefon)}"></label></div>
    <div class="zwei"><label>Nächste Wartung<input id="an-datum" type="date" value="${esc(x?.naechste)}"></label><label>Wiederholung in Monaten<small>0 für keine feste Frist</small><input id="an-iv" type="number" inputmode="numeric" min="0" max="120" value="${x?.intervall ?? 12}"></label></div>
    <label>Notizen<textarea id="an-notiz" maxlength="1000">${esc(x?.notiz)}</textarea></label>
    ${x && stand.ich.rolle === 'admin' ? '<button type="button" class="zweit rot" id="an-weg" style="justify-self:start">Anlage löschen</button>' : ''}<div class="leiste"><p class="fehler" role="alert"></p><button class="knopf">Speichern</button></div></form>`;
  if (x) $('#an-aufgabe').onclick = () => { vorgabe = { anlageId: x.id, wartung: true, titel: 'Wartung: ' + x.name, ort: x.ort, faellig: x.naechste }; location.hash = 'neu'; };
  $('#anlageform').onsubmit = async e => {
    e.preventDefault(); const kn = e.submitter, f = $('#anlageform .fehler'); f.textContent = ''; arbeite(kn);
    try {
      await api('anlageSpeichern', { anlage: { id: x?.id, name: $('#an-name').value, ort: $('#an-ort').value, firma: $('#an-firma').value, telefon: $('#an-tel').value, naechste: $('#an-datum').value, intervall: $('#an-iv').value, notiz: $('#an-notiz').value } });
      melde('Anlage gespeichert.'); if (sicht === 'anlage-' + id) geheZu('anlagen');
    } catch (y) { f.textContent = y.message; arbeite(kn, false); }
  };
  if ($('#an-weg')) $('#an-weg').onclick = async e => {
    if (await frage(`Die Anlage „${x.name}“ löschen? Ihre Aufgaben bleiben erhalten.`, 'Löschen')) mitKnopf(e.target, async () => { await api('anlageLoeschen', { id: x.id }); if (sicht === 'anlage-' + id) geheZu('anlagen'); melde('Anlage gelöscht.'); });
  };
}

/* ---------- Orte und QR-Codes ---------- */
const meldeAdresse = id => location.origin + location.pathname + '#melden-' + id;
function qrBild(text) { const q = qrcode(0, 'M'); q.addData(text); q.make(); return q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }); }
function zeigeOrte() {
  if (stand.ich.rolle !== 'admin') return gesperrt();
  const b = $('#blatt'), o = stand.orte.find(x => x.id === ortInArbeit), es = stand.einstellungen;
  const bereiche = [...new Set([...es.bereiche, o?.bereich].filter(Boolean))];
  b.innerHTML = kopf('Orte und QR-Codes', 'konto', stand.orte.length ? '<a class="knopf zweit" href="#qr-alle">Alle QR-Codes</a>' : '') +
    `<p class="klein" style="margin-bottom:14px">Ein QR-Code an der Tür öffnet die Meldung für genau diesen Ort. Das Stockwerk sortiert den Tagesplan des Hausmeisters.</p>
    <form id="ortform" class="kasten"><h3>${o ? 'Ort bearbeiten' : 'Neuer Ort'}</h3><label>Name<input id="o-name" maxlength="80" required value="${esc(o?.name)}"></label>
    <div class="zwei eng"><label>Stockwerk<select id="o-etage">${ETAGEN.map(e => `<option>${e}</option>`).join('')}</select></label>
    <label>Bereich<select id="o-bereich"><option value="">Kein Bereich</option>${bereiche.map(x => `<option>${esc(x)}</option>`).join('')}</select></label></div>
    ${o ? '<button type="button" class="zweit rot" id="o-weg" style="justify-self:start">Ort löschen</button>' : ''}<div class="leiste"><p class="fehler" role="alert"></p><div class="reihe">${o ? '<button type="button" class="zweit" id="o-ab">Abbrechen</button>' : ''}<button class="knopf">Speichern</button></div></div></form>` +
    ETAGEN.filter(e => stand.orte.some(x => x.etage === e)).map(e => `<h3 class="gruppe">${e}</h3><ul class="nutzer">${stand.orte.filter(x => x.etage === e).sort((x, y) => x.name.localeCompare(y.name, 'de')).map(x =>
      `<li><span>${esc(x.name)}<br><span class="klein">${esc(x.bereich || 'Kein Bereich')}</span></span><span class="reihe" style="margin:0;flex-wrap:nowrap"><a class="knopf zweit" href="#qr-${esc(x.id)}">QR-Code</a><button type="button" class="zweit nurbild" data-ort="${esc(x.id)}" aria-label="${esc(x.name)} bearbeiten" title="Bearbeiten">${ic('stift')}</button></span></li>`).join('')}</ul>`).join('');
  $('#o-etage').value = o?.etage || 'EG'; $('#o-bereich').value = o?.bereich || '';
  b.querySelectorAll('[data-ort]').forEach(k => k.onclick = () => { ortInArbeit = k.dataset.ort; zeigeOrte(); b.scrollTop = 0; $('#o-name').focus(); });
  if (o) {
    $('#o-ab').onclick = () => { ortInArbeit = ''; zeigeOrte(); };
    $('#o-weg').onclick = async e => { if (await frage(`Den Ort „${o.name}“ löschen? Sein QR-Code funktioniert danach nicht mehr.`, 'Löschen')) mitKnopf(e.target, async () => { await api('ortLoeschen', { id: o.id }); ortInArbeit = ''; if (sicht === 'orte') zeigeOrte(); melde('Ort gelöscht.'); }); };
  }
  $('#ortform').onsubmit = async e => {
    e.preventDefault(); const k = e.submitter, f = $('#ortform .fehler'); f.textContent = ''; arbeite(k);
    try { await api('ortSpeichern', { ort: { id: o?.id, name: $('#o-name').value, etage: $('#o-etage').value, bereich: $('#o-bereich').value } }); ortInArbeit = ''; if (sicht === 'orte') zeigeOrte(); melde('Ort gespeichert.'); }
    catch (x) { f.textContent = x.message; arbeite(k, false); }
  };
}
