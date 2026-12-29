#!/usr/bin/env python3
"""Prüft Vermittler und Folienserver ohne Browserfenster: ./server_test.py (startet beides lokal, Ports 8960 und 8961)."""
import base64, hashlib, json, os, subprocess, sys, tempfile, time, urllib.error, urllib.request
from pathlib import Path
from pult_test import SERVER, beenden, server_starten
from ws import WS, kennung

P, ok = 8960, []
def soll(was, wert, z=""): ok.append(bool(wert)); print(f"  {'ok  ' if wert else 'FEHL'} {was} {z}", flush=True)
def abdruck(s): return base64.urlsafe_b64encode(hashlib.sha256(s.encode()).digest()[:16]).decode().rstrip("=")

def vermittler():
    p = subprocess.Popen(["quarto", "run", str(SERVER), "--vermittler"], env=dict(os.environ, PULT_HERKUNFT="http://probe.test", PULT_PORT=str(P)),
                         stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
    for _ in range(80):
        try: urllib.request.urlopen(f"http://127.0.0.1:{P}/gesund", timeout=1); return p
        except OSError: time.sleep(.1)
    beenden(p); raise SystemExit("Vermittler startet nicht")

def hallo(rolle, raum, schluessel, **mehr):
    w = WS("127.0.0.1", P); w.send(dict(v="hallo", raum=raum, rolle=rolle, schluessel=schluessel, **mehr))
    a = w.recv(2); return w, json.loads(a) if a else None

def http(url, **k):
    try:
        with urllib.request.urlopen(urllib.request.Request(url, **k), timeout=5) as a: return a.status, a.read()
    except urllib.error.HTTPError as e: return e.code, b""

p = vermittler()
try:
    soll("fremde Herkunft abgewiesen", WS("127.0.0.1", P, origin="https://fremd.test").status == 403)
    kl, kt = kennung(), kennung(); raum = abdruck(kl)
    T, a = hallo("tablet", raum, kt); soll("Tablet ohne Laptop: Raum unbekannt", a is None and T.zu[0] == 4004)
    L, a = hallo("leinwand", raum, kl); soll("Laptop angemeldet", a and a["da"] is False)
    T, a = hallo("tablet", raum, kt); soll("Tablet angemeldet", a == {"v": "willkommen", "da": True}, str(a))
    da = json.loads(L.recv()); soll("Laptop erfährt den Abdruck des Tablets", da == {"v": "da", "tablet": abdruck(kt)})
    X, a = hallo("tablet", raum, kennung()); soll("zweites Tablet abgewiesen", a is None and X.zu[0] == 4001)
    X, a = hallo("leinwand", raum, kennung()); soll("fremder Laptop abgewiesen", a is None and X.zu[0] == 4002)
    L.send({"v": "stand", "h": 3}); soll("Stand kommt an", json.loads(T.recv())["h"] == 3)
    for unsinn in ("null", "[]", "{kaputt", '"x"'): L.send(unsinn)
    L.send({"v": "stand", "h": 4}); soll("Unsinn stört nicht", [json.loads(x).get("h") for x in T.alle(.4)][-1] == 4)
    # 60 Zeigerpunkte je Sekunde (das Tablet schickt höchstens 30) dürfen keinen Befehl kosten
    for i in range(480):
        T.send({"v": "zeiger", "x": .5, "y": .5})
        if i % 48 == 0: T.send({"v": "vor"})
        time.sleep(1 / 60)
    soll("kein Befehl geht unter", sum('"vor"' in x for x in L.alle(.5)) == 10)
    # Neustart: Wer nur den QR-Code kennt, darf keinen der beiden Plätze bekommen
    beenden(p); p = vermittler()
    X, a = hallo("leinwand", raum, kennung()); soll("nach Neustart: Laptop-Platz nicht zu übernehmen", a is None and X.zu[0] == 4002)
    X, a = hallo("tablet", raum, kennung()); soll("nach Neustart: Tablet-Platz ohne Laptop nicht zu haben", a is None and X.zu[0] == 4004)
    L, a = hallo("leinwand", raum, kl, tablet=abdruck(kt)); X, b = hallo("tablet", raum, kennung())
    soll("nach Neustart: Tablet-Platz bleibt reserviert", a and b is None and X.zu[0] == 4001)
    T, a = hallo("tablet", raum, kt); soll("nach Neustart: eigenes Tablet wieder da", a and a["da"])
    # Raumgrenze: verlassene Räume sperren niemanden aus, laufende bleiben
    for _ in range(520): k = kennung(); w, a = hallo("leinwand", abdruck(k), k); w.close()
    k = kennung(); N, a = hallo("leinwand", abdruck(k), k); soll("neuer Vortrag trotz 520 verlassener Räume", a, str(N.zu))
    L.alle(.2); T.send({"v": "vor"}); soll("laufender Vortrag unberührt", L.recv() == '{"v": "vor"}')
finally: beenden(p)

with tempfile.TemporaryDirectory() as d:
    o = Path(d, "vortrag"); o.mkdir(); Path(d, "geheim.txt").write_text("x"); (o / "index.html").write_text("Folien"); (o / "film.mp4").write_bytes(bytes(range(256)))
    (o / "quelle.qmd").write_text("x"); (o / ".env").write_text("x"); (o / "verweis.txt").symlink_to(Path(d, "geheim.txt"))
    p, url = server_starten(str(o), P + 1); wurzel = url.rsplit("/", 1)[0]; ohne = url.split("/p-")[0]
    try:
        soll("Folien mit geheimem Pfad", http(url) == (200, b"Folien"))
        soll("ohne geheimen Pfad nichts", {http(ohne + x)[0] for x in ("/", "/index.html", "/ws", "/pult-info")} == {404})
        soll("nichts außer Vortragsdateien", {http(wurzel + x)[0] for x in ("/quelle.qmd", "/.env", "/verweis.txt", "/../geheim.txt", "/%2e%2e/geheim.txt", "/..%2fgeheim.txt", "/%00")} == {404})
        soll("Teilanfrage für Filme", http(wurzel + "/film.mp4", headers={"Range": "bytes=10-13"}) == (206, bytes([10, 11, 12, 13])))
        soll("kein Schreiben", http(url, data=b"x")[0] == 405)
    finally: beenden(p)
print(f"{'OK  ' if all(ok) else 'FEHL'} Server ({sum(ok)}/{len(ok)})"); sys.exit(0 if all(ok) else 1)
