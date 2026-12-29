# Eigener Vermittler für Präsentationen im Internet

*[English version](README.md)*

Diesen Teil braucht nur, wer Präsentationen auf einer eigenen Website zeigt und das Tablet dort über das Internet verbinden
will. Für die Sprecheransicht am Laptop und für den Weg über WLAN oder Hotspot ist kein Server nötig.

Der Vermittler ist ein kleines Programm auf einem Linux-Server. Es reicht kurze Meldungen zwischen Laptop und Tablet weiter,
etwa die Foliennummer oder die Lage des Zeigers. Folien und Notizen gehen nicht darüber, die lädt das Tablet selbst von der
Website. Der Vermittler schreibt nichts auf die Platte und protokolliert keine Inhalte.

Gebraucht werden ein Linux-Server mit systemd und Nginx, eine Adresse wie `pult.example.org`, die auf ihn zeigt, und ein
TLS-Zertifikat dafür, zum Beispiel von Let's Encrypt.

## Einrichten

1. [Deno](https://deno.com) auf dem Server installieren und nach `/opt/pult/deno` kopieren. Danach das Programm und die
   Einstellungen dazulegen.

   ```bash
   sudo mkdir -p /opt/pult
   sudo cp "$(command -v deno)" /opt/pult/deno
   sudo cp _extensions/pult/server.ts /opt/pult/server.ts
   sudo cp server/pult.env.beispiel /opt/pult/pult.env
   ```

2. In `/opt/pult/pult.env` die eigene Website eintragen, von der die Präsentationen kommen. Alle anderen weist der Vermittler ab.

3. Den Dienst starten.

   ```bash
   sudo cp server/pult-vermittler.service /etc/systemd/system/
   sudo systemctl daemon-reload
   sudo systemctl enable --now pult-vermittler
   curl http://127.0.0.1:8095/gesund
   ```

   Die letzte Zeile antwortet mit `ok`.

4. Das Zertifikat holen, `server/nginx.conf` mit der eigenen Adresse nach `/etc/nginx/conf.d/pult.conf` legen, mit `nginx -t`
   prüfen und Nginx neu laden. `https://pult.example.org/gesund` antwortet jetzt ebenfalls mit `ok`.

5. Die Adresse in der Präsentation eintragen und neu rendern.

   ```yaml
   include-in-header:
     text: |
       <meta name="pult-relay" content="wss://pult.example.org/ws">
   ```

Ist die Präsentation auf der Website mit einem Passwort geschützt, fragt der Browser am Tablet ebenfalls danach.

Schränkt die Website Verbindungen über eine Content Security Policy ein, muss `connect-src` die Adresse
`wss://pult.example.org` erlauben.

## Grenzen

Der Vermittler nimmt höchstens 500 Räume und 1000 Verbindungen gleichzeitig an. Nach einem Neustart verbinden sich Laptop und
Tablet von selbst wieder.
