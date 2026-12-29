#!/usr/bin/env python3
"""Prüft das Pult im echten Ablauf: Folienserver starten, Taste T, QR-Code lesen, Tablet öffnen, steuern, Abriss.

  ./pult_test.py ORDNER [ORDNER …] [--bilder ZIEL] [--abriss]
  ./pult_test.py --web ADRESSE [ADRESSE …]

Jeder ORDNER enthält eine index.html mit eingesetztem Pult. Mit --web wird statt des lokalen Folienservers die
hochgeladene Fassung geprüft. Ein Passwortschutz steht als name:passwort in der Umgebungsvariable PULT_ZUGANG.
Exit-Code 1, wenn etwas nicht stimmt. Gebraucht werden Quarto sowie playwright und opencv-python.
"""
import argparse, os, signal, subprocess, sys, tempfile, time
from pathlib import Path
import cv2
from playwright.sync_api import sync_playwright

SERVER = next(Path(__file__).resolve().parents[1].glob("*/pult/server.ts"))
# Der deutsche Text aus pult.js in der Sprache, in der die Präsentation gerade angezeigt wird
WORT_VON = """window.wortVon=de=>{const s=document.getElementById('pult-tafel')?.lang||document.documentElement.lang;
  return s=='de'?de:((window.PULT_SPRACHEN||{})[s]||(window.PULT_SPRACHEN||{}).en||{})[de]||de}"""
MITTE = "e=>{const b=e.getBoundingClientRect();return [b.left+b.width/2,b.top+b.height/2]}"
STELLE = "JSON.stringify([%s.getIndices().h,%s.getIndices().v||0,%s.getState().indexf??-1])"
LW = STELLE.replace("%s", "Reveal")
VS = STELLE.replace("%s", "document.getElementById('jetzt').contentWindow.Reveal")


def server_starten(ordner, port):
    p = subprocess.Popen(["quarto", "run", str(SERVER), "index.html", "--ohne-browser", f"--port={port}"], cwd=ordner,
                         stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, start_new_session=True)
    ende = time.time() + 20
    while time.time() < ende:
        zeile = p.stdout.readline()
        if "http://localhost:" in zeile:
            return p, zeile.split()[-1]
        if not zeile and p.poll() is not None:
            break
    raise SystemExit("Folienserver startet nicht")


def browser(pw, **k):
    """Der Browser von Playwright, sonst das neueste Chromium, das eine andere Fassung von Playwright geholt hat."""
    try: return pw.chromium.launch(**k)
    except Exception:
        da = sorted(Path.home().glob(".cache/ms-playwright/chromium_headless_shell-*/*/chrome-headless-shell"))
        if not da: raise
        return pw.chromium.launch(executable_path=da[-1], **k)


def beenden(p):
    try: os.killpg(p.pid, signal.SIGTERM)
    except ProcessLookupError: pass
    p.wait(10)


def pruefen(b, ordner, url, auth, bilder):
    ok, name = [], Path(ordner).name or ordner
    def soll(was, wert, zusatz=""):
        ok.append(bool(wert))
        if not wert or a.ausfuehrlich: print(f"  {'ok  ' if wert else 'FEHL'} {name}: {was} {zusatz}")
    zug = dict(http_credentials=dict(zip(("username", "password"), auth.split(":", 1)))) if auth else {}
    kl = b.new_context(viewport=dict(width=1920, height=1080), **zug)
    kt = b.new_context(viewport=dict(width=1280, height=800), has_touch=True, **zug)
    for k in (kl, kt): k.add_init_script(WORT_VON)
    fehler, fremd = [], []
    L = kl.new_page(); L.on("pageerror", lambda e: fehler.append(("Leinwand Pult " if "pult" in (str(e) + (e.stack or "")).lower() else "Leinwand ") + str(e)[:120]))
    L.on("websocket", lambda w: fremd.append(w.url))
    L.goto(url, wait_until="domcontentloaded"); L.wait_for_function("window.Reveal&&Reveal.isReady&&Reveal.isReady()", timeout=20000)
    L.wait_for_timeout(300)
    soll("ohne Taste T keine Verbindung", not fremd, str(fremd))
    L.keyboard.press("t"); L.wait_for_function("document.querySelector('#pult-tafel')?.shadowRoot.querySelector('.q svg')", timeout=8000)
    L.wait_for_timeout(200)
    with tempfile.NamedTemporaryFile(suffix=".png") as f:
        for leser in (cv2.QRCodeDetector(), cv2.QRCodeDetectorAruco()):  # der erste verliest sich selten
            L.screenshot(path=f.name); ziel, *_ = leser.detectAndDecode(cv2.imread(f.name))
            if ziel: break
        if bilder: L.screenshot(path=f"{bilder}/{name}-1-code.png")
    soll("QR-Code lesbar", "?pult=1#" in ziel, ziel[:60])
    if not ziel: return False
    T = kt.new_page(); T.on("pageerror", lambda e: fehler.append("Tablet " + str(e)[:120]))
    T.goto(ziel, wait_until="commit"); T.wait_for_function("document.getElementById('lage')?.className=='gut'", timeout=20000)
    T.wait_for_function("(document.getElementById('nr')?.textContent||'').includes('/')", timeout=30000)
    L.wait_for_function("!document.querySelector('#pult-tafel')", timeout=4000)
    gleich = lambda: L.evaluate(LW) == T.evaluate(VS)
    def warten(f, ms=2500):
        ende = time.time() + ms / 1000
        while time.time() < ende:
            if f(): return True
            L.wait_for_timeout(40)
        return bool(f())
    soll("Start synchron", warten(gleich))
    # Blättern am Tablet, mit der Fernbedienung und über die Folienliste
    vorher = L.evaluate(LW); T.tap("#vor"); soll("Tablet blättert Leinwand", warten(lambda: L.evaluate(LW) != vorher and gleich()))
    vorher = L.evaluate(LW); L.keyboard.press("PageDown"); L.wait_for_timeout(150)
    if L.evaluate(LW) == vorher: L.keyboard.press("ArrowRight")
    soll("Tablet folgt Fernbedienung", warten(lambda: L.evaluate(LW) != vorher and gleich()))
    n = T.evaluate("document.querySelectorAll('#liste li').length"); T.tap("#nr"); T.locator("#liste li button").nth(min(6, n - 1)).tap()
    soll("Sprung über Folienliste", warten(lambda: gleich() and T.inner_text("#nr").startswith(f"{min(7, n)} /")), T.inner_text("#nr"))
    T.tap("#zurueck"); soll("Zurück", warten(gleich)); L.wait_for_timeout(900)
    if bilder: T.screenshot(path=f"{bilder}/{name}-2-tablet.png")
    # Zeiger: Mitte eines Elements in der Vorschau muss auf der Leinwand dasselbe Element treffen
    # (unsichtbare Überschriften und Elemente außerhalb der Folie taugen nicht als Ziel)
    wahl = """R=>{const s=R.getSlidesElement().getBoundingClientRect();const l=[...R.getCurrentSlide().querySelectorAll('h1,h2,h3,p,li,td,img,div')];
      return l.findIndex(e=>{const b=e.getBoundingClientRect();return b.width>5&&b.height>3&&b.left>=s.left&&b.right<=s.right&&b.top>=s.top&&b.bottom<=s.bottom&&!e.closest('aside')})}"""
    ort = """(R,i)=>{const e=R.getCurrentSlide().querySelectorAll('h1,h2,h3,p,li,td,img,div')[i],b=e.getBoundingClientRect();return [b.left+b.width/2,b.top+b.height/2]}"""
    J = "document.getElementById('jetzt')"
    i = T.evaluate(f"({wahl})({J}.contentWindow.Reveal)")
    if i >= 0:
        o = T.evaluate(f"(()=>{{const b={J}.getBoundingClientRect();return [b.left,b.top,b.width/{J}.contentWindow.innerWidth]}})()"); c = T.evaluate(f"({ort})({J}.contentWindow.Reveal,{i})")
        T.mouse.move(o[0] + c[0] * o[2], o[1] + c[1] * o[2]); T.mouse.down(); warten(lambda: L.evaluate("+(document.getElementById('pult-zeiger')?.style.opacity||0)") == 1)
        z = None
        while z != (z := L.evaluate(f"({ort})(Reveal,{i})")): L.wait_for_timeout(250)  # Überblendung abwarten
        d = L.evaluate(f"({MITTE})(document.getElementById('pult-zeiger'))")
        ab = ((z[0] - d[0]) ** 2 + (z[1] - d[1]) ** 2) ** .5
        soll("Zeiger trifft", ab < 5, f"{ab:.1f} px daneben"); L.wait_for_timeout(1900)
        soll("ruhender Zeiger bleibt", L.evaluate("document.getElementById('pult-zeiger').style.opacity") == "1")
        if bilder: L.screenshot(path=f"{bilder}/{name}-3-zeiger.png")
        T.mouse.up(); soll("Zeiger verschwindet", warten(lambda: L.evaluate("document.getElementById('pult-zeiger').style.opacity") == "0"))
    # Neu laden auf beiden Seiten
    L.reload(wait_until="domcontentloaded"); L.wait_for_function("window.Reveal&&Reveal.isReady&&Reveal.isReady()", timeout=20000)
    soll("Laptop neu geladen, wieder verbunden", warten(lambda: T.evaluate("document.getElementById('lage').className") == "gut" and gleich(), 9000))
    T.reload(wait_until="commit"); T.wait_for_function("document.getElementById('lage')?.className=='gut'", timeout=20000)
    T.wait_for_function("(document.getElementById('nr')?.textContent||'').includes('/')", timeout=30000); soll("Tablet neu geladen, wieder verbunden", warten(gleich, 5000))
    # Fremdes Tablet mit demselben Code
    X = kt.browser.new_context(**zug).new_page(); X.add_init_script(WORT_VON); X.goto(ziel, wait_until="commit")
    soll("zweites Tablet abgewiesen", warten(lambda: X.evaluate("(e=>!!e&&e.className=='warn'&&e.textContent==wortVon('Schon mit einem anderen Tablet verbunden, am Laptop einen neuen Code holen'))(document.getElementById('lage'))"), 20000)); X.context.close()
    # Taste T mitten im Vortrag: kein Code auf der Leinwand
    L.keyboard.press("t"); L.wait_for_timeout(300)
    soll("Taste T zeigt im Vortrag keinen Code", L.evaluate("(r=>r.querySelector('.q').hidden&&r.querySelector('.l').textContent==wortVon('Tablet verbunden'))(document.querySelector('#pult-tafel').shadowRoot)")); L.keyboard.press("t")
    # Derselbe Link in einem zweiten Tab übernimmt, der erste holt sich den Platz mit einem Tippen zurück
    Y = kt.new_page(); Y.goto(ziel, wait_until="commit"); uebernommen = warten(lambda: T.evaluate("document.getElementById('lage').textContent==wortVon('Läuft in einem anderen Tab, hier tippen zum Übernehmen')"), 20000); Y.close()
    if uebernommen: T.tap("#lage"); T.wait_for_function("document.getElementById('lage')?.className=='gut'&&document.getElementById('nr').textContent.includes('/')", timeout=30000)
    soll("zweiter Tab und zurück", uebernommen and warten(gleich, 5000))
    # Netz am Tablet weg: örtlich weiterblättern, danach wieder der Leinwand folgen
    if a.abriss:
        L.wait_for_timeout(1500)  # die kleine Vorschau zu Ende laden lassen
        kt.set_offline(True); a.abriss_an(); soll("Abriss erkannt", warten(lambda: T.evaluate("document.getElementById('lage').className") == "warn", 9000))
        davor = T.evaluate(VS); T.tap("#zurueck"); T.wait_for_timeout(200); soll("ohne Verbindung blättern die Notizen", T.evaluate(VS) != davor)
        if bilder: T.screenshot(path=f"{bilder}/{name}-4-getrennt.png")
        L.keyboard.press("ArrowRight"); a.abriss_aus()
        kt.set_offline(False); t = time.time(); soll("nach dem Abriss synchron", warten(lambda: T.evaluate("document.getElementById('lage').className") == "gut" and gleich(), 12000), f"nach {time.time()-t:.1f} s")
    soll("keine Skriptfehler", not [f for f in fehler if "Tablet" in f or "Pult" in f], str(fehler[:3]))
    kl.close(); kt.close()
    print(f"{'OK  ' if all(ok) else 'FEHL'} {name} ({sum(ok)}/{len(ok)})", flush=True)
    return all(ok)


if __name__ == "__main__":
    q = argparse.ArgumentParser(); q.add_argument("ordner", nargs="+"); q.add_argument("--bilder"); q.add_argument("--web", action="store_true");
    q.add_argument("--port", type=int, default=8140); q.add_argument("--abriss", action="store_true"); q.add_argument("-a", "--ausfuehrlich", action="store_true")
    a = q.parse_args(); gut = True
    if a.web and a.abriss: q.error("--abriss geht nur lokal")
    if a.bilder: Path(a.bilder).mkdir(parents=True, exist_ok=True)
    with sync_playwright() as pw:
        b = browser(pw)
        for k, o in enumerate(a.ordner):
            p = auth = None
            try:
                if a.web: url, auth = o, os.environ.get("PULT_ZUGANG")
                else:
                    p, url = server_starten(o, a.port + k)
                    # Abriss: den Folienserver anhalten (wie ein eingeschlafenes Netz), dann weiterlaufen lassen
                    a.abriss_an = lambda p=p: os.killpg(p.pid, signal.SIGSTOP); a.abriss_aus = lambda p=p: os.killpg(p.pid, signal.SIGCONT)
                gut &= pruefen(b, o, url, auth, a.bilder)
            except Exception as e:
                gut = False; print(f"FEHL {Path(o).name}: {type(e).__name__} {str(e).splitlines()[0][:160]}", flush=True)
            finally:
                if p: beenden(p)
    sys.exit(0 if gut else 1)
