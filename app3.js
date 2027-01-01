/* Oberfläche von Haken dran, Teil 3: QR-Codes und Etiketten, Berichte, Einstellungen, Updates und Start */
const QR_FORMATE = [['a4-klein', 'A4, klein (5 je Zeile)'], ['a4-mittel', 'A4, mittel (3 je Zeile)'], ['a4-gross', 'A4, groß (1 je Seite, als Aushang)'], ['dymo-57x32', 'Dymo-Etikett 11354 (57 × 32 mm)', '57mm 32mm']];
/* Was auf die Codes kommt: An Orten meldet man Mängel, an Anlagen Störungen */
function qrEintraege(id) {
  const basis = location.origin + location.pathname;
  if (id === 'anlagen' || id.startsWith('anlage-')) {
    const l = id === 'anlagen' ? [...stand.anlagen].sort((x, y) => x.name.localeCompare(y.name, 'de')) : stand.anlagen.filter(x => 'anlage-' + x.id === id);
    return { zurueck: id === 'anlagen' ? 'anlagen' : id, l: l.map(x => ({ name: x.name, adresse: basis + '#stoerung-' + x.id, text: 'Störung? Code scannen und melden.' })) };
  }
  const l = id === 'alle' ? [...stand.orte].sort((x, y) => ETAGEN.indexOf(x.etage) - ETAGEN.indexOf(y.etage) || x.name.localeCompare(y.name, 'de')) : stand.orte.filter(x => x.id === id);
  return { zurueck: 'orte', l: l.map(x => ({ name: x.name, adresse: meldeAdresse(x.id), text: stand.einstellungen.qrText || STANDARD.qrText })) };
}
/* Papierformat für den Druck auf A4. Etiketten gehen nicht über den Druckdialog des Browsers: Der gibt das 11354 verdreht aus. */
function qrDruck(f) {
  let s = $('#druckformat');
  if (f[2]) return s?.remove();
  if (!s) { s = document.createElement('style'); s.id = 'druckformat'; document.head.append(s); }
  s.textContent = '@page{size:A4;margin:12mm}' + (f[0] === 'a4-gross' ? '@media print{#blatt>h2{display:none}.qrgitter{display:block;margin:0}.qrkarte{border:0;margin:20mm auto 0}.qrkarte:not(:last-child){break-after:page}}' : '');
}
/* Etikett als fertiges Bild mit 300 dpi, der Auflösung des LabelWriters: links der Code, rechts Name, Hinweis und Zusatzzeile */
async function qrEtikettBild(o, f, feld) {
  const P = 300 / 25.4, [b, h] = feld ? feld.blatt : f[2].split(' ').map(x => Math.round(parseFloat(x) * P)), c = document.createElement('canvas'), g = c.getContext('2d');
  c.width = b; c.height = h; g.fillStyle = '#fff'; g.fillRect(0, 0, b, h); g.fillStyle = '#000'; g.textBaseline = 'top';
  const q = qrcode(0, 'M'); q.addData(o.adresse); q.make();
  const n = q.getModuleCount(), rand = Math.round(2 * P), seite = Math.round(2.5 * P), m = Math.floor((h - 2 * rand) / n), k = m * n, y0 = Math.round((h - k) / 2);
  for (let z = 0; z < n; z++) for (let s = 0; s < n; s++) if (q.isDark(z, s)) g.fillRect(seite + s * m, y0 + z * m, m, m);
  const schrift = (px, fett) => { g.font = `${fett ? 700 : 400} ${px}px Arial, Helvetica, sans-serif`; };
  const umbruch = (text, breite) => {
    const zeilen = [];
    for (let wort of String(text).split(/\s+/).filter(Boolean)) {
      const letzte = zeilen[zeilen.length - 1];
      if (letzte && g.measureText(letzte + ' ' + wort).width <= breite) { zeilen[zeilen.length - 1] = letzte + ' ' + wort; continue; }
      while (g.measureText(wort).width > breite && wort.length > 1) { let i = wort.length - 1; while (i > 1 && g.measureText(wort.slice(0, i)).width > breite) i--; zeilen.push(wort.slice(0, i)); wort = wort.slice(i); }
      zeilen.push(wort);
    }
    return zeilen;
  };
  // Schrift so groß wie möglich: verkleinern, bis alle Zeilen in die Höhe passen und kein Wort getrennt wird
  const x = seite + k + Math.round(2.5 * P), breite = b - x - seite, zusatz = stand.einstellungen.qrZusatz || '';
  for (let gross = Math.round(h * .125); ; gross--) {
    const kl = Math.max(20, Math.round(gross * .66));
    schrift(gross, 1); const a = umbruch(o.name, breite), zerteilt = gross > 26 && String(o.name).split(/\s+/).some(w => g.measureText(w).width > breite); // lieber kleiner schreiben, als ein Wort zu trennen
    schrift(kl); const t = umbruch(o.text, breite), z = umbruch(zusatz, breite);
    const hoch = a.length * gross * 1.15 + kl * .4 + t.length * kl * 1.2 + (z.length ? kl * .6 + z.length * kl * 1.2 : 0);
    if ((hoch > h - 2 * rand || zerteilt) && gross > 20) continue;
    let y = Math.max(rand / 2, (h - hoch) / 2);
    schrift(gross, 1); a.forEach(w => { g.fillText(w, x, y); y += gross * 1.15; });
    y += kl * .4; schrift(kl); t.forEach(w => { g.fillText(w, x, y); y += kl * 1.2; });
    y += kl * .6; z.forEach(w => { g.fillText(w, x, y); y += kl * 1.2; });
    break;
  }
  if (feld) { // nur der bedruckbare Teil, Punkt für Punkt
    const a = document.createElement('canvas'), [fx, fy, fb, fh] = feld.druck; a.width = fb; a.height = fh; a.getContext('2d').drawImage(c, -fx, -fy);
    return a.toDataURL('image/png').split(',')[1];
  }
  // Auflösung (300 dpi) in die PNG-Datei schreiben, damit das Bild gleich in Etikettengröße eingefügt wird
  const roh = new Uint8Array(await (await new Promise(r => c.toBlob(r, 'image/png'))).arrayBuffer()), phys = new Uint8Array(21), v = new DataView(phys.buffer);
  v.setUint32(0, 9); phys.set([112, 72, 89, 115], 4); v.setUint32(8, 11811); v.setUint32(12, 11811); phys[16] = 1;
  let crc = -1; for (let i = 4; i < 17; i++) { crc ^= phys[i]; for (let j = 0; j < 8; j++) crc = crc & 1 ? (crc >>> 1) ^ 0xEDB88320 : crc >>> 1; } v.setUint32(17, (crc ^ -1) >>> 0);
  return new Blob([roh.slice(0, 33), phys, roh.slice(33)], { type: 'image/png' });
}
/* Direktdruck über den Webdienst des Dymo-Programms (DYMO Connect oder DYMO Label) auf demselben PC.
   Je Etikett: Papiername im alten Dymo-Programm, Kennung, Lage, Breite und Höhe im Drucker, bedruckbares Feld [x, y, b, h] in Leserichtung,
   Namen im neuen Dymo-Programm. Maße in Twips (1/1440 Zoll), 4,8 Twips sind ein Druckpunkt.
   Auf einem LabelWriter 450 geprüft ist nur das 11354. Ein weiteres Etikett braucht hier eine Zeile und in QR_FORMATE einen Eintrag. */
const DYMO = {
  'dymo-57x32': ['30334 2-1/4 in x 1-1/4 in', 'Small30334', 'Portrait', 3240, 1800, [57.6, 86.4, 3124.8, 1627.2], ['Small30334', 'S0722540 multipurpose']]
};
let dymoDienst = '', dymoHalt = false;
async function dymoRuf(basis, befehl, daten, ms) {
  const a = await fetch(`${basis}/DYMO/DLS/Printing/${befehl}`, { method: daten ? 'POST' : 'GET', cache: 'no-store', signal: AbortSignal.timeout(ms),
    // Leerzeichen als %20: Ein „+“ versteht das Dymo-Programm nicht und sucht dann den Drucker „DYMO+LabelWriter+450“
    ...(daten && { headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: Object.entries(daten).map(([k, v]) => encodeURIComponent(k) + '=' + encodeURIComponent(v)).join('&') }) });
  const t = await a.text();
  if (!a.ok) {
    let grund = t; try { const j = JSON.parse(t); grund = typeof j === 'string' ? j : j.ExceptionMessage || j.Message || t; } catch { /* reiner Text */ }
    throw Object.assign(new Error(`${a.status}${grund ? ': ' + grund.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 240) : ''}`), { status: a.status });
  }
  try { const j = JSON.parse(t); return typeof j === 'string' ? j : String(j); } catch { return t; }
}
async function dymoFinden() {
  if (dymoDienst) try { if (/true/i.test(await dymoRuf(dymoDienst, 'StatusConnected', null, 4000))) return dymoDienst; } catch { /* neu suchen */ }
  dymoDienst = '';
  // Beim ersten Mal fragt der Browser um Erlaubnis, deshalb die lange Wartezeit
  const pruefe = async b => { if (!/true/i.test(await dymoRuf(b, 'StatusConnected', null, 45000))) throw new Error('aus'); return b; };
  try { return dymoDienst = await pruefe('https://127.0.0.1:41951'); } catch { /* weitere Anschlüsse */ }
  try { return dymoDienst = await Promise.any(['https://127.0.0.1:', 'https://localhost:'].flatMap(w => Array.from({ length: 10 }, (_, i) => pruefe(w + (41951 + i))))); } catch { return ''; }
}
/* Mögliche Fassungen eines Etiketts, die wahrscheinlichste zuerst: neues Format von DYMO Connect (Maße in Zoll), dann das alte von DYMO Label (Twips) */
async function dymoFassungen(o, f) {
  const [papier, id, lage, b, h, d, namen] = DYMO[f[0]], p = x => Math.round(x / 4.8), quer = lage === 'Landscape', z = d.map(x => +(x / 1440).toFixed(4));
  const bild = await qrEtikettBild(o, f, { blatt: quer ? [p(h), p(b)] : [p(b), p(h)], druck: d.map(p) }), kopf = '<?xml version="1.0" encoding="utf-8"?>';
  const farbe = a => `<SolidColorBrush><Color A="${a}" R="0" G="0" B="0"></Color></SolidColorBrush>`;
  const feld = `<DYMOPoint><X>${z[0]}</X><Y>${z[1]}</Y></DYMOPoint><Size><Width>${z[2]}</Width><Height>${z[3]}</Height></Size>`;
  // Die Reihenfolge der Elemente ist fest vorgeschrieben
  const neu = namen.map(n => ['neu ' + n, `${kopf}<DesktopLabel Version="1"><DYMOLabel Version="3"><Description>DYMO Label</Description><Orientation>${lage}</Orientation><LabelName>${n}</LabelName><InitialLength>0</InitialLength><BorderStyle>SolidLine</BorderStyle><DYMORect>${feld}</DYMORect><BorderColor>${farbe(1)}</BorderColor><BorderThickness>1</BorderThickness><Show_Border>False</Show_Border><DynamicLayoutManager><RotationBehavior>ClearObjects</RotationBehavior><LabelObjects><ImageObject><Name>BILD</Name><Brushes><BackgroundBrush>${farbe(0)}</BackgroundBrush><BorderBrush>${farbe(1)}</BorderBrush><StrokeBrush>${farbe(1)}</StrokeBrush><FillBrush>${farbe(0)}</FillBrush></Brushes><Rotation>Rotation0</Rotation><OutlineThickness>1</OutlineThickness><IsOutlined>False</IsOutlined><BorderStyle>SolidLine</BorderStyle><Margin><DYMOThickness Left="0" Top="0" Right="0" Bottom="0" /></Margin><Data>${bild}</Data><ScaleMode>Uniform</ScaleMode><HorizontalAlignment>Center</HorizontalAlignment><VerticalAlignment>Middle</VerticalAlignment><ObjectLayout>${feld}</ObjectLayout></ImageObject></LabelObjects></DynamicLayoutManager></DYMOLabel><LabelApplication>Blank</LabelApplication><DataTable><Columns></Columns><Rows></Rows></DataTable></DesktopLabel>`]);
  const alt = ['Center', 'Middle'].map(v => ['alt ' + v, `${kopf}<DieCutLabel Version="8.0" Units="twips"><PaperOrientation>${lage}</PaperOrientation><Id>${id}</Id><PaperName>${papier}</PaperName><DrawCommands><RoundRectangle X="0" Y="0" Width="${Math.round(b)}" Height="${Math.round(h)}" Rx="270" Ry="270"/></DrawCommands><ObjectInfo><ImageObject><Name>BILD</Name><ForeColor Alpha="255" Red="0" Green="0" Blue="0"/><BackColor Alpha="0" Red="255" Green="255" Blue="255"/><LinkedObjectName></LinkedObjectName><Rotation>Rotation0</Rotation><IsMirrored>False</IsMirrored><IsVariable>False</IsVariable><Image>${bild}</Image><ScaleMode>Uniform</ScaleMode><BorderWidth>0</BorderWidth><BorderColor Alpha="255" Red="0" Green="0" Blue="0"/><HorizontalAlignment>Center</HorizontalAlignment><VerticalAlignment>${v}</VerticalAlignment></ImageObject><Bounds X="${d[0]}" Y="${d[1]}" Width="${d[2]}" Height="${d[3]}"/></ObjectInfo></DieCutLabel>`]);
  return [...neu, ...alt];
}
// Sendet ein Etikett in der gewünschten Anzahl. Lehnt das Dymo-Programm die Fassung ab (dann wurde nichts gedruckt), kommt die nächste an die Reihe.
async function dymoSenden(basis, drucker, o, f, anzahl) {
  const gut = lager.hole('dymofassung', {})?.[f[0]], alle = await dymoFassungen(o, f); let erster;
  for (const [name, labelXml] of alle.sort((x, y) => (y[0] === gut) - (x[0] === gut))) {
    try {
      const a = await dymoRuf(basis, 'PrintLabel', { printerName: drucker, printParamsXml: `<?xml version="1.0" encoding="utf-8"?><LabelWriterPrintParams><Copies>${anzahl}</Copies><PrintQuality>BarcodeAndGraphics</PrintQuality></LabelWriterPrintParams>`, labelXml, labelSetXml: '' }, 30000);
      if (/^\s*false/i.test(a)) throw new Error('Auftrag nicht gestartet');
      if (name !== gut) lager.setze('dymofassung', { ...lager.hole('dymofassung', {}), [f[0]]: name });
      return;
    } catch (e) { erster = erster || e; if (e.status !== 400 && e.status !== 500) throw e; }
  }
  throw erster;
}
async function dymoDrucken(l, f, anzahl, knopf) {
  const lage = $('#dymo-lage'), halt = $('#dymo-halt'), gesamt = l.length * anzahl;
  const sage = (t, fehler) => { if (lage.isConnected) { lage.textContent = t; lage.className = fehler ? 'fehler' : 'klein'; } };
  if (gesamt > 3 && !await frage(`${gesamt} Etiketten drucken?`, 'Drucken', true)) return;
  arbeite(knopf); dymoHalt = false; sage('Suche das Dymo-Programm. Fragt der Browser nach Zugriff auf Geräte oder Apps auf diesem PC, bitte zulassen.');
  let fertig = 0;
  try {
    const basis = await dymoFinden();
    if (!basis) {
      let nein = false;
      for (const name of ['loopback-network', 'local-network-access']) try { if ((await navigator.permissions.query({ name })).state === 'denied') nein = true; } catch { /* kennt der Browser nicht */ }
      return sage(nein ? 'Der Browser blockiert den Zugriff auf das Dymo-Programm. Links neben der Adresse auf das Symbol klicken, den Zugriff auf das lokale Netzwerk zulassen und noch einmal drucken.'
        : 'Das Dymo-Programm antwortet nicht (Code D1). Der Direktdruck geht nur an dem PC, an dem der LabelWriter hängt, und braucht dort „DYMO Connect“ mit laufendem Webdienst.', true);
    }
    const x = new DOMParser().parseFromString(await dymoRuf(basis, 'GetPrinters', null, 15000), 'text/xml'), wert = (d, n) => d.querySelector(n)?.textContent.trim() || '';
    const alle = [...x.querySelectorAll('LabelWriterPrinter')], an = alle.filter(k => /true/i.test(wert(k, 'IsConnected'))).map(k => wert(k, 'Name'));
    if (!an.length) return sage(alle.length ? `Der Drucker „${wert(alle[0], 'Name')}“ ist nicht verbunden (Code D2). Ist er eingeschaltet und angeschlossen?` : 'Das Dymo-Programm kennt keinen LabelWriter (Code D3).', true);
    // Bei mehreren Druckern entscheidet die Auswahl; sie bleibt auf diesem Gerät gemerkt
    const wahl = $('#dymo-drucker'), gemerkt = lager.hole('dymodrucker', ''), name = an.length === 1 ? an[0] : an.includes(gemerkt) ? gemerkt : '';
    if (wahl?.isConnected) {
      wahl.innerHTML = (name ? '' : '<option value="">Bitte wählen</option>') + an.map(d => `<option>${esc(d)}</option>`).join('');
      wahl.value = name; $('#dymo-wahl').hidden = an.length < 2;
    }
    if (!name) return sage('Es sind mehrere LabelWriter angeschlossen. Bitte oben den Drucker wählen und noch einmal drucken.', true);
    if (halt?.isConnected) halt.hidden = l.length < 2;
    for (const o of l) {
      if (dymoHalt) break;
      sage(`Drucke ${fertig + 1} von ${l.length} auf „${name}“.`);
      await dymoSenden(basis, name, o, f, anzahl);
      fertig++;
    }
    sage(fertig < l.length ? `Angehalten. Gedruckt: ${fertig} von ${l.length}.` : `${gesamt === 1 ? 'Ein Etikett' : gesamt + ' Etiketten'} an „${name}“ gesendet.`);
  } catch (e) { sage(`Das Dymo-Programm hat den Druck nicht angenommen (Code D4: ${e.message}).${fertig ? ` Gedruckt: ${fertig} von ${l.length}.` : ''}`, true); }
  finally { arbeite(knopf, false); if (halt) halt.hidden = true; }
}
async function qrBilderSpeichern(l, f, knopf) {
  arbeite(knopf);
  try {
    for (const o of l) {
      const a = document.createElement('a'), u = URL.createObjectURL(await qrEtikettBild(o, f));
      a.href = u; a.download = `Etikett ${o.name.replace(/[^\p{L}\p{N} ._-]+/gu, ' ').trim() || 'ohne Namen'}.png`; document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(u), 20000); await new Promise(r => setTimeout(r, 350));
    }
    melde(l.length === 1 ? 'Das Etikett ist als Bild gespeichert.' : `${l.length} Etiketten sind als Bilder gespeichert.`);
  } finally { arbeite(knopf, false); }
}
function zeigeQr(id) {
  const anlage = id === 'anlagen' || id.startsWith('anlage-');
  if (anlage ? !intern() : stand.ich.rolle !== 'admin') return gesperrt();
  const f = QR_FORMATE.find(x => x[0] === lager.hole('qrformat', '')) || QR_FORMATE[1], e = qrEintraege(id), l = e.l, zusatz = stand.einstellungen.qrZusatz || '';
  const anzahl = Math.min(10, Math.max(1, Math.floor(+merk.qrAnzahl) || 1)), gesamt = l.length * anzahl;
  const karte = x => `<div class="qrkarte"><div class="qrbild">${qrBild(x.adresse)}</div><div class="qrtext"><strong>${esc(x.name)}</strong><span>${esc(x.text)}</span>${zusatz ? `<small>${esc(zusatz)}</small>` : ''}</div></div>`;
  qrDruck(f);
  $('#blatt').innerHTML = kopf(l.length === 1 ? 'QR-Code' : 'QR-Codes', e.zurueck) + (l.length ? `<div class="nichtdrucken">
    <div class="zwei eng" style="grid-template-columns:minmax(0,1fr) 128px"><label>Format<select id="qr-format">${QR_FORMATE.map(x => `<option value="${x[0]}">${x[1]}</option>`).join('')}</select></label>
    <label>Anzahl je Code<input id="qr-anzahl" type="number" inputmode="numeric" min="1" max="10" value="${anzahl}"></label></div>
    <p class="klein" style="margin:8px 0 12px">${f[2] ? 'Druckt ohne Druckdialog über das Programm DYMO Connect. Das geht an dem PC, an dem der LabelWriter hängt.' : 'Die Vorschau zeigt die Codes in Druckgröße.'}${f[0] === 'a4-klein' ? ' Bei dieser Größe muss das Handy zum Scannen nah heran.' : ''} Den Text unter dem Namen und eine Zusatzzeile legst Du in den Einstellungen fest.</p>
    ${f[2] ? `<label id="dymo-wahl" hidden style="margin-bottom:12px">Drucker<select id="dymo-drucker"></select></label>
      <div class="reihe" style="margin-top:0"><button type="button" class="knopf" id="dymo-los">${gesamt > 1 ? gesamt + ' Etiketten drucken' : 'Etikett drucken'}</button><button type="button" class="zweit" id="dymo-halt" hidden>Anhalten</button>
      <button type="button" class="zweit" id="qr-bild">${l.length > 1 ? 'Als Bilder speichern' : 'Als Bild speichern'}</button></div><p id="dymo-lage" class="klein" role="status" style="margin-top:8px"></p>`
      : `<div class="reihe" style="margin-top:0">${druckKnopf()}</div>`}
    ${DEMO ? '<p class="klein" style="margin-top:8px">In der Demo führen die Codes noch ins Leere. In der eingerichteten App öffnen sie die Meldung.</p>' : ''}</div>
    <div class="qrgitter f-${f[0]}${f[2] ? ' quer' : ''}">${l.map(x => karte(x).repeat(f[2] ? 1 : anzahl)).join('')}</div>` : `<p class="leer">${anlage ? 'Diese Anlage gibt es nicht mehr.' : 'Diesen Ort gibt es nicht mehr.'}</p>`);
  if (!l.length) return;
  $('#qr-format').value = f[0]; $('#qr-format').onchange = ev => { lager.setze('qrformat', ev.target.value); zeigeQr(id); };
  $('#qr-anzahl').onchange = ev => { merk.qrAnzahl = ev.target.value; zeigeQr(id); };
  if (!f[2]) return;
  $('#dymo-los').onclick = ev => dymoDrucken(l, f, anzahl, ev.currentTarget);
  $('#dymo-halt').onclick = ev => { dymoHalt = true; ev.currentTarget.hidden = true; };
  $('#dymo-drucker').onchange = ev => lager.setze('dymodrucker', ev.target.value);
  $('#qr-bild').onclick = ev => qrBilderSpeichern(l, f, ev.currentTarget);
}

/* ---------- Monatsbericht ---------- */
/* Vermerk zur Frist: nur Aufgaben mit Termin haben eine */
const ortsTag = iso => new Date(iso).toLocaleDateString('sv-SE', { timeZone: TZ });
const fristText = (f, kurz) => f.art === 'spaet' ? (kurz ? 'nein, ' : 'Verspätet um ') + (f.tage === 1 ? '1 Tag' : f.tage + ' Tage') + (kurz ? ' zu spät' : '')
  : f.art === 'ueberfaellig' ? (kurz ? 'offen, überfällig seit ' : 'Überfällig seit ') + (f.tage === 1 ? '1 Tag' : f.tage + ' Tagen') : f.art === 'puenktlich' ? (kurz ? 'ja' : 'Fristgerecht') : '';
function zeigeBericht() {
  if (stand.ich.rolle !== 'admin') return gesperrt();
  const b = $('#blatt'), monat = merk.monat ||= heute().slice(0, 7);
  b.innerHTML = kopf('Auswertung', 'konto') + `<form id="berichtform" class="reihe nichtdrucken" style="margin-top:0"><input type="month" id="b-monat" value="${esc(monat)}" aria-label="Monat" placeholder="2026-12" style="flex:1 1 160px;width:auto"><button class="knopf">Anzeigen</button></form><div id="b-inhalt" aria-live="polite"><p class="leer">Wird geladen</p></div>`;
  $('#berichtform').onsubmit = e => { e.preventDefault(); merk.monat = $('#b-monat').value; zeigeBericht(); };
  const balken = (titel, l) => l.length ? `<h3 class="abschnitt" style="margin-bottom:8px">${titel}</h3>${l.map(([n, z]) => `<div class="balken"><span>${esc(n)}</span><span><i style="width:${Math.round(z / l[0][1] * 100)}%"></i></span><b>${z}</b></div>`).join('')}` : '';
  const rot = n => n ? `<b class="spaet">${n}</b>` : '0';
  const dk = t => { const [j, m, tg] = t.split('-'); return `${esc(tg)}.${esc(m)}.<span class="jahr">${esc(j)}</span>`; }; // auf schmalen Displays ohne Jahr
  api('bericht', { monat }).then(({ bericht: r }) => {
    if (sicht !== 'bericht' || !$('#b-inhalt')) return;
    const name = new Date(r.monat + '-15T12:00:00Z').toLocaleDateString('de-DE', { month: 'long', year: 'numeric', timeZone: 'UTC' }), pers = r.personen || [];
    const sum = k => pers.reduce((n, g) => n + g[k], 0);
    // Einzelaufstellung: was die Person im Monat erledigt hat und was bei ihr heute noch offen ist
    const aufstellung = g => `<section class="person"><h3>${esc(g.name)}</h3>
      <p class="klein">${g.erledigt} erledigt, davon ${g.puenktlich} fristgerecht und ${g.spaet} verspätet. ${g.offen} offen, davon ${g.ueberfaellig} überfällig.</p>
      <table class="ausw"><thead><tr><th>Aufgabe</th><th>Termin</th><th>Erledigt</th><th>Frist</th></tr></thead><tbody>${g.zeilen.map(z => `<tr class="${z.frist === 'spaet' || z.frist === 'ueberfaellig' ? 'spaet' : ''}">
        <td>${esc(z.titel)}${z.dringend ? ' <span class="marke">Dringend</span>' : ''}${z.ort ? `<span class="klein">${esc(z.ort)}</span>` : ''}</td><td>${z.faellig ? dk(z.faellig) + (z.uhrzeit ? `<span class="klein">${esc(z.uhrzeit)} Uhr</span>` : '') : '<span class="klein">ohne</span>'}</td>
        <td>${z.erledigt ? dk(z.erledigt) + (z.von && z.von !== g.name ? `<span class="klein">${esc(z.von)}</span>` : '') : '<span class="klein">offen</span>'}</td><td>${esc(fristText({ art: z.frist, tage: z.tage }))}</td></tr>`).join('')}</tbody></table>
      ${g.mehr ? `<p class="klein" style="margin-top:8px">Und ${g.mehr} weitere. Die vollständige Liste liefert der Export für Excel.</p>` : ''}</section>`;
    $('#b-inhalt').innerHTML = `<h3 style="margin-top:18px;font-size:20px">${esc(name)}</h3>
      <div class="zahlen"><div><b>${r.neu}</b>neu gemeldet</div><div><b>${r.erledigt}</b>erledigt</div><div><b>${r.puenktlich ?? 0}</b>fristgerecht erledigt</div><div class="${r.spaet ? 'warn' : ''}"><b>${r.spaet ?? 0}</b>verspätet erledigt</div>
      <div><b>${r.median === null ? '–' : String(r.median).replace('.', ',')}</b>Tage bis zur Erledigung (Median)</div>
      <div><b>${r.rundgaenge}</b>Rundgänge, dabei ${r.maengel === 1 ? '1 Mangel' : r.maengel + ' Mängel'}</div><div><b>${r.offen}</b>heute offen</div><div class="${r.ueberfaellig ? 'warn' : ''}"><b>${r.ueberfaellig}</b>heute überfällig</div></div>
      ${pers.length ? `<h3 class="abschnitt" style="margin-bottom:4px">Gesamtauswertung nach Zuständigkeit</h3>
        <div class="rollen"><table class="ausw zahl" id="b-gesamt"><thead><tr><th>Zuständig</th><th>Erledigt</th><th>Frist&shy;gerecht</th><th>Ver&shy;spätet</th><th>Offen</th><th>Über&shy;fällig</th></tr></thead>
        <tbody>${pers.map(g => `<tr><td>${esc(g.name)}</td><td>${g.erledigt}</td><td>${g.puenktlich}</td><td>${rot(g.spaet)}</td><td>${g.offen}</td><td>${rot(g.ueberfaellig)}</td></tr>`).join('')}
        <tr class="summe"><td>Gesamt</td><td>${sum('erledigt')}</td><td>${sum('puenktlich')}</td><td>${rot(sum('spaet'))}</td><td>${sum('offen')}</td><td>${rot(sum('ueberfaellig'))}</td></tr></tbody></table></div>
        <p class="klein" style="margin-top:8px">Eine Frist hat nur, was einen Termin hat. Es zählt der Tag, nicht die Uhrzeit. „Offen“ und „Überfällig“ zeigen den Stand von heute.</p>` : ''}
      ${balken('Wo am meisten gemeldet wurde', r.orte)}${balken('Meldungen je Bereich', r.bereiche)}${balken('Erledigt von', r.wer)}
      <p class="klein" style="margin-top:18px">Die Dauer zählt nur einmalige Aufgaben. Gelöschte Aufgaben fehlen in der Auswertung.</p>
      ${pers.length ? `<h3 class="abschnitt" style="margin-bottom:0">Einzelaufstellungen</h3><p class="klein" style="margin-top:4px">Je zuständiger Person: im Monat erledigt und heute noch offen. Nicht fristgerecht Erledigtes und Überfälliges ist rot markiert.<span class="nichtdrucken"> Im Druck beginnt jede Person auf einer neuen Seite.</span></p>${pers.map(aufstellung).join('')}` : ''}
      <div class="reihe">${druckKnopf()}</div>`;
  }).catch(e => { if ($('#b-inhalt')) $('#b-inhalt').innerHTML = `<p class="fehler" style="margin-top:14px">${esc(e.message)}</p>`; });
}

/* ---------- Einstellungen ---------- */
function zeigeEinstellungen() {
  if (stand.ich.rolle !== 'admin') return gesperrt();
  const es = stand.einstellungen, sich = stand.sicherung;
  $('#blatt').innerHTML = kopf('Einstellungen', 'konto') + `<form id="einstform">
    <label>Bereiche<small>Ein Bereich je Zeile, zum Beispiel Klinik, Labor oder Fuhrpark. Danach lässt sich die Liste filtern.</small><textarea id="es-bereiche" style="min-height:130px">${esc(es.bereiche.join('\n'))}</textarea></label>
    <label>Schnellmeldungen<small>Häufige Mängel, die sich beim Eintragen mit einem Tipp auswählen lassen. Eine je Zeile, höchstens ${MAX_SCHNELL}. Sie lassen sich auch direkt beim Eintragen bearbeiten.</small><textarea id="es-schnell" style="min-height:160px">${esc(es.schnell.join('\n'))}</textarea></label>
    <label>Name der App<small>Steht oben im Kopf, auf den Zugangszetteln und in den Nachrichten. Mit „Haken dran“ zeigt der Kopf das gezeichnete Logo, ein anderer Name steht dort als Text.</small><input id="es-name" maxlength="30" value="${esc(es.appName || 'Haken dran')}"></label>
    <h3 class="abschnitt" style="margin-top:6px">Benachrichtigungen</h3>
    <label>Hausmeister benachrichtigen<small>Gilt für Meldungen ohne eigene Zuweisung. Wem eine Aufgabe zugewiesen wird, der erfährt es unabhängig davon. Was jeder Einzelne per E-Mail oder Push bekommt, steht beim Benutzer.</small><select id="es-neu"><option value="alle">Bei jeder neuen Meldung</option><option value="dringend">Nur bei dringenden Meldungen</option></select></label>
    <label class="schalter"><input type="checkbox" id="es-morgens" ${es.morgens === false ? '' : 'checked'}>Morgenübersicht für alle, die Aufgaben erledigen</label>
    <p class="klein" style="margin-top:-10px">An Arbeitstagen am Morgen, wenn heute etwas fällig, überfällig oder dringend ist. Jeder bekommt nur die eigenen Aufgaben, auch die ohne Termin. Alles, was morgens kommt, steht je Person in einer einzigen E-Mail.</p>
    <label class="schalter"><input type="checkbox" id="es-erinnern" ${es.erinnern === false ? '' : 'checked'}>An Fristen erinnern</label>
    <p class="klein" style="margin-top:-10px">Die Morgenübersicht nennt, was am nächsten Tag fällig wird. Wird eine Aufgabe überfällig, erfährt es einmal, wer sie eingetragen hat. Ist ein Termin mit Uhrzeit 15 Minuten vorbei, geht zusätzlich eine Push-Nachricht an die Zuständigen und an den Ersteller.</p>
    <label class="schalter"><input type="checkbox" id="es-mail" ${es.tagesmail === false ? '' : 'checked'}>Für Administratoren: was liegen bleibt</label>
    <p class="klein" style="margin-top:-10px">Steht in derselben E-Mail am Morgen, wenn Aufgaben seit mindestens drei Tagen überfällig sind oder eine Wartung ansteht.</p>
    <h3 class="abschnitt" id="es-ruhezeit" style="margin-top:6px">Ruhezeit</h3>
    <p class="klein">Gilt für alle. An Ruhetagen und an Arbeitstagen vor 7 und nach 19 Uhr werden E-Mails und Push-Nachrichten aufgehoben. Sie kommen am nächsten Arbeitstag gesammelt mit der Morgenübersicht.</p>
    <label class="schalter"><input type="checkbox" id="es-sa" ${es.ruheSa === false ? '' : 'checked'}>Samstag</label>
    <label class="schalter"><input type="checkbox" id="es-so" ${es.ruheSo === false ? '' : 'checked'}>Sonntag</label>
    <label class="schalter"><input type="checkbox" id="es-feier" ${es.ruheFeier === false ? '' : 'checked'}>Gesetzliche Feiertage in Hessen</label>
    <label>Weitere freie Tage<small>Hier eintragen, einer je Zeile. Ein Name dahinter ist möglich. Ohne Jahr gilt der Tag jedes Jahr.<br>Beispiele: 24.12. Heiligabend<br>27.12.2027 - 31.12.2027 Betriebsferien</small><textarea id="es-frei" style="min-height:96px">${esc((es.freieTage || []).join('\n'))}</textarea></label>
    <label>In der Ruhezeit<select id="es-ruhe"><option value="dringend">Nur dringende Meldungen sofort</option><option value="nichts">Keine Meldungen</option></select></label>
    <p class="klein" id="es-ruhetext" style="margin-top:-10px"></p>
    <h3 class="abschnitt" style="margin-top:6px">Stand-by</h3>
    <label>App sperren nach<small>Gerechnet ab der letzten Bedienung, auf allen Geräten. Danach entsperrt man mit der PIN oder, wo eingerichtet, mit Fingerabdruck oder Gesicht.</small><select id="es-sperre"><option value="0">0 Minuten (ausgeschaltet)</option><option value="15">15 Minuten</option><option value="30">30 Minuten</option><option value="60">60 Minuten</option></select></label>
    <p class="klein" id="es-ohne" style="margin-top:-10px" hidden><b>Achtung:</b> Die App bleibt dann auf allen Geräten offen, bis sich jemand abmeldet. Auf einem gemeinsamen Gerät arbeitet jeder unter dem Namen des zuletzt Angemeldeten.</p>
    <h3 class="abschnitt" style="margin-top:6px">QR-Codes und Etiketten</h3>
    <label>Text unter dem Namen des Ortes<input id="es-qrtext" maxlength="60" value="${esc(es.qrText || STANDARD.qrText)}"></label>
    <label>Zusatzzeile<small>Zum Beispiel der Name der Klinik. Leer lassen für keine.</small><input id="es-qrzusatz" maxlength="40" value="${esc(es.qrZusatz)}"></label>
    <h3 class="abschnitt" style="margin-top:6px">Fahrdienste</h3>
    <label>Angaben zu Fahrgast, Adressen und Telefon<select id="es-fahrt"><option value="0">Behalten</option><option value="30">30 Tage nach der Fahrt löschen</option><option value="90">90 Tage nach der Fahrt löschen</option></select></label>
    <p class="klein" style="margin-top:-10px">Gelöscht werden auch Beschreibung, Notiz und Rückfragen der Fahrt. Dass sie stattfand, wann und wer gefahren ist, bleibt stehen.</p>
    <p class="fehler" role="alert"></p><button class="knopf" style="justify-self:start">Speichern</button></form>
    ${DEMO ? '' : `<section class="abschnitt"><h3>Sicherungskopie</h3><p class="klein">Einmal pro Woche legt der Server eine Kopie aller Daten in Google Drive ab, im Ordner „Haken dran Sicherungen“. Die letzten acht bleiben erhalten. ${sich ? 'Letzte Kopie: ' + esc(tag(sich)) + '.' : 'Noch keine Kopie vorhanden, die erste entsteht am nächsten Morgen.'}</p></section>`}`;
  $('#es-neu').value = es.neuMeldung === 'dringend' ? 'dringend' : 'alle'; $('#es-fahrt').value = String(es.fahrtLoeschen || 0); $('#es-sperre').value = String(sperrMin()); ($('#es-sperre').onchange = () => $('#es-ohne').hidden = $('#es-sperre').value !== '0')();
  $('#es-ruhe').value = es.ruhe === 'nichts' ? 'nichts' : 'dringend';
  ($('#es-ruhe').onchange = () => $('#es-ruhetext').innerHTML = $('#es-ruhe').value === 'nichts' ? '<b>Achtung:</b> Auch ein Wasserschaden am Samstag wird dann erst am nächsten Arbeitstag gemeldet.' : 'Sofort kommt alles, was zu einer als „Dringend“ markierten Aufgabe gehört.')();
  $('#einstform').onsubmit = async e => {
    e.preventDefault(); const k = e.submitter, f = $('#einstform .fehler'); f.textContent = ''; arbeite(k);
    try {
      await api('einstellungenSpeichern', { bereiche: $('#es-bereiche').value.split('\n'), schnell: $('#es-schnell').value.split('\n'), tagesmail: $('#es-mail').checked,
        morgens: $('#es-morgens').checked, neuMeldung: $('#es-neu').value, qrText: $('#es-qrtext').value, qrZusatz: $('#es-qrzusatz').value, fahrtLoeschen: +$('#es-fahrt').value, erinnern: $('#es-erinnern').checked, ruheSa: $('#es-sa').checked, ruheSo: $('#es-so').checked, ruheFeier: $('#es-feier').checked, freieTage: $('#es-frei').value.split('\n'), ruhe: $('#es-ruhe').value, sperreNach: +$('#es-sperre').value, appName: $('#es-name').value });
      melde('Einstellungen gespeichert.'); if (sicht === 'einstellungen') zeigeEinstellungen();
    } catch (x) { f.textContent = x.message; arbeite(k, false); }
  };
}

/* ---------- Export: alle Aufgaben eines Zeitraums als Tabelle für Excel ---------- */
function zeigeExport() {
  if (stand.ich.rolle !== 'admin') return gesperrt();
  const h = heute();
  $('#blatt').innerHTML = kopf('Export für Excel', 'konto') + `<form id="exportform">
    <p>Alle Aufgaben, die im Zeitraum gemeldet oder erledigt wurden, als Tabelle. Die Datei lässt sich mit Excel öffnen.</p>
    <div class="zwei eng"><label>Von<input type="date" id="x-von" required value="${esc(merk.exVon || h.slice(0, 8) + '01')}"></label><label>Bis<input type="date" id="x-bis" required value="${esc(merk.exBis || h)}"></label></div>
    <p class="fehler" role="alert"></p><button class="knopf" style="justify-self:start">Tabelle herunterladen</button></form>`;
  $('#exportform').onsubmit = async e => {
    e.preventDefault(); const k = e.submitter, f = $('#exportform .fehler'), von = merk.exVon = $('#x-von').value, bis = merk.exBis = $('#x-bis').value; f.textContent = ''; arbeite(k);
    try {
      const r = await api('export', { von, bis }, 120);
      if (!r.aufgaben.length) throw new Error('In diesem Zeitraum gibt es keine Aufgaben.');
      const a = document.createElement('a'), u = URL.createObjectURL(new Blob(['\ufeff' + exportTabelle(r.aufgaben)], { type: 'text/csv;charset=utf-8' }));
      a.href = u; a.download = `Haken dran ${von} bis ${bis}.csv`; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 20000);
      melde(`${r.aufgaben.length === 1 ? '1 Aufgabe' : r.aufgaben.length + ' Aufgaben'} als Tabelle gespeichert.`);
    } catch (x) { f.textContent = x.message; } finally { arbeite(k, false); }
  };
}
function exportTabelle(aufgaben) {
  const zeit = iso => iso ? stempel(iso).replace(' Uhr', '') : '', datum = t => t ? t.split('-').reverse().join('.') : '';
  // Semikolon als Trenner für das deutsche Excel; Texte, die wie eine Formel beginnen, bekommen ein Hochkomma davor
  const zelle = v => { v = String(v ?? ''); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return /[";\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  const kopfzeile = ['Titel', 'Ort', 'Stockwerk', 'Bereich', 'Status', 'Dringend', 'Termin', 'Uhrzeit', 'Fahrt von', 'Fahrt nach', 'Wiederholung', 'Zuständig', 'Gemeldet von', 'Gemeldet am', 'Erledigt von', 'Erledigt am', 'Fristgerecht', 'Tage bis zur Erledigung', 'Notiz zur Erledigung', 'Rundgang: Mängel', 'Rückfragen', 'Anlage', 'Fremdfirma', 'Beschreibung'];
  const zeilen = aufgaben.map(a => {
    const zu = a.status === 'erledigt', rund = (a.punkte || []).length > 0, fr = frist_(a, zu ? ortsTag(a.erledigtAm) : '', heute());
    return [a.titel, a.ort, etageVon(a), a.bereich, zu ? 'Erledigt' : zustandText(a) || 'Offen', a.dringend ? 'ja' : 'nein', datum(a.faellig), a.uhrzeit, a.fahrt?.von, a.fahrt?.nach, rhythmus(a.wiederholung), fuerName(a), wer(a.erstelltVon), zeit(a.erstelltAm),
      zu ? wer(a.erledigtVon) : '', zeit(a.erledigtAm), fristText(fr, true), zu ? String(Math.round((Date.parse(a.erledigtAm) - Date.parse(a.erstelltAm)) / 864e4) / 10).replace('.', ',') : '', [teilweise(a) && 'Nur zum Teil erledigt' + (a.teilGrund ? ': ' + a.teilGrund : ''), a.erledigtNotiz].filter(Boolean).join('. '),
      rund && zu ? (a.ergebnis || []).filter(x => !x.ok).length : '', a.fragen || 0, stand.anlagen.find(x => x.id === a.anlageId)?.name, a.externName, a.beschreibung];
  });
  return [kopfzeile, ...zeilen].map(z => z.map(zelle).join(';')).join('\r\n') + '\r\n';
}

/* ---------- Alte Daten löschen (nur Administratoren, nur mit PIN) ---------- */
function zeigeLoeschen() {
  if (stand.ich.rolle !== 'admin') return gesperrt();
  const b = $('#blatt');
  b.innerHTML = kopf('Alte Daten löschen', 'konto') + `<form id="loeschform">
    <label class="schalter"><input type="radio" name="was" id="l-bis" checked>Erledigte Aufgaben bis einschließlich</label>
    <input type="date" id="l-datum" aria-label="Erledigt bis einschließlich" value="${terminNr(heute(), 'monate', -12, 1)}" style="margin-top:-10px">
    <label class="schalter"><input type="radio" name="was" id="l-alles">Alle Aufgaben, auch die offenen</label>
    <label class="schalter"><input type="checkbox" id="l-nachweise" checked>Protokolle erledigter Rundgänge behalten</label>
    <p id="l-zahl" class="kasten" aria-live="polite">Wird gezählt</p>
    <p class="klein">Gelöscht werden die Aufgaben mit ihren Rückfragen und Fotos. Benutzer, Orte, Anlagen und Einstellungen bleiben. Das Löschen lässt sich nicht rückgängig machen.</p>
    <label>Deine PIN zur Bestätigung<input id="l-pin" type="password" inputmode="numeric" autocomplete="off" required></label>
    <p class="fehler" role="alert"></p><button class="gefahr" style="justify-self:start">Endgültig löschen</button></form>`;
  const wahl = () => ({ alles: $('#l-alles').checked, bis: $('#l-datum').value, nachweise: $('#l-nachweise').checked });
  let anzahl = 0, lauf = 0;
  const zaehle = async () => {
    const nr = ++lauf; $('#l-datum').disabled = $('#l-alles').checked;
    try {
      const r = await api('bereinigen', { ...wahl(), zaehlen: true });
      if (nr !== lauf || !$('#l-zahl')) return;
      anzahl = r.anzahl;
      $('#l-zahl').textContent = r.anzahl ? `Das betrifft ${r.anzahl === 1 ? '1 Aufgabe' : r.anzahl + ' Aufgaben'} mit ${r.fotos === 1 ? '1 Foto' : r.fotos + ' Fotos'}.` : 'Dazu gibt es nichts zu löschen.';
    } catch (e) { if (nr === lauf && $('#l-zahl')) { anzahl = 0; $('#l-zahl').textContent = e.message; } }
  };
  ['#l-bis', '#l-alles', '#l-nachweise', '#l-datum'].forEach(s => $(s).onchange = zaehle); zaehle();
  $('#loeschform').onsubmit = async e => {
    e.preventDefault(); const k = e.submitter, f = $('#loeschform .fehler'), w = wahl(), pin = $('#l-pin').value; f.textContent = '';
    if (!anzahl) { f.textContent = 'Dazu gibt es nichts zu löschen.'; return; }
    if (!await frage(`${anzahl === 1 ? '1 Aufgabe' : anzahl + ' Aufgaben'} ${w.alles ? '(auch offene) ' : ''}endgültig löschen?`, 'Endgültig löschen')) return;
    arbeite(k);
    try {
      let summe = 0, r;
      do { r = await api('bereinigen', { ...w, pin }, 180); summe += r.geloescht; $('#l-zahl').textContent = `${summe} gelöscht, ${r.rest} folgen noch. Bitte die App geöffnet lassen.`; } while (r.rest > 0 && r.geloescht > 0);
      archiv = []; archivFragen = []; archivWeiter = true;
      melde(`${summe === 1 ? '1 Aufgabe wurde' : summe + ' Aufgaben wurden'} gelöscht.`);
      if (sicht === 'loeschen') zeigeLoeschen();
    } catch (x) { if ($('#loeschform')) { f.textContent = x.message; arbeite(k, false); $('#l-pin').value = ''; } }
  };
}
const SEITEN = { konto: zeigeKonto, anlagen: zeigeAnlagen, anlage: zeigeAnlage, orte: zeigeOrte, benutzer: zeigeBenutzer, qr: zeigeQr, bericht: zeigeBericht, export: zeigeExport, einstellungen: zeigeEinstellungen, loeschen: zeigeLoeschen };

/* ---------- Seite für Fremdfirmen (ohne Anmeldung, nur über den Link) ---------- */
async function zeigeExtern() {
  const link = location.hash.slice(8), w = $('#extern');
  $('#arbeit').hidden = $('#kontoknopf').hidden = $('#anmeldung').hidden = true; document.body.classList.remove('offen');
  w.hidden = false; $('#lage').textContent = 'Auftrag für eine Fachfirma';
  w.innerHTML = '<p class="leer">Wird geladen</p>';
  let r;
  try { r = await ruf({ aktion: 'externLesen', link }); } catch (e) { w.innerHTML = `<h2>Keine Verbindung</h2><p style="margin-top:10px">Bitte die Seite später noch einmal öffnen.</p>`; return; }
  if (!r.ok) { w.innerHTML = `<h2>Dieser Link gilt nicht mehr</h2><p style="margin-top:10px">Bitte beim Auftraggeber einen neuen Link anfordern.</p>`; return; }
  const a = r.auftrag, fotos = [], punkte = a.punkte || [];
  let teile = a.teile || [];
  w.innerHTML = `<h2>${esc(a.titel)}</h2>${a.dringend ? '<p style="margin-top:8px"><span class="marke">Dringend</span></p>' : ''}
    ${a.beschreibung ? `<p class="vor block">${esc(a.beschreibung)}</p>` : ''}${teile.length ? '<section class="block" id="x-teile"></section>' : ''}${punkte.length ? `<section class="block" id="x-punkte"><h3>Prüfpunkte</h3><ol class="punkte">${punkte.map(t => `<li>${esc(t)}</li>`).join('')}</ol></section>` : ''}${bilder(a.fotos, 'Foto')}
    <dl>${a.ort ? `<dt>Ort</dt><dd>${esc(a.ort)}</dd>` : ''}${a.faellig ? `<dt>Termin</dt><dd>${esc(tag(a.faellig))}${a.uhrzeit ? ', ' + esc(a.uhrzeit) + ' Uhr' : ''}</dd>` : ''}</dl>
    ${!a.offen ? '<p class="erledigt">Diese Aufgabe ist abgeschlossen. Vielen Dank.</p>' : `${a.gemeldet ? `<p class="erledigt fremd">Die Arbeit wurde am ${esc(stempel(a.gemeldet))} bereits als fertig gemeldet. Eine neue Meldung ersetzt die bisherige.</p>` : ''}
    <form id="externform" class="abschnitt"><h3>Arbeit als fertig melden</h3>
    <label>Firma und Name<input id="x-name" maxlength="80" required autocomplete="organization"></label>
    <label>Was wurde gemacht?<textarea id="x-notiz" maxlength="1000"></textarea></label>
    <div class="feld"><span>Fotos (höchstens 2)</span><div class="fotos" id="x-fotos" hidden></div><div class="paar" style="margin-top:4px"><button type="button" class="zweit nurhandy" id="x-aufnehmen">${ic('kamera')}Foto aufnehmen</button><button type="button" class="zweit" id="x-waehlen">${ic('bild')}Bild auswählen</button></div><input type="file" id="x-kamera" accept="image/*" capture="environment" hidden><input type="file" id="x-datei" accept="image/*" hidden></div>
    <p class="fehler" role="alert"></p><button class="knopf" style="justify-self:start">Als fertig melden</button></form>`}`;
  fuelleBilder(w, link);
  // Nur die Liste neu zeichnen, damit angefangene Eingaben im Formular stehen bleiben. Was der Auftraggeber abgehakt hat, ist fest.
  const malTeile = () => {
    const s = $('#x-teile'); if (!s) return;
    s.innerHTML = `<h3>Teilaufgaben <span class="klein" style="font-weight:400">${teile.filter(x => x.ok).length} von ${teile.length} erledigt</span></h3>
      ${a.offen ? '<p class="klein">Bitte abhaken, was fertig ist. Der Auftraggeber sieht den Stand.</p>' : ''}<ul class="teile">${teile.map((x, i) => a.offen
        ? `<li class="${x.ok ? 'ok' : ''}"><label class="schalter"><input type="checkbox" ${x.ok && !x.firma ? 'disabled' : `data-xteil="${i}"`} ${x.ok ? 'checked' : ''}><span class="${x.ok ? 'durch' : ''}">${esc(x.t)}</span></label></li>` : teilZeile(x)).join('')}</ul><p class="fehler" role="alert"></p>`;
    s.querySelectorAll('[data-xteil]').forEach(k => k.onchange = async () => {
      const nr = +k.dataset.xteil, alle = s.querySelectorAll('[data-xteil]'); let fehler = '';
      alle.forEach(x => x.disabled = true);
      try {
        const x = await ruf({ aktion: 'externTeil', link, nr, text: teile[nr].t, haken: k.checked });
        if (x.ok) teile = x.teile; else fehler = x.fehler;
      } catch (y) { fehler = y.message; }
      if (!s.isConnected) return;
      malTeile(); s.querySelector('.fehler').textContent = fehler; s.querySelector(`[data-xteil="${nr}"]`)?.focus();
    });
  };
  malTeile();
  if (!a.offen) return;
  $('#x-aufnehmen').onclick = () => $('#x-kamera').click();
  $('#x-waehlen').onclick = () => $('#x-datei').click();
  $('#x-kamera').onchange = $('#x-datei').onchange = async e => { await nimmFotos(e.target, fotos, 2); zeigeMini($('#x-fotos'), fotos); };
  $('#externform').onsubmit = async e => {
    e.preventDefault(); const k = e.submitter, f = $('#externform .fehler'), fehlt = teile.filter(x => !x.ok).length; f.textContent = '';
    let grund = '';
    if (fehlt) { grund = await frageOffen(teile, 'fertig'); if (grund === null) return; }
    arbeite(k);
    try {
      const x = await ruf({ aktion: 'externMelden', link, name: $('#x-name').value, notiz: $('#x-notiz').value, grund, fotos }, 90);
      if (!x.ok) throw new Error(x.fehler);
      w.innerHTML = '<h2>Vielen Dank</h2><p style="margin-top:10px">Die Meldung ist angekommen. Der Hausmeister prüft die Arbeit und schließt die Aufgabe ab.</p>';
    } catch (y) { f.textContent = y.message; arbeite(k, false); }
  };
}

/* ---------- Installation als App ---------- */
let installFrage = null;
function istInstalliert() { return matchMedia('(display-mode: standalone)').matches || navigator.standalone === true; }
function installKnopf() { return ALS_APP && !istInstalliert() ? '<button type="button" class="zweit" data-install>Als App installieren</button>' : ''; }
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installFrage = e; });
addEventListener('appinstalled', () => {
  installFrage = null;
  document.querySelectorAll('[data-install]').forEach(k => k.hidden = true);
  melde('Die App ist installiert.');
});
document.addEventListener('click', async e => {
  if (!e.target.closest('[data-install]')) return;
  if (!installFrage) return zeigeInstallHilfe();
  const f = installFrage; installFrage = null; // Der Browser erlaubt jede Abfrage nur einmal
  try { await f.prompt(); await f.userChoice; } catch {}
});
function zeigeInstallHilfe() {
  const ios = istIos(), android = /Android/.test(navigator.userAgent);
  const wege = [
    ['iPhone und iPad', ios, ['Diese Seite in Safari öffnen.', 'Auf das Teilen-Symbol tippen (Quadrat mit Pfeil nach oben).', '„Zum Home-Bildschirm“ wählen und mit „Hinzufügen“ bestätigen.']],
    ['Android', android, ['Diese Seite in Chrome öffnen.', 'Oben rechts das Menü mit den drei Punkten öffnen.', '„App installieren“ oder „Zum Startbildschirm hinzufügen“ wählen.']],
    ['PC und Mac', !ios && !android, ['Diese Seite in Chrome oder Edge öffnen.', 'Rechts in der Adressleiste auf das Installationssymbol klicken oder im Browser-Menü „App installieren“ wählen.', 'Mit „Installieren“ bestätigen. In Safari am Mac: Menü „Ablage“, dann „Zum Dock hinzufügen“.']]
  ].sort((a, b) => b[1] - a[1]);
  const block = w => `<h3>${w[0]}</h3><ol>${w[2].map(s => `<li>${s}</li>`).join('')}</ol>`;
  $('#info div').innerHTML = '<h2>Als App installieren</h2>' + block(wege[0]) + '<details><summary>Andere Geräte</summary>' + wege.slice(1).map(block).join('') + '</details>';
  $('#info').showModal();
}

/* ---------- Automatische Update-Prüfung ---------- */
const APP_DATEIEN = ['./', 'index.html', 'style.css', 'anzeige.js', 'version.js', 'config.js', 'kern.js', 'demo.js', 'qr.js', 'app1.js', 'app2.js', 'app3.js', 'sw.js', 'manifest.webmanifest'];
let neueVersion = '', letztePruefung = 0;
// Niemals mitten in einer Eingabe neu laden
const tipptGerade = () => !!formular || !!document.querySelector('dialog[open]:not(#sperre), #k-form form') || Object.values(entwuerfe).some(w => w.text.trim()) ||
  (/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '') && (document.activeElement.id !== 's-pin' || !!document.activeElement.value)) || [...document.querySelectorAll('#anmeldung input, #extern input, #extern textarea')].some(i => i.value);
async function pruefeUpdate(art) {
  if (!ALS_APP || !VERSION) return;
  letztePruefung = Date.now();
  let gefunden = '';
  try {
    const t = await fetch('version.js?t=' + letztePruefung, { cache: 'no-store' }).then(r => r.ok ? r.text() : '');
    gefunden = (/APP_VERSION\s*=\s*'([^']+)'/.exec(t) || [])[1] || '';
  } catch {}
  if (!gefunden) { if (art === 'manuell') melde('Die Prüfung ist gerade nicht möglich.'); return; }
  if (gefunden === VERSION) {
    neueVersion = ''; $('#update').hidden = true;
    if (art === 'manuell') melde(`Die App ist aktuell (${VERSION}).`);
    return;
  }
  neueVersion = gefunden;
  let versucht = ''; try { versucht = sessionStorage.getItem('hm-update'); } catch {}
  // Beim Start sofort laden, sonst nur anbieten. Jede Version höchstens einmal automatisch, damit nie eine Schleife entsteht.
  if (art === 'manuell' || (art === 'start' && versucht !== gefunden && !tipptGerade())) return aktualisiere();
  $('#update span').textContent = `Eine neue Version ist verfügbar (${gefunden}).`;
  $('#update').hidden = false;
}
/* Deckt die App zu, solange die neue Fassung geladen wird. Als Fenster ganz oben, damit es auch über dem Stand-by liegt. */
function zeigeWarten(text) {
  let d = $('#warten');
  if (!d) {
    d = document.createElement('dialog'); d.id = 'warten'; d.setAttribute('role', 'status');
    d.innerHTML = $('#start')?.innerHTML || '<b>Haken dran</b><p id="starttext"></p>';
    d.querySelector('button')?.remove(); d.querySelector('p').removeAttribute('id');
    d.addEventListener('cancel', x => x.preventDefault());
    document.body.append(d);
  }
  d.querySelector('p').textContent = text;
  if (!d.open) d.showModal();
}
const frageSw = (sw, nachricht, ms) => new Promise(f => {
  const k = new MessageChannel(), uhr = setTimeout(() => f(null), ms);
  k.port1.onmessage = x => { clearTimeout(uhr); f(x.data); };
  try { sw.postMessage(nachricht, [k.port2]); } catch { clearTimeout(uhr); f(null); }
});
/* Holt die neue Fassung und lädt die App erst neu, wenn sie vollständig bereitliegt. Klappt das nicht, läuft die bisherige weiter. */
let aktualisiert = false;
async function aktualisiere() {
  if (aktualisiert) return;
  aktualisiert = true; $('#update button').disabled = true;
  zeigeWarten('Update wird geladen, bitte warten');
  let fertig = false;
  try {
    const reg = 'serviceWorker' in navigator && await navigator.serviceWorker.getRegistration(), sw = reg && reg.active;
    if (sw && await frageSw(sw, { typ: 'kann' }, 3000)) {
      // Der Service Worker lädt alles in einen eigenen Speicher und schaltet erst um, wenn nichts fehlt
      fertig = (await frageSw(sw, { typ: 'update' }, 40000))?.ok === true; // dauert es länger, lädt er im Hintergrund zu Ende: Der nächste Start nimmt dann die neue Fassung
    } else {
      // Ohne Service Worker: die Dateien am Zwischenspeicher des Browsers vorbei holen. Erst wenn alle da sind, wird neu geladen.
      const l = await Promise.all(APP_DATEIEN.map(d => fetch(d, { cache: 'reload' })));
      fertig = l.every(r => r.ok);
      if (fertig && reg) await reg.update();
    }
  } catch {}
  if (fertig) {
    try { sessionStorage.setItem('hm-update', neueVersion); sessionStorage.removeItem('hm-update-fertig'); } catch {}
    return location.reload();
  }
  // nicht gelungen (meist fehlt das Netz): mit der bisherigen Fassung weiterarbeiten und es später erneut anbieten
  try { sessionStorage.setItem('hm-update', neueVersion); sessionStorage.setItem('hm-update-fertig', neueVersion); } catch {}
  aktualisiert = false; $('#update button').disabled = false; $('#warten')?.close();
  $('#update span').textContent = `Eine neue Version ist verfügbar (${neueVersion}).`; $('#update').hidden = false;
  melde('Das Update ließ sich gerade nicht laden. Die App läuft mit der bisherigen Version weiter.');
}
if (ALS_APP) {
  $('#update button').onclick = aktualisiere;
  setInterval(() => pruefeUpdate(), 30 * 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - letztePruefung > 10 * 60000) pruefeUpdate(); });
}

/* ---------- Start ---------- */
function start() {
  $('#fassung').textContent = VERSION;
  startFertig();
  if (istExtern()) return zeigeExtern();
  if (istZugang()) return nutzeZugang();
  if (istNeuePin()) return zeigeNeuePin();
  if (token && stand) { if (pruefeStandby()) zurueckInApp(); else { zeichne(); abgleich(); } }
  else if (token) api('sync', {}).catch(e => { if (token && !$('#pinpflicht')) abgemeldet(e.message); });
  else abgemeldet('');
}
/* Das Startbild weicht, sobald die App etwas zeigt. Läuft jetzt eine andere Fassung als beim letzten Start, sagt die App es einmal. */
function startFertig() {
  const s = $('#start'), h = window.hmStart;
  if (!s || s.hidden) return;
  s.hidden = true;
  if (h) clearTimeout(h.uhr);
  try { if (h?.update) sessionStorage.setItem('hm-update-fertig', h.update); } catch {}
  const zuletzt = lager.hole('fassung', '');
  if (zuletzt !== VERSION) lager.setze('fassung', VERSION);
  if (ALS_APP && VERSION && (zuletzt ? zuletzt !== VERSION : h?.update === VERSION)) setTimeout(() => melde(`Die App wurde aktualisiert (${VERSION}).`), 400);
}
hinweis();
start();
speicher.hole('schlange').then(v => { if (Array.isArray(v) && v.length) { schlange = v; if (stand && !istExtern()) { vormerken(); zeichne(); } sendeSchlange(); } });
if (ALS_APP && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => {});
pruefeUpdate('start');
