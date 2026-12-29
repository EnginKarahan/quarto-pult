# Pult

Quarto-Erweiterung, mit der sich eine reveal.js-Präsentation vom Tablet aus steuern lässt. Das Tablet zeigt die Notizen, die
nächste Folie und eine Uhr. Ein Finger auf der Vorschau setzt einen Lichtpunkt auf die Leinwand, wie ein Laserpointer. Auch Filme
lassen sich vom Tablet aus starten, anhalten und spulen. Dieselbe Ansicht gibt es als Fenster am Laptop, dort mit der Maus.

*[English version](README.md)*

![Links die Leinwand mit dem Lichtpunkt, rechts das Tablet mit Vorschau, Notizen und Knöpfen](bilder/de-leinwand-und-tablet.jpg)

Das ist eine Vorabversion. Getestet ist sie automatisiert mit Quarto 1.4 und 1.11 in Chromium unter Linux. Vor einem Vortrag bitte
mit dem eigenen Laptop und dem eigenen Tablet ausprobieren.

## Was wofür nötig ist

| Funktion | Nötig ist |
|---|---|
| Sprecheransicht am Laptop, Taste `S` | nur Quarto |
| Tablet im selben WLAN oder im Hotspot des Laptops, Taste `T` | nur Quarto |
| Tablet bei einer Präsentation auf einer Website, Taste `T` | ein eigener kleiner Server, siehe [server/README.de.md](server/README.de.md) |

## Einbauen

Gebraucht wird [Quarto](https://quarto.org) ab Version 1.4.

Neu anfangen, mit einer Beispielpräsentation zum Ausprobieren.

```bash
quarto use template EnginKarahan/quarto-pult
```

Dabei liegt auch `beispiel.qmd`, dieselbe Präsentation auf Deutsch.

In eine vorhandene Präsentation einbauen, im Ordner der `.qmd`-Datei.

```bash
quarto add EnginKarahan/quarto-pult
```

Danach oben in der `.qmd`-Datei ergänzen und die Präsentation neu rendern.

```yaml
format: revealjs
revealjs-plugins:
  - pult
```

Eine neue Fassung holt später `quarto update extension EnginKarahan/quarto-pult`.

## Vortragen

Die Präsentation über den mitgelieferten Folienserver starten, im Ordner der Präsentation.

```bash
quarto render vortrag.qmd
quarto run _extensions/EnginKarahan/pult/server.ts vortrag.html
```

Der Browser öffnet die Präsentation.

- `S` öffnet die Sprecheransicht. Das Fenster bleibt auf dem Bildschirm des Laptops, die Präsentation kommt auf den Beamer.
- `T` zeigt einen QR-Code. Das Tablet scannt ihn und ist verbunden. Laptop und Tablet müssen dafür im selben Netz sein. In vielen
  Gäste-WLANs dürfen Geräte nicht miteinander sprechen, dann hilft der Hotspot des Laptops oder eines Handys.

Fragt die Firewall unter Windows nach, den Zugriff für private Netze erlauben. Der Bildschirm des Tablets geht auf diesem Weg nach
der eingestellten Zeit aus, deshalb vorher in den Einstellungen des Tablets eine längere Zeit wählen.

![Sprecheransicht mit Vorschau, eingeschaltetem Zeiger und farbig markierten Notizen](bilder/de-sprecheransicht.jpg)

| Am Tablet | |
|---|---|
| „Weiter“ und „Zurück“ oder Wischen über die Notizen | blättert die Leinwand. Tastatur und Fernbedienung am Laptop gehen weiterhin |
| Finger auf die Vorschau | farbiger Punkt an derselben Stelle auf der Leinwand, beim Loslassen verschwindet er |
| Foliennummer oben links | Liste aller Folien zum Springen |
| „Schwarz“ | Leinwand dunkel und wieder hell |
| Uhr | Antippen startet und hält an |

| In der Sprecheransicht am Laptop | |
|---|---|
| Zeiger | „Zeiger aus“ drücken, eine Farbe wählen, in die Vorschau klicken oder `L`. Er folgt dann der Maus. `Esc` schaltet ihn ab |
| Tasten | Pfeile und Leertaste blättern, `B` macht schwarz, `Pos1` und `Ende` springen |
| `Umschalt` + `S` in der Präsentation | öffnet die ursprüngliche Speaker View von reveal.js |

Per Doppelklick geöffnete Dateien und `quarto preview` reichen für das Tablet nicht, dafür braucht es den Folienserver. Bei einer
per Doppelklick geöffneten Datei erscheint mit `S` die ursprüngliche Speaker View.

## Sprache

Die Oberfläche richtet sich nach der Sprache der Präsentation (`lang: de`). Es gibt sie auf Deutsch, Englisch, Türkisch,
Französisch und Spanisch, bei allen anderen Sprachen erscheint sie auf Englisch. Wer einen englischen Vortrag hält und trotzdem
deutsche Knöpfe möchte, legt die Sprache fest.

```yaml
include-in-header:
  text: |
    <meta name="pult-lang" content="de">
```

Weitere Sprachen brauchen nur einen neuen Block in `_extensions/pult/sprachen.js`. Verbesserungen an den Übersetzungen sind willkommen.

## Notizen und Filme

Notizen stehen wie gewohnt in `::: notes`. Darin lassen sich Stellen markieren.

| Schreibweise | Wirkung |
|---|---|
| `::: {.stichworte}` | blaue Karte mit Stichworten |
| `[Wendung]{.anker}` | gelb, zum Festhalten beim Sprechen |
| `[71 Prozent]{.exakt}` | rot, muss genau so fallen |
| `[ganzer Satz]{.woertlich}` | rot hinterlegt, wörtlich sprechen |
| Absatz beginnt mit „Regie“ | kleiner und abgesetzt |

Filme brauchen nichts Besonderes. Mit `data-halte` hält ein Film an den genannten Sekunden von selbst an.

````markdown
```{=html}
<video controls preload="auto" src="film.mp4" data-halte="15,25"></video>
```
````

## Mit dem eigenen KI-Assistenten einrichten und anpassen

Wer mit einem KI-Programmierassistenten arbeitet, kann ihm die Einrichtung überlassen. In [AGENTS.md](AGENTS.md) steht, was er
dafür wissen muss. Diese Aufträge lassen sich kopieren und anpassen.

### Einbauen lassen

```text
Baue die Quarto-Erweiterung https://github.com/EnginKarahan/quarto-pult in meine Präsentation ein. Lies zuerst
https://raw.githubusercontent.com/EnginKarahan/quarto-pult/main/AGENTS.md und halte dich daran.
Meine Präsentation liegt in [Ordner]. Erkläre mir danach in einfachen Worten, wie ich sie beim Vortrag starte.
```

### Anpassen lassen

```text
Ich benutze die Quarto-Erweiterung https://github.com/EnginKarahan/quarto-pult. Lies zuerst
https://raw.githubusercontent.com/EnginKarahan/quarto-pult/main/AGENTS.md. Beim Vortragen stört mich, dass [Beschreibung].
Ich hätte gern [Wunsch]. Mach mir erst Vorschläge und ändere etwas, wenn ich mich entschieden habe.
```

### Eigener Server für Präsentationen im Internet

```text
Meine Präsentationen liegen auf [Website]. Ich möchte sie dort mit dem Tablet steuern. Lies
https://raw.githubusercontent.com/EnginKarahan/quarto-pult/main/AGENTS.md und die Anleitung im Ordner server.
Sag mir zuerst, was ich dafür brauche und was es kostet, bevor du etwas einrichtest.
```

## Gut zu wissen

Notizen stehen bei reveal.js immer im Quelltext der HTML-Datei. Liegt die Präsentation offen im Internet, kann sie dort jeder lesen,
mit und ohne diese Erweiterung.

Der QR-Code gilt für ein einziges Tablet, jedes weitere wird abgewiesen. Wer im selben Netz ist und den Code hat, kommt aber an die
Dateien der Präsentation. Am besten den Code vor dem Einlass scannen und im Ordner nur liegen lassen, was das Publikum notfalls sehen
dürfte. Der Folienserver liefert Webseiten, Bilder, Filme, Ton, Schriften, PDF und Textdateien aus, auch Daten als CSV oder JSON.
Versteckte Dateien und andere Dateiarten wie `.qmd` gibt er nicht heraus.

Solange niemand `T` drückt, baut die Präsentation keine Verbindung auf. Die Erweiterung sendet nichts an mich oder an Dritte.

## Entstehung, Beiträge und Lizenz

Der Code ist zusammen mit einem KI-Programmierassistenten entstanden. Er steht unter der [MIT-Lizenz](LICENSE), darf also benutzt,
verändert und weitergegeben werden, solange der Urheberhinweis erhalten bleibt. Eine Gewähr gibt es nicht. Fehlerberichte sind
willkommen, eine Betreuung kann ich allerdings nicht zusagen.

Der QR-Code entsteht mit `qrcode.js` von Kazuhiko Arase (MIT-Lizenz). „QR Code“ ist eine eingetragene Marke von DENSO WAVE
INCORPORATED.
