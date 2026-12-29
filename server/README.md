# Your own relay for presentations on the web

*[Deutsche Fassung](README.de.md)*

You only need this if you show presentations on your own website and want to connect the tablet there over the internet. The speaker
view on the laptop and the connection over Wi-Fi or a hotspot work without any server.

The relay is a small program on a Linux server. It passes short messages between laptop and tablet, such as the slide number or the
position of the pointer. Slides and notes do not go through it, the tablet loads them from your website. The relay writes nothing to
disk and logs no content.

You need a Linux server with systemd and Nginx, an address such as `pult.example.org` that points to it, and a TLS certificate for that
address, for example from Let's Encrypt.

## Setup

1. Install [Deno](https://deno.com) on the server and copy it to `/opt/pult/deno`. Then add the program and its settings.

   ```bash
   sudo mkdir -p /opt/pult
   sudo cp "$(command -v deno)" /opt/pult/deno
   sudo cp _extensions/pult/server.ts /opt/pult/server.ts
   sudo cp server/pult.env.beispiel /opt/pult/pult.env
   ```

2. In `/opt/pult/pult.env`, set `PULT_HERKUNFT` (German for *origin*) to the website your presentations come from. The relay turns all
   others away.

3. Start the service.

   ```bash
   sudo cp server/pult-vermittler.service /etc/systemd/system/
   sudo systemctl daemon-reload
   sudo systemctl enable --now pult-vermittler
   curl http://127.0.0.1:8095/gesund
   ```

   The last line answers `ok`.

4. Get the certificate, put `server/nginx.conf` with your own address at `/etc/nginx/conf.d/pult.conf`, check it with `nginx -t` and
   reload Nginx. `https://pult.example.org/gesund` now answers `ok` as well.

5. Add the address to your presentation and render it again.

   ```yaml
   include-in-header:
     text: |
       <meta name="pult-relay" content="wss://pult.example.org/ws">
   ```

If the presentation on your website is password-protected, the browser on the tablet asks for the password too.

If your website restricts connections with a Content Security Policy, `connect-src` has to allow `wss://pult.example.org`.

## Limits

The relay accepts at most 500 rooms and 1000 connections at a time. After a restart, laptop and tablet reconnect by themselves.
