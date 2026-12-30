/* Passt die Darstellung an das Display an.
   0. Setzt die gewählte Darstellung (hell oder dunkel).
   1. Setzt die Klasse „schmal“ für die Ansicht mit einer Spalte (Handy, Frontdisplay eines Falt-Handys).
   2. Manche Browser liefern auch auf kleinen Displays die breite PC-Ansicht (Einstellung „Desktopwebsite“). Die Seite ist dann
      etwa 980 Punkte breit und alles winzig. Das wird hier erkannt und durch Vergrößern ausgeglichen.
      Falt-Handys melden nach dem Auf- oder Zuklappen oft noch die Breite des anderen Displays. Diese Angabe allein genügt deshalb nicht. */
(function () {
  var html = document.documentElement, GRENZE = 689; // ab 690 Punkten zwei Spalten, also auch auf dem Innendisplay eines Falt-Handys hochkant (rund 700)
  // Eigene Wahl für helle oder dunkle Darstellung (unter dem eigenen Namen, „App“), gleich hier, damit nichts aufblitzt
  try { var thema = JSON.parse(localStorage.getItem('hm-thema')); if (thema === 'light' || thema === 'dark') html.setAttribute('data-theme', thema); } catch (e) {}
  function abgeschaltet() { try { return localStorage.getItem('hm-ohneausgleich') === 'true'; } catch (e) { return false; } }
  function messen() {
    var breite = window.innerWidth || html.clientWidth, hoehe = window.innerHeight || html.clientHeight, geraet = breite, faktor = 1;
    var apple = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    var finger = !!window.matchMedia && matchMedia('(pointer:coarse)').matches;
    // Nur die PC-Ansicht vergrößern: Sie ist mindestens 950 Punkte breit oder wird vom Browser verkleinert dargestellt.
    // Ist die Seite genau so breit wie das Display hoch, wurde das Gerät nur gedreht und meldet noch die alte Lage.
    var verkleinert = !!window.visualViewport && visualViewport.scale < 0.9, gedreht = Math.abs(breite - screen.height) < 3 && !verkleinert;
    if (finger && !apple && screen.width > 0 && (breite >= 950 || verkleinert) && !gedreht) {
      geraet = screen.width;
      // Geteilter Bildschirm: Das Fenster ist schmaler als das Display
      if (window.outerWidth >= 200 && window.outerWidth < geraet) geraet = window.outerWidth;
      faktor = breite / geraet;
      if (!(faktor > 1.15)) faktor = 1; else if (faktor > 4) faktor = 4;
    }
    return { breite: breite, hoehe: hoehe, geraet: geraet, finger: finger, faktor: Math.round(faktor * 1000) / 1000 };
  }
  function anwenden() {
    var m = messen(), f = abgeschaltet() ? 1 : m.faktor;
    html.style.zoom = f === 1 ? '' : f;
    if (f === 1) html.style.removeProperty('--hoch'); else html.style.setProperty('--hoch', Math.floor(m.hoehe / f) + 'px');
    html.classList.toggle('schmal', m.breite / f <= GRENZE);
    html.classList.toggle('eng', m.breite / f > GRENZE && m.breite / f <= 820); // zwei Spalten auf wenig Platz
    // Zwei Spalten am Touch-Display: nur Filterknöpfe und „Aufgabe eintragen“ bleiben stehen, der Rest rollt mit der Liste.
    // Ein normales Handy im Querformat ist auch dafür zu niedrig.
    var teil = m.finger && m.breite / f > GRENZE;
    html.classList.toggle('tafel', teil); html.classList.toggle('tafelfest', teil && m.hoehe / f >= 500);
    m.aktiv = f !== 1; m.abgeschaltet = m.faktor !== 1 && !m.aktiv;
    return m;
  }
  anwenden();
  // Beim Klappen und Drehen kommen die neuen Maße manchmal verspätet und ohne weiteres Ereignis: einige Male nachmessen
  var uhren = [];
  function gleich() { anwenden(); uhren.forEach(clearTimeout); uhren = [150, 500, 1200].map(function (ms) { return setTimeout(anwenden, ms); }); }
  ['resize', 'orientationchange', 'pageshow'].forEach(function (e) { window.addEventListener(e, gleich); });
  document.addEventListener('visibilitychange', gleich);
  if (window.visualViewport && visualViewport.addEventListener) visualViewport.addEventListener('resize', gleich);
  if (screen.orientation && screen.orientation.addEventListener) screen.orientation.addEventListener('change', gleich);
  window.hmAnzeige = { messen: messen, anwenden: anwenden };
})();
