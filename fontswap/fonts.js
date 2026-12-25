// fonts.js is the one shared catalog. It's loaded by all three parts of the
// extension, so the font list, weights and defaults live in exactly one place:
//   - content.js (listed before it in manifest.json "content_scripts")
//   - background.js (via importScripts)
//   - popup.html (via <script src>)
// It only defines constants and pure helpers; it does nothing on its own.

// Saved settings and their defaults.
//   weight: "site" keeps each page's own weights, or a number string like "500".
//   boldStarts: the reading aid that bolds the first part of every word.
//   customFonts: installed fonts you added by name, so they stay in the list
//                after you pick another one.
//   offSites: host names ("github.com") where FontSwap leaves the page alone.
const DEFAULTS = {
  enabled: true, font: "JetBrains Mono", weight: "site",
  italic: false, ligatures: true, boldStarts: false,
  customFonts: [], offSites: []
};

// Human names for numeric weights, shown in the popup.
const WEIGHT_NAMES = {
  100: "Thin", 200: "ExtraLight", 300: "Light", 400: "Regular", 500: "Medium",
  600: "SemiBold", 700: "Bold", 800: "ExtraBold", 900: "Black"
};

// The preset fonts.
//   weights: the real weights this font has. Only these are offered, because a
//            missing weight silently renders as the nearest one.
//   files:   present only for fonts shipped in fonts/ ("bundled"). Each entry is
//            [file, weight, style]. Why bundle: Brave's fingerprinting protection
//            blocks non-standard installed fonts on web pages, but not web fonts.
//            Fonts without `files` are used by their installed name.
//   fallback: the generic family used for characters the font doesn't have, so
//            a missing symbol in Georgia comes from a serif, not a typewriter.
const FONTS = [
  {
    name: "JetBrains Mono", fallback: "monospace", weights: [400, 500, 600, 700],
    files: [
      ["JetBrainsMono-Regular.ttf", 400, "normal"], ["JetBrainsMono-Italic.ttf", 400, "italic"],
      ["JetBrainsMono-Medium.ttf", 500, "normal"], ["JetBrainsMono-SemiBold.ttf", 600, "normal"],
      ["JetBrainsMono-Bold.ttf", 700, "normal"], ["JetBrainsMono-BoldItalic.ttf", 700, "italic"]
    ]
  },
  {
    // DM Sans is a variable font: one file holds every weight. The weight
    // "100 1000" is a range telling the browser to use this file for any weight
    // in that span. We still only offer Light to ExtraBold in the popup.
    name: "DM Sans", fallback: "sans-serif", weights: [300, 400, 500, 600, 700, 800],
    files: [
      ["DMSans.ttf", "100 1000", "normal"],
      ["DMSans-Italic.ttf", "100 1000", "italic"]
    ]
  },
  {
    name: "Inter", fallback: "sans-serif", weights: [400, 500, 600, 700],
    files: [
      ["Inter-Regular.ttf", 400, "normal"], ["Inter-Italic.ttf", 400, "italic"],
      ["Inter-Medium.ttf", 500, "normal"], ["Inter-SemiBold.ttf", 600, "normal"],
      ["Inter-Bold.ttf", 700, "normal"], ["Inter-BoldItalic.ttf", 700, "italic"]
    ]
  },
  {
    // optional: Aptos may not be redistributed, so its files are missing from a
    // fresh download. The popup then leaves it out of the list.
    name: "Aptos", optional: true, fallback: "sans-serif", weights: [300, 400, 600, 700],
    files: [
      ["Aptos-Light.ttf", 300, "normal"],
      ["Aptos.ttf", 400, "normal"], ["Aptos-Italic.ttf", 400, "italic"],
      ["Aptos-SemiBold.ttf", 600, "normal"], ["Aptos-SemiBold-Italic.ttf", 600, "italic"],
      ["Aptos-Bold.ttf", 700, "normal"], ["Aptos-Bold-Italic.ttf", 700, "italic"]
    ]
  },
  {
    // Only Regular ships so far, so the browser fakes bold and italic.
    name: "Geist Serif", fallback: "serif", weights: [400],
    files: [["GeistSerif-Regular.ttf", 400, "normal"]]
  },
  // System fonts that ship with Windows (allowed by Brave).
  { name: "Consolas", fallback: "monospace", weights: [400, 700] },
  { name: "Segoe UI", fallback: "sans-serif", weights: [300, 400, 600, 700] },
  { name: "Georgia", fallback: "serif", weights: [400, 700] }
];

// A font typed into the custom box: we can't know its weights, but every font
// has Regular, and the browser can fake Bold.
const CUSTOM_WEIGHTS = [400, 700];

// Upper and lower case don't matter in a font name, so typing "inter" finds
// our bundled Inter instead of looking for an installed copy.
function findFont(name) {
  const wanted = name.toLowerCase();
  return FONTS.find((f) => f.name.toLowerCase() === wanted);
}

function weightsFor(name) {
  const f = findFont(name);
  return f ? f.weights : CUSTOM_WEIGHTS;
}

// A font name typed by the user goes inside "quotes" in our CSS. A quote or a
// backslash in the name would end the string early, and the browser would then
// throw the whole rule away. A backslash in front makes them plain characters.
function cssString(text) {
  return `"${text.replace(/["\\]/g, "\\$&").replace(/[\n\r\f]/g, " ")}"`;
}

// For a bundled font, declare it under its own name ("FontSwap Aptos") so the
// page uses our file and never a (possibly blocked) installed copy.
// Returns the font-family value to use in CSS, the generic fallback for
// characters it lacks, and the @font-face rules to inject.
function fontFaces(name) {
  const f = findFont(name);
  const fallback = f ? f.fallback : "sans-serif";
  if (!f || !f.files) return { family: cssString(name), fallback, css: "" };
  const family = cssString(`FontSwap ${f.name}`);
  const css = f.files.map(([file, weight, style]) =>
    `@font-face { font-family: ${family}; src: url("${chrome.runtime.getURL("fonts/" + file)}"); ` +
    `font-weight: ${weight}; font-style: ${style}; }`
  ).join(" ");
  return { family, fallback, css };
}

// The font code gets when the chosen one is not monospaced.
const CODE_FONT = "JetBrains Mono";

// Monospaced means every letter is equally wide, which is what lines code up in
// columns. We know it for the fonts in our list. For a font you added we measure
// a narrow and a wide letter. If the browser hides that font, this measures the
// sans-serif stand-in, which is also what the page would show, so the answer is
// still right.
function isMonospaced(name) {
  const f = findFont(name);
  if (f) return f.fallback === "monospace";
  const pen = document.createElement("canvas").getContext("2d");
  pen.font = `100px ${cssString(name)}, sans-serif`;
  return Math.abs(pen.measureText("i").width - pen.measureText("M").width) < 1;
}

// ---------------------------------------------------------------------------
// "Bold word starts": which words, and how much of each.
// ---------------------------------------------------------------------------

// Only alphabets whose letters stand side by side. In Hindi, Kannada, Arabic
// and many other scripts neighbouring letters join into one shape, so cutting
// a word in two breaks its spelling on screen (a vowel sign loses its letter).
// Those words are left whole.
const SPLITTABLE = "\\p{Script=Latin}\\p{Script=Greek}\\p{Script=Cyrillic}";

// A word: a letter, then letters, combining marks (accents typed as a separate
// character) or apostrophes.
const WORD_RE = new RegExp(`[${SPLITTABLE}][${SPLITTABLE}\\p{M}'\u2019]*`, "gu");

// "Does this text have any such word?" A separate pattern because a "g" (find
// all) one remembers where it stopped, and the next search would start there.
const HAS_WORD_RE = new RegExp(`[${SPLITTABLE}]`, "u");

// One letter as the reader sees it: the letter plus any marks sitting on it.
const LETTER_RE = /[\p{L}'\u2019]\p{M}*/gu;

// How much of the word to bold, as a position to cut the string at. Short words
// get one letter; longer ones about 40%, so the eye has an anchor without the
// whole page turning bold. "reading" becomes "rea|ding".
function boldLength(word) {
  const letters = word.match(LETTER_RE);
  const count = letters.length <= 3 ? 1 : Math.ceil(letters.length * 0.4);
  return letters.slice(0, count).join("").length;
}

// Fill `box` with `text`, putting each word's start in its own `tag` element.
// Shared by the page (content.js) and the popup's sample, so they always match.
function fillBolded(box, text, tag) {
  const parts = [];
  let last = 0;
  for (const match of text.matchAll(WORD_RE)) {
    const word = match[0];
    const cut = boldLength(word);
    const start = document.createElement(tag);
    start.textContent = word.slice(0, cut);
    // Text between words (spaces, punctuation, numbers) stays as it is.
    parts.push(text.slice(last, match.index), start, word.slice(cut));
    last = match.index + word.length;
  }
  parts.push(text.slice(last));
  // Empty strings would leave empty text nodes behind on every word.
  box.replaceChildren(...parts.filter((part) => part !== ""));
}
