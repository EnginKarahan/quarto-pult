# Instructions for AI assistants

This file is for AI coding assistants that install, adapt or develop this extension for someone. Answer in the person's language. Most
people who use it give talks and do not write code. Explain in plain words what you are doing and which keys they press during a talk.

Identifiers, comments and test output in this repository are in German. Keep that when you change existing files. The interface itself
is translated, see "Language" below.

## What this is about

A reveal.js presentation runs on the laptop and the projector. A tablet, or a second window on the laptop, shows notes, preview and
timer and controls the screen. In the browser this is plain JavaScript without third-party modules, except for `qrcode.js`. The server is
a single TypeScript file for Deno, which comes with Quarto.

| File | Purpose |
|---|---|
| `_extensions/pult/pult.js` | screen (*Leinwand*), tablet, speaker view (*Sprecheransicht*) and preview (*Vorschau*) in one file |
| `_extensions/pult/sprachen.js` | translations of the interface |
| `_extensions/pult/haltepunkte.js` | pauses videos at the seconds given in `data-stops` or `data-halte` |
| `_extensions/pult/qrcode.js` | creates the QR code (third-party, do not change) |
| `_extensions/pult/server.ts` | slide server on the laptop, with `--vermittler` also the relay on the internet |
| `template.qmd`, `beispiel.qmd` | example presentation in English and German, also the basis of the tests |
| `server/` | guide and templates for a relay of your own |
| `tests/` | tests with a real browser |

After `quarto add`, the extension is in the person's project under `_extensions/EnginKarahan/pult/`. In this repository it is under
`_extensions/pult/`.

## Installing

1. Check with `quarto --version` that Quarto 1.4 or later is available.
2. Look at the presentation before you change anything. Back up the `.qmd` file if the folder is not under version control.
3. In the folder of the `.qmd` file, run `quarto add EnginKarahan/quarto-pult --no-prompt`.
4. Add `pult` to `revealjs-plugins` in the header of the `.qmd` file and leave existing entries in place.
5. Render, then start `quarto run _extensions/EnginKarahan/pult/server.ts NAME.html`. With `--no-browser` no window opens, with
   `--port=8200` the search for a free port starts there.
6. Check that `S` opens the speaker view and `T` shows the QR code. The person scans the code themselves.
7. Explain in five sentences at most what to do during the talk.

`quarto use template EnginKarahan/quarto-pult --no-prompt` only works in an empty folder.

If the presentation uses its own Quarto format from an extension, Pult may have to be placed in the `_extensions/` folder of that format
and listed under `revealjs-plugins` in its `_extension.yml`. This is the usual reason when Quarto reports that it cannot find the plugin.

Without Quarto, include `qrcode.js`, `sprachen.js`, `pult.js` and `haltepunkte.js` as scripts in the page. `window.Reveal` has to be
available there.

## Which way fits

Ask where the presentation runs during the talk.

- If it runs from the laptop, no server is needed. Recommend the slide server, and a hotspot of their own if they do not know the Wi-Fi at
  the venue.
- If it runs from a website, the extension alone is enough for the speaker view with `S`. Only the tablet needs a relay as described in
  `server/README.md`. Say beforehand that this takes a Linux server, an address of their own and a certificate.
- Do not set up anything on a server that the person has not explicitly asked for, and back up what you change.

## Language

The interface follows `<meta name="pult-lang">` if present, otherwise the `lang` of the presentation. English steps in where a language or a
text is missing. In `pult.js`, every visible text is written in German inside `wort("…")`, which looks up the translation in
`sprachen.js`.

- To add a language, copy a block in `sprachen.js`, change its two-letter code and translate the right-hand side. Use ’ instead of a
  straight ' and no `<`, because the texts end up in HTML.
- If you add or change a text in `pult.js`, update every block. `tests/texte_test.py` finds missing and leftover entries.
- The messages in the terminal are in `server.ts` inside `sag(…)`, in the order German, English, Turkish, French, Spanish.

## Adapting

Common wishes and where to find them in `pult.js`:

| Wish | Place |
|---|---|
| other keys | `keydown` in `leinwand()` for `S` and `T`, `keydown` in `tablet()` for navigation |
| size and look of the pointer | `zeigen()` |
| pointer colors | the buttons with `data-c` in `tablet()` |
| colors and fonts of the tablet view | `TABLET_STIL()` |
| highlighting in the notes | classes `stichworte`, `anker`, `exakt`, `woertlich` and `regie` in `TABLET_STIL()`, their English names `keywords`, `phrase`, `exact` and `verbatim` are mapped where the notes are copied |
| new buttons | button in `tablet()`, message through `befehl()`, handling in `meldung()` of the screen |

`quarto update extension` overwrites the files of the extension. Keep adaptations somewhere safe, ideally in a fork. If the extension
then has a different path, adjust the line with `STARTEN` in `pult.js`. It holds the command that the panel shows when the slide server is
not running.

## How the parts talk to each other

`pult.js` recognizes its role by the address. Without a suffix the page is the screen, with `?pult=1#ROOM` the tablet, with
`?pult=sprecher` the speaker view and with `?pultvorschau=1` a preview frame.

All messages are small JSON objects with the field `v`.

| Direction | Messages |
|---|---|
| tablet to screen | `vor` (next), `zurueck` (back), `gehe` (go to `h`, `i`, `f`), `schwarz` (black), `zeiger` (pointer `x`, `y`, `c`), `zeigerweg` (pointer gone), `film` (video, action `a`), `puls` (heartbeat) |
| screen to tablet | `stand` (slide, black, video), `puls`, `hinweis` (notice) |
| relay | `hallo` to sign in, `willkommen`, `da` (other side is there), `weg` (gone), `lebt` (alive) |

`x` and `y` are fractions of the slide area, so the dot is in the right place at any screen size. The speaker view uses the same messages
through `postMessage`, without a network.

## What has to stay

- No connection before `T` is pressed.
- A room has exactly one screen and one tablet, and taken places are not given away. On the relay, the name of the room is also the hash
  of the screen's key. Someone who only knows the QR code cannot take over the screen, not even after a restart.
- The slide server delivers files only under its secret path, only known file types and nothing outside the folder.
- The relay accepts only websites listed in `PULT_HERKUNFT`, listens on `127.0.0.1` by default and logs no content.
- Videos never play in the preview, otherwise the sound would be heard twice.
- Messages from the network never go into `innerHTML` unchecked.
- Credentials and server addresses of your own do not belong in the repository. `*.env` is excluded.

## Testing

The tests need Quarto, Python and a browser for Playwright.

```bash
pip install playwright opencv-python
playwright install chromium

mkdir -p /tmp/pult-test && cp -r _extensions template.qmd example.* /tmp/pult-test/
(cd /tmp/pult-test && quarto render template.qmd --output index.html)

python3 tests/server_test.py
python3 tests/pult_test.py /tmp/pult-test --abriss
python3 tests/sprecher_test.py /tmp/pult-test --film --tablet
python3 tests/film_test.py /tmp/pult-test
python3 tests/texte_test.py /tmp/pult-test
```

`pult_test.py` reads the QR code from a screenshot, connects a second browser window as the tablet and checks navigation, pointer,
reloading and loss of connection. The tests are written for Linux and macOS. On Windows, the parts using `os.killpg` do not run.

Do not claim that a change works before these tests have passed. Only the person can check how it behaves on their real tablet. Tell them
what to try there.

## When something does not work

| Sign | Cause and remedy |
|---|---|
| Tablet does not open the page | The devices are not on the same network, or the Wi-Fi keeps them apart. Use a hotspot, try "Other network" on the panel, check the firewall |
| "This presentation exists only on this laptop" | Opened with a double click or with `quarto preview`. Start the slide server |
| "No relay is configured for this website" | `<meta name="pult-relay">` is missing, see `server/README.md` |
| Relay answers 403 | The address of the website is missing in `PULT_HERKUNFT` or spelled differently, for example without `www` |
| Video does not start from the tablet | The browser wants one click into the presentation on the laptop, after that it works |
| Pointer is hidden behind a full-screen video | Do not use the video's own full-screen button, make the video large on the slide instead |
| A key does nothing | The focus is in an input field, or another plugin uses the key |
