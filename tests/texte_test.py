#!/usr/bin/env python3
"""Prüft die Oberfläche in allen Sprachen: ./texte_test.py [ORDNER] [--bilder ZIEL]

Ohne ORDNER nur die Sprachdatei (nichts fehlt, nichts ist übrig). Mit ORDNER (wie in pult_test.py) zusätzlich im Browser, ob die
Ansichten in jeder Sprache erscheinen und kein Text über seinen Knopf hinausragt.
"""
import argparse, json, re, sys
from pathlib import Path
from pult_test import SERVER, beenden, browser, server_starten

PULT = SERVER.parent; ok = []
def soll(was, wert, z=""): ok.append(bool(wert)); print(f"  {'ok  ' if wert else 'FEHL'} {was} {z}", flush=True)

code = (PULT / "pult.js").read_text(encoding="utf-8")
sprachen = json.loads((PULT / "sprachen.js").read_text(encoding="utf-8").split("window.PULT_SPRACHEN = ", 1)[1].rstrip().rstrip(";"))
aufrufe = re.findall(r'\bwort\(((?:"(?:[^"\\]|\\.)*"|[^")])*)\)', code)
texte = {json.loads(s) for a in aufrufe for s in re.findall(r'"(?:[^"\\]|\\.)*"', a)}
for k, block in sprachen.items():
    soll(f"{k}: vollständig", texte == set(block), str(sorted(texte ^ set(block))[:4]))
    soll(f"{k}: nichts leer, kein < und kein gerades '", all(v.strip() and "<" not in v and "'" not in v for v in block.values()))

# ragt ein Knopf über seinen Rand oder die Kopfzeile über den Bildschirm?
ZU_BREIT = """[...document.querySelectorAll('button,small')].filter(e=>e.offsetWidth&&e.scrollWidth>e.clientWidth+1).map(e=>e.id+':'+e.textContent)
  .concat([...document.querySelectorAll('header>*,footer>*,#film button')].filter(e=>e.offsetWidth&&e.getBoundingClientRect().right>innerWidth+1).map(e=>'Rand:'+e.id))"""


def im_browser(ordner, bilder):
    from playwright.sync_api import sync_playwright
    p, url = server_starten(ordner, 8400)
    try:
        with sync_playwright() as pw:
            b = browser(pw)
            for k in ["de", *sprachen, "xx"]:
                def seite(r):
                    a = r.fetch(); r.fulfill(response=a, body=re.sub(r"<head>", f'<head><meta name="pult-lang" content="{k}">', a.text(), count=1))
                kontext = b.new_context(viewport=dict(width=1600, height=900)); kontext.route("**/index.html*", seite)
                L = kontext.new_page(); L.goto(url); L.wait_for_function("window.Reveal&&Reveal.isReady()")
                w = lambda t: t if k == "de" else sprachen.get(k, sprachen["en"])[t]
                L.keyboard.press("t"); L.wait_for_function("document.querySelector('#pult-tafel')?.shadowRoot.querySelector('.q svg')", timeout=8000)
                titel = L.evaluate("document.querySelector('#pult-tafel').shadowRoot.querySelector('h2').textContent")
                if bilder: L.screenshot(path=f"{bilder}/{k}-tafel.png")
                L.keyboard.press("t"); schlecht = []
                with kontext.expect_page() as neu: L.keyboard.press("s")
                S = neu.value
                S.wait_for_function("document.getElementById('lage')?.className=='gut'&&document.getElementById('nr').textContent.includes('/')", timeout=30000)
                L.evaluate("(v=>{if(v){const i=Reveal.getIndices(v.closest('section'));Reveal.slide(i.h,i.v)}})(document.querySelector('.slides video'))")
                for breite, hoehe in ((1440, 860), (1280, 800), (1024, 768), (800, 1200)):
                    S.set_viewport_size(dict(width=breite, height=hoehe)); S.wait_for_timeout(120)
                    schlecht += [f"{breite} {x}" for x in S.evaluate(ZU_BREIT)]
                    if bilder and breite in (1280, 800): S.screenshot(path=f"{bilder}/{k}-{breite}.png")
                soll(f"{k}: Tafel und Ansicht", titel == w("Tablet verbinden") and S.inner_text("#vor") == w("Weiter ▶"), titel)
                soll(f"{k}: nichts zu breit", not schlecht, str(schlecht[:4])); kontext.close()
    finally: beenden(p)


if __name__ == "__main__":
    q = argparse.ArgumentParser(); q.add_argument("ordner", nargs="?"); q.add_argument("--bilder"); a = q.parse_args()
    if a.bilder: Path(a.bilder).mkdir(parents=True, exist_ok=True)
    if a.ordner: im_browser(a.ordner, a.bilder)
    print(f"{'OK  ' if all(ok) else 'FEHL'} Texte ({sum(ok)}/{len(ok)})"); sys.exit(0 if all(ok) else 1)
