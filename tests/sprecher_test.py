#!/usr/bin/env python3
"""Prüft die Sprecheransicht (Taste S): Fenster am Laptop, das ohne Vermittler mit der Präsentation spricht.

  ./sprecher_test.py ORDNER [--film] [--tablet] [--bilder ZIEL]
  ./sprecher_test.py --web ADRESSE [ADRESSE …]      (Passwortschutz wie in pult_test.py)

--film      auch die Filmsteuerung prüfen, auf der ersten Folie mit Film
--tablet    zusätzlich ein Tablet verbinden und prüfen, dass beide gleichzeitig steuern (nur lokal)
"""
import argparse, os, sys, time
from pathlib import Path
from playwright.sync_api import sync_playwright
from pult_test import LW, VS, WORT_VON, beenden, browser, server_starten

ZEIGER = "+(document.getElementById('pult-zeiger')?.style.opacity||0)"


def pruefen(b, name, url, auth, a):
    ok = []
    def soll(was, wert, zusatz=""):
        ok.append(bool(wert))
        if not wert or a.ausfuehrlich: print(f"  {'ok  ' if wert else 'FEHL'} {name}: {was} {zusatz}")
    zug = dict(http_credentials=dict(zip(("username", "password"), auth.split(":", 1)))) if auth else {}
    k = b.new_context(viewport=dict(width=1600, height=900), **zug)
    k.add_init_script(WORT_VON); fehler, leitungen = [], []
    L = k.new_page(); L.on("pageerror", lambda e: fehler.append(str(e)[:140])); L.on("websocket", lambda w: leitungen.append(w.url))
    L.goto(url, wait_until="domcontentloaded"); L.wait_for_function("window.Reveal&&Reveal.isReady&&Reveal.isReady()", timeout=25000); L.wait_for_timeout(300)
    def warten(f, ms=2500):
        ende = time.time() + ms / 1000
        while time.time() < ende:
            if f(): return True
            L.wait_for_timeout(40)
        return bool(f())
    with k.expect_page() as neu: L.keyboard.press("s")
    S = neu.value; S.on("pageerror", lambda e: fehler.append("Fenster " + str(e)[:140])); S.set_viewport_size(dict(width=1440, height=860))
    bereit = "document.getElementById('lage')?.className=='gut'&&document.getElementById('nr').textContent.includes('/')"
    S.wait_for_function(bereit, timeout=30000)
    gleich = lambda: L.evaluate(LW) == S.evaluate(VS)
    soll("S öffnet die Sprecheransicht", "pult=sprecher" in S.url and warten(gleich))
    L.keyboard.press("s"); L.wait_for_timeout(300); soll("noch einmal S öffnet kein zweites Fenster", len(k.pages) == 2)
    v = L.evaluate(LW); S.click("#vor"); soll("Knopf blättert", warten(lambda: L.evaluate(LW) != v and gleich()))
    v = L.evaluate(LW); S.keyboard.press("Space"); soll("Leertaste blättert nach dem Klick", warten(lambda: L.evaluate(LW) != v and gleich()))
    v = L.evaluate(LW); L.keyboard.press("ArrowLeft"); soll("folgt der Präsentation", warten(lambda: L.evaluate(LW) != v and gleich()))
    S.keyboard.press("b"); soll("B macht schwarz", warten(lambda: L.evaluate("Reveal.isPaused()"))); S.keyboard.press("b"); soll("und wieder hell", warten(lambda: not L.evaluate("Reveal.isPaused()")))
    # Zeiger mit der Maus: ein- und ausschalten, Farbe, Lage
    r = S.evaluate("(()=>{const b=document.getElementById('flaeche').getBoundingClientRect();return [b.left,b.top,b.width,b.height]})()")
    hin = lambda x, y: S.mouse.move(r[0] + x * r[2], r[1] + y * r[3])
    hin(.4, .4); L.wait_for_timeout(200); soll("Zeiger zuerst aus", L.evaluate(ZEIGER) == 0)
    S.click("#laser"); hin(.5, .5); hin(.62, .41); soll("eingeschaltet folgt er der Maus", warten(lambda: L.evaluate(ZEIGER) == 1))
    L.wait_for_timeout(200); d = L.evaluate("(()=>{const b=document.getElementById('pult-zeiger').getBoundingClientRect();return [(b.left+b.width/2)/innerWidth,(b.top+b.height/2)/innerHeight]})()")
    soll("an der richtigen Stelle", abs(d[0] - .62) < .004 and abs(d[1] - .41) < .006, str([round(x, 3) for x in d]))
    if a.bilder: S.screenshot(path=f"{a.bilder}/{name}-sprecher-zeiger.png"); L.screenshot(path=f"{a.bilder}/{name}-leinwand-zeiger.png")
    L.wait_for_timeout(1900); soll("ruhend bleibt er", L.evaluate(ZEIGER) == 1)
    S.click("button[data-c='#2f7bff']"); soll("verlässt die Maus die Folie, verschwindet er", warten(lambda: L.evaluate(ZEIGER) == 0))
    hin(.3, .3); soll("Farbe gewechselt", warten(lambda: L.evaluate(ZEIGER) == 1 and "47, 123, 255" in L.evaluate("document.getElementById('pult-zeiger').style.background")), L.evaluate("document.getElementById('pult-zeiger').style.background")[:80])
    S.click("button[data-c='#2f7bff']"); hin(.35, .35); L.wait_for_timeout(300); soll("gewählte Farbe noch einmal schaltet ab", L.evaluate(ZEIGER) == 0 and S.get_attribute("#laser", "aria-pressed") == "false")
    S.mouse.down(); S.mouse.up(); hin(.36, .36); soll("Klick in die Folie schaltet ein", warten(lambda: L.evaluate(ZEIGER) == 1))
    S.keyboard.press("Escape"); soll("Esc schaltet aus", warten(lambda: L.evaluate(ZEIGER) == 0))
    if a.film:
        L.evaluate("(f=>Reveal.slide(f.h,f.v))(Reveal.getIndices(document.querySelector('.slides video').closest('section')))"); an = "(v=>!!v&&!v.paused)(Reveal.getCurrentSlide().querySelector('video'))"
        soll("Filmleiste erscheint", warten(lambda: S.evaluate("!document.getElementById('film').hidden"), 6000))
        S.click("#f-spiel"); soll("Film startet auf der Leinwand", warten(lambda: L.evaluate(an), 4000)); L.wait_for_timeout(700)
        if a.bilder: S.screenshot(path=f"{a.bilder}/{name}-sprecher-film.png")
        S.click("#f-spiel"); soll("Film hält an", warten(lambda: not L.evaluate(an)))
    if a.tablet:
        kt = b.new_context(viewport=dict(width=1280, height=800), has_touch=True); L.evaluate("Reveal.slide(0)"); L.keyboard.press("t")
        L.wait_for_function("document.querySelector('#pult-tafel')?.shadowRoot.querySelector('.q svg')", timeout=8000)
        raum = L.evaluate("Object.entries(sessionStorage).find(e=>e[0].startsWith('pult:raum'))[1].split(' ')[0]")
        T = kt.new_page(); T.goto(url.split("?")[0].split("#")[0] + "?pult=1#" + raum, wait_until="commit"); T.wait_for_function(bereit, timeout=30000)
        drei = lambda: L.evaluate(LW) == S.evaluate(VS) == T.evaluate(VS)
        T.tap("#vor"); soll("Tablet blättert, Fenster folgt", warten(drei)); S.click("#vor"); soll("Fenster blättert, Tablet folgt", warten(drei)); kt.close()
    else: soll("keine Verbindung nach außen", not leitungen, str(leitungen))
    L.reload(wait_until="domcontentloaded"); L.wait_for_function("window.Reveal&&Reveal.isReady&&Reveal.isReady()", timeout=25000)
    v = L.evaluate(LW); L.wait_for_timeout(1500); S.click("#zurueck"); soll("nach dem Neuladen der Präsentation wieder verbunden", warten(lambda: S.evaluate("document.getElementById('lage').className") == "gut" and gleich(), 7000))
    L.close(); soll("Präsentation zu, Fenster meldet es", warten2(S, lambda: S.evaluate("document.getElementById('lage').textContent==wortVon('Präsentation ist zu, du blätterst nur hier')"), 6000))
    soll("keine Skriptfehler", not [f for f in fehler if "Fenster" in f or "pult" in f.lower()], str(fehler[:3]))
    k.close(); print(f"{'OK  ' if all(ok) else 'FEHL'} {name} ({sum(ok)}/{len(ok)})", flush=True)
    return all(ok)


def warten2(seite, f, ms):
    ende = time.time() + ms / 1000
    while time.time() < ende:
        if f(): return True
        seite.wait_for_timeout(80)
    return bool(f())


if __name__ == "__main__":
    q = argparse.ArgumentParser(); q.add_argument("ordner", nargs="+"); q.add_argument("--film", action="store_true"); q.add_argument("--tablet", action="store_true"); q.add_argument("--bilder")
    q.add_argument("--web", action="store_true"); q.add_argument("--port", type=int, default=8190); q.add_argument("-a", "--ausfuehrlich", action="store_true")
    a = q.parse_args(); gut = True
    if a.bilder: Path(a.bilder).mkdir(parents=True, exist_ok=True)
    with sync_playwright() as pw:
        b = browser(pw)
        for i, o in enumerate(a.ordner):
            p = auth = None
            try:
                if a.web: url, auth = o, os.environ.get("PULT_ZUGANG")
                else: p, url = server_starten(o, a.port + i)
                gut &= pruefen(b, Path(o).name or o, url, auth, a)
            except Exception as e:
                gut = False; print(f"FEHL {Path(o).name}: {type(e).__name__} {str(e).splitlines()[0][:200]}", flush=True)
            finally:
                if p: beenden(p)
    sys.exit(0 if gut else 1)
