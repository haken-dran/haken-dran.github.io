/* Oberfläche von Haken dran, Teil 1: Verbindung, Anmeldung, Liste und Aufgabe.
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
if (!document.querySelector('[data-filter=von]')) document.querySelector('[data-filter=offen]')?.insertAdjacentHTML('beforebegin', '<button type="button" data-filter="von" hidden>Von mir</button>');
if (!document.querySelector('#personwahl')) document.querySelector('#bereichwahl')?.insertAdjacentHTML('afterend', '<select id="personwahl" aria-label="Nach zuständiger Person filtern" hidden></select>');
/* Das Logo: gemalter Punkt mit Haken und der Schriftzug in Pinselschrift, als Pfade gezeichnet (keine Schriftdatei nötig) */
const LOGO = '<svg viewBox="0 0 278.0 62" role="img" aria-label="Haken dran"><defs><filter id="logorau" x="-10%" y="-20%" width="120%" height="140%"><feTurbulence type="fractalNoise" baseFrequency="0.035 0.09" numOctaves="2" seed="7" result="t"/><feDisplacementMap in="SourceGraphic" in2="t" scale="5" xChannelSelector="R" yChannelSelector="G"/></filter></defs><ellipse cx="29" cy="31" rx="26" ry="25" fill="#ffc233" filter="url(#logorau)"/><path transform="translate(15 10) scale(.62)" d="M-2 30q3-2 6 2l8 12q14-26 30-40q5-3 5 2q-18 22-30 54q-3 5-7 0q-6-12-13-24q-2-4 1-6z" fill="#14356b"/><path transform="translate(66 3) rotate(-3 102 30)" d="M3.3 35.45Q3.4 35.3 3.3 34.75Q3.1 32.95 3.25 32.25Q3.05 29.55 3.12 29.1Q3.2 28.65 3.4 28.6Q3.2 28.3 3.03 26.4Q2.85 24.5 2.95 23.85Q2.85 23.45 2.9 22.88Q2.95 22.3 3.05 22.1Q2.95 22 2.9 21.35V19.1L3 17.8V16.7L3.3 15.15Q3.15 14.9 3.55 14.25Q3.05 13.2 4.6 11.65Q4.65 11.55 5.75 11Q6.65 10.95 6.98 11Q7.3 11.05 7.98 11.1Q8.65 11.15 9 11.25Q9.9 11.55 9.9 12.85V13.7Q10 15.5 10 16.4V17.5Q10 18.15 9.9 18.25Q9.95 18.45 9.9 19.2V20.05Q9.75 21.6 9.8 21.85L9.45 24.5Q9.85 24.65 12.3 24.65H14.8Q17 24.65 17.58 24.62Q18.15 24.6 18.33 24.3Q18.5 24 18.6 23.5Q18.7 23 18.75 22.35Q18.8 21.7 18.85 21.55Q19.15 21.3 19 19.4Q19 19.25 19.2 18.65Q19.2 17.95 19.4 17.05Q19.4 16.1 19.73 15.37Q20.05 14.65 20.2 14.15Q20.45 13.3 21.4 12.7Q22.65 11.8 23.8 11.55H24.7Q26.05 11.8 25.6 14.1Q25.6 14.85 25.2 16.05Q24.75 18.4 24.75 19.1Q24.75 19.8 24.35 21.65Q24.45 22.6 24.38 22.9Q24.3 23.2 24.3 23.65Q24.2 24.75 24.2 25.15Q24.1 26.65 24.1 27.55Q24.1 28.45 23.95 29.5Q23.95 30.55 23.6 31.65L23.45 34.85Q23.45 35.2 23.8 40Q24.1 40.3 24 41.17Q23.9 42.05 23.65 42.4Q23.4 42.75 23.12 42.8Q22.85 42.85 22.3 42.85Q21.15 43.5 20.45 43.35Q19.85 43.35 19.2 42.95Q18.15 42.4 17.85 41.6Q17.85 41.25 17.73 40.75Q17.6 40.25 17.7 39.67Q17.8 39.1 17.77 38.45Q17.75 37.8 17.75 36.95L17.8 36.35Q17.7 36.15 17.9 35.7Q18.1 35.25 17.95 35V33.65L18.2 31.1Q17.7 30.75 18.15 29.45L18.25 29.05Q17.65 29.2 17.15 29.2Q15.75 29.55 14.05 29.55L9.55 29.4V29.95Q9.45 30.75 9.5 32.35V33.3Q9.55 34.6 9.55 37Q9.75 39.6 9.75 40.75L9.7 41.1Q9.7 41.5 9.6 41.8Q9.6 42.75 9.12 43.1Q8.65 43.45 7.6 43.55Q6.55 43.65 5.7 43Q4.5 42.4 4.45 42Q4.4 41.6 4.15 40.95Q3.9 40.55 3.8 40Q3.8 38.4 3.75 38.2Q3.6 38 3.6 37.5Q3.6 36.85 3.3 35.45ZM39.55 29.65Q39.5 28.55 39.05 27.97Q38.6 27.4 37.4 27.3Q37.05 27.55 36.48 28.98Q35.9 30.4 35.75 32Q35.25 34.4 35.25 36.8Q35.3 39.25 36.05 40.4Q36.15 40.6 36.25 40.55Q36.5 40.55 37.05 39.55Q39.7 34.75 39.55 29.65ZM41.1 39.2 40.35 41.15Q40.35 41.25 38.9 43.3Q38.45 44.25 37.23 44.35Q36 44.45 34.85 44.1Q33.3 43.55 32.5 42.8Q31.7 42.05 30.93 40.27Q30.15 38.5 30.1 37.35Q29.85 35.7 29.85 35.25V34.05Q29.85 32.25 30 31.95Q30.05 31.75 30.25 30.9Q30.5 28.8 31.45 26.9Q33.3 23.25 35.25 23.15H35.5Q35.6 23.2 35.8 23.2H36.45Q38.2 23.35 38.6 23.5Q39.35 23.7 39.9 23.7L41.2 23.95Q41.8 23.9 42.78 24.2Q43.75 24.5 43.83 24.65Q43.9 24.8 44.1 25.75Q44.3 26.7 44.38 27.12Q44.45 27.55 44.5 28Q44.9 31.65 45.8 34.8Q45.85 34.95 45.9 35.25Q45.95 35.55 46.25 36.42Q46.55 37.3 46.7 37.9Q46.85 38.5 47.25 39.5Q47.55 40.25 48.15 41.25Q49.25 42.8 47 43.65Q46.7 43.75 45.95 43.75Q45.8 43.75 45 43.25Q44.5 43.25 44.05 42.7L43.65 42.6Q43.3 42.25 43.05 42.25Q42.95 42.15 41.25 38.2Q41.1 38.75 41.1 39.2ZM52.4 25.45 52.25 24.8Q52.25 24.75 52.28 24.38Q52.3 24 52.2 23.45Q52.2 22.2 52.15 21.6Q52 21.4 52 19.65Q51.85 17.9 52.05 16.3Q52.05 15.8 52.6 13.65Q53.15 12.55 53.15 12.4Q53.4 11.9 54.15 11.2L55.15 10.7Q55.9 10.4 57.75 10.85L58.85 11.1Q58.85 11.95 58.65 13.25Q58.6 14.65 58.25 17.2Q57.55 22.3 57.55 28.25L57.75 29.05Q59.2 27.95 60.38 26.8Q61.55 25.65 61.9 25.45Q61.95 25.4 63.05 24.5Q64.35 23.45 64.5 23.2Q65.45 21.95 66.8 21.3Q67.7 21.3 68.4 21.75Q69.2 22.45 69.2 22.95Q69.2 23.45 69.08 23.73Q68.95 24 68.65 24.4Q68.35 24.8 68.1 25.3Q67.45 26.45 65.4 28.5Q64 30 63.25 30.65Q62.8 31.15 61.05 32.3Q61.1 32.4 61.28 32.67Q61.45 32.95 61.65 33.35Q63.75 35.65 65.25 36.45Q65.85 37.05 66.5 37.2Q66.5 37.25 67.05 37.6L67.35 37.7Q68.45 38.25 68.8 38.25Q70.4 38.55 70.4 39.33Q70.4 40.1 69.6 40.5Q69.6 40.6 68.1 41.5Q67.9 41.45 67.25 41.8Q65.4 42.4 63 41.3Q61.65 40.7 60.75 39.4L59.6 38.5Q59.55 38.35 57.9 36.6L58.1 38.15L58.35 39.65Q58.35 41.25 58.55 42.2Q58.75 43.15 58.17 43.55Q57.6 43.95 56.12 44Q54.65 44.05 53.9 43.3Q53.7 43.15 53.53 42.02Q53.35 40.9 53.2 40.45Q52.2 37.4 52.4 35.2L52.35 33.7Q52.4 33.5 52.4 32.55Q52.9 29.8 52.4 25.45ZM81.4 25.65Q81.3 25.4 80.72 25.45Q80.15 25.5 79.85 26.05Q77.8 29.3 77.65 33Q79.35 33.4 80.55 31.5Q82.1 26.6 81.4 25.65ZM77.5 45.5 77 45.4 76.3 44.7Q76 44.7 75.85 44.45Q75.3 43.8 73.85 41.85L73.1 39.1Q73.1 38.3 72.8 37.7Q72.3 35.45 72.2 35.12Q72.1 34.8 72.07 33.3Q72.05 31.8 72.2 31.1Q72.35 30.15 74.05 26.4Q74.5 25.95 74.6 25.2L75.4 24.05Q76.5 22.75 77.75 22.15Q77.75 22.05 79.45 21.65Q79.8 21.6 81.05 21.9Q84.05 22.6 84.8 23.65L84.95 23.9Q85.9 25.25 86.05 28.05Q85.9 29.3 85.8 30.15Q85.7 31 84.7 33.25Q83.95 34.65 83.25 35.5Q82.15 36.3 81.75 36.3Q81.55 36.4 80.9 36.4H79.75Q79.6 36.35 79.1 36.35Q78.6 36.35 77.65 36.1Q77.65 37.2 78.28 39.23Q78.9 41.25 79.3 41.7Q80.35 42.5 80.95 42.75Q81.55 43 82.55 42.83Q83.55 42.65 84 42.15L85.3 40.55Q86.55 38.85 87.85 40.25Q88.45 40.9 88.33 41.52Q88.2 42.15 87.3 44Q86.55 45.2 85.7 46Q84.15 46.8 83.85 46.8Q83.4 46.85 82.45 46.65Q81.95 46.9 80.75 46.6Q80.75 46.5 80.47 46.48Q80.2 46.45 79.75 46.3L79.85 46.25Q79.75 46.25 79.25 46.25L77.85 45.5ZM91.6 39.05Q91.6 38.85 91.7 37.55Q91.3 36.95 91.3 34.85Q91.25 29.5 91.28 29.4Q91.3 29.3 91.15 29.02Q91 28.75 91 28.45V27.9Q90.8 26.25 91.2 25.4Q91.3 24.9 91.75 24.65Q92.1 24.15 92.75 24.15Q93.4 24.15 93.85 24.3Q94.2 24.15 94.5 24.7Q95.1 24.95 95.15 24.95L95.4 25.15Q95.8 25.15 95.92 25.27Q96.05 25.4 96.1 25.9L96.55 30.25V31.1Q96.65 31.7 96.65 32.05L96.7 34.4L96.9 34.45Q97.2 33.25 97.58 32.42Q97.95 31.6 98.05 31.2Q98.1 30.8 98.4 30.45Q98.7 29.85 98.7 29.6Q98.7 29.35 99.1 28.95Q99.55 27.85 99.95 27.35L100.1 26.95Q100.3 26.65 100.4 26.45Q100.95 26 101.2 25.65L101.6 25.35Q101.7 25.35 101.8 25.07Q101.9 24.8 103.1 24.75Q104.05 24.6 104.7 24.75Q105.15 24.75 105.25 24.8L105.55 25.1L105.95 25.2Q106.8 25.65 107.05 27.35Q107.05 30.75 107.3 31.85Q107.65 34.7 108.47 36.95Q109.3 39.2 110.1 39.95Q111.15 41.3 110.5 42.8Q110.05 43.55 109.35 43.6Q108.65 43.65 108.35 43.55Q107.95 43.55 107.7 43.4Q107.15 43.55 106.75 43.15Q106.3 43.15 106.05 42.7Q104.3 40.4 104.03 39.85Q103.75 39.3 103.62 39.1Q103.5 38.9 103.45 38.75Q103.4 38.6 103.3 38.3Q103.2 37.85 102.93 37.48Q102.65 37.1 102.65 36.9Q102.5 36.65 102.45 36.1Q102.15 35.9 102.15 35.6Q101.9 35.45 101.8 34.7L101.6 33.4L101.5 33.35Q99 36.5 98.65 40.5Q98.55 41.5 98.45 41.8Q98.2 42.2 98.65 43.05V43.35Q98.65 43.55 98.1 44.1Q97.5 44.15 97.4 44.15H96.85Q96.75 44.15 96.45 44.3Q96.15 44.3 95.95 44.4Q95.75 44.5 95.4 44.35Q94.5 44.3 94.35 44.22Q94.2 44.15 93.9 44.08Q93.6 44 93.4 43.75Q93.15 43.75 93.05 43.45Q91.75 42.15 91.75 41.25V40.9L91.7 40.5Q91.8 39.7 91.6 39.05ZM129.35 35.15Q128.4 40.25 128.5 40.73Q128.6 41.2 128.82 41.3Q129.05 41.4 129.3 41.3Q130.25 40.9 130.65 39.75L131.8 37.95Q131.9 37.85 132.05 37.3Q132.45 36.6 132.75 35.75Q133.2 35.3 133.4 34.6Q134.1 33.2 134.15 33.05Q134.4 32.8 134.48 31.67Q134.55 30.55 134.5 30.45Q134.25 29.55 134.15 29.25Q133.9 29.1 133.03 28.88Q132.15 28.65 132 28.85Q131.9 28.85 131.53 29.5Q131.15 30.15 130.8 31.25Q130.25 32.45 130.2 32.5ZM139.95 26.4 139.8 29.6Q139.8 29.8 139.75 30.3L139.8 33.95L140.1 36.9Q140.1 37.4 140.25 38.25Q140.4 39.1 140.4 39.25Q140.65 41.8 140.95 42.4Q141.25 43.7 141.2 44.15Q141.15 44.6 140.65 45.15Q138.55 45.85 138 45.5Q137.35 45.4 136.75 44.9Q136.15 44.4 135.95 44.1Q135.9 44.05 135.4 42.25Q135.4 42.2 135.25 41.15Q135 40.75 135.1 40.05Q134.25 41.55 134.25 41.62Q134.25 41.7 134.2 41.78Q134.15 41.85 134.05 42.1Q133.95 42.3 133.55 42.9Q133.35 43.25 132.95 44Q131.85 45.35 129.75 45.35Q127.35 45.35 125.7 44.4Q125.6 44.4 125.55 44.3Q125.3 44.1 124.7 43.8Q123.95 43.2 123.45 41.65Q123.4 41.6 123.4 41.3L123.35 40.9Q123.35 40.15 123.25 39.95Q123.25 39.15 123.8 36.8L125.5 32.15Q125.5 31.65 125.95 30.5Q126.6 28.6 127.1 27.85Q127.1 27.35 128.5 25.65Q128.7 25.15 129.3 25Q131.05 24.6 132.35 25Q132.6 25 132.88 25.1Q133.15 25.2 133.5 25.3Q133.85 25.4 134.65 25.85Q134.9 26.1 135.2 26.2Q135.9 20.75 135.95 20Q136.05 19.3 136.6 17.25L136.8 15.7Q137.15 14.4 137.75 13.5Q137.8 13.05 138.35 12.7Q139.05 12 140.6 13.15Q140.7 13.25 141.5 13.75Q142.1 13.95 142.25 14.25Q142.45 15.1 142.35 16.05Q142.35 17.2 142 18.95Q141.65 20.7 141.25 21.8Q140.9 23.45 139.95 26.4ZM146.5 29.25Q146.5 28.8 146.4 28.2V27.85Q146.45 27.5 146.35 27.1Q146.35 26.6 146.45 26.2Q146.45 25.2 146.7 24.9Q146.7 24.65 147.4 23.75Q147.6 23.55 148.15 23.1Q148.95 22.85 149.25 22.8Q149.45 22.6 150.6 22.95Q151.1 23 152.15 23.3Q152.5 23.4 153.05 24.1Q152.95 24.3 152.73 25.57Q152.5 26.85 152.55 27.65Q152.85 27.4 153.6 26.6Q154.35 25.8 154.4 25.75Q155.7 25.15 156.95 24.9Q158.75 24.75 159.3 25.15Q159.75 25.3 160 25.6Q160.45 26 160.75 26.98Q161.05 27.95 160.7 28.2Q160.4 28.45 158.7 28.6Q158.6 28.6 158 29L155.4 31.05Q154.6 31.45 154.3 31.75L153.35 33.5Q153.3 33.6 153.25 34.8Q153.2 36 153.25 36.52Q153.3 37.05 153.25 39.9V42.05Q153.25 43.8 153.2 44.08Q153.15 44.35 152.8 45.05Q152.65 45.3 151.85 45.3Q149.9 46.75 149.35 45.15L148.7 44.75Q148.3 44.55 148.2 44.25Q147.8 43.7 147.8 43.6L147.6 42.9L147.3 42.3Q147.15 42.25 147.05 40.38Q146.95 38.5 146.95 38.08Q146.95 37.65 146.85 37.15Q147.2 36.8 147.18 35.95Q147.15 35.1 147.05 34.62Q146.95 34.15 147.05 34.02Q147.15 33.9 147 32.65Q146.85 32.45 146.95 31.9ZM173 29.35 172.75 28.9Q172.15 28.9 170.5 31.35Q168.55 34 167.75 36.6Q167.2 38.15 167.1 39.15Q167.1 40.6 167.7 41.05Q167.95 41.05 168.28 40.7Q168.6 40.35 168.65 40.2Q169 40 169.55 39.05Q170.2 38.1 170.25 38.05L170.7 37.1L171.55 35.65Q171.45 35.65 171.85 34.5Q172.45 33.45 172.5 32.9ZM162.45 41.45Q162.3 39.3 162.5 38.15Q163.65 33.95 164.3 31.75Q164.3 31.7 164.65 30.5Q165.2 28.75 165.65 28.2Q165.65 28.05 166.05 27.4Q166.05 26.95 167.15 25.85L167.7 25.25Q168.6 24.45 170.25 24.45Q170.85 24.35 171.65 24.5Q173.1 25.15 174.95 26.45L175.45 26.75Q175.85 26.85 176.2 27Q176.4 27 177.05 27.2L177.7 27.7Q178.15 28 178.25 28.55Q177.95 28.85 177.95 30.5Q177.75 32.65 178.25 35.55Q178.45 38.25 179.2 41.25Q179.2 41.5 179.58 42.6Q179.95 43.7 179.9 44Q179.9 45.25 177.55 45.25Q175.25 45.1 174.35 43.25Q174.3 43.05 174 42.45Q173.4 41.85 173.35 41.45L173.25 40.75Q173.05 40.6 173 40.35Q172.4 41.2 171.5 42.1L170.45 43.75L170.05 44.15Q170 44.35 169 44.62Q168 44.9 167.55 44.7Q167.3 44.7 166.85 44.6L164.65 43.7Q163.9 43.5 163.55 43Q162.9 42.6 162.9 42.55Q162.4 41.7 162.45 41.45ZM184.5 39.05Q184.5 38.85 184.6 37.55Q184.2 36.95 184.2 34.85Q184.15 29.5 184.18 29.4Q184.2 29.3 184.05 29.02Q183.9 28.75 183.9 28.45V27.9Q183.7 26.25 184.1 25.4Q184.2 24.9 184.65 24.65Q185 24.15 185.65 24.15Q186.3 24.15 186.75 24.3Q187.1 24.15 187.4 24.7Q188 24.95 188.05 24.95L188.3 25.15Q188.7 25.15 188.83 25.27Q188.95 25.4 189 25.9L189.45 30.25V31.1Q189.55 31.7 189.55 32.05L189.6 34.4L189.8 34.45Q190.1 33.25 190.48 32.42Q190.85 31.6 190.95 31.2Q191 30.8 191.3 30.45Q191.6 29.85 191.6 29.6Q191.6 29.35 192 28.95Q192.45 27.85 192.85 27.35L193 26.95Q193.2 26.65 193.3 26.45Q193.85 26 194.1 25.65L194.5 25.35Q194.6 25.35 194.7 25.07Q194.8 24.8 196 24.75Q196.95 24.6 197.6 24.75Q198.05 24.75 198.15 24.8L198.45 25.1L198.85 25.2Q199.7 25.65 199.95 27.35Q199.95 30.75 200.2 31.85Q200.55 34.7 201.38 36.95Q202.2 39.2 203 39.95Q204.05 41.3 203.4 42.8Q202.95 43.55 202.25 43.6Q201.55 43.65 201.25 43.55Q200.85 43.55 200.6 43.4Q200.05 43.55 199.65 43.15Q199.2 43.15 198.95 42.7Q197.2 40.4 196.93 39.85Q196.65 39.3 196.53 39.1Q196.4 38.9 196.35 38.75Q196.3 38.6 196.2 38.3Q196.1 37.85 195.83 37.48Q195.55 37.1 195.55 36.9Q195.4 36.65 195.35 36.1Q195.05 35.9 195.05 35.6Q194.8 35.45 194.7 34.7L194.5 33.4L194.4 33.35Q191.9 36.5 191.55 40.5Q191.45 41.5 191.35 41.8Q191.1 42.2 191.55 43.05V43.35Q191.55 43.55 191 44.1Q190.4 44.15 190.3 44.15H189.75Q189.65 44.15 189.35 44.3Q189.05 44.3 188.85 44.4Q188.65 44.5 188.3 44.35Q187.4 44.3 187.25 44.22Q187.1 44.15 186.8 44.08Q186.5 44 186.3 43.75Q186.05 43.75 185.95 43.45Q184.65 42.15 184.65 41.25V40.9L184.6 40.5Q184.7 39.7 184.5 39.05Z" fill="#fff"/></svg>';
/* Kopf der App: Heißt sie „Haken dran“, steht dort das Logo, bei einem eigenen Namen der Text */
function setzeKopf(name) {
  const h = document.querySelector('#kopf h1');
  if (!h || h.dataset.name === name) return;
  h.dataset.name = name;
  if (name === 'Haken dran') h.innerHTML = LOGO; else h.textContent = name;
}
{ const n = lager.hole('appname', ''); setzeKopf(!n || n === 'Hausmeister' ? 'Haken dran' : n); } // schon vor der Anmeldung
let archiv = [], archivFragen = [], archivWeiter = true;
let formular = null, vorgabe = null, entwuerfe = {}, sicht = '', letztesBlatt = '', netzOk = true, ortInArbeit = '';
let schlange = [];
const merk = {}, pruefung = {}, abschluss = {}; // Eingaben, die ein Neuzeichnen überleben müssen
const fotoPuffer = new Map();
const ROLLE = { admin: 'Administrator', hausmeister: 'Hausmeister', mitarbeiter: 'Mitarbeiter' };
const HAKEN = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.6" aria-hidden="true"><path d="M3 8.5l3.4 3.4L13 4.8"/></svg>';
/* Kleine Symbole für Knöpfe und Angaben: Linien im 24er-Raster, in der Farbe der Schrift */
const ZEICHEN = {
  zurueck: '<path d="M15 5l-7 7 7 7"/>', haken: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  ort: '<path d="M12 21s7-6.3 7-11.2a7 7 0 10-14 0C5 14.7 12 21 12 21z"/><circle cx="12" cy="9.8" r="2.4"/>',
  zeit: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M8 3v4M16 3v4"/>',
  wdh: '<path d="M17 3l3 3-3 3M20 6H8a4 4 0 00-4 4v1M7 21l-3-3 3-3M4 18h12a4 4 0 004-4v-1"/>',
  frage: '<path d="M5 5h14a1 1 0 011 1v9a1 1 0 01-1 1h-8l-4.5 4v-4H5a1 1 0 01-1-1V6a1 1 0 011-1z"/>',
  kamera: '<path d="M4 8h3.2l1.5-2.2h6.6L16.8 8H20v11H4z"/><circle cx="12" cy="13.2" r="3.3"/>',
  bild: '<rect x="4" y="5" width="16" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M4.5 17l4.5-4.5 3.5 3.5 2.5-2.5 4.5 4.5"/>',
  mikro: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M6 11a6 6 0 0012 0M12 17v4"/>',
  stift: '<path d="M4 20l1-4.2L15.8 5l3.2 3.2L8.2 19zM13.8 7l3.2 3.2"/>',
  kopie: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M15 9V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7a2 2 0 002 2h3"/>',
  muell: '<path d="M4 7h16M10 7V4h4v3M6.5 7l1 13h9l1-13M10 11v5M14 11v5"/>',
  druck: '<path d="M7 9V4h10v5M7 17H5a1 1 0 01-1-1v-6a1 1 0 011-1h14a1 1 0 011 1v6a1 1 0 01-1 1h-2M7 14h10v6H7z"/>',
  aus: '<path d="M10 4H5v16h5M14 8l4 4-4 4M18 12H9"/>',
  anlagen: '<path d="M14.7 6.3a1 1 0 000 1.4l1.6 1.6a1 1 0 001.4 0l3.77-3.77a6 6 0 01-7.94 7.94l-6.91 6.91a2.12 2.12 0 01-3-3l6.91-6.91a6 6 0 017.94-7.94l-3.76 3.76z"/>',
  orte: '<path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2.5v2.5H14zM17.5 17.5H20V20h-2.5zM14 20h.01M20 14h.01"/>',
  benutzer: '<path d="M16 21v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2M22 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75"/><circle cx="9" cy="7" r="4"/>',
  bericht: '<path d="M5 20V11M12 20V4M19 20v-6"/>', export: '<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>',
  einstellungen: '<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.6"/><circle cx="8" cy="17" r="2.6"/>'
};
ZEICHEN.loeschen = ZEICHEN.muell;
const ic = n => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${ZEICHEN[n]}</svg>`;
const FERTIGBILD = '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="24" cy="24" r="19"/><path d="M15 25l6 6 12-13"/></svg>';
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
  h.hidden = netzOk && !DEMO; h.className = netzOk ? 'ruhig' : '';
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
const VORHER = ['status', 'erledigtVon', 'erledigtAm', 'erledigtNotiz', 'teilGrund', 'ergebnis', 'zustand', 'zustandText', 'vorgemerkt'];
function vormerken() {
  for (const x of meine()) {
    const a = !x.unterwegs && x.aufgabe && stand.aufgaben.find(y => y.id === x.aufgabe);
    if (!a || a.status !== 'offen') continue;
    if (x.art === 'erledigt') Object.assign(a, { status: 'erledigt', erledigtVon: stand.ich.id, erledigtAm: x.req.am, erledigtNotiz: x.req.notiz || '', teilGrund: x.req.grund || '', ergebnis: x.req.ergebnis || [], zustand: '', zustandText: '', vorgemerkt: true });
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
/* In der Liste kurz: das Jahr nur, wenn es nicht das laufende ist */
function terminKurz(a) {
  const h = heute(), t = a.faellig;
  const wann = t === h ? 'Heute' : t === terminNr(h, 'tage', 1, 1) ? 'Morgen' : t === terminNr(h, 'tage', -1, 1) ? 'Gestern'
    : new Date(t + 'T12:00:00Z').toLocaleDateString('de-DE', { timeZone: TZ, weekday: 'short', day: '2-digit', month: '2-digit', ...(t.slice(0, 4) !== h.slice(0, 4) && { year: 'numeric' }) });
  return wann + (a.uhrzeit ? ', ' + a.uhrzeit + ' Uhr' : '');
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
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Haken dran//DE', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'BEGIN:VEVENT', 'UID:' + a.id + '@hausmeister-app', 'DTSTAMP:' + utc(new Date()),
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
const appName = () => stand?.einstellungen?.appName || lager.hole('appname', '') || 'Haken dran';
const appLabel = appName; // auf Zetteln und in Kalendereinträgen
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
function frage(text, ja, harmlos, feld) {
  const d = $('#frage'), l = $('label', d); l.hidden = feld === undefined; $('textarea', d).value = feld || '';
  const k = $('[value=ja]', d); $('p', d).textContent = text; k.textContent = ja; k.className = harmlos ? 'knopf' : 'gefahr'; d.returnValue = 'nein'; d.showModal();
  return new Promise(f => d.addEventListener('close', () => f(d.returnValue === 'ja'), { once: true }));
}
$('#frage').addEventListener('click', e => { if (e.target.value) $('#frage').close(e.target.value); });
$('#grossbild button').onclick = () => $('#grossbild').close();
['#grossbild', '#info'].forEach(s => $(s).addEventListener('click', e => { if (e.target === e.currentTarget) e.currentTarget.close(); })); // Tipp neben das Fenster schließt es
/* Handbuch: öffnet sich über der App, damit nichts Angefangenes verloren geht, und gleich an der passenden Stelle */
function hilfeStelle() {
  if (!stand) return $('#vergessenform') ? 'pin' : 'anmelden';
  const s = sicht.split('-')[0], a = s === 'aufgabe' && stand.aufgaben.find(x => 'aufgabe-' + x.id === sicht);
  if (a) return a.fahrt ? 'fahrdienst' : (a.punkte || []).length ? 'rundgang' : zustaendig(a) ? 'erledigen' : 'rueckfragen';
  return { neu: 'eintragen', bearbeiten: 'eintragen', fahrt: 'fahrdienst', melden: 'qr', stoerung: 'qr', anlagen: 'anlagen', anlage: 'anlagen', benutzer: 'benutzer', orte: 'orte', qr: 'orte', bericht: 'auswertung', export: 'auswertung',
    einstellungen: 'einstellungen', loeschen: 'einstellungen', konto: 'nachrichten' }[s] || (filter === 'tag' || filter === 'meine' ? 'heute' : 'liste');
}
$('#hilfeknopf').onclick = () => {
  if (!ALS_APP) { open('https://haken-dran.github.io/handbuch.html#' + hilfeStelle(), '_blank', 'noopener'); return; }
  // Den Rahmen neu anlegen, damit die Stelle sicher angesprungen wird und kein Eintrag im Verlauf entsteht
  const f = $('#hilfe iframe'), n = document.createElement('iframe'); n.title = 'Handbuch'; const ziel = 'handbuch.html#' + hilfeStelle(); f.replaceWith(n);
  fetch('handbuch.html', { cache: 'no-cache' }).catch(() => {}).then(() => { n.src = ziel; }); // erst auffrischen, sonst zeigt der Browser bis zu zehn Minuten die alte Fassung
  $('#hilfe').showModal();
};
$('.hilfekopf button').onclick = () => $('#hilfe').close();
$('#info button').onclick = () => $('#info').close();
/* Blieben Teilaufgaben offen: nachfragen und Platz für den Grund bieten. Ergebnis: der Text (auch leer) oder null bei Abbruch. */
async function frageOffen(teile, wort, bisher) {
  const o = teile.filter(x => !x.ok), n = o.length, namen = o.slice(0, 5).map(x => x.t).join(', ') + (n > 5 ? ` und ${n - 5} weitere` : '');
  return await frage(`Noch ${n === 1 ? '1 Teilaufgabe' : n + ' Teilaufgaben'} offen: ${namen}. Trotzdem als ${wort} melden?`, `Als ${wort} melden`, true, bisher || '') ? $('#frage textarea').value.trim() : null;
}
const teilweise = a => a.status === 'erledigt' && (a.teile || []).some(x => !x.ok);
/* Fragt die eigene PIN in einem Fenster ab. Ergebnis: die PIN oder null bei Abbruch. */
const PIN_ADMIN = 'Diese Änderung betrifft einen Administrator-Zugang. Zur Sicherheit fragt die App dafür noch einmal nach Deiner PIN.';
function fragePin(hinweis, wozu) {
  let d = $('#pinfrage');
  if (!d) {
    d = document.createElement('dialog'); d.id = 'pinfrage';
    d.innerHTML = '<form method="dialog" style="gap:12px"><h3>Bitte Deine PIN eingeben</h3><p class="klein" id="pin-wozu"></p>' +
      '<p class="fehler" role="alert"></p><input type="password" inputmode="numeric" autocomplete="off" maxlength="12" aria-label="Deine PIN" required>' +
      '<div class="reihe" style="justify-content:flex-end;margin:0"><button type="button" class="zweit" value="nein">Abbrechen</button><button class="knopf" value="ja">Bestätigen</button></div></form>';
    document.body.append(d);
    $('[value=nein]', d).onclick = () => d.close('nein');
  }
  const feld = $('input', d); feld.value = ''; $('#pin-wozu', d).textContent = wozu || PIN_ADMIN; $('.fehler', d).textContent = hinweis || ''; d.returnValue = 'nein'; d.showModal(); feld.focus();
  return new Promise(f => d.addEventListener('close', () => f(d.returnValue === 'ja' && feld.value ? feld.value : null), { once: true }));
}
/* Aufruf, für den der Server die eigene PIN verlangen kann: Dann fragt die App nach und wiederholt ihn. */
async function apiMitPin(aktion, daten, sekunden, wozu) {
  let eigenePin, hinweis = '';
  for (;;) {
    try { return await api(aktion, { ...daten, eigenePin }, sekunden); }
    catch (e) { if (e.code !== 'PIN') throw e; hinweis = eigenePin === undefined ? '' : e.message; }
    eigenePin = await fragePin(hinweis, wozu);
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
const FILTER = { tag: 'Heute', meine: 'Meine', von: 'Von mir', offen: 'Alle offenen', alle: 'Alle' };
function zeichne() {
  if (!stand || istExtern()) return;
  $('#anmeldung').hidden = $('#extern').hidden = true; $('#anmeldung').innerHTML = '';
  $('#arbeit').hidden = $('#kontoknopf').hidden = false;
  $('#kontoknopf').textContent = stand.ich.name;
  // Name der App: im Kopf, beim nächsten Start schon vor der Anmeldung und für die Push-Nachricht
  const name = appName();
  if (lager.hole('appname', '') !== name) { lager.setze('appname', name); try { caches.open('hm-einstellung').then(c => c.put('appname', new Response(name))).catch(() => {}); } catch {} }
  setzeKopf(name);
  zeichneListe(); zeichneBlatt();
}
function zeichneListe() {
  const h = heute(), offen = stand.aufgaben.filter(a => a.status === 'offen');
  const spaet = offen.filter(a => a.faellig && a.faellig < h).length;
  $('#lage').textContent = `${offen.length} offen` + (spaet ? `, ${spaet} überfällig` : '');
  const aus = !!stand.ich.ausfuehrend, admin = stand.ich.rolle === 'admin';
  if (!filter || (filter === 'tag' && !intern() && !aus) || (filter === 'meine' && !aus) || (filter === 'von' && aus)) filter = aus && !admin ? 'tag' : 'offen';
  $('[data-filter=tag]').hidden = !intern() && !aus;
  $('[data-filter=meine]').hidden = !aus;
  $('[data-filter=von]').hidden = aus; // wer selbst erledigt, hat „Heute“ und „Meine“; alle anderen finden hier ihre eigenen Meldungen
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
  // Zahlen an den Filtern: was heute ansteht, was bei mir liegt, was insgesamt offen ist (jeweils im gewählten Bereich)
  const basis = offen.filter(a => (!bereich || a.bereich === bereich) && (!person || (a.fuer || '-') === person)), eigene = basis.filter(zustaendig);
  const zahl = { offen: basis.length, meine: eigene.length, von: basis.filter(a => a.erstelltVon === stand.ich.id).length, tag: (admin ? basis : eigene).filter(a => (a.faellig && a.faellig <= h) || a.dringend || a.zustand === 'arbeit' || a.zustand === 'extern').length };
  document.querySelectorAll('[data-filter]').forEach(k => {
    const f = k.dataset.filter, inhalt = FILTER[f] + (zahl[f] ? `<span class="zahl">${zahl[f]}</span>` : '');
    if (k.dataset.stand !== inhalt) { k.innerHTML = inhalt; k.dataset.stand = inhalt; }
    k.setAttribute('aria-pressed', !nurUngelesen && f === filter);
  });

  zeigePushHinweis();
  const mitNeuen = stand.aufgaben.filter(a => neueFragen(a)), u = $('#ungelesen');
  if (!mitNeuen.length) nurUngelesen = false;
  u.hidden = !mitNeuen.length;
  document.title = (mitNeuen.length ? `(${mitNeuen.length}) ` : '') + appName();
  delete u.dataset.id;
  if (nurUngelesen) u.textContent = 'Wieder alle Aufgaben anzeigen';
  else if (mitNeuen.length === 1) {
    const a = mitNeuen[0], n = fragenZu(a.id).filter(x => x.von !== stand.ich.id).at(-1);
    u.innerHTML = `<span><strong>${a.erstelltVon === n.von ? 'Antwort' : 'Rückfrage'} von ${esc(wer(n.von))}</strong><br>${esc(a.titel)}: ${esc(n.text)}</span><span class="tu">${a.erstelltVon === stand.ich.id ? 'Antworten' : 'Ansehen'}</span>`;
    u.dataset.id = a.id;
  } else u.textContent = `Neue Nachrichten zu ${mitNeuen.length} Aufgaben anzeigen`;

  const q = $('#suche').value.trim().toLowerCase();
  // „Von mir“: was ich selbst gemeldet habe, auch das vor Kurzem Erledigte, damit zu sehen ist, was daraus wurde
  let l = nurUngelesen ? mitNeuen : filter === 'alle' ? alleAufgaben() : filter === 'von' ? stand.aufgaben.filter(a => a.erstelltVon === stand.ich.id) : offen;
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
  const leer = q ? 'Keine Aufgabe passt zur Suche.' : filter === 'tag' ? 'Für heute steht nichts an.' : filter === 'meine' ? 'Dir ist gerade nichts zugewiesen.' : filter === 'von' ? 'Du hast noch nichts gemeldet.' : filter === 'offen' ? 'Keine offenen Aufgaben.' : 'Noch keine Aufgaben. Trag die erste ein.';
  $('#liste').innerHTML =
    (warten.length ? `<h2 class="gruppe"><span>Wartet auf Übertragung</span><span>${warten.length}</span></h2><ul>${warten.map(x => `<li class="zeile"><span class="wartet"><strong>${x.art === 'erledigt' ? 'Erledigt: ' : x.art === 'zustand' ? 'Status: ' : ''}${esc(x.titel)}</strong><span class="klein">Wird gesendet, sobald wieder Netz da ist.</span></span><button type="button" class="zweit fragen" data-verwerfen="${esc(x.id)}">Verwerfen</button></li>`).join('')}</ul>` : '') +
    (gruppen.map(([t, x, k]) => `<h2 class="gruppe ${k || ''}"><span>${t}</span><span>${x.length}</span></h2><ul>${x.map(zeile).join('')}</ul>`).join('') || (warten.length ? '' : `<p class="leer">${!q && filter !== 'alle' && filter !== 'von' ? FERTIGBILD : ''}${leer}</p>`)) +
    (filter === 'alle' && !nurUngelesen && !q && archivWeiter ? '<button type="button" class="zweit" data-archiv>Ältere Aufgaben aus dem Archiv laden</button>' : '');
  ladeVorschauen();
}
// Wer selbst Aufgaben abhakt, sieht alle Titel in einer Flucht, auch bei Aufgaben anderer; wer nur meldet, bekommt die volle Breite
const hakt = () => stand.ich.rolle !== 'mitarbeiter' || !!stand.ich.ausfuehrend;
function zeile(a) {
  const neu = neueFragen(a), zu = a.status === 'erledigt', n = fragenZu(a.id).length, rund = (a.punkte || []).length, zs = zu ? '' : zustandText(a), teile = a.teile || [];
  const spaet = !zu && a.faellig && a.faellig < heute();
  // Angaben unter dem Titel: wo, wann, wie oft, dann der Rest. Fotos zeigt das Vorschaubild, „Ohne Termin“ sagt schon die Überschrift.
  const infos = [[a.ort && ic('ort') + esc(a.ort)], [strecke(a) && ic('ort') + esc(strecke(a))], [!zu && a.faellig && ic('zeit') + esc(terminKurz(a)), spaet ? 'spaet' : ''], [a.wiederholung && ic('wdh') + esc(rhythmus(a.wiederholung))],
    [rund && `Rundgang mit ${rund} Punkten`], [teile.length && `${teile.filter(x => x.ok).length} von ${teile.length} Teilaufgaben`], [n && (n === 1 ? '1 Rückfrage' : n + ' Rückfragen')]].filter(x => x[0]).map(([t, k]) => `<span${k ? ` class="${k}"` : ''}>${t}</span>`);
  const bild = vorschauFoto(a), fragen = !zu && darfFragen(a) ? `<button type="button" class="zweit fragen" data-fragen="${esc(a.id)}" aria-label="Rückfrage zu ${esc(a.titel)}">${ic('frage')}Rückfrage</button>` : '';
  const marken = (a.dringend && !zu ? '<span class="marke">Dringend</span>' : '') + (teilweise(a) ? '<span class="marke ruhig">Teilweise erledigt</span>' : '') + (a.art === 'fahrt' ? '<span class="marke ruhig">Fahrdienst</span>' : '') + (zs ? `<span class="marke ruhig">${esc(zs)}</span>` : '') + (a.vorgemerkt ? '<span class="marke ruhig">Wird noch gesendet</span>' : '') +
    (neu ? `<span class="marke">${a.erstelltVon === stand.ich.id ? 'Neue Rückfrage' : 'Neue Nachricht'}</span>` : '');
  const haken = zu ? `<span class="haken zu"><i>${HAKEN}</i></span>` : !darf(a) ? ''
    : rund ? `<a class="haken" href="#aufgabe-${esc(a.id)}" aria-label="Rundgang ${esc(a.titel)} öffnen"><i></i></a>`
    : `<button type="button" class="haken" data-erledigen="${esc(a.id)}" aria-label="${esc(a.titel)} als erledigt melden"><i>${HAKEN}</i></button>`;
  return `<li class="zeile${sicht === 'aufgabe-' + a.id ? ' aktiv' : ''}${haken || hakt() ? '' : ' ohne'}">${haken}<a class="haupt" href="#aufgabe-${esc(a.id)}"${sicht === 'aufgabe-' + a.id ? ' aria-current="true"' : ''}><strong>${esc(a.titel)}</strong>${marken ? `<span class="marken">${marken}</span>` : ''}${infos.length ? `<span class="klein infos">${infos.join('')}</span>` : ''}</a>` +
    (bild ? `<button type="button" class="vorschau" data-vorschau="${esc(bild)}" aria-label="Foto zu ${esc(a.titel)} vergrößern">${vorschau[bild] ? `<img alt="" src="${vorschau[bild]}">` : ''}</button>` : '') +
    `<div class="fuss" data-auf="${esc(a.id)}">` + (zu ? `<span class="fertig">Erledigt ${esc(stempel(a.erledigtAm))}, ${esc(wer(a.erledigtVon))}</span>` : `<span class="klein">Von ${esc(wer(a.erstelltVon))}${a.fuer ? ' · Für ' + (a.fuer === stand.ich.id ? 'Dich' : esc(wer(a.fuer))) : ''}</span>`) + fragen + '</div></li>';
}
$('#links').addEventListener('click', e => {
  const z = s => e.target.closest(s), f = z('[data-filter]'), k = z('[data-erledigen]'), fr = z('[data-fragen]'), u = z('#ungelesen'), v = z('[data-verwerfen]'), ar = z('[data-archiv]');
  if (f) { filter = f.dataset.filter; nurUngelesen = false; lager.setze('filter', filter); zeichneListe(); }
  if (k) erledige(k.dataset.erledigen, k);
  if (fr) zurFrage(fr.dataset.fragen);
  else if (z('.fuss')) location.hash = 'aufgabe-' + z('.fuss').dataset.auf; // die Zeile unter dem Titel gehört mit zur Aufgabe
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
  if (teilOffen) { const g = await frageOffen(a.teile, 'erledigt', a.externGrund); if (g === null) return; daten.grund = g; }
  if ((a.punkte || []).length) daten.ergebnis = (pruefung[id] || []).map((x, i) => ({ ok: x.ok, notiz: merk[`p${i}-${id}`] || '' }));
  else if (ab) { daten.notiz = merk['notiz-' + id] || ''; daten.fotos = ab.fotos; }
  const kreis = knopf?.classList.contains('haken') ? knopf : null;
  kreis?.classList.add('laeuft'); // der Haken sitzt sofort, auch wenn die Antwort einen Moment braucht
  try { await api('erledigen', daten, 90); try { navigator.vibrate && navigator.vibrate(12); } catch {} }
  catch (e) {
    kreis?.classList.remove('laeuft');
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
/* Die Liste hat die Adresse „uebersicht“. „liste“ heißt auch ihr Platz auf der Seite: Der Browser spränge dorthin, und die Filter rutschten aus dem Bild. */
const LISTE = 'uebersicht';
function geheZu(ziel) { location.replace('#' + (ziel === 'liste' ? LISTE : ziel)); }
const zurueck = (t, ziel) => `<div class="oben${t ? '' : ' nurklein'}"><a href="#${esc(ziel || LISTE)}" class="knopf zweit">${t ? '' : ic('zurueck')}${t || 'Zur Liste'}</a></div>`;
// Das Ziel kann aus der Adresse stammen (QR-Seite einer Anlage) und wird deshalb wie jeder fremde Text entschärft
const kopf = (titel, ziel, rechts) => `<div class="oben nichtdrucken"><a href="#${esc(ziel)}" class="knopf zweit">${ic('zurueck')}Zurück</a>${rechts || ''}</div><h2 style="margin-bottom:14px">${titel}</h2>`;
$('#blatt').addEventListener('input', e => { const k = e.target.dataset.m; if (k) merk[k] = e.target.value; });
document.addEventListener('click', e => { if (e.target.closest('[data-drucken]')) window.print(); });
const druckKnopf = () => ALS_APP ? `<button type="button" class="zweit nichtdrucken" data-drucken>${ic('druck')}Drucken oder als PDF sichern</button>` : '<p class="klein nichtdrucken">Drucken geht in der eingerichteten App, nicht in dieser Vorschau.</p>';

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
  b.innerHTML = `<p class="leer" style="margin-top:8vh">${FERTIGBILD}Wähle links eine Aufgabe aus oder trag eine neue ein.</p>`; letztesBlatt = '';
}
addEventListener('hashchange', () => {
  if (istZugang()) return nutzeZugang();
  if (istNeuePin()) return zeigeNeuePin();
  if (istExtern()) return zeigeExtern();
  if (!$('#extern').hidden) { $('#extern').hidden = true; return start(); }
  if (stand) { zeichneBlatt(); zeichneListe(); }
});

const teilHinweis = (an, teile, grund) => !an ? '' : `<p class="vor" id="a-teilgrund" style="margin-top:8px"><b>Nur zum Teil erledigt</b> (${teile.filter(x => x.ok).length} von ${teile.length} Teilaufgaben)${grund ? ': ' + esc(grund) : ''}</p>`;
const vonFirma = x => x.ok && x.firma && !istExtern() ? ' <span class="klein">von der Firma</span>' : '';
/* Teilaufgabe nur zum Ansehen: offen mit leerem, erledigt mit gesetztem Haken */
const teilZeile = x => `<li class="${x.ok ? 'ok' : ''}"><span class="zeichen" role="img" aria-label="${x.ok ? 'Erledigt' : 'Offen'}">${x.ok ? HAKEN : ''}</span><span><span class="${x.ok ? 'durch' : ''}">${esc(x.t)}</span>${vonFirma(x)}</span></li>`;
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
    !zu && darf(a) && !a.vorgemerkt ? `<li><label class="schalter"><input type="checkbox" data-teil="${i}" ${x.ok ? 'checked' : ''}><span><span class="${x.ok ? 'durch' : ''}">${esc(x.t)}</span>${vonFirma(x)}</span></label></li>`
      : teilZeile(x)).join('')}</ul></section>`;
  let tun = '', firma = '';
  if (!zu && darf(a)) {
    if (punkte.length) {
      if (pruefung[id]?.length !== punkte.length) pruefung[id] = punkte.map(() => ({ ok: null }));
      const p = pruefung[id], fehlt = p.filter(x => x.ok === null).length;
      tun = `<section class="block kasten"><h3>Rundgang</h3><ol class="punkte">${punkte.map((t, i) => `<li><span>${esc(t)}</span>
        <span class="wahl"><button type="button" data-punkt="${i}" data-ok="1" aria-pressed="${p[i].ok === true}">In Ordnung</button><button type="button" data-punkt="${i}" data-ok="0" aria-pressed="${p[i].ok === false}">Mangel</button></span>
        ${p[i].ok === false ? `<input id="p${i}" data-m="p${i}-${esc(id)}" maxlength="300" placeholder="Was ist der Mangel?" aria-label="Mangel bei: ${esc(t)}" value="${esc(merk[`p${i}-${id}`])}">` : ''}</li>`).join('')}</ol>
        <p class="klein" style="margin-bottom:12px">${fehlt ? `Noch ${fehlt === 1 ? '1 Punkt' : fehlt + ' Punkte'} offen. ` : ''}Aus jedem Mangel entsteht automatisch eine eigene Aufgabe.</p>
        <button type="button" class="knopf" data-tun="erledigen" style="width:100%;min-height:50px" ${fehlt ? 'disabled' : ''}>${ic('haken')}Rundgang abschließen</button></section>`;
    } else {
      abschluss[id] ||= { fotos: [] };
      // Notiz und Foto stehen gleich bereit; wer nichts dazu sagen will, tippt nur auf den Knopf
      tun = `<section class="block kasten" id="a-fertig"><textarea id="e-notiz" data-m="notiz-${esc(id)}" maxlength="1000" placeholder="Notiz (optional): Was wurde gemacht?" aria-label="Notiz zur Erledigung" style="min-height:66px">${esc(merk['notiz-' + id])}</textarea>
        <div class="fotos" id="e-fotos" style="margin-top:10px"></div><div class="paar" style="margin-top:10px"><button type="button" class="zweit nurhandy" data-tun="ekamera">${ic('kamera')}Foto aufnehmen</button><button type="button" class="zweit" data-tun="efoto">${ic('bild')}Bild auswählen</button></div>
        <input type="file" id="e-kamera" accept="image/*" capture="environment" hidden><input type="file" id="e-datei" accept="image/*" hidden>
        <button type="button" class="knopf" data-tun="erledigen" style="width:100%;min-height:50px;margin-top:14px">${ic('haken')}Als erledigt melden</button></section>
        <div class="status"><span class="klein">Status</span><div class="wahl" role="group" aria-label="Status der Aufgabe"><button type="button" data-zustand="" aria-pressed="${!a.zustand}">Offen</button><button type="button" data-zustand="arbeit" aria-pressed="${a.zustand === 'arbeit'}">In Arbeit</button><button type="button" data-tun="wartet" aria-pressed="${a.zustand === 'wartet'}">Wartet auf …</button></div></div>
        ${merk['wz-' + id] ? `<form id="wartetform" class="reihe" style="margin-top:10px"><input id="w-text" data-m="wartet-${esc(id)}" maxlength="120" placeholder="Worauf? Zum Beispiel Material oder Firma" aria-label="Worauf wird gewartet?" value="${esc(merk['wartet-' + id])}" style="flex:1 1 200px;width:auto"><button class="knopf">Speichern</button></form>` : ''}`;
    }
    if (a.art !== 'fahrt' && intern()) firma = `<section class="abschnitt nichtdrucken"><h3>Fremdfirma</h3>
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
  const spaet = !zu && a.faellig && a.faellig < heute();
  const marken = zu ? '' : (a.dringend ? '<span class="marke">Dringend</span>' : '') + (spaet ? '<span class="marke">Überfällig</span>' : '') + (zs ? `<span class="marke ruhig">${esc(zs)}</span>` : '');
  // Unten, was die Aufgabe selbst betrifft: ändern, als Vorlage nehmen, löschen
  const unten = (!zu && eigen ? `<a class="knopf zweit" href="#bearbeiten-${esc(id)}">${ic('stift')}Bearbeiten</a>` : '') +
    (a.art !== 'fahrt' && !a.vorgemerkt ? `<button type="button" class="zweit" data-tun="kopie" title="Mit denselben Angaben noch einmal eintragen">${ic('kopie')}Kopieren</button>` : '') +
    (ich.rolle === 'admin' || (!zu && eigen) ? `<button type="button" class="zweit rot" data-tun="loeschen">${ic('muell')}Löschen</button>` : '');
  const html = zurueck() + `<h2>${esc(a.titel)}</h2>${marken ? `<p class="marken" style="margin-top:8px">${marken}</p>` : ''}
    ${zu ? `<div class="erledigt"><strong>Erledigt</strong><br>${esc(stempel(a.erledigtAm))}<br>von ${esc(wer(a.erledigtVon))}${a.vorgemerkt ? '<p class="klein" style="margin-top:8px">Noch nicht übertragen. Die Meldung wird gesendet, sobald wieder Netz da ist.</p>' : ''}${teilHinweis(teilweise(a), a.teile, a.teilGrund)}${a.erledigtNotiz ? `<p class="vor" style="margin-top:8px">${esc(a.erledigtNotiz)}</p>` : ''}${!a.vorgemerkt && (ich.rolle === 'admin' || a.erledigtVon === ich.id) ? '<div class="reihe nichtdrucken"><button type="button" class="zweit" data-tun="oeffnen">Wieder öffnen</button></div>' : ''}</div>${bilder(a.erledigtFotos, 'Foto der Erledigung')}` : ''}
    ${zu && punkte.length ? `<ol class="punkte fertig">${punkte.map((t, i) => `<li><span>${esc(t)}</span><strong class="${erg[i]?.ok ? 'gut' : 'schlecht'}">${erg[i]?.ok ? 'In Ordnung' : 'Mangel'}</strong>${erg[i]?.notiz ? `<span class="klein">${esc(erg[i].notiz)}</span>` : ''}</li>`).join('')}</ol>` : ''}
    ${a.externAm ? `<div class="erledigt fremd"><strong>${esc(a.externName)} meldet: fertig</strong><br>${esc(stempel(a.externAm))}${a.externGrund ? `<p class="vor" style="margin-top:8px"><b>Nicht alles erledigt:</b> ${esc(a.externGrund)}</p>` : ''}${a.externNotiz ? `<p class="vor" style="margin-top:8px">${esc(a.externNotiz)}</p>` : ''}</div>${bilder(a.externFotos, 'Foto der Firma')}` : ''}
    ${fahrt}${a.beschreibung ? `<p class="vor block">${esc(a.beschreibung)}</p>` : ''}${teilListe}${bilder(a.fotos, 'Foto')}
    <dl>${a.ort ? `<dt>Ort</dt><dd>${esc(a.ort)}${ort && ort.etage !== a.ort ? `, ${esc(ort.etage)}` : ''}</dd>` : ''}${a.bereich ? `<dt>Bereich</dt><dd>${esc(a.bereich)}</dd>` : ''}
    <dt>Termin</dt><dd>${spaet ? '<span class="schlecht">' : '<span>'}${esc(zu && a.faellig ? tag(a.faellig) + (a.uhrzeit ? ', ' + a.uhrzeit + ' Uhr' : '') : termin(a))}</span>${!zu && a.uhrzeit ? ' <button type="button" class="linkknopf" data-tun="kalender" style="min-height:0;margin-left:6px">In den Kalender eintragen</button>' : ''}</dd>${a.wiederholung ? `<dt>Wiederholung</dt><dd>${esc(rhythmus(a.wiederholung))}</dd>` : ''}
    ${anlage ? `<dt>Anlage</dt><dd>${intern() ? `<a href="#anlage-${esc(anlage.id)}">${esc(anlage.name)}</a>` : esc(anlage.name)}</dd>` : ''}
    <dt>Zuständig</dt><dd><span id="a-fuer">${esc(fuerName(a))}</span>${weiter && !merk['wg-' + id] ? ' <button type="button" class="linkknopf" data-tun="weiter" style="min-height:0;margin-left:6px">Weitergeben</button>' : ''}${gesehen}${!zu && abwHinweis(a.fuer || '', a.faellig) ? `<span class="klein" id="a-abw" style="display:block">${esc(abwHinweis(a.fuer || '', a.faellig))}</span>` : ''}</dd>
    <dt>Erstellt von</dt><dd>${esc(wer(a.erstelltVon))}, ${esc(stempel(a.erstelltAm))}${!zu && stand.benutzer.some(x => x.id === a.erstelltVon && !x.aktiv) ? '<span class="klein" id="a-fehlt" style="display:block">Nicht mehr aktiv. Rückfragen gehen an die Administratoren.</span>' : ''}</dd></dl>
    ${weiter && merk['wg-' + id] ? `<form id="weiterform" class="reihe" style="margin-top:10px"><select id="wg-wahl" aria-label="Weitergeben an" style="flex:1 1 180px;width:auto">${fuerWahl(a.fuer || '')}</select><button class="knopf">Übergeben</button><button type="button" class="zweit" data-tun="weiterab">Abbrechen</button><p class="klein" id="wg-hinweis" style="flex:1 1 100%"></p></form>` : ''}
    ${tun}
    ${zu && punkte.length ? `<div class="reihe">${druckKnopf()}</div>` : ''}
    ${!fr.length && !darfSchreiben(a) ? '' : `<section class="abschnitt" id="a-fragen"><h3>${fr.length ? 'Rückfragen' : 'Rückfrage zur Aufgabe'}</h3>
    <ul class="verlauf">${fr.map(n => `<li class="${n.von === ich.id ? 'ich' : ''}"><strong>${esc(wer(n.von))}</strong> <span class="klein">${esc(stempel(n.am))}</span><p class="vor">${esc(n.text)}</p></li>`).join('')}</ul>
    ${darfSchreiben(a) ? `<form id="frageform" style="gap:10px"><textarea id="fragetext" maxlength="1000" aria-label="Rückfrage oder Antwort" placeholder="${a.erstelltVon === ich.id ? 'Antwort schreiben' : 'Rückfrage an ' + esc(wer(a.erstelltVon))}"></textarea><button class="knopf" style="justify-self:start">${a.erstelltVon === ich.id ? 'Antwort senden' : 'Rückfrage senden'}</button></form>` : ''}</section>`}
    ${firma}${unten ? `<div class="fuss2 nichtdrucken">${unten}</div>` : ''}`;
  if (!neu && html === letztesBlatt) return;
  const aktiv = document.activeElement, fokus = b.contains(aktiv) ? aktiv.id : '', stelle = aktiv?.selectionStart, y = b.scrollTop;
  b.innerHTML = html; letztesBlatt = html;
  // Kommt eine Antwort erst an, wenn schon etwas anderes offen ist, bleibt das Blatt, wie es ist
  const malen = () => { if (sicht !== 'aufgabe-' + id) return; letztesBlatt = ''; zeigeAufgabe(finde(id), false); };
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
    $('#e-kamera').onchange = $('#e-datei').onchange = async e => { await nimmFotos(e.target, abschluss[id].fotos, 2); malen(); };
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
      if (finde(id)) malen(); else if (sicht === 'aufgabe-' + id) geheZu('liste');
      melde(`Übergeben an ${name}.`);
    });
  };
  if ($('#wartetform')) $('#wartetform').onsubmit = e => {
    e.preventDefault();
    mitKnopf(e.submitter, async () => { await setzeZustand('wartet', merk['wartet-' + id] || ''); delete merk['wz-' + id]; malen(); });
  };
  b.querySelectorAll('[data-punkt]').forEach(k => k.onclick = () => { pruefung[id][k.dataset.punkt].ok = k.dataset.ok === '1'; malen(); if (k.dataset.ok === '0') $('#p' + k.dataset.punkt)?.focus(); });
  b.querySelectorAll('[data-zustand]').forEach(k => k.onclick = () => mitKnopf(k, async () => {
    const z = k.dataset.zustand, offenesFeld = merk['wz-' + id];
    delete merk['wz-' + id];
    if (!z && !a.zustand) { if (offenesFeld) malen(); return; } // steht schon auf „Offen“
    await setzeZustand(a.zustand === z ? '' : z, '');
  }));
  b.querySelectorAll('[data-tun]').forEach(k => k.onclick = async () => {
    const was = k.dataset.tun;
    if (was === 'erledigen') return erledige(id, k);
    if (was === 'kopie') { // dieselben Angaben noch einmal: ohne Termin, Fotos und Erledigung
      vorgabe = { kopie: true, titel: a.titel, ort: a.ort, bereich: a.bereich, beschreibung: a.beschreibung, fuer: a.fuer, teile: (a.teile || []).map(x => x.t), punkte: a.punkte || [], anlageId: a.anlageId };
      location.hash = 'neu'; return;
    }
    if (was === 'ekamera') return $('#e-kamera').click();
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
    if (await frage(text, 'Löschen')) mitKnopf(k, async () => { await api('aufgabeLoeschen', { id }); archiv = archiv.filter(x => x.id !== id); raeumeAuf(id); if (sicht === 'aufgabe-' + id) geheZu('liste'); melde('Aufgabe gelöscht.'); });
  });
}

