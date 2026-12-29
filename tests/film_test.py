#!/usr/bin/env python3
"""Prüft die Filmsteuerung: ./film_test.py ORDNER (index.html mit Pult und einem Film mit data-halte, WebM für Chromium)."""
import sys, time
from pathlib import Path
from playwright.sync_api import sync_playwright
from pult_test import WORT_VON, beenden, browser, server_starten
ordner = sys.argv[1]; bilder = sys.argv[2] if len(sys.argv) > 2 else None
p, url = server_starten(ordner, 8190); ok = []
def soll(was, wert, z=""): ok.append(bool(wert)); print(f"  {'ok  ' if wert else 'FEHL'} {was} {z}", flush=True)
try:
    with sync_playwright() as pw:
        b = browser(pw, args=["--autoplay-policy=user-gesture-required"])
        L = b.new_page(viewport=dict(width=1920, height=1080)); L.goto(url); L.wait_for_function("window.Reveal&&Reveal.isReady()")
        L.evaluate("(()=>{const v=document.querySelector('video[data-halte],video[data-stops]');const i=Reveal.getIndices(v.closest('section'));Reveal.slide(i.h,i.v);window.V=v})()")
        L.keyboard.press("t"); L.wait_for_timeout(500)
        raum = L.evaluate("sessionStorage.getItem('pult:raum:'+location.pathname).split(' ')[0]")
        T = b.new_context(viewport=dict(width=1280, height=800), has_touch=True).new_page(); T.add_init_script(WORT_VON); T.goto(url + "?pult=1#" + raum, wait_until="commit")
        def warten(s, f, ms=6000):
            try: s.wait_for_function(f, timeout=ms); return True
            except Exception: return False
        soll("Filmleiste erscheint", warten(T, "document.getElementById('film')&&!document.getElementById('film').hidden", 20000))
        T.tap("#f-spiel"); soll("Start vom Tablet", warten(L, "!V.paused&&V.currentTime>0.5")); soll("Tablet zeigt Anhalten", warten(T, "document.getElementById('f-spiel').textContent.startsWith('❚❚')"))
        soll("Vorschau spielt nicht", T.evaluate("document.getElementById('jetzt').contentWindow.document.querySelector('video[data-halte],video[data-stops]').paused"))
        if bilder: T.wait_for_timeout(300); T.screenshot(path=bilder + "/film-laeuft.png")
        T.tap("#f-spiel"); soll("Anhalten vom Tablet", warten(L, "V.paused"))
        t = L.evaluate("V.currentTime"); T.tap("#f-vor"); soll("+10 s", warten(L, f"Math.abs(V.currentTime-{t}-10)<0.3"), f"{L.evaluate('V.currentTime'):.1f}")
        T.tap("#f-halt"); h = L.evaluate("+(V.dataset.halte||V.dataset.stops).split(',')[0]"); soll("Nächster Halt", warten(L, f"V.paused&&Math.abs(V.currentTime-{h})<0.1"), str(h))
        soll("Vorschau zeigt dasselbe Standbild", warten(T, f"(v=>Math.abs(v.currentTime-{h})<0.1&&v.readyState>=2)(document.getElementById('jetzt').contentWindow.document.querySelector('video[data-halte],video[data-stops]'))"))
        T.tap("#f-spiel"); soll("Start vom Haltepunkt mit einem Druck", warten(L, f"!V.paused&&V.currentTime>{h}+0.8", 3000)); T.tap("#f-spiel"); warten(L, "V.paused")
        T.wait_for_timeout(500)
        r = T.locator("#rahmen").bounding_box(); T.mouse.move(r["x"] + r["width"] * .5, r["y"] + r["height"] * .5); T.mouse.down(); T.wait_for_timeout(300)
        soll("Zeiger über dem Film", L.evaluate("document.getElementById('pult-zeiger').style.opacity") == "1")
        if bilder: T.screenshot(path=bilder + "/film-halt-tablet.png"); L.screenshot(path=bilder + "/film-halt-leinwand.png")
        T.mouse.up()
        # Läuft in den nächsten Halt hinein: der Halt aus der Präsentation muss weiter greifen
        z = L.evaluate("+(V.dataset.halte||V.dataset.stops).split(',')[1]"); L.evaluate(f"V.currentTime={z}-1.2"); T.wait_for_timeout(500); T.tap("#f-spiel")
        soll("Haltepunkt der Präsentation greift", warten(L, f"V.paused&&Math.abs(V.currentTime-{z})<0.2"))
        T.tap("#schwarz"); soll("Leinwand schwarz", warten(L, "Reveal.isPaused()")); T.tap("#schwarz"); soll("und zurück", warten(L, "!Reveal.isPaused()"))
        L.reload(); L.wait_for_function("window.Reveal&&Reveal.isReady()"); warten(T, "document.getElementById('lage').className=='gut'&&!document.getElementById('film').hidden", 9000); T.wait_for_timeout(500)
        T.tap("#f-spiel"); soll("nach Neuladen: Hinweis, falls der Browser einen Klick will, sonst läuft der Film", warten(T, "document.getElementById('hinweis').textContent==wortVon('Am Laptop einmal in die Folie klicken, dann darf der Film starten')||document.getElementById('f-spiel').textContent.startsWith('❚❚')"), T.inner_text("#hinweis") if T.is_visible("#hinweis") else "läuft")
finally: beenden(p)
sys.exit(0 if all(ok) else 1)
