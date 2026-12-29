/* Passt die Darstellung an das Display an.
   0. Setzt die gewählte Darstellung (hell oder dunkel).
   1. Setzt die Klasse „schmal“ für die Ansicht mit einer Spalte (Handy, Frontdisplay eines Falt-Handys).
   2. Manche Browser liefern auch auf kleinen Displays die breite PC-Ansicht (Einstellung „Desktopwebsite“). Die Seite ist dann
      etwa 980 Punkte breit und alles winzig. Das wird hier erkannt und durch Vergrößern ausgeglichen. */
(function () {
  var html = document.documentElement, GRENZE = 820;
  // Eigene Wahl für helle oder dunkle Darstellung (unter dem eigenen Namen, „App“), gleich hier, damit nichts aufblitzt
  try { var thema = JSON.parse(localStorage.getItem('hm-thema')); if (thema === 'light' || thema === 'dark') html.setAttribute('data-theme', thema); } catch (e) {}
  function abgeschaltet() { try { return localStorage.getItem('hm-ohneausgleich') === 'true'; } catch (e) { return false; } }
  function messen() {
    var breite = window.innerWidth || html.clientWidth, hoehe = window.innerHeight || html.clientHeight, geraet = breite, faktor = 1;
    var apple = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    var finger = !!window.matchMedia && matchMedia('(pointer:coarse)').matches;
    if (finger && !apple && screen.width > 0) {
      geraet = screen.width;
      // Geteilter Bildschirm: Das Fenster ist schmaler als das Display
      if (window.outerWidth >= 200 && window.outerWidth < geraet) geraet = window.outerWidth;
      faktor = breite / geraet;
      if (!(faktor > 1.15)) faktor = 1; else if (faktor > 4) faktor = 4;
    }
    return { breite: breite, hoehe: hoehe, geraet: geraet, faktor: Math.round(faktor * 1000) / 1000 };
  }
  function anwenden() {
    var m = messen(), f = abgeschaltet() ? 1 : m.faktor;
    html.style.zoom = f === 1 ? '' : f;
    if (f === 1) html.style.removeProperty('--hoch'); else html.style.setProperty('--hoch', Math.floor(m.hoehe / f) + 'px');
    html.classList.toggle('schmal', m.breite / f <= GRENZE);
    m.aktiv = f !== 1; m.abgeschaltet = m.faktor !== 1 && !m.aktiv;
    return m;
  }
  anwenden();
  ['resize', 'orientationchange', 'pageshow'].forEach(function (e) { window.addEventListener(e, anwenden); });
  document.addEventListener('visibilitychange', anwenden);
  if (window.visualViewport && visualViewport.addEventListener) visualViewport.addEventListener('resize', anwenden);
  if (screen.orientation && screen.orientation.addEventListener) screen.orientation.addEventListener('change', anwenden);
  window.hmAnzeige = { messen: messen, anwenden: anwenden };
})();
