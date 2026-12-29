// Pult: verbindet eine reveal.js-Präsentation auf dem Laptop mit dem Tablet.
//
// 1. Folienserver für den Vortrag ohne Internet (im Ordner der Präsentation):
//      quarto run _extensions/EnginKarahan/pult/server.ts vortrag.html
//    Laptop und Tablet müssen im selben Netz sein, etwa im Hotspot des Laptops.
// 2. Vermittler im Internet, für Präsentationen auf einer Website (Betrieb siehe server/):
//      deno run --allow-net --allow-env server.ts --vermittler
//
// Der Vermittler reicht nur kurze Meldungen weiter (Foliennummer, Zeigerposition, Film an/aus). Er speichert nichts auf
// der Platte und protokolliert keine Inhalte. Ein Raum hat genau einen Laptop und ein Tablet. Der Name des Raums ist der
// Abdruck des Schlüssels, den nur der Laptop hat. Das Tablet belegt seinen Platz mit einem eigenen Schlüssel, ein zweites
// wird abgewiesen. Nach einem Neustart nennt der Laptop den Abdruck seines Tablets, der Platz bleibt also vergeben.

/** Ausgaben im Terminal in der Sprache des Rechners. Reihenfolge: Deutsch, Englisch, Türkisch, Französisch, Spanisch. */
const SPRACHE = ["de", "en", "tr", "fr", "es"].indexOf((navigator.language ?? "en").slice(0, 2).toLowerCase());
const sag = (de: string, en: string, ...weitere: string[]): string => [de, en, ...weitere][SPRACHE] ?? en;

type Rolle = "leinwand" | "tablet";
interface Platz { schluessel: string; socket: WebSocket | null }
interface Raum { leinwand?: Platz; tablet?: Platz; tabletAbdruck?: string; zuletzt: number }

const KENNUNG = /^[A-Za-z0-9_-]{22}$/;
const MAX_ZEICHEN = 4096;
const MAX_RAEUME = 500;
const MAX_VERBINDUNGEN = 1000;
const RAUM_LEER_MS = 60 * 60 * 1000;
const RAUM_UNBENUTZT_MS = 2 * 60 * 1000; // nie ein Tablet gesehen
const raeume = new Map<string, Raum>();
let verbindungen = 0;
let streng = false; // nur im Internet: der Raum muss zum Schlüssel des Laptops passen

const andere = (r: Rolle): Rolle => r === "leinwand" ? "tablet" : "leinwand";

function senden(s: WebSocket | null | undefined, text: string, entbehrlich = false): void {
  if (!s || s.readyState !== WebSocket.OPEN) return;
  if (entbehrlich && s.bufferedAmount > 32768) return; // langsame Leitung: Zeigerpunkte auslassen statt stauen
  s.send(text);
}

async function abdruck(s: string): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
  return btoa(String.fromCharCode(...h.slice(0, 16))).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

/** Verwirft den ältesten Raum ohne Verbindung, damit verlassene Räume niemanden aussperren. */
function platzSchaffen(): boolean {
  let name: string | null = null, zeit = Infinity;
  for (const [n, r] of raeume) if (!r.leinwand?.socket && !r.tablet?.socket && r.zuletzt < zeit) { name = n; zeit = r.zuletzt; }
  return name !== null && raeume.delete(name);
}

function verbinden(anfrage: Request): Response {
  if (verbindungen >= MAX_VERBINDUNGEN) return new Response("voll", { status: 503 });
  const { socket, response } = Deno.upgradeWebSocket(anfrage, { idleTimeout: 30 });
  let raum: Raum | null = null;
  let rolle: Rolle = "tablet";
  let guthaben = 300;
  let gezaehlt = Date.now();
  let gemeldet = false;
  verbindungen++;
  const frist = setTimeout(() => { if (!raum) socket.close(4000, "keine Anmeldung"); }, 5000);

  async function anmelden(m: Record<string, unknown>): Promise<void> {
    const { raum: name, schluessel } = m;
    if (typeof name !== "string" || typeof schluessel !== "string" || !KENNUNG.test(name) || !KENNUNG.test(schluessel) ||
      (m.rolle !== "leinwand" && m.rolle !== "tablet")) {
      return socket.close(4002, "ungültige Anmeldung");
    }
    const eigener = await abdruck(schluessel);
    if (socket.readyState !== WebSocket.OPEN) return;
    rolle = m.rolle;
    if (streng && rolle === "leinwand" && eigener !== name) return socket.close(4002, "ungültige Anmeldung");
    let r = raeume.get(name);
    if (!r) {
      if (rolle === "tablet") return socket.close(4004, "Raum unbekannt");
      if (raeume.size >= MAX_RAEUME && !platzSchaffen()) return socket.close(4003, "zu viele Räume");
      r = { zuletzt: Date.now() };
      raeume.set(name, r);
    }
    const platz = r[rolle];
    if (platz && platz.schluessel !== schluessel) return socket.close(4001, "Platz belegt");
    if (rolle === "tablet") {
      if (r.tabletAbdruck && r.tabletAbdruck !== eigener) return socket.close(4001, "Platz belegt");
      r.tabletAbdruck = eigener;
    } else if (!r.tabletAbdruck && typeof m.tablet === "string" && KENNUNG.test(m.tablet)) r.tabletAbdruck = m.tablet;
    const alt = platz?.socket;
    r[rolle] = { schluessel, socket };
    if (alt && alt !== socket) try { alt.close(4005, "ersetzt"); } catch { /* war schon zu */ }
    raum = r;
    r.zuletzt = Date.now();
    clearTimeout(frist);
    const drueben = r[andere(rolle)]?.socket;
    const da = drueben?.readyState === WebSocket.OPEN;
    const tablet = r.tabletAbdruck;
    senden(socket, JSON.stringify(rolle === "leinwand" ? { v: "willkommen", da, tablet } : { v: "willkommen", da }));
    senden(drueben, JSON.stringify(rolle === "tablet" ? { v: "da", tablet } : { v: "da" }));
  }

  socket.onmessage = (e) => {
    if (typeof e.data !== "string" || e.data.length > MAX_ZEICHEN) return socket.close(4002, "Meldung zu groß");
    const jetzt = Date.now();
    guthaben = Math.min(300, guthaben + (jetzt - gezaehlt) * 0.15);
    gezaehlt = jetzt;
    if (guthaben < 1) return;
    guthaben--;
    let m: Record<string, unknown>;
    try { m = JSON.parse(e.data); } catch { return; }
    if (!m || typeof m.v !== "string") return;
    if (!raum) { if (m.v === "hallo" && !gemeldet) { gemeldet = true; anmelden(m); } return; }
    raum.zuletzt = jetzt;
    if (m.v === "lebt") return senden(socket, '{"v":"lebt"}');
    senden(raum[andere(rolle)]?.socket, e.data, m.v === "zeiger");
  };
  socket.onclose = () => {
    clearTimeout(frist);
    verbindungen--;
    if (!raum || raum[rolle]?.socket !== socket) return;
    raum[rolle]!.socket = null;
    senden(raum[andere(rolle)]?.socket, '{"v":"weg"}');
  };
  socket.onerror = () => {};
  return response;
}

setInterval(() => {
  const jetzt = Date.now();
  for (const [name, r] of raeume) {
    if (!r.leinwand?.socket && !r.tablet?.socket && jetzt - r.zuletzt > (r.tabletAbdruck ? RAUM_LEER_MS : RAUM_UNBENUTZT_MS)) raeume.delete(name);
  }
}, 60_000);

// ---------------------------------------------------------------------------------------------- Vermittler im Internet

function vermittler(): void {
  streng = true;
  const herkunft = new Set((Deno.env.get("PULT_HERKUNFT") ?? "").split(",").map((s) => s.trim()).filter(Boolean));
  if (!herkunft.size) { console.error(sag("PULT_HERKUNFT fehlt (erlaubte Websites, durch Komma getrennt)", "PULT_HERKUNFT is missing (allowed websites, separated by commas)")); Deno.exit(2); }
  const hostname = Deno.env.get("PULT_HOST") ?? "127.0.0.1";
  const port = Number(Deno.env.get("PULT_PORT") ?? "8095");
  Deno.serve({ hostname, port, onListen: () => console.log(sag("Vermittler läuft auf", "Relay is running on") + ` ${hostname}:${port}`) }, (a) => {
    const pfad = new URL(a.url).pathname;
    if (pfad === "/gesund") return new Response("ok\n");
    if (pfad !== "/ws" || a.headers.get("upgrade")?.toLowerCase() !== "websocket") return new Response("", { status: 404 });
    if (!herkunft.has(a.headers.get("origin") ?? "")) return new Response("", { status: 403 });
    return verbinden(a);
  });
}

// ---------------------------------------------------------------------------------------------- Folienserver am Laptop

const TYPEN: Record<string, string> = {
  html: "text/html; charset=utf-8", css: "text/css; charset=utf-8", js: "text/javascript; charset=utf-8",
  mjs: "text/javascript; charset=utf-8", json: "application/json", svg: "image/svg+xml", png: "image/png",
  jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", avif: "image/avif", ico: "image/x-icon",
  mp4: "video/mp4", m4v: "video/mp4", webm: "video/webm", mov: "video/quicktime", mp3: "audio/mpeg", m4a: "audio/mp4",
  wav: "audio/wav", ogg: "audio/ogg", vtt: "text/vtt; charset=utf-8", pdf: "application/pdf", woff: "font/woff",
  woff2: "font/woff2", ttf: "font/ttf", otf: "font/otf", txt: "text/plain; charset=utf-8", csv: "text/csv; charset=utf-8",
};

/** Liefert Dateien samt Teilanfragen (Range), ohne die man in Filmen nicht springen kann. Unbekannte Dateiarten gibt es nicht. */
async function datei(wurzel: string, pfad: string, a: Request): Promise<Response> {
  const nichts = () => new Response(sag("Nicht gefunden\n", "Not found\n"), { status: 404 });
  if (a.method !== "GET" && a.method !== "HEAD") return new Response("", { status: 405 });
  let teile: string[];
  try { teile = pfad.split("/").map(decodeURIComponent).filter(Boolean); } catch { return nichts(); }
  if (!teile.length || teile.some((t) => t.startsWith(".") || /[\\/\0:]/.test(t))) return nichts();
  const typ = TYPEN[teile.at(-1)!.split(".").pop()!.toLowerCase()];
  if (!typ) return nichts();
  let echt: string, groesse: number;
  try {
    echt = await Deno.realPath([wurzel, ...teile].join("/"));
    const s = await Deno.stat(echt);
    if (!s.isFile) return nichts();
    groesse = s.size;
  } catch { return nichts(); }
  const grenze = wurzel.endsWith(SEP) ? wurzel : wurzel + SEP;
  if (!echt.startsWith(grenze)) return nichts();
  const kopf = new Headers({ "content-type": typ, "accept-ranges": "bytes", "cache-control": "no-cache", "referrer-policy": "no-referrer" });
  let von = 0, bis = groesse - 1, status = 200;
  const m = /^bytes=(\d*)-(\d*)$/.exec(a.headers.get("range") ?? "");
  if (m && (m[1] || m[2])) {
    if (m[1]) { von = Number(m[1]); if (m[2]) bis = Math.min(bis, Number(m[2])); } else von = Math.max(0, groesse - Number(m[2]));
    if (von > bis) return new Response("", { status: 416, headers: { "content-range": `bytes */${groesse}` } });
    status = 206;
    kopf.set("content-range", `bytes ${von}-${bis}/${groesse}`);
  }
  kopf.set("content-length", String(Math.max(0, bis - von + 1)));
  if (a.method === "HEAD" || groesse === 0) return new Response(null, { status, headers: kopf });
  const f = await Deno.open(echt, { read: true });
  await f.seek(von, Deno.SeekMode.Start);
  let rest = bis - von + 1;
  const strom = new ReadableStream<Uint8Array>({
    async pull(c) {
      try {
        const b = new Uint8Array(Math.min(65536, rest));
        const n = rest > 0 ? await f.read(b) : null;
        if (!n) { f.close(); c.close(); return; }
        rest -= n;
        c.enqueue(b.subarray(0, n));
      } catch (fehler) { try { f.close(); } catch { /* schon zu */ } c.error(fehler); }
    },
    cancel() { try { f.close(); } catch { /* schon zu */ } },
  });
  return new Response(strom, { status, headers: kopf });
}

const SEP = Deno.build.os === "windows" ? "\\" : "/";

/** Adressen, unter denen ein Tablet den Laptop erreichen kann, WLAN zuerst, ohne Docker, VPN und Ähnliches. */
function netze(): string[] {
  const fremd = /^(lo|docker|br-|veth|virbr|tailscale|tun|wg|utun|zt|vmnet|vEthernet|Loopback|VMware|VirtualBox)/i;
  const wlan = (n: string) => /^(wl|ap|wi-?fi|wlan|en0|drahtlos)/i.test(n) ? 0 : 1;
  return Deno.networkInterfaces()
    .filter((n) => n.family === "IPv4" && !fremd.test(n.name) && !n.address.startsWith("127.") && !n.address.startsWith("169.254."))
    .sort((a, b) => wlan(a.name) - wlan(b.name)).map((n) => n.address);
}

function oeffnen(url: string): void {
  const [befehl, ...rest] = Deno.build.os === "windows" ? ["rundll32", "url.dll,FileProtocolHandler", url]
    : Deno.build.os === "darwin" ? ["open", url] : ["xdg-open", url];
  try { new Deno.Command(befehl, { args: rest, stdout: "null", stderr: "null", stdin: "null" }).spawn().unref(); }
  catch { /* dann öffnet man die Adresse von Hand */ }
}

async function folienserver(args: string[]): Promise<void> {
  const ohneBrowser = args.includes("--ohne-browser") || args.includes("--no-browser");
  const portWunsch = Number(args.find((x) => x.startsWith("--port="))?.slice(7) ?? "8123");
  let name = args.find((x) => !x.startsWith("--"));
  if (!name) {
    const html = [...Deno.readDirSync(".")].filter((d) => d.isFile && d.name.endsWith(".html")).map((d) => d.name);
    if (html.length !== 1) {
      console.error(html.length ? sag("Welche Präsentation? Es gibt", "Which presentation? Found", "Hangi sunum? Bulunanlar:", "Quelle présentation ? Trouvées :", "¿Qué presentación? Encontradas:") + " " + html.join(", ")
        : sag("Hier liegt keine gerenderte Präsentation (.html).", "There is no rendered presentation (.html) here.",
          "Burada oluşturulmuş bir sunum (.html) yok.", "Il n’y a pas de présentation générée (.html) ici.", "Aquí no hay ninguna presentación generada (.html)."));
      console.error(sag("Aufruf:", "Usage:", "Kullanım:", "Utilisation :", "Uso:") + " quarto run _extensions/EnginKarahan/pult/server.ts vortrag.html");
      Deno.exit(2);
    }
    name = html[0];
  }
  name = name.replace(/\.qmd$/, ".html").replaceAll("\\", "/");
  let voll: string;
  try { voll = await Deno.realPath(name); }
  catch { console.error(name + sag(" gibt es nicht, erst mit „quarto render“ erzeugen.", " does not exist, create it with `quarto render` first.",
    " bulunamadı, önce `quarto render` ile oluşturun.", " n’existe pas, générez-la d’abord avec `quarto render`.", " no existe, genérela primero con `quarto render`.")); Deno.exit(2); }
  const ordner = await Deno.realPath(voll.slice(0, voll.lastIndexOf(SEP)) || SEP);
  const seite = encodeURIComponent(voll.slice(voll.lastIndexOf(SEP) + 1));
  // Geheimer Pfad: Ohne ihn bekommt im selben Netz niemand die Folien oder Notizen zu sehen
  const zeichen = "abcdefghijkmnpqrstuvwxyz23456789";
  const pfad = "p-" + [...crypto.getRandomValues(new Uint8Array(16))].map((z) => zeichen[z % 32]).join("");

  let port = portWunsch;
  const antwort = async (a: Request, info: Deno.ServeHandlerInfo): Promise<Response> => {
    const u = new URL(a.url);
    const lokal = ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes((info.remoteAddr as Deno.NetAddr).hostname);
    if (!u.pathname.startsWith(`/${pfad}/`)) return new Response(sag("Nicht gefunden\n", "Not found\n"), { status: 404 });
    const rest = u.pathname.slice(pfad.length + 2);
    if (rest === "ws") {
      if (a.headers.get("upgrade")?.toLowerCase() !== "websocket") return new Response("", { status: 404 });
      if (a.headers.get("origin") !== `http://${a.headers.get("host")}`) return new Response("", { status: 403 });
      return verbinden(a);
    }
    if (rest === "pult-info") {
      if (!lokal) return new Response("", { status: 403 });
      return Response.json({ adressen: netze().map((ip) => `http://${ip}:${port}/${pfad}/`) });
    }
    return await datei(ordner, rest, a);
  };
  for (;; port++) {
    try { Deno.serve({ hostname: "0.0.0.0", port, onListen() {} }, antwort); break; }
    catch (fehler) { if (!(fehler instanceof Deno.errors.AddrInUse) || port > portWunsch + 20) throw fehler; }
  }
  const url = `http://localhost:${port}/${pfad}/${seite}`;
  console.log(sag("\nPräsentation:  ", "\nPresentation:  ", "\nSunum:         ", "\nPrésentation : ", "\nPresentación:  ") + url);
  console.log(sag("Tablet:        ", "Tablet:        ", "Tablet:        ", "Tablette :     ", "Tableta:       ") + (netze().length
    ? sag("in der Präsentation die Taste T drücken und den QR-Code scannen, Netz ", "press T in the presentation and scan the QR code, network ",
      "sunumda T tuşuna basın ve QR kodunu okutun, ağ ", "appuyez sur T dans la présentation et scannez le QR code, réseau ",
      "pulse T en la presentación y escanee el código QR, red ") + netze().join(", ")
    : sag("Der Laptop ist in keinem Netz. Hotspot einschalten oder WLAN verbinden, dann Taste T.",
      "The laptop is not on any network. Turn on a hotspot or connect to Wi-Fi, then press T.",
      "Dizüstü bilgisayar hiçbir ağa bağlı değil. Kişisel erişim noktasını açın veya Wi-Fi’ye bağlanın, sonra T’ye basın.",
      "L’ordinateur n’est connecté à aucun réseau. Activez un partage de connexion ou le Wi-Fi, puis appuyez sur T.",
      "El portátil no está conectado a ninguna red. Active un punto de acceso o conéctese a una wifi y pulse T.")));
  console.log(sag("Beenden:       Strg+C\n", "Quit:          Ctrl+C\n", "Çıkış:         Ctrl+C\n", "Quitter :      Ctrl+C\n", "Salir:         Ctrl+C\n"));
  if (!ohneBrowser) oeffnen(url);
}

if (Deno.args.includes("--vermittler")) vermittler();
else await folienserver([...Deno.args]);
