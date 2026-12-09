<div align="center">

<img src="fontswap/icons/on-128.png" alt="FontSwap logo" width="96">

# FontSwap

**A Chrome and Brave extension that forces one font on every webpage, for people who read the web in a font they actually like.**

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![Platform](https://img.shields.io/badge/platform-Chrome%20%7C%20Brave-4285F4)
![Built with](https://img.shields.io/badge/built%20with-JavaScript%20(Manifest%20V3)-F7DF1E)

[Features](#features) · [Install](#install) · [Usage](#usage) · [How it works](#how-it-works) · [FAQ](#faq)

</div>


<table>
  <tr><th>Before</th><th>After (JetBrains Mono)</th></tr>
  <tr>
    <td><img src="docs/screenshots/fontswap-before.png" alt="A Wikipedia article in its default font"></td>
    <td><img src="docs/screenshots/fontswap-after.png" alt="The same article with every element in JetBrains Mono"></td>
  </tr>
</table>
<p align="center"><sub>Page: Wikipedia, "Typeface", CC BY-SA 4.0.</sub></p>

## Why

Every site picks its own font, and most of them pick badly for long reading. Changing it by hand means a custom stylesheet per site. Brave also blocks pages from seeing most installed fonts, so a font you installed often will not show up. FontSwap applies one font everywhere, and ships the font files inside the extension so it works in Brave too.

## Features

- **One font everywhere.** Overrides the font on every page and every iframe from the first paint, so there is no flash of the old font.
- **Bundled fonts.** JetBrains Mono (default), DM Sans, Inter and Geist Serif ship inside the extension, plus Consolas, Segoe UI and Georgia if your system has them.
- **Any other font.** Type the name of a font installed on your computer into the popup and press Enter.
- **Weight control.** Keep each site's own weights, or force one of the weights the chosen font really has. Bold text and headings stay bold.
- **Italic and ligature switches.** Force italics, or turn off ligatures such as `=>` and `!=`.
- **Bold starts.** An optional reading aid that bolds the first letters of every word. Off by default.
- **Live updates.** Changes apply to every open tab at once, with no reload.
- **Keyboard toggle.** Alt+Shift+F turns FontSwap on and off. The toolbar icon changes colour to show the state.
- **No network access.** Settings stay in your browser. The extension makes no web requests.

## Install

FontSwap is not on the Chrome Web Store. Load it as an unpacked extension.

Prerequisites: Chrome, Brave or another Chromium browser that supports Manifest V3 (Chrome 88 or newer).

```powershell
git clone https://github.com/ImTheRealARB/FontSwap.git
```

1. Open `chrome://extensions` (or `brave://extensions`).
2. Turn on **Developer mode**.
3. Click **Load unpacked** and choose the inner `fontswap` folder (the one that contains `manifest.json`), not the repo root.
4. Pin the FontSwap icon to the toolbar.

After you pull new changes, click the reload button on the extension card. Open tabs are updated automatically.

## Usage

Click the toolbar icon to open the panel.

| Control | What it does |
| --- | --- |
| Master switch | Turns the forced font on or off. |
| Font list | Pick a font. Each name is drawn in its own font. |
| Custom font box | Type the name of an installed font, press Enter. |
| Weight chips | Pick a weight, or "site" to keep each page's own. Only real weights of the font are listed. |
| Italic | Forces italic text. |
| Ligatures | On by default. Off removes ligatures such as `=>`. |
| Bold starts | Bolds the first letters of each word. Off by default. |

Changing any style while FontSwap is off turns it back on. Only the master switch and the shortcut turn it off.

The shortcut can be changed at `chrome://extensions/shortcuts`.

Default settings:

| Setting | Default |
| --- | --- |
| Font | JetBrains Mono |
| Weight | site |
| Italic | off |
| Ligatures | on |
| Bold starts | off |

## How it works

```mermaid
flowchart LR
  P[Popup] -->|saves settings| S[(chrome.storage.local)]
  K[Alt+Shift+F] --> B[Background worker]
  B -->|flips enabled| S
  S -->|onChanged| C[content.js in every tab]
  S -->|onChanged| B
  B -->|swaps icon| I[Toolbar icon]
  C -->|injects style tag| W[Web page]
```

`content.js` runs in every page and iframe at `document_start`. It injects one `<style>` tag that sets `font-family` with `!important`, so it beats the site's own rules. Icon fonts and SVG are skipped, otherwise icons turn into words.

Brave blocks pages from using most locally installed fonts. So the bundled fonts load as web fonts under the name "FontSwap <font>" through `web_accessible_resources`. Other fonts are used by their installed name.

`fonts.js` is the single shared catalog (fonts, weights, defaults). It is loaded by the content script, the background worker and the popup.

Bold starts swaps each text node for a small wrapper element and keeps the original node so it can be restored exactly. A `MutationObserver` handles content added later.

## Project structure

```
fontswap/              the extension (load this folder unpacked)
  manifest.json        Manifest V3 manifest, permissions, shortcut
  fonts.js             shared font catalog and defaults
  content.js           injects the font style and Bold starts into pages
  background.js        shortcut, icon on/off, re-injection after updates
  popup.html, popup.js the settings panel
  fonts/               bundled .ttf files and OFL.txt
  icons/               toolbar icons, on and off
tools/make_icons.py    regenerates the icons with Pillow
```

To add a bundled font: copy its `.ttf` files into `fontswap/fonts/` and add an entry to `FONTS` in `fontswap/fonts.js` with its real weights.

## Limitations

- Bold starts rewrites page text. Sites that hold references to their text, such as React chat apps and dashboards, can glitch while it is on.
- Geist Serif ships Regular only, so its bold and italic are synthesised by the browser.
- Consolas and Segoe UI come with Windows. On other systems they fall back to a generic monospace font.
- Aptos is listed in the font list but its files are not in this repository (see the FAQ).
- Not tested on Firefox or Safari.

## FAQ

**Why is the Aptos font missing?**
Aptos is a Microsoft font under a licence that does not allow redistribution, so the files are not in this repo. If you hold a licence, copy the Aptos `.ttf` files into `fontswap/fonts/` using the file names listed in `fontswap/fonts.js`.

**Why do icons on some sites still look normal?**
That is on purpose. Elements that look like icon fonts (`i`, `svg`, classes containing `icon`, `fa-` and similar) are skipped.

**Does it work on `chrome://` pages and the Web Store?**
No. Browsers do not let extensions run there.

**Does FontSwap collect any data?**
No. Settings are stored with `chrome.storage.local` and nothing leaves your browser.

**Why does it ask for access to all sites?**
To apply the font on every page, and to re-inject itself into open tabs after an update.

## Contributing

Issues and pull requests are welcome. There is no build step: edit the files in `fontswap/`, reload the extension, and check with `node --check fontswap/content.js` (and the other `.js` files). To rebuild the icons, run `python tools/make_icons.py` (needs Pillow, Georgia Bold and JetBrains Mono Bold installed on Windows).

## License

MIT. See [LICENSE](LICENSE).

Third-party notices: the bundled fonts are licensed under the SIL Open Font License 1.1. See [fontswap/fonts/OFL.txt](fontswap/fonts/OFL.txt).

| Font | Copyright |
| --- | --- |
| JetBrains Mono | 2020 The JetBrains Mono Project Authors |
| Inter | 2016 The Inter Project Authors |
| DM Sans | 2014 The DM Sans Project Authors |
| Geist Serif | 2026 The Geist Project Authors |

## Acknowledgements

Thanks to the teams behind JetBrains Mono, Inter, DM Sans and Geist.
