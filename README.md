<p align="center">
  <img src="fontswap/icons/on-128.png" alt="FontSwap logo" width="88">
</p>

<h1 align="center">FontSwap</h1>

<p align="center">
  A browser extension that forces one font on every webpage, for people who want to read the web in a font they actually like.
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="MIT License"></a>
  <img src="https://img.shields.io/badge/Chrome%20%7C%20Edge%20%7C%20Brave-supported-4285F4?logo=googlechrome&logoColor=white" alt="Chrome, Edge, Brave">
  <img src="https://img.shields.io/badge/Firefox-128%2B-FF7139?logo=firefoxbrowser&logoColor=white" alt="Firefox 128+">
  <img src="https://img.shields.io/badge/Manifest-V3-F7DF1E" alt="Manifest V3">
</p>

<table>
  <tr><th>Before</th><th>After (JetBrains Mono)</th></tr>
  <tr>
    <td><img src="docs/screenshots/fontswap-before.png" alt="A Wikipedia article in its default font"></td>
    <td><img src="docs/screenshots/fontswap-after.png" alt="The same article with every element in JetBrains Mono"></td>
  </tr>
</table>
<p align="center"><sub>Page: Wikipedia, "Typeface", CC BY-SA 4.0.</sub></p>

<p align="center"><img src="docs/screenshots/fontswap-popup.png" alt="The FontSwap popup in the dark and light themes" width="712"></p>

FontSwap overrides the font on every page and iframe from the first paint, with no flash of the old font. JetBrains Mono, Inter, DM Sans and Geist Serif are bundled (so they work even where the browser hides installed fonts, as Brave does), or add any font on your system by name. It keeps headings bold, leaves icon fonts and formulas alone, keeps code in a monospaced font, and makes no network requests.

## Installation

FontSwap is not in the browser stores yet. Get the code with `git clone https://github.com/ImTheRealARB/FontSwap.git` or **Code > Download ZIP**, then:

**Chrome, Edge, Brave, Opera, Vivaldi** (any Chromium browser)

1. Open `chrome://extensions` (`edge://extensions`, `brave://extensions`, ...) and turn on **Developer mode**.
2. Click **Load unpacked** and pick the inner `fontswap` folder, the one containing `manifest.json`.

**Firefox** (128 or newer)

1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on** and pick `fontswap/manifest.json`.

> [!NOTE]
> Firefox removes temporary add-ons when it restarts. To keep FontSwap installed, use Firefox Developer Edition or Nightly with `xpinstall.signatures.required` set to `false` in `about:config`, then zip the *contents* of the `fontswap` folder (so `manifest.json` sits at the top of the zip) and choose **Install Add-on From File** in `about:addons`.

## Usage

Click the toolbar icon to pick a font, a weight (or keep each site's own), italics, ligatures and Bold starts, a reading aid that bolds the first letters of each word. The sample at the top is the title of the page you are on. Changes apply to every open tab instantly. The switch at the bottom turns FontSwap off for one site only. `Alt+Shift+F` toggles it everywhere (click the shortcut in the popup to change it); the icon turns grey where FontSwap is off.

Browsers never let extensions run on their own pages (`chrome://`, `about:`, the extension stores), so FontSwap does nothing there.

<details>
<summary><b>Known limitations</b></summary>

- Bold starts rewrites page text, so apps that keep references to their text (React chat apps, dashboards) can glitch while it is on.
- Geist Serif ships Regular only; the browser synthesises its bold and italic.
- Bold starts works on Latin, Greek and Cyrillic text. Words in other scripts are left whole, because cutting them would break their spelling.
- Consolas and Segoe UI come with Windows. Elsewhere they fall back to a generic font.
- Aptos is not bundled, because its licence forbids redistribution. If you hold a licence, copy its `.ttf` files into `fontswap/fonts/` under the names in `fonts.js`, and it appears in the list.

</details>

## Contributing

Issues and pull requests are welcome. There is no build step: edit the files in `fontswap/`, reload the extension, and run `node --check` on the `.js` files you changed. `npx web-ext lint --source-dir fontswap` checks Firefox compatibility. To add a bundled font, drop its `.ttf` files into `fontswap/fonts/` and add an entry to `FONTS` in `fontswap/fonts.js`. `tools/make_icons.py` regenerates the icons (needs Pillow).

## License

[MIT](LICENSE). The bundled fonts (JetBrains Mono, Inter, DM Sans, Geist Serif) are under the [SIL Open Font License 1.1](fontswap/fonts/OFL.txt), copyright their respective project authors.
