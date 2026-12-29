# Anweisungen für KI-Assistenten

Diese Datei richtet sich an KI-Programmierassistenten, die die Erweiterung für jemanden einbauen, anpassen oder weiterentwickeln.
Antworte in der Sprache der Person. Die meisten, die das hier benutzen, halten Vorträge und programmieren nicht. Erkläre deshalb in
einfachen Worten, was du tust und was sie beim Vortrag drücken müssen.

## Worum es geht

Eine reveal.js-Präsentation läuft auf dem Laptop und dem Beamer. Ein Tablet oder ein zweites Fenster am Laptop zeigt Notizen,
Vorschau und Uhr und steuert die Leinwand. Im Browser ist das reines JavaScript ohne Bausteine von Dritten, mit Ausnahme von
`qrcode.js`. Der Server ist eine einzelne TypeScript-Datei für Deno, das Quarto mitbringt.

| Datei | Aufgabe |
|---|---|
| `_extensions/pult/pult.js` | Leinwand, Tablet, Sprecheransicht und Vorschau in einer Datei |
| `_extensions/pult/haltepunkte.js` | hält Filme an den Sekunden aus `data-halte` an |
| `_extensions/pult/qrcode.js` | erzeugt den QR-Code (fremder Code, nicht ändern) |
| `_extensions/pult/server.ts` | Folienserver am Laptop, mit `--vermittler` auch der Vermittler im Internet |
| `template.qmd` | Beispielpräsentation, zugleich Grundlage der Tests |
| `server/` | Anleitung und Vorlagen für einen eigenen Vermittler |
| `tests/` | Tests mit echtem Browser |

Nach `quarto add` liegt die Erweiterung im Projekt der Person unter `_extensions/EnginKarahan/pult/`, in diesem Repo unter
`_extensions/pult/`.

## Einbauen

1. Prüfe mit `quarto --version`, ob Quarto ab 1.4 vorhanden ist.
2. Sieh dir die Präsentation an, bevor du etwas änderst. Lege von der `.qmd`-Datei eine Sicherung an, falls der Ordner nicht unter
   Versionsverwaltung steht.
3. Führe im Ordner der `.qmd`-Datei `quarto add EnginKarahan/quarto-pult --no-prompt` aus.
4. Trage im Kopf der `.qmd`-Datei `pult` unter `revealjs-plugins` ein und lass vorhandene Einträge stehen.
5. Rendere und starte `quarto run _extensions/EnginKarahan/pult/server.ts NAME.html`. Mit `--ohne-browser` öffnet sich kein Fenster,
   mit `--port=8200` beginnt die Suche nach einem freien Port dort.
6. Prüfe, dass `S` die Sprecheransicht öffnet und `T` den QR-Code zeigt. Den Code scannt die Person selbst.
7. Erkläre ihr den Ablauf beim Vortrag in höchstens fünf Sätzen.

Bringt die Präsentation ein eigenes Quarto-Format als Erweiterung mit, muss das Pult eventuell in dessen Ordner unter `_extensions/`
liegen und in dessen `_extension.yml` unter `revealjs-plugins` stehen. Meldet Quarto, dass es das Plugin nicht findet, liegt es meist
daran.

Ohne Quarto genügt es, `qrcode.js`, `pult.js` und `haltepunkte.js` als Skripte in die Seite aufzunehmen. `window.Reveal` muss dort
erreichbar sein.

## Welcher Weg passt

Frage nach, wo die Präsentation beim Vortrag läuft.

- Läuft sie vom Laptop, braucht es keinen Server. Empfiehl den Folienserver und den eigenen Hotspot, wenn das WLAN am Ort unbekannt ist.
- Läuft sie von einer Website, genügt für die Sprecheransicht mit `S` ebenfalls die Erweiterung. Nur das Tablet braucht dort einen
  eigenen Vermittler nach `server/ANLEITUNG.md`. Weise vorher darauf hin, dass dafür ein Linux-Server, eine eigene Adresse und ein
  Zertifikat nötig sind.
- Richte auf einem Server nichts ein, was die Person nicht ausdrücklich beauftragt hat, und sichere vorher, was du änderst.

## Anpassen

Kleine Wünsche und die passende Stelle in `pult.js`:

| Wunsch | Stelle |
|---|---|
| andere Tasten | `keydown` in `leinwand()` für `S` und `T`, `keydown` in `tablet()` für das Blättern |
| Größe und Aussehen des Zeigers | `zeigen()` |
| Zeigerfarben | die Knöpfe mit `data-c` in `tablet()` |
| Farben und Schrift der Tablet-Ansicht | `TABLET_STIL()` |
| Markierungen in den Notizen | die Klassen `stichworte`, `anker`, `exakt`, `woertlich` und `regie` in `TABLET_STIL()` |
| andere Sprache | alle Texte stehen in `pult.js`, dazu die Ausgaben in `server.ts`. Die Tests suchen nach einigen dieser Texte |
| neue Knöpfe | Knopf in `tablet()`, Meldung über `befehl()`, Empfang in `meldung()` der Leinwand |

`quarto update extension` überschreibt die Dateien der Erweiterung. Halte Anpassungen deshalb fest, am besten in einem eigenen Fork.
Liegt die Erweiterung dann unter einem anderen Pfad, passe in `pult.js` die Zeile mit `STARTEN` an. Diesen Befehl nennt die Tafel,
wenn der Folienserver nicht läuft.

## Wie die Teile miteinander sprechen

`pult.js` erkennt seine Rolle an der Adresse. Ohne Zusatz ist die Seite die Leinwand, mit `?pult=1#RAUM` das Tablet, mit
`?pult=sprecher` die Sprecheransicht und mit `?pultvorschau=1` ein Vorschaurahmen.

Alle Meldungen sind kleine JSON-Objekte mit dem Feld `v`.

| Richtung | Meldungen |
|---|---|
| Tablet an Leinwand | `vor`, `zurueck`, `gehe` (`h`, `i`, `f`), `schwarz`, `zeiger` (`x`, `y`, `c`), `zeigerweg`, `film` (`a`), `puls` |
| Leinwand an Tablet | `stand` (Folie, Schwarz, Film), `puls`, `hinweis` |
| Vermittler | `hallo` zur Anmeldung, `willkommen`, `da`, `weg`, `lebt` |

`x` und `y` sind Anteile an der Folienfläche, damit der Punkt bei jeder Bildschirmgröße stimmt. Die Sprecheransicht benutzt dieselben
Meldungen über `postMessage`, ohne Netz.

## Was erhalten bleiben muss

- Vor dem Druck auf `T` entsteht keine Verbindung.
- Ein Raum hat genau eine Leinwand und ein Tablet, belegte Plätze werden nicht neu vergeben. Beim Vermittler im Internet ist der Name
  des Raums zudem der Abdruck des Schlüssels der Leinwand. Wer nur den QR-Code kennt, kann sie auch nach einem Neustart nicht
  übernehmen.
- Der Folienserver liefert nur unter seinem geheimen Pfad aus, nur bekannte Dateiarten und nichts außerhalb des Ordners.
- Der Vermittler nimmt nur Websites aus `PULT_HERKUNFT` an, lauscht in der Voreinstellung nur auf `127.0.0.1` und schreibt keine Inhalte in Protokolle.
- Filme laufen nie in der Vorschau, sonst käme der Ton doppelt.
- Meldungen aus dem Netz landen nie ungeprüft in `innerHTML`.
- Zugangsdaten und eigene Serveradressen gehören nicht ins Repo. `*.env` ist ausgeschlossen.

## Prüfen

Die Tests brauchen Quarto, Python und einen Browser für Playwright.

```bash
pip install playwright opencv-python
playwright install chromium

mkdir -p /tmp/pult-probe && cp -r _extensions template.qmd beispielfilm.* /tmp/pult-probe/
(cd /tmp/pult-probe && quarto render template.qmd --output index.html)

python3 tests/server_test.py
python3 tests/pult_test.py /tmp/pult-probe --abriss
python3 tests/sprecher_test.py /tmp/pult-probe --film --tablet
python3 tests/film_test.py /tmp/pult-probe
```

`pult_test.py` liest den QR-Code vom Bild, verbindet ein zweites Browserfenster als Tablet und prüft Blättern, Zeiger, Neuladen und
Verbindungsabbruch. Der Test ist für Linux und macOS geschrieben, unter Windows laufen die Teile mit `os.killpg` nicht.

Behaupte nach einer Änderung nicht, dass sie funktioniert, bevor diese Tests durchgelaufen sind. Das Verhalten auf dem echten Tablet
kann nur die Person selbst prüfen. Sag ihr, was sie dort ausprobieren soll.

## Wenn etwas nicht geht

| Zeichen | Ursache und Abhilfe |
|---|---|
| Tablet öffnet die Seite nicht | Geräte sind nicht im selben Netz oder das WLAN trennt sie. Hotspot nehmen, auf der Tafel „Anderes Netz“ versuchen, Firewall prüfen |
| „Diese Präsentation liegt nur auf diesem Laptop“ | Präsentation per Doppelklick oder mit `quarto preview` geöffnet. Folienserver starten |
| „Für diese Website ist kein Vermittler eingetragen“ | `<meta name="pult-vermittler">` fehlt, siehe `server/ANLEITUNG.md` |
| Vermittler antwortet mit 403 | Adresse der Website fehlt in `PULT_HERKUNFT` oder ist anders geschrieben, etwa ohne `www` |
| Film startet nicht vom Tablet | Der Browser verlangt einen Klick in die Präsentation am Laptop, danach geht es |
| Zeiger ist über einem Film im Vollbild unsichtbar | Den Vollbildknopf des Films nicht benutzen, sondern den Film auf der Folie groß anlegen |
| Taste ohne Wirkung | Fokus liegt in einem Eingabefeld oder ein anderes Plugin belegt die Taste |
