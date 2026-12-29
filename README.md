# Pult

A Quarto extension that lets you run a reveal.js presentation from a tablet. The tablet shows your speaker notes, the next slide and
a timer. Touching the slide preview puts a dot of light on the screen, like a laser pointer. Videos can be started, paused and
scrubbed from the tablet as well. The same view is available as a window on your laptop, controlled by mouse. *Pult* is German for
*lectern*.

*[Deutsche Fassung](README.de.md)*

![On the left the screen with the dot of light, on the right the tablet with preview, notes and buttons](bilder/en-screen-and-tablet.jpg)

This is a pre-release. It is tested automatically with Quarto 1.4 and 1.11 in Chromium on Linux. Please try it with your own laptop
and tablet before you give a talk.

## What you need

| Feature | Requires |
|---|---|
| Speaker view on the laptop, key `S` | only Quarto |
| Tablet on the same Wi-Fi or on the laptop's hotspot, key `T` | only Quarto |
| Tablet for a presentation hosted on a website, key `T` | a small server of your own, see [server/README.md](server/README.md) |

## Installing

You need [Quarto](https://quarto.org) 1.4 or later.

To start a new presentation from an example:

```bash
quarto use template EnginKarahan/quarto-pult
```

To add Pult to an existing presentation, run this in the folder of your `.qmd` file:

```bash
quarto add EnginKarahan/quarto-pult
```

Then list it in the header of your `.qmd` file and render again:

```yaml
format: revealjs
revealjs-plugins:
  - pult
```

To update later, run `quarto update extension EnginKarahan/quarto-pult`.

## Giving a talk

Start the presentation with the included slide server, in the folder of the presentation:

```bash
quarto render slides.qmd
quarto run _extensions/EnginKarahan/pult/server.ts slides.html
```

Your browser opens the presentation.

- `S` opens the speaker view. Keep that window on the laptop and put the presentation on the projector.
- `T` shows a QR code. Scan it with the tablet and you are connected. Laptop and tablet have to be on the same network. Many guest
  networks keep devices apart, in which case a hotspot from the laptop or a phone helps.

If the Windows firewall asks, allow access for private networks. Without HTTPS a browser cannot keep the tablet's screen on, so set a
longer screen timeout in the tablet's settings beforehand.

![Speaker view with preview, active pointer and highlighted notes](bilder/en-speaker-view.jpg)

| On the tablet | |
|---|---|
| "Next" and "Back", or swiping across the notes | moves the slides. Keyboard and presenter remote on the laptop keep working |
| Touching the preview | colored dot in the same place on the screen, gone when you lift your finger |
| Slide number at the top left | list of all slides |
| "Black" | turns the screen dark and back |
| Timer | tap to start and pause |

| In the speaker view on the laptop | |
|---|---|
| Pointer | press "Pointer off", pick a color, click the preview or press `L`. It then follows the mouse. `Esc` turns it off |
| Keys | arrow keys and space move the slides, `B` turns the screen black, `Home` and `End` jump |
| `Shift` + `S` in the presentation | opens the original reveal.js speaker view |

Opening the file with a double click or using `quarto preview` is not enough for the tablet, that takes the slide server. If you open
the file with a double click, `S` shows the original speaker view.

## Language

The interface follows the language of the presentation (`lang: en`). It is available in English, German, Turkish, French and Spanish.
All other languages get English. You can also set the language yourself, for example if you want an English interface for a talk in
another language:

```yaml
include-in-header:
  text: |
    <meta name="pult-lang" content="en">
```

Adding a language takes one new block in `_extensions/pult/sprachen.js`. Corrections to the translations are welcome.

## Notes and videos

Write notes in `::: notes` as usual. You can highlight parts of them.

| Syntax | Effect |
|---|---|
| `::: {.keywords}` | blue card with keywords |
| `[phrase]{.phrase}` | yellow, something to hold on to while speaking |
| `[71 percent]{.exact}` | red, has to be said exactly like this |
| `[whole sentence]{.verbatim}` | red background, read word for word |
| paragraph starting with "Cue" | smaller and set apart |

Videos need nothing special. With `data-stops`, a video pauses by itself at the given seconds.

````markdown
```{=html}
<video controls preload="auto" src="video.mp4" data-stops="15,25"></video>
```
````

## Setting it up with your own AI assistant

If you work with an AI coding assistant, it can do the setup for you. [AGENTS.md](AGENTS.md) contains what it needs to know. Copy and
adapt these prompts.

### Install

```text
Add the Quarto extension https://github.com/EnginKarahan/quarto-pult to my presentation. First read
https://raw.githubusercontent.com/EnginKarahan/quarto-pult/main/AGENTS.md and follow it.
My presentation is in [folder]. Afterwards, explain in plain words how I start it when I give my talk.
```

### Adapt

```text
I use the Quarto extension https://github.com/EnginKarahan/quarto-pult. First read
https://raw.githubusercontent.com/EnginKarahan/quarto-pult/main/AGENTS.md. When I give a talk, it bothers me that [description].
I would like [wish]. Make suggestions first and change something once I have decided.
```

### Your own server for presentations on the web

```text
My presentations are on [website]. I want to control them there with a tablet. Read
https://raw.githubusercontent.com/EnginKarahan/quarto-pult/main/AGENTS.md and the guide in the server folder.
Before you set anything up, tell me what I need and what it costs.
```

## Privacy and limits

With reveal.js, speaker notes are always part of the HTML source. If your presentation is public on the web, anyone can read them
there, with or without this extension.

The QR code is valid for a single tablet, any other is turned away. Still, someone on the same network who has the code can reach the
files of the presentation. Scan it before the audience arrives, and keep only files in the folder that the audience could see if it
came to that. The slide server delivers web pages, images, video, audio, fonts, PDF and text files, including data as CSV or JSON. It
does not hand out hidden files or other types such as `.qmd`.

The presentation opens no connection until you press `T`. There is no telemetry, no account, no hosted service and no CDN. A
presentation on a website connects only to the relay you configure yourself.

## Origin, contributions and license

The code was written together with an AI coding assistant. It is available under the [MIT license](LICENSE) without any warranty. Bug
reports are welcome, but I cannot promise support.

The QR code is generated with `qrcode.js` by Kazuhiko Arase (MIT license). "QR Code" is a registered trademark of DENSO WAVE
INCORPORATED.
