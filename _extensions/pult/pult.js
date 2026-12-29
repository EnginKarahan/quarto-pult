/*! Pult: reveal.js-Präsentation vom Tablet aus steuern, mit Notizen, Vorschau, Zeiger und Filmsteuerung.
 *  Taste T in der Präsentation zeigt einen QR-Code. Bis dahin baut die Seite keine Verbindung auf.
 *  Taste S öffnet dieselbe Ansicht als Fenster am Laptop. Sie spricht direkt mit der Präsentation, ohne Netz.
 *  Dieselbe Datei hat vier Rollen, die sie an der Adresse erkennt:
 *    vortrag.html                  Leinwand (Laptop und Beamer)
 *    vortrag.html?pult=1#<raum>    Tablet
 *    vortrag.html?pult=sprecher    Sprecheransicht, Fenster am Laptop
 *    vortrag.html?pultvorschau=1   Vorschaubild in Tablet und Sprecheransicht
 */
window.RevealPult = window.RevealPult || { id: "pult", init: function () {} };
(function () {
  "use strict";
  if (window.__pult) return;
  // Vermittler im Internet, nur für Präsentationen auf einer Website. Der Folienserver am Laptop bringt seinen eigenen mit.
  // Eine Präsentation kann ihren eigenen nennen: <meta name="pult-relay" content="wss://pult.example.org/ws">
  var VERMITTLER = "";
  var STARTEN = "quarto run _extensions/EnginKarahan/pult/server.ts"; // Befehl für den Folienserver, wie ihn die Tafel nennt
  if (/^wss:\/\//.test(angabe("relay"))) VERMITTLER = angabe("relay");
  // Sprache der Oberfläche: feste Vorgabe, sonst <meta name="pult-lang" content="de">, sonst die Sprache der Präsentation.
  // Die Übersetzungen stehen in sprachen.js, Englisch springt ein, wo eine Sprache oder ein Text fehlt.
  var SPRACHE = "";
  var sprache = (SPRACHE || angabe("lang") || document.documentElement.lang || "en").slice(0, 2).toLowerCase(), alle = window.PULT_SPRACHEN || {};
  function angabe(name) { var m = document.querySelector('meta[name="pult-' + name + '"]'); return m ? m.content : ""; }
  /** Text in der Sprache der Oberfläche. Im Code stehen die deutschen Texte. */
  function wort(text) { return sprache === "de" ? text : (alle[sprache] || {})[text] || (alle.en || {})[text] || text; }

  var frage = new URLSearchParams(location.search);
  if (frage.has("pultvorschau")) { window.__pult = "vorschau"; vorschau(); return; }
  if (frage.has("pult")) { window.__pult = "tablet"; tablet(); return; }
  if (frage.has("receiver") || frage.has("print-pdf")) return;
  window.__pult = "leinwand";
  leinwand();

  // ------------------------------------------------------------------------------------------------ gemeinsam

  function kennung() {
    var b = crypto.getRandomValues(new Uint8Array(16)), s = "";
    for (var i = 0; i < 16; i++) s += String.fromCharCode(b[i]);
    return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  /** Abdruck eines Schlüssels. Der Raum der Leinwand ist der Abdruck ihres Schlüssels, den QR-Code zu kennen reicht also nicht,
   *  um ihren Platz zu besetzen. crypto.subtle gibt es nur über https und auf localhost, sonst entscheidet der Zufall. */
  function abdruck(s) {
    if (!window.crypto.subtle) return Promise.resolve(kennung());
    return crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)).then(function (h) {
      return btoa(String.fromCharCode.apply(null, new Uint8Array(h, 0, 16))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    });
  }
  function lesen(ablage, k) { try { return window[ablage].getItem("pult:" + k); } catch (e) { return null; } }
  function merken(ablage, k, v) {
    try { if (v === null) window[ablage].removeItem("pult:" + k); else window[ablage].setItem("pult:" + k, String(v)); } catch (e) { /* gesperrt */ }
  }
  /** Basisadresse des Folienservers am Laptop (http://…/p-…/) oder null. */
  function folienserver() {
    var m = /^\/(p-[a-z0-9]{16})\//.exec(location.pathname);
    return location.protocol === "http:" && m ? location.origin + "/" + m[1] + "/" : null;
  }
  function vermittler() {
    var basis = folienserver();
    return basis ? basis.replace(/^http/, "ws") + "ws" : location.protocol === "https:" && VERMITTLER || null;
  }
  function revealBereit(w, f) {
    (function warten() {
      var R = null;
      try { R = w.Reveal; if (!(R && R.isReady && R.isReady() && R.getSlidesElement && R.getSlidesElement())) R = null; } catch (e) { R = null; /* noch nicht geladen */ }
      if (R) f(R); else setTimeout(warten, 80);
    })();
  }

  /** Leitung zum Vermittler: meldet sich an, prüft im Sekundentakt, ob sie lebt, und verbindet sich sonst neu. */
  function Leitung(rolle, raum, schluessel, bei) {
    var ws = null, letzte = 0, versuch = 0, zu = false, uhr = null, wieder = null;
    var ich = {
      offen: false,
      voll: false,
      senden: function (m) { if (ich.offen && ws.readyState === 1) { ws.send(JSON.stringify(m)); return true; } return false; },
      schliessen: function () { zu = true; clearInterval(uhr); clearTimeout(wieder); trennen(); },
      pruefen: function () { if (!zu && !ich.offen) { versuch = 0; clearTimeout(wieder); wieder = null; neu(); } }
    };
    function trennen() {
      if (ws) { ws.onopen = ws.onclose = ws.onmessage = ws.onerror = null; try { ws.close(); } catch (e) { /* egal */ } ws = null; }
      if (ich.offen) { ich.offen = false; bei.getrennt(); }
    }
    function spaeter() {
      if (zu || wieder) return;
      wieder = setTimeout(function () { wieder = null; neu(); }, Math.min(3000, 250 * Math.pow(2, versuch++)));
    }
    function neu() {
      trennen();
      letzte = Date.now();
      try { ws = new WebSocket(vermittler()); } catch (e) { return spaeter(); }
      ws.onopen = function () { ws.send(JSON.stringify({ v: "hallo", raum: raum, rolle: rolle, schluessel: schluessel, tablet: bei.tablet ? bei.tablet() : undefined })); };
      ws.onerror = function () {};
      ws.onclose = function (e) {
        trennen();
        if (e.code === 4001 || e.code === 4002 || e.code === 4005) { zu = true; clearInterval(uhr); bei.abgewiesen(e.code); return; }
        ich.voll = e.code === 4003;
        if (e.code === 4003 || e.code === 4004) bei.unbekannt();
        spaeter();
      };
      ws.onmessage = function (e) {
        letzte = Date.now();
        var m; try { m = JSON.parse(e.data); } catch (x) { return; }
        if (m.v === "willkommen") { ich.offen = true; ich.voll = false; versuch = 0; bei.verbunden(m.da, m.tablet); return; }
        if (m.v !== "lebt") bei.meldung(m);
      };
    }
    uhr = setInterval(function () {
      if (Date.now() - letzte > 4500) { trennen(); spaeter(); return; }
      ich.senden({ v: "lebt" });
    }, 1000);
    window.addEventListener("online", ich.pruefen);
    document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible") ich.pruefen(); });
    neu();
    return ich;
  }

  /** Leitung der Sprecheransicht zu dem Fenster, das sie geöffnet hat. Gleiche Schnittstelle wie Leitung, aber ohne Netz. */
  function Fensterleitung(bei) {
    var ich = {
      offen: false,
      voll: false,
      senden: function (m) {
        pruefen();
        if (ich.offen) window.opener.postMessage({ pult: m }, location.origin);
        return ich.offen;
      }
    };
    function pruefen() {
      var da = !!window.opener && !window.opener.closed;
      if (da === ich.offen) return;
      ich.offen = da;
      if (da) bei.verbunden(); else bei.getrennt();
    }
    window.addEventListener("message", function (e) {
      if (e.source === window.opener && e.origin === location.origin && e.data && e.data.pult && typeof e.data.pult.v === "string") bei.meldung(e.data.pult);
    });
    setTimeout(pruefen, 0);
    return ich;
  }

  // ------------------------------------------------------------------------------------------------ Leinwand

  function leinwand() {
    var fenster = null, notizenAuf = null; // Sprecheransicht, ursprüngliche Speaker View von reveal.js
    var R = null, leitung = null, raum = null, tafel = null, zeiger = null, zeigerUhr = null, drueben = false;
    var geheim = null, partner = null; // eigener Schlüssel, Abdruck des Tablets
    var platz = "raum:" + location.pathname;

    document.addEventListener("keydown", function (e) {
      if (e.ctrlKey || e.altKey || e.metaKey || !R) return;
      if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.nodeName) || e.target && e.target.isContentEditable) return;
      if (e.key === "t" || e.key === "T") { e.preventDefault(); if (tafel) tafelZu(); else tafelAuf(); }
      else if (e.key === "s" && eigeneSprecheransicht()) { e.preventDefault(); e.stopImmediatePropagation(); sprecheransicht(); }
      else if (e.key === "S" && notizenAuf) { e.preventDefault(); e.stopImmediatePropagation(); notizenAuf(); }
      else if (e.key === "Escape" && tafel) { e.preventDefault(); e.stopImmediatePropagation(); tafelZu(); }
    }, true);

    revealBereit(window, function (r) {
      R = r;
      if (R.registerKeyboardShortcut) R.registerKeyboardShortcut("T", wort("Tablet verbinden (Pult)"));
      // Auch der Menüpunkt „Speaker View“ öffnet die eigene Ansicht, die ursprüngliche bleibt mit Umschalt+S erreichbar
      var notizenPlugin = R.getPlugin && R.getPlugin("notes");
      if (notizenPlugin && notizenPlugin.open) {
        notizenAuf = notizenPlugin.open;
        if (eigeneSprecheransicht()) notizenPlugin.open = sprecheransicht;
      }
      ["slidechanged", "fragmentshown", "fragmenthidden", "paused", "resumed", "overviewshown", "overviewhidden"].forEach(function (n) {
        R.on(n, function () { stand(); });
      });
      window.addEventListener("resize", function () { stand(); });
      ["play", "pause", "seeked", "ended", "loadedmetadata", "timeupdate"].forEach(function (n) {
        document.addEventListener(n, function (e) {
          if (!leitung && !fenster || e.target.nodeName !== "VIDEO") return;
          if (n === "timeupdate") { if (Date.now() - filmZuletzt < 400) return; }
          stand();
        }, true);
      });
      // Nach dem Neuladen der Seite (F5) mit demselben Raum weitermachen
      var alt = (lesen("sessionStorage", platz) || "").split(" ");
      if (alt.length >= 2 && vermittler()) start(alt[0], alt[1], alt[2]);
    });

    // ---- Sprecheransicht am Laptop
    /** Aus einer Datei heraus (file:) darf ein Fenster nicht in die Folien der Vorschau sehen, dort bleibt es bei der von reveal.js. */
    function eigeneSprecheransicht() { return /^https?:$/.test(location.protocol); }
    function sprecheransicht() {
      if (fenster && !fenster.closed) { fenster.focus(); return; }
      var a = new URL(location.href);
      a.search = "?pult=sprecher";
      a.hash = "";
      fenster = window.open(a.href, "pult-sprecher", "popup,width=" + Math.min(1440, screen.availWidth) + ",height=" + Math.min(860, screen.availHeight));
    }
    window.addEventListener("message", function (e) {
      if (e.origin !== location.origin || !e.data || !e.data.pult || typeof e.data.pult.v !== "string" || !e.source || e.source === window) return;
      if (e.source !== fenster) { // nach dem Neuladen der Präsentation (F5) meldet sich das offene Fenster von selbst wieder
        if (fenster && !fenster.closed) return;
        fenster = e.source;
      }
      if (!R) return;
      if (e.data.pult.v === "puls") {
        senden({ v: "puls", z: e.data.pult.z }, fenster);
        if (e.data.pult.neu) stand();
      } else meldung(e.data.pult);
    });
    /** An Tablet und Sprecheransicht, mit nur auch allein an das Fenster. */
    function senden(m, nur) {
      if (leitung && !nur) leitung.senden(m);
      if (fenster && fenster.closed) fenster = null;
      if (fenster) fenster.postMessage({ pult: m }, location.origin);
    }

    function neuerRaum() { var s = kennung(); return abdruck(s).then(function (name) { start(name, s); }); }
    function partnerMerken(p) {
      if (p) partner = p;
      merken("sessionStorage", platz, raum + " " + geheim + (partner ? " " + partner : ""));
    }
    function start(name, schluessel, tablet) {
      if (leitung) leitung.schliessen();
      raum = name;
      geheim = schluessel;
      partner = tablet || null;
      partnerMerken();
      drueben = false;
      leitung = Leitung("leinwand", raum, geheim, {
        tablet: function () { return partner || undefined; }, // nach einem Neustart des Vermittlers bleibt der Platz diesem Tablet
        verbunden: function (da, p) { drueben = da; partnerMerken(p); stand(); lage(); },
        getrennt: function () { drueben = false; zeigerWeg(); lage(); },
        abgewiesen: function () { leitung = null; merken("sessionStorage", platz, null); lage(); },
        unbekannt: lage,
        meldung: meldung
      });
    }

    var filmZuletzt = 0;
    function film() {
      var f = R.getCurrentSlide(), v = null;
      if (!f) return null;
      [].slice.call(f.querySelectorAll("video")).some(function (x) { if (x.offsetWidth) { v = x; return true; } return false; });
      if (!v && R.getSlideBackground) { var h = R.getSlideBackground(f); v = h ? h.querySelector("video") : null; }
      return v;
    }
    function halte(v) {
      return (v.dataset.halte || v.dataset.stops || "").split(",").map(Number).filter(function (z) { return z > 0; }).sort(function (a, b) { return a - b; }).slice(0, 40);
    }
    function stand() {
      if (!leitung && !fenster || !R) return;
      var s = R.getState(), v = film(), m = {
        v: "stand", h: s.indexh, i: s.indexv, f: s.indexf, n: R.getSlidePastCount() + 1, g: R.getTotalSlides(), schwarz: R.isPaused(),
        b: window.innerWidth, k: window.innerHeight
      };
      if (v) { m.film = { t: rund(v.currentTime), d: rund(v.duration || 0), an: !v.paused && !v.ended, halte: halte(v) }; filmZuletzt = Date.now(); }
      senden(m);
    }
    function rund(z) { return Math.round(z * 100) / 100 || 0; }

    function meldung(m) {
      if (m.v === "da") { drueben = true; partnerMerken(m.tablet); stand(); lage(); if (tafel) setTimeout(tafelZu, 1200); }
      else if (m.v === "weg") { drueben = false; zeigerWeg(); lage(); }
      else if (m.v === "puls") leitung.senden({ v: "puls", z: m.z });
      else if (m.v === "vor") R.next();
      else if (m.v === "zurueck") R.prev();
      else if (m.v === "gehe") R.slide(+m.h || 0, +m.i || 0, m.f === undefined ? undefined : +m.f);
      else if (m.v === "schwarz") R.togglePause();
      else if (m.v === "zeiger") zeigen(m);
      else if (m.v === "zeigerweg") zeigerWeg();
      else if (m.v === "film") filmBefehl(m);
    }

    function filmBefehl(m) {
      var v = film();
      if (!v) return;
      if (m.a === "spiel") {
        if (v.ended) v.currentTime = 0;
        var t0 = v.currentTime, aufHalt = halte(v).some(function (z) { return Math.abs(z - t0) < 0.1; }), p = v.play();
        if (p) p.catch(function (e) {
          if (e && e.name === "NotAllowedError") senden({ v: "hinweis", text: wort("Am Laptop einmal in die Folie klicken, dann darf der Film starten") });
        });
        // Steht der Film genau auf einem Haltepunkt, hält ihn die Haltelogik der Präsentation sofort wieder an
        if (aufHalt) setTimeout(function () { if (v.paused && Math.abs(v.currentTime - t0) < 0.15) { var q = v.play(); if (q) q.catch(function () {}); } }, 250);
      } else if (m.a === "halt") v.pause();
      else if (m.a === "um") v.currentTime = Math.max(0, Math.min(v.duration || 0, v.currentTime + (+m.d || 0)));
      else if (m.a === "zu") v.currentTime = Math.max(0, Math.min(v.duration || 0, +m.t || 0));
      else if (m.a === "naechster") {
        var h = halte(v).filter(function (z) { return z > v.currentTime + 0.3; })[0];
        if (h) { v.pause(); v.currentTime = h; }
      }
    }

    function zeigen(m) {
      var x = +m.x, y = +m.y;
      if (!(x > -0.5 && x < 1.5 && y > -0.5 && y < 1.5)) return;
      if (!zeiger) {
        zeiger = document.createElement("div");
        zeiger.id = "pult-zeiger";
      }
      var voll = document.fullscreenElement;
      var heim = voll && voll !== document.documentElement && voll !== document.body && voll.nodeName !== "VIDEO" ? voll : document.body;
      if (zeiger.parentNode !== heim) heim.appendChild(zeiger);
      var farbe = /^#[0-9a-f]{6}$/i.test(m.c) ? m.c : "#ff1a1a", r = R.getSlidesElement().getBoundingClientRect();
      zeiger.style.cssText = "position:fixed;z-index:2147483000;pointer-events:none;width:2.6vh;height:2.6vh;margin:-1.3vh 0 0 -1.3vh;border-radius:50%;" +
        "transition:opacity .12s;opacity:1;background:radial-gradient(circle,#fff 0 14%," + farbe + " 34% 62%,transparent 72%);" +
        "box-shadow:0 0 0 .25vh rgba(255,255,255,.75),0 0 2.4vh .9vh " + farbe + "88;left:" + (r.left + x * r.width) + "px;top:" + (r.top + y * r.height) + "px";
      clearTimeout(zeigerUhr);
      zeigerUhr = setTimeout(zeigerWeg, 1500); // reißt die Leitung beim Zeigen ab, bleibt kein Punkt stehen
    }
    function zeigerWeg() { clearTimeout(zeigerUhr); if (zeiger) zeiger.style.opacity = 0; }

    // ---- Tafel mit QR-Code
    function tafelAuf() {
      tafel = document.createElement("div");
      tafel.id = "pult-tafel";
      tafel.lang = sprache;
      document.body.appendChild(tafel);
      var s = tafel.attachShadow ? tafel.attachShadow({ mode: "open" }) : tafel;
      s.innerHTML = "<style>:host{all:initial}.g{position:fixed;inset:0;z-index:2147483100;background:rgba(10,12,18,.82);display:flex;align-items:center;justify-content:center;" +
        "font:18px/1.45 system-ui,'Segoe UI',Roboto,sans-serif;color:#1d1d1b}.k{background:#fff;border-radius:14px;padding:28px 32px;display:flex;gap:32px;align-items:center;max-width:min(860px,92vw)}" +
        ".q{width:300px;height:300px;flex:none}.q svg{width:100%;height:100%;display:block}.q[hidden]{display:none}h2{margin:0 0 .4em;font-size:26px;line-height:1.2}p{margin:0 0 .7em}" +
        ".l{font-weight:600}.l.gut{color:#1c7a3d}.l.warn{color:#a8480c}button{font:inherit;padding:.45em .9em;margin:.3em .5em 0 0;border:1px solid #b9bcc4;border-radius:8px;background:#fff;color:inherit;cursor:pointer}" +
        "a{color:#0f1c44;word-break:break-all;font-size:14px}</style><div class='g'><div class='k'><div class='q' hidden></div><div><h2>" + wort("Tablet verbinden") + "</h2><div class='t'></div>" +
        "<p class='l' role='status'></p><button class='neu' hidden>" + wort("Neuer Code") + "</button><button class='netz' hidden>" + wort("Anderes Netz") + "</button><button class='zu'>" + wort("Schließen (T)") + "</button></div></div></div>";
      s.querySelector(".zu").onclick = tafelZu;
      s.querySelector(".g").onclick = function (e) { if (e.target === e.currentTarget) tafelZu(); };
      s.querySelector(".neu").onclick = function () { neuerRaum().then(function () { code(); lage(); }); };
      tafel.s = s;
      tafel.nr = 0;
      if (!vermittler()) {
        text(location.protocol === "https:"
          ? [wort("Für diese Website ist kein Vermittler eingetragen, das Tablet lässt sich hier nicht verbinden."),
            wort("Es geht mit dem Folienserver am Laptop, im Ordner der Präsentation mit"), STARTEN]
          : [wort("Diese Präsentation liegt nur auf diesem Laptop, das Tablet kann sie so nicht öffnen."),
            wort("Entweder die Fassung auf der Website öffnen oder den Folienserver starten, im Ordner der Präsentation mit"), STARTEN]);
        return;
      }
      if (leitung) tafelFuellen(); else neuerRaum().then(tafelFuellen);
    }
    function tafelFuellen() {
      if (!tafel) return;
      var s = tafel.s;
      if (!folienserver()) { tafel.adressen = [new URL(".", location.href).href]; code(); }
      else fetch(folienserver() + "pult-info").then(function (a) { if (!a.ok) throw 0; return a.json(); }).then(function (i) {
        if (!tafel) return;
        tafel.adressen = i.adressen;
        if (!i.adressen.length) return text([wort("Der Laptop ist in keinem Netz. Hotspot einschalten oder WLAN verbinden, dann noch einmal T drücken.")]);
        var b = s.querySelector(".netz");
        b.hidden = i.adressen.length < 2;
        b.onclick = function () { tafel.nr = (tafel.nr + 1) % tafel.adressen.length; code(); };
        code();
      }).catch(function () { if (tafel) text([wort("Den Code zeigt nur der Laptop, auf dem der Folienserver läuft.")]); });
      lage();
    }
    function text(absaetze) {
      var t = tafel.s.querySelector(".t");
      t.textContent = "";
      absaetze.forEach(function (a) { var p = document.createElement("p"); p.textContent = a; t.appendChild(p); });
    }
    function code() {
      if (!tafel || !tafel.adressen) return;
      var a = new URL(tafel.adressen[tafel.nr]), datei = location.pathname.split("/").pop();
      a.pathname += datei;
      a.search = "?pult=1";
      a.hash = raum;
      var q = window.qrcode(0, "M");
      q.addData(a.href);
      q.make();
      var feld = tafel.s.querySelector(".q");
      feld.innerHTML = q.createSvgTag({ cellSize: 4, margin: 8, scalable: true });
      feld.hidden = drueben; // im Vortrag steht der Code sonst noch einmal für alle auf der Leinwand
      tafel.s.querySelector(".neu").hidden = false;
      tafel.s.querySelector(".neu").textContent = drueben ? wort("Anderes Tablet verbinden") : wort("Neuer Code");
      if (drueben) text([wort("Alles in Ordnung, es ist nichts zu tun.")]);
      else text(folienserver() ? [wort("Das Tablet muss im selben Netz sein wie dieser Laptop") + " (" + a.hostname + ").", wort("QR-Code mit der Kamera scannen und im Browser öffnen.")]
        : [wort("QR-Code mit der Kamera des Tablets scannen und im Browser öffnen."), wort("Ist die Präsentation mit einem Passwort geschützt, am Tablet dasselbe eingeben.")]);
    }
    function lage() {
      if (!tafel) return;
      var l = tafel.s.querySelector(".l"), t, k = "";
      if (!vermittler()) t = "";
      else if (!leitung) { t = wort("Der Code gilt nicht mehr, bitte einen neuen holen."); k = "warn"; }
      else if (drueben) { t = wort("Tablet verbunden"); k = "gut"; }
      else if (leitung.offen) t = wort("Warte auf das Tablet …");
      else if (leitung.voll) { t = wort("Der Vermittler ist gerade voll, versuche es weiter …"); k = "warn"; }
      else { t = folienserver() ? wort("Der Folienserver antwortet nicht") : wort("Keine Verbindung zum Vermittler im Internet, versuche es weiter …"); k = "warn"; }
      l.textContent = t;
      l.className = "l " + k;
    }
    function tafelZu() { if (tafel) { tafel.remove(); tafel = null; } }
  }

  // ------------------------------------------------------------------------------------------------ Vorschaubild im Tablet

  function vorschau() {
    // Filme laden erst, wenn ihre Folie an der Reihe ist, und spielen hier nie
    function still(v) { v.muted = true; v.removeAttribute("autoplay"); v.removeAttribute("data-autoplay"); v.preload = "none"; v.controls = false; }
    var waechter = new MutationObserver(function (liste) {
      liste.forEach(function (e) {
        [].forEach.call(e.addedNodes, function (n) {
          if (n.nodeName === "VIDEO" || n.nodeName === "AUDIO") still(n);
          else if (n.querySelectorAll) [].forEach.call(n.querySelectorAll("video,audio"), still);
        });
      });
    });
    waechter.observe(document.documentElement, { childList: true, subtree: true });
    [].forEach.call(document.querySelectorAll("video,audio"), still);
    document.addEventListener("play", function (e) { e.target.muted = true; e.target.pause(); }, true);
    document.addEventListener("DOMContentLoaded", stil);
    if (document.readyState !== "loading") stil();
    function stil() {
      var s = document.createElement("style");
      s.textContent = ".slide-menu-button,.slide-chalkboard-buttons,.reveal .controls,.reveal .progress{display:none!important}html,body{overflow:hidden!important}*{cursor:default!important}";
      document.head.appendChild(s);
    }
  }

  // ------------------------------------------------------------------------------------------------ Tablet

  function tablet() {
    var raum = location.hash.replace(/^#/, "");
    var lokal = frage.get("pult") === "sprecher", ablage = lokal ? "sessionStorage" : "localStorage"; // Uhr: je Fenster neu
    if (lokal) raum = "sprecher";
    // Den Rest der Seite nicht laden, die Folien kommen im Vorschaurahmen
    window.stop();
    var adresse = new URL(location.href);
    adresse.hash = "";
    adresse.search = "?receiver&pultvorschau=1&progress=false&history=false&hash=false&controls=false&transition=none&backgroundTransition=none&autoSlide=0&mouseWheel=false&keyboard=false&touch=false";
    var eigeneSprache = document.documentElement.lang; // die Notizen bleiben in der Sprache der Präsentation
    document.documentElement.lang = sprache;
    document.documentElement.innerHTML = "<head><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1,viewport-fit=cover'><title>" + (lokal ? wort("Sprecheransicht") : "Pult") + "</title><style>" + TABLET_STIL() + "</style></head>" +
      "<body><header><button id='nr' aria-label='" + wort("Alle Folien") + "'>…</button><span id='lage' role='status'>" + wort("Verbinde …") + "</span><span id='uhrzeit'></span><button id='uhr' aria-label='" + wort("Vortragsuhr") + "'>0:00</button><button id='null' hidden aria-label='" + wort("Uhr zurücksetzen") + "'>↺</button>" +
      "<button id='kleiner' aria-label='" + wort("Schrift kleiner") + "'>A−</button><button id='groesser' aria-label='" + wort("Schrift größer") + "'>A+</button><button id='ansicht'>" + wort("Folie groß") + "</button><button id='voll'>" + wort("Vollbild") + "</button></header>" +
      "<main><section id='links'><div id='rahmen'><iframe id='jetzt' title='" + wort("Aktuelle Folie") + "'></iframe><div id='flaeche'><i id='punkt'></i></div><div id='schwarzbild' hidden>" + wort("Leinwand ist schwarz") + "</div></div>" +
      "<div id='farben' role='group' aria-label='" + wort("Zeigerfarbe") + "'>" + (lokal ? "<button id='laser' aria-pressed='false'>" + wort("Zeiger aus") + "</button><span>" + wort("Farbe wählen und mit der Maus über die Folie fahren") + "</span>" : "<span>" + wort("Zeiger: Finger auf die Folie legen") + "</span>") + "<button data-c='#ff1a1a' style='--c:#ff1a1a' aria-label='" + wort("Rot") + "'></button><button data-c='#00d04a' style='--c:#00d04a' aria-label='" + wort("Grün") + "'></button><button data-c='#ffd000' style='--c:#ffd000' aria-label='" + wort("Gelb") + "'></button><button data-c='#2f7bff' style='--c:#2f7bff' aria-label='" + wort("Blau") + "'></button></div>" +
      "<div id='film' hidden><div id='zeit'><b></b><i></i></div><div class='reihe'><button id='f-zurueck'>−10 s</button><button id='f-spiel'>" + wort("▶ Film") + "</button><button id='f-vor'>+10 s</button><button id='f-halt' hidden>" + wort("Nächster Halt") + "</button><span id='f-text'></span></div></div>" +
      "<div id='danach'><div class='klein'><iframe id='naechste' title='" + wort("Nächste Folie") + "'></iframe></div><div><small>" + wort("Danach") + "</small><p id='danach-titel'></p></div></div></section>" +
      "<section id='notizen' tabindex='-1'></section></main>" +
      "<footer><button id='zurueck'>" + wort("◀ Zurück") + "</button><button id='schwarz'>" + wort("Schwarz") + "</button><button id='vor'>" + wort("Weiter ▶") + "</button></footer>" +
      "<div id='liste' hidden><div class='kopf'><b>" + wort("Alle Folien") + "</b><button id='liste-zu'>" + wort("Schließen") + "</button></div><ol></ol></div><div id='hinweis' role='alert' hidden></div></body>";

    var $ = function (i) { return document.getElementById(i); };
    $("notizen").lang = eigeneSprache;
    var V = null, N = null, folien = [], stand = null, leitung = null, drueben = false, laeuft = false, letzterPuls = 0, ende = "", ersetzt = false;
    var schluessel = lesen("localStorage", "schluessel:" + raum) || kennung();
    merken("localStorage", "schluessel:" + raum, schluessel);

    // window.stop() oben kann Dateien mitreißen, die der Rahmen gerade braucht, und im WLAN geht auch sonst einmal etwas
    // verloren. Deshalb kurz warten und den Rahmen neu laden, wenn die Folien darin nicht zum Leben kommen.
    function rahmenLaden(id, fertig) {
      var f = $(id), w = f.contentWindow, da = false, mal = 0, frist = null, pruefung = null;
      function los() {
        clearTimeout(frist);
        clearTimeout(pruefung);
        frist = setTimeout(nochmal, 120000); // große Präsentation über schwaches Netz: nicht zu früh aufgeben
        if (mal++) { try { w.location.reload(); return; } catch (e) { /* Fehlerseite des Browsers */ } }
        f.src = adresse.href;
      }
      function nochmal() {
        if (da) return;
        if (mal >= 3) hinweis(wort("Die Folien laden nicht richtig, ich versuche es weiter. Blättern geht trotzdem."));
        los();
      }
      f.addEventListener("load", function () {
        var leer = false;
        try { leer = w.location.href === "about:blank"; } catch (e) { /* Fehlerseite des Browsers */ }
        if (da || leer) return;
        clearTimeout(pruefung);
        pruefung = setTimeout(nochmal, mal < 5 ? 1500 * mal : 15000); // länger warten, falls die Präsentation selbst träge startet
      });
      revealBereit(w, function (R) { da = true; clearTimeout(frist); clearTimeout(pruefung); fertig(R); });
      setTimeout(los, 120);
    }
    rahmenLaden("jetzt", function (R) {
      V = R;
      verzeichnis();
      anwenden();
      lage();
      rahmenLaden("naechste", function (R2) { N = R2; anwenden(); });
    });

    if (lokal ? !window.opener : !/^[A-Za-z0-9_-]{22}$/.test(raum)) ende = lokal ? wort("Bitte in der Präsentation die Taste S drücken") : wort("Kein gültiger Code, bitte neu scannen");
    else {
      var bei = {
        // Ob der Laptop wirklich antwortet, zeigt erst sein Puls. Der Vermittler hält einen verschwundenen noch eine Weile für da.
        verbunden: function () { drueben = false; leitung.senden({ v: "puls", z: Date.now(), neu: 1 }); lage(); },
        getrennt: function () { drueben = false; lage(); },
        abgewiesen: function (c) { ersetzt = c === 4005; ende = ersetzt ? wort("Läuft in einem anderen Tab, hier tippen zum Übernehmen") : wort("Schon mit einem anderen Tablet verbunden, am Laptop einen neuen Code holen"); drueben = false; lage(); },
        unbekannt: function () { drueben = false; lage(); },
        meldung: function (m) {
          if (m.v === "stand") { drueben = true; letzterPuls = Date.now(); stand = m; anwenden(); lage(); }
          else if (m.v === "puls") { letzterPuls = Date.now(); if (!drueben) { drueben = true; if (lokal) leitung.senden({ v: "puls", z: Date.now(), neu: 1 }); lage(); } }
          else if (m.v === "da") { drueben = true; letzterPuls = Date.now(); lage(); }
          else if (m.v === "weg") { drueben = false; lage(); }
          else if (m.v === "hinweis") hinweis(String(m.text).slice(0, 200));
        }
      };
      leitung = lokal ? Fensterleitung(bei) : Leitung("tablet", raum, schluessel, bei);
    }
    setInterval(function () {
      if (!leitung) return;
      leitung.senden({ v: "puls", z: Date.now() });
      if (drueben && Date.now() - letzterPuls > 4000) { drueben = false; lage(); }
    }, 1000);

    function lage() {
      var l = $("lage"), an = leitung && leitung.offen && drueben;
      l.className = an ? "gut" : "warn";
      l.textContent = ende || (an ? V ? wort("Verbunden") : wort("Verbunden, Folien und Notizen laden noch …") : leitung && leitung.offen ? wort(lokal ? "Präsentation antwortet nicht, du blätterst nur hier" : "Laptop antwortet nicht, du blätterst nur hier") : lokal ? wort("Präsentation ist zu, du blätterst nur hier") : wort("Getrennt, du blätterst nur hier"));
      document.body.classList.toggle("allein", !an);
      if (!an) { stand = null; $("film").hidden = true; $("schwarzbild").hidden = true; }
    }
    $("lage").onclick = function () { if (ersetzt) location.reload(); };
    function befehl(m) { return !!(leitung && drueben && leitung.senden(m)); }

    // Die Vorschaurahmen rechnen in der Fenstergröße der Leinwand und werden nur als fertiges Bild verkleinert.
    // In kleinen Fenstern setzt reveal.js die Folien anders, dann stimmten Fußzeile, Logo und Umbrüche nicht.
    var breite = 1920, hoehe = 1080;
    function einpassen() {
      if (stand && stand.b >= 320 && stand.b <= 8000 && stand.k >= 240 && stand.k <= 8000) { breite = stand.b; hoehe = stand.k; }
      ["jetzt", "naechste"].forEach(function (i) {
        var f = $(i), k = f.parentNode;
        k.style.aspectRatio = breite + " / " + hoehe;
        f.style.width = breite + "px";
        f.style.height = hoehe + "px";
        f.style.transform = "scale(" + k.clientWidth / breite + ")";
      });
    }
    einpassen();
    if (window.ResizeObserver) new ResizeObserver(einpassen).observe($("links"));
    window.addEventListener("resize", einpassen);

    // ---- Folien und Notizen
    function sauber(t) { return (t || "").replace(/\s+/g, " ").trim(); }
    function verzeichnis() {
      folien = V.getSlides().map(function (f) {
        var i = V.getIndices(f), k = f.querySelector("h1,h2,h3"), t = sauber(k && k.textContent);
        if (!t) { var c = f.cloneNode(true); [].forEach.call(c.querySelectorAll("aside,script,style,svg"), function (x) { x.remove(); }); t = sauber(c.textContent).slice(0, 80); }
        return { h: i.h, i: i.v || 0, titel: t || wort("Folie ohne Titel") };
      });
      var ol = $("liste").querySelector("ol");
      ol.textContent = "";
      folien.forEach(function (f, n) {
        var li = document.createElement("li"), b = document.createElement("button"), z = document.createElement("b");
        z.textContent = n + 1;
        b.appendChild(z);
        b.appendChild(document.createTextNode(f.titel));
        b.onclick = function () {
          $("liste").hidden = true;
          if (!befehl({ v: "gehe", h: f.h, i: f.i })) { V.slide(f.h, f.i); anwenden(); }
        };
        li.appendChild(b);
        ol.appendChild(li);
      });
    }
    function nummer() { var i = V.getIndices(); for (var n = 0; n < folien.length; n++) if (folien[n].h === i.h && folien[n].i === (i.v || 0)) return n; return 0; }

    var gezeigt = null, danach = "";
    function anwenden() {
      if (!V) return;
      if (stand && (stand.b !== breite || stand.k !== hoehe)) einpassen();
      var s = V.getState();
      if (stand && (s.indexh !== stand.h || (s.indexv || 0) !== (stand.i || 0) || s.indexf !== stand.f)) {
        V.setState({ indexh: stand.h, indexv: stand.i, indexf: stand.f, paused: false, overview: false });
        s = V.getState();
      }
      var n = nummer(), hier = [s.indexh, s.indexv, s.indexf].join();
      $("nr").textContent = (n + 1) + " / " + folien.length;
      $("danach-titel").textContent = folien[n + 1] ? folien[n + 1].titel : wort("Letzte Folie");
      if (N && danach !== hier) { danach = hier; N.setState(s); N.next(); }
      $("schwarzbild").hidden = !(stand && stand.schwarz);
      $("schwarz").setAttribute("aria-pressed", String(!!(stand && stand.schwarz)));
      notizen(n);
      film();
    }
    function notizen(n) {
      var f = V.getCurrentSlide(), quelle = null, html = "";
      var teil = f.querySelector(".current-fragment");
      if (teil) {
        quelle = teil.querySelector("aside.notes");
        if (!quelle && teil.hasAttribute("data-notes")) html = txt(teil.getAttribute("data-notes"));
      }
      if (!quelle && !html) {
        [].forEach.call(f.querySelectorAll("aside.notes"), function (a) { if (!a.closest(".fragment")) quelle = quelle || a; });
        if (!quelle && f.hasAttribute("data-notes")) html = txt(f.getAttribute("data-notes"));
      }
      var kopie = document.createElement("div");
      if (quelle) {
        kopie = document.importNode(quelle, true);
        [].forEach.call(kopie.querySelectorAll("script,style,iframe,video,audio"), function (x) { x.remove(); });
        [].forEach.call(kopie.querySelectorAll("p"), function (p) { if (/^\s*(Regie|Cue)\b/.test(p.textContent)) p.classList.add("regie"); });
        [["keywords", "stichworte"], ["phrase", "anker"], ["exact", "exakt"], ["verbatim", "woertlich"]].forEach(function (n) {
          [].forEach.call(kopie.querySelectorAll("." + n[0]), function (x) { x.classList.add(n[1]); });
        });
      } else kopie.innerHTML = html || "<p class='leer'>" + wort("Keine Notizen zu dieser Folie") + "</p>";
      var neu = n + "|" + kopie.innerHTML;
      if (neu === gezeigt) return;
      gezeigt = neu;
      var feld = $("notizen");
      feld.textContent = "";
      var h = document.createElement("h1");
      h.textContent = folien[n] ? folien[n].titel : "";
      feld.appendChild(h);
      while (kopie.firstChild) feld.appendChild(kopie.firstChild);
      feld.scrollTop = 0;
    }
    function txt(t) { var d = document.createElement("div"), p = document.createElement("p"); p.textContent = t; d.appendChild(p); return d.innerHTML; }

    // ---- Film
    function mmss(s) { s = Math.max(0, Math.floor(s)); return Math.floor(s / 60) + ":" + ("0" + s % 60).slice(-2); }
    function film() {
      var f = stand && stand.film;
      $("film").hidden = !f;
      var bild = V.getCurrentSlide().querySelector("video");
      if (!bild && V.getSlideBackground) { var h = V.getSlideBackground(V.getCurrentSlide()); bild = h ? h.querySelector("video") : null; }
      if (!f) { if (bild && bild.preload === "none") { bild.preload = "metadata"; } return; }
      $("f-spiel").textContent = f.an ? wort("❚❚ Anhalten") : wort("▶ Film");
      $("f-text").textContent = mmss(f.t) + " / " + mmss(f.d);
      $("zeit").firstChild.style.width = (f.d ? 100 * f.t / f.d : 0) + "%";
      $("zeit").lastChild.innerHTML = f.d ? f.halte.map(function (z) { return "<u style='left:" + (100 * z / f.d) + "%'></u>"; }).join("") : "";
      $("f-halt").hidden = !f.halte.some(function (z) { return z > f.t + 0.3; });
      // Steht der Film auf der Leinwand, zeigt die Vorschau dasselbe Bild. Laufend mitzuladen wäre für die Leitung zu viel.
      if (bild && !f.an) {
        if (bild.preload === "none") bild.preload = "metadata";
        var ziel = f.t || 0.05;
        if (Math.abs(bild.currentTime - ziel) > 0.04) { try { bild.currentTime = ziel; } catch (e) { /* noch nicht geladen */ } }
      }
    }
    $("f-spiel").onclick = function () { befehl({ v: "film", a: stand && stand.film && stand.film.an ? "halt" : "spiel" }); };
    $("f-zurueck").onclick = function () { befehl({ v: "film", a: "um", d: -10 }); };
    $("f-vor").onclick = function () { befehl({ v: "film", a: "um", d: 10 }); };
    $("f-halt").onclick = function () { befehl({ v: "film", a: "naechster" }); };
    $("zeit").onclick = function (e) {
      var r = $("zeit").getBoundingClientRect(), f = stand && stand.film;
      if (f) befehl({ v: "film", a: "zu", t: Math.round(100 * f.d * (e.clientX - r.left) / r.width) / 100 });
    };

    // ---- Blättern
    function vor() { rueckmeldung(); if (!befehl({ v: "vor" }) && V) { V.next(); anwenden(); } }
    function zurueck() { rueckmeldung(); if (!befehl({ v: "zurueck" }) && V) { V.prev(); anwenden(); } }
    function rueckmeldung() { if (navigator.vibrate) try { navigator.vibrate(12); } catch (e) { /* egal */ } wachHalten(); }
    $("vor").onclick = vor;
    $("zurueck").onclick = zurueck;
    $("schwarz").onclick = function () { befehl({ v: "schwarz" }); };
    document.addEventListener("keydown", function (e) { // Fernbedienung oder Tastatur am Tablet
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if (/^(ArrowRight|ArrowDown|PageDown)$/.test(e.key) || e.key === " " && e.target.nodeName !== "BUTTON") { vor(); e.preventDefault(); }
      else if (/^(ArrowLeft|ArrowUp|PageUp)$/.test(e.key)) { zurueck(); e.preventDefault(); }
      else if (e.key === "b" || e.key === "B" || e.key === ".") befehl({ v: "schwarz" });
      else if (lokal && (e.key === "l" || e.key === "L")) laserSetzen(!laser);
      else if ((e.key === "Home" || e.key === "End") && folien.length) { var z = folien[e.key === "Home" ? 0 : folien.length - 1]; befehl({ v: "gehe", h: z.h, i: z.i }); e.preventDefault(); }
      else if (e.key === "Escape") { $("liste").hidden = true; if (laser) laserSetzen(false); }
    });
    // Nach einem Mausklick soll die Leertaste wieder blättern und nicht den zuletzt gedrückten Knopf auslösen
    if (lokal) document.addEventListener("click", function (e) { var b = e.detail && e.target.closest && e.target.closest("button"); if (b) b.blur(); });
    var ab = null; // Wischen über die Notizen blättert, senkrechtes Ziehen scrollt sie
    $("notizen").addEventListener("pointerdown", function (e) { if (e.pointerType !== "mouse") ab = { x: e.clientX, y: e.clientY, id: e.pointerId }; });
    $("notizen").addEventListener("pointercancel", function () { ab = null; });
    $("notizen").addEventListener("pointerup", function (e) {
      if (!ab || ab.id !== e.pointerId) return;
      var dx = e.clientX - ab.x, dy = e.clientY - ab.y;
      ab = null;
      if (Math.abs(dx) > 70 && Math.abs(dx) > 2 * Math.abs(dy)) { if (dx < 0) vor(); else zurueck(); }
    });

    // ---- Zeiger
    var farbe = lesen("localStorage", "farbe") || "#ff1a1a", ort = null, faellig = false, halten = null, finger = null, gesendet = 0;
    var laser = false; // Sprecheransicht: Zeiger eingeschaltet, er folgt dann der Maus ohne gedrückte Taste
    function farbeSetzen(c) {
      farbe = c;
      merken("localStorage", "farbe", c);
      $("punkt").style.setProperty("--c", c);
      [].forEach.call($("farben").querySelectorAll("button[data-c]"), function (b) { b.setAttribute("aria-pressed", String((!lokal || laser) && b.dataset.c === c)); });
    }
    function laserSetzen(an) {
      laser = an;
      $("laser").textContent = an ? wort("Zeiger an") : wort("Zeiger aus");
      $("laser").setAttribute("aria-pressed", String(an));
      $("laser").style.setProperty("--c", farbe);
      $("flaeche").classList.toggle("laser", an);
      farbeSetzen(farbe);
      if (!an && finger !== null) los({ pointerId: finger });
    }
    [].forEach.call($("farben").querySelectorAll("button[data-c]"), function (b) {
      b.onclick = function () {
        var dieselbe = laser && farbe === b.dataset.c; // noch einmal auf die gewählte Farbe schaltet den Zeiger ab
        farbeSetzen(b.dataset.c);
        if (lokal) laserSetzen(!dieselbe);
      };
    });
    farbeSetzen(farbe);
    if (lokal) $("laser").onclick = function () { laserSetzen(!laser); };
    function zeigerSenden() {
      faellig = false;
      gesendet = Date.now();
      if (!ort || !V) return;
      var r = $("jetzt").getBoundingClientRect(), s = V.getSlidesElement().getBoundingClientRect();
      if (!s.width || !r.width) return;
      var m = breite / r.width; // Maßstab der verkleinerten Vorschau
      befehl({ v: "zeiger", x: +(((ort.x - r.left) * m - s.left) / s.width).toFixed(4), y: +(((ort.y - r.top) * m - s.top) / s.height).toFixed(4), c: farbe });
    }
    function bewegen(e) {
      if (finger !== e.pointerId) return;
      ort = { x: e.clientX, y: e.clientY };
      var r = $("flaeche").getBoundingClientRect();
      $("punkt").style.transform = "translate(" + (e.clientX - r.left) + "px," + (e.clientY - r.top) + "px)";
      if (!faellig) { faellig = true; setTimeout(zeigerSenden, Math.max(0, 33 - (Date.now() - gesendet))); } // 30 Punkte je Sekunde genügen
    }
    var maus = function (e) { return lokal && e.pointerType === "mouse"; };
    $("flaeche").addEventListener("pointerdown", function (e) {
      if (maus(e)) { // Klick in die Folie schaltet um, wie der Knopf darunter
        if (e.button) return;
        laserSetzen(!laser);
        if (laser) fuehren(e);
        return;
      }
      if (finger !== null) return;
      finger = e.pointerId;
      try { $("flaeche").setPointerCapture(finger); } catch (x) { /* egal */ }
      anfangen(e);
      wachHalten();
    });
    function anfangen(e) {
      $("punkt").style.opacity = drueben ? 1 : 0;
      bewegen(e);
      halten = setInterval(zeigerSenden, 400);
    }
    function fuehren(e) { if (finger === null) { finger = e.pointerId; anfangen(e); } else bewegen(e); }
    $("flaeche").addEventListener("pointermove", function (e) { if (!maus(e)) bewegen(e); else if (laser) fuehren(e); });
    function los(e) {
      if (finger !== e.pointerId) return;
      finger = ort = null;
      clearInterval(halten);
      $("punkt").style.opacity = 0;
      befehl({ v: "zeigerweg" });
    }
    $("flaeche").addEventListener("pointerup", function (e) { if (!maus(e)) los(e); });
    $("flaeche").addEventListener("pointercancel", los);
    $("flaeche").addEventListener("lostpointercapture", los);
    $("flaeche").addEventListener("pointerleave", function (e) { if (maus(e)) los(e); });

    // ---- Kopfzeile
    $("nr").onclick = function () {
      $("liste").hidden = false;
      var b = $("liste").querySelectorAll("li button"), n = V ? nummer() : 0;
      [].forEach.call(b, function (x, i) { x.className = i === n ? "jetzt" : ""; });
      if (b[n]) b[n].scrollIntoView({ block: "center" });
    };
    $("liste-zu").onclick = function () { $("liste").hidden = true; };
    var gross = parseFloat(lesen("localStorage", "schrift")) || 22;
    function schrift(d) { gross = Math.max(15, Math.min(48, gross + d)); document.documentElement.style.setProperty("--schrift", gross + "px"); merken("localStorage", "schrift", gross); }
    schrift(0);
    $("kleiner").onclick = function () { schrift(-2); };
    $("groesser").onclick = function () { schrift(2); };
    function ansicht(an) {
      document.body.classList.toggle("folie-gross", an);
      $("ansicht").textContent = an ? wort("Notizen groß") : wort("Folie groß");
      merken("localStorage", "ansicht", an ? 1 : 0);
    }
    ansicht(lesen("localStorage", "ansicht") === "1");
    $("ansicht").onclick = function () { ansicht(!document.body.classList.contains("folie-gross")); };
    $("voll").hidden = !document.documentElement.requestFullscreen;
    $("voll").onclick = function () { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(function () {}); };

    var bisher = +lesen(ablage, "uhr:" + raum) || 0, seit = +lesen(ablage, "seit:" + raum) || 0;
    function ticken() {
      var d = new Date(), s = Math.floor((bisher + (seit ? Date.now() - seit : 0)) / 1000), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
      $("uhrzeit").textContent = ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2);
      $("uhr").textContent = (h ? h + ":" + ("0" + m).slice(-2) : m) + ":" + ("0" + s % 60).slice(-2);
      $("uhr").className = seit ? "laeuft" : bisher ? "pause" : "";
      $("null").hidden = !!seit || !bisher;
    }
    $("uhr").onclick = function () {
      if (seit) { bisher += Date.now() - seit; seit = 0; } else seit = Date.now();
      merken(ablage, "uhr:" + raum, bisher); merken(ablage, "seit:" + raum, seit); ticken(); wachHalten();
    };
    $("null").onclick = function () { bisher = seit = 0; merken(ablage, "uhr:" + raum, 0); merken(ablage, "seit:" + raum, 0); ticken(); };
    ticken();
    setInterval(ticken, 1000);

    var hinweisUhr = null;
    function hinweis(t) { $("hinweis").textContent = t; $("hinweis").hidden = false; clearTimeout(hinweisUhr); hinweisUhr = setTimeout(function () { $("hinweis").hidden = true; }, 7000); }

    // ---- „Zurück“ des Tablets (Wisch vom Rand) darf die Notizen nicht schließen. Der Browser beachtet den Riegel nur nach einer Berührung.
    var riegel = false;
    function verriegeln() { if (!riegel) { riegel = true; history.pushState(null, "", location.href); } }
    if (!lokal) document.addEventListener("click", verriegeln, true);
    if (!lokal) window.addEventListener("popstate", function () { riegel = false; verriegeln(); hinweis(wort("Zurück ist hier gesperrt. Zum Verlassen den Tab schließen.")); });

    // ---- Bildschirm anlassen. Das erlaubt der Browser nur über https, im Hotspot also nicht.
    var sperre = null, bitte = false, gewarnt = false;
    function warnen() {
      if (!gewarnt) { gewarnt = true; hinweis(wort("Der Bildschirm bleibt hier nicht von selbst an. Bitte in den Einstellungen des Tablets das Display-Timeout verlängern.")); }
    }
    function wachHalten() {
      if (lokal && !navigator.wakeLock) return;
      if (!navigator.wakeLock) return warnen();
      if (bitte || sperre && !sperre.released || document.visibilityState !== "visible") return;
      bitte = true;
      navigator.wakeLock.request("screen").then(function (s) { sperre = s; bitte = false; }, function () { bitte = false; if (!lokal && document.visibilityState === "visible") warnen(); });
    }
    document.addEventListener("visibilitychange", wachHalten);
    wachHalten();
    lage();
  }

  function TABLET_STIL() {
    return ":root{color-scheme:dark;--schrift:22px;--linie:#2c2f35;--leise:#9aa0a8;--akzent:#e0ac4a;--gut:#7fc08d;--warn:#f0915b}*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}[hidden]{display:none!important}" +
      "html,body{margin:0;height:100%;background:#111214;color:#e4e1da;overflow:hidden;overscroll-behavior:none}body{height:100dvh;display:flex;flex-direction:column;font:16px/1.4 system-ui,'Segoe UI',Roboto,'Noto Sans',sans-serif;-webkit-user-select:none;user-select:none}" +
      "button{font:inherit;color:inherit;background:#1b1d21;border:1px solid var(--linie);border-radius:10px;min-height:44px;padding:0 12px;touch-action:manipulation}button:active{background:#2b2f36}button[aria-pressed=true]{background:#3a3222;border-color:var(--akzent)}" +
      "header{flex:none;display:flex;align-items:center;gap:8px;padding:6px max(10px,env(safe-area-inset-left));border-bottom:1px solid var(--linie);white-space:nowrap}#nr{color:var(--akzent);font-weight:700;font-variant-numeric:tabular-nums}" +
      "#lage{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;font-weight:600}#lage.gut{color:var(--gut)}#lage.warn{color:var(--warn)}#uhrzeit,#uhr{font-variant-numeric:tabular-nums;font-size:20px}#uhr.laeuft{color:var(--gut);border-color:var(--gut)}#uhr.pause{color:var(--akzent)}" +
      "main{flex:1;min-height:0;display:grid;grid-template-columns:minmax(0,46fr) minmax(0,54fr)}.folie-gross main{grid-template-columns:minmax(0,68fr) minmax(0,32fr)}" +
      "#links{min-height:0;overflow:auto;overscroll-behavior:contain;padding:10px;display:flex;flex-direction:column;gap:10px;border-right:1px solid var(--linie)}#rahmen{position:relative;aspect-ratio:16/9;flex:none;border:1px solid var(--linie);background:#000;overflow:hidden}" +
      "iframe{position:absolute;left:0;top:0;width:1920px;height:1080px;transform-origin:0 0;border:0;pointer-events:none;background:#fff}#flaeche{position:absolute;inset:0;touch-action:none;cursor:crosshair}#punkt{position:absolute;left:-9px;top:-9px;width:18px;height:18px;border-radius:50%;background:var(--c);box-shadow:0 0 0 2px #fff,0 0 14px 4px var(--c);opacity:0;pointer-events:none}" +
      "#schwarzbild{position:absolute;left:0;right:0;bottom:0;background:#000d;text-align:center;padding:8px;color:var(--akzent);font-weight:700;pointer-events:none}" +
      "#farben{display:flex;align-items:center;gap:8px;color:var(--leise);font-size:14px}#farben span{flex:1}#laser{--c:#ff1a1a;min-width:118px;font-weight:600}#laser[aria-pressed=true]{color:#fff;background:#2b2f36;box-shadow:inset 0 -3px 0 var(--c)}#flaeche.laser{cursor:none}#farben button[data-c]{width:44px;padding:0;border-radius:50%;background:radial-gradient(circle,var(--c) 0 45%,transparent 48%)}.allein #farben{opacity:.35}" +
      "#film .reihe{display:flex;flex-wrap:wrap;gap:8px;align-items:center}#film .reihe button{min-height:52px;font-weight:600}#f-spiel{flex:1;min-width:130px;background:#24402b}#f-text{color:var(--leise);font-variant-numeric:tabular-nums}#zeit{position:relative;height:30px;margin-bottom:6px;background:linear-gradient(#2c2f35,#2c2f35) center/100% 8px no-repeat}#zeit b{position:absolute;left:0;top:11px;height:8px;background:var(--gut)}#zeit u{position:absolute;top:5px;width:4px;height:20px;margin-left:-2px;background:var(--akzent)}" +
      "#danach{display:flex;gap:12px;align-items:flex-start;color:var(--leise)}#danach .klein{position:relative;width:40%;aspect-ratio:16/9;flex:none;border:1px solid var(--linie);overflow:hidden;opacity:.85}#danach p{margin:2px 0;color:#cfccc5;font-size:17px;line-height:1.3}" +
      "#notizen{min-height:0;overflow-y:auto;overscroll-behavior:contain;touch-action:pan-y;padding:12px 20px 40px;font-size:var(--schrift);line-height:1.5;outline:0}#notizen h1{font-size:1.05em;line-height:1.25;margin:0 0 .6em;color:var(--akzent)}#notizen p{margin:0 0 .7em}#notizen ul,#notizen ol{margin:0 0 .7em;padding-left:1.2em}" +
      "#notizen strong{color:#fff3d0}#notizen .leer{color:var(--leise);font-style:italic}#notizen .regie{font-size:.82em;background:#1e2127;border-left:4px solid #5b6270;border-radius:0 8px 8px 0;padding:.45em .7em;color:#c3c7cf}#notizen .anker{background:#5c4f00;color:#fff3b0;border-radius:3px;padding:0 .1em}#notizen .exakt{color:#ff9dab;font-weight:700;text-decoration:underline;text-decoration-thickness:2px;text-underline-offset:3px}" +
      "#notizen .woertlich{background:#5a2030;color:#ffe3e8;font-weight:700;border-radius:3px;padding:0 .12em}#notizen .stichworte{background:#12325c;color:#f3f1ec;border-radius:12px;padding:.6em .9em;margin:0 0 .9em;font-weight:600}#notizen .stichworte>:last-child{margin-bottom:0}#notizen table{border-collapse:collapse}#notizen td,#notizen th{border:1px solid var(--linie);padding:.15em .4em}" +
      "footer{flex:none;display:flex;gap:10px;padding:8px max(10px,env(safe-area-inset-left)) max(8px,env(safe-area-inset-bottom))}footer button{min-height:68px;font-size:21px;font-weight:700}#zurueck{flex:2}#schwarz{flex:1;color:var(--leise)}#vor{flex:4;background:#23334f}#vor:active{background:#36507c}" +
      ".allein footer #schwarz{opacity:.35}#liste{position:fixed;inset:0;background:#111214;display:flex;flex-direction:column;z-index:5}#liste .kopf{display:flex;justify-content:space-between;align-items:center;padding:8px 16px;border-bottom:1px solid var(--linie)}#liste ol{list-style:none;margin:0;padding:0;overflow-y:auto;overscroll-behavior:contain;flex:1}#liste li button{display:block;width:100%;min-height:52px;text-align:left;background:none;border:0;border-bottom:1px solid var(--linie);border-radius:0;font-size:18px}#liste li b{display:inline-block;width:2.4em;color:var(--akzent)}#liste .jetzt{background:#23334f!important}" +
      "#hinweis{position:fixed;left:50%;bottom:100px;transform:translateX(-50%);max-width:90vw;background:#3a3222;border:1px solid var(--akzent);border-radius:10px;padding:10px 16px;z-index:6;font-weight:600}" +
      "@media(orientation:portrait){main,.folie-gross main{grid-template-columns:minmax(0,1fr);grid-template-rows:auto minmax(0,1fr)}#links{border-right:0;border-bottom:1px solid var(--linie);max-height:58dvh}body:not(.folie-gross) #rahmen{width:72%;align-self:center}header{flex-wrap:wrap}}";
  }
})();
