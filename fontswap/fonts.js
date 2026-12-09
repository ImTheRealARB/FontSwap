// fonts.js is the one shared catalog. It's loaded by all three parts of the
// extension, so the font list, weights and defaults live in exactly one place:
//   - content.js (listed before it in manifest.json "content_scripts")
//   - background.js (via importScripts)
//   - popup.html (via <script src>)
// It only defines constants and pure helpers; it does nothing on its own.

// Saved settings and their defaults.
//   weight: "site" keeps each page's own weights, or a number string like "500".
//   boldStarts: the reading aid that bolds the first part of every word.
const DEFAULTS = {
  enabled: true, font: "JetBrains Mono", weight: "site",
  italic: false, ligatures: true, boldStarts: false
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
const FONTS = [
  {
    name: "JetBrains Mono", weights: [400, 500, 600, 700],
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
    name: "DM Sans", weights: [300, 400, 500, 600, 700, 800],
    files: [
      ["DMSans.ttf", "100 1000", "normal"],
      ["DMSans-Italic.ttf", "100 1000", "italic"]
    ]
  },
  {
    name: "Inter", weights: [400, 500, 600, 700],
    files: [
      ["Inter-Regular.ttf", 400, "normal"], ["Inter-Italic.ttf", 400, "italic"],
      ["Inter-Medium.ttf", 500, "normal"], ["Inter-SemiBold.ttf", 600, "normal"],
      ["Inter-Bold.ttf", 700, "normal"], ["Inter-BoldItalic.ttf", 700, "italic"]
    ]
  },
  {
    name: "Aptos", weights: [300, 400, 600, 700],
    files: [
      ["Aptos-Light.ttf", 300, "normal"],
      ["Aptos.ttf", 400, "normal"], ["Aptos-Italic.ttf", 400, "italic"],
      ["Aptos-SemiBold.ttf", 600, "normal"], ["Aptos-SemiBold-Italic.ttf", 600, "italic"],
      ["Aptos-Bold.ttf", 700, "normal"], ["Aptos-Bold-Italic.ttf", 700, "italic"]
    ]
  },
  {
    // Only Regular ships so far, so the browser fakes bold and italic.
    name: "Geist Serif", weights: [400],
    files: [["GeistSerif-Regular.ttf", 400, "normal"]]
  },
  // System fonts that ship with Windows (allowed by Brave).
  { name: "Consolas", weights: [400, 700] },
  { name: "Segoe UI", weights: [300, 400, 600, 700] },
  { name: "Georgia", weights: [400, 700] }
];

// A font typed into the custom box: we can't know its weights, but every font
// has Regular, and the browser can fake Bold.
const CUSTOM_WEIGHTS = [400, 700];

function findFont(name) {
  return FONTS.find((f) => f.name === name);
}

function weightsFor(name) {
  const f = findFont(name);
  return f ? f.weights : CUSTOM_WEIGHTS;
}

// For a bundled font, declare it under its own name ("FontSwap Aptos") so the
// page uses our file and never a (possibly blocked) installed copy.
// Returns the family name to use in CSS and the @font-face rules to inject.
function fontFaces(name) {
  const f = findFont(name);
  if (!f || !f.files) return { family: name, css: "" };
  const family = `FontSwap ${name}`;
  const css = f.files.map(([file, weight, style]) =>
    `@font-face { font-family: "${family}"; src: url("${chrome.runtime.getURL("fonts/" + file)}"); ` +
    `font-weight: ${weight}; font-style: ${style}; }`
  ).join(" ");
  return { family, css };
}

// "Bold word starts": how many letters at the start of a word get bolded.
// Short words get one letter; longer words get about 40%, so the eye has an
// anchor without the whole page turning bold. "reading" becomes "rea|ding".
function boldLength(word) {
  return word.length <= 3 ? 1 : Math.ceil(word.length * 0.4);
}

// Matches a word: a letter, then letters, combining marks or apostrophes.
// \p{L} means "any letter in any script", so accented words work too.
const WORD_RE = /\p{L}[\p{L}\p{M}'’]*/gu;
