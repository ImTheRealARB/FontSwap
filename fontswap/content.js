// content.js runs inside every page (and iframe) before the page renders
// ("document_start"), so the font is applied with no flash of the old font.
// fonts.js runs just before it (see manifest.json), which gives us DEFAULTS,
// fontFaces(), boldLength() and WORD_RE.
//
// How it works: we add one <style> tag that overrides font-family on every
// element. Settings live in chrome.storage.local, and when you change anything
// in the popup, storage.onChanged fires in every open tab, so all tabs update
// instantly without a reload.

const STYLE_ID = "fontswap-style";

// Elements we never touch: icon fonts (forcing a text font on those turns icons
// into words like "menu"), plus SVG.
const ICON_SKIP = [
  "i", "svg", "svg *",
  "[class*='icon']", "[class*='Icon']",
  "[class*='material-symbols']", "[class*='material-icons']",
  "[class^='fa']", "[class*=' fa-']", "[class*='glyph']"
];

// Build the CSS. `!important` beats the site's own font rules.
function buildCss({ font, weight, italic, ligatures }) {
  const skip = ICON_SKIP.map((s) => `:not(${s})`).join("");

  // Each optional rule is only added when the setting asks for it, so the
  // default ("site" weight, no italic, ligatures on) leaves those alone.
  const faces = fontFaces(font);
  const rules = [`font-family: "${faces.family}", monospace !important;`];
  if (weight !== "site") rules.push(`font-weight: ${weight} !important;`);
  if (italic) rules.push("font-style: italic !important;");
  // JetBrains Mono's ligatures (=> becomes an arrow, != a crossed equals)
  // come from the font's "calt" feature; `none` switches them off.
  if (!ligatures) rules.push("font-variant-ligatures: none !important;");

  let css = `${faces.css} *${skip} { ${rules.join(" ")} }`;

  // A forced weight would flatten bold text, so headings and <b>/<strong>
  // stay Bold (700) to keep the page's emphasis readable.
  if (weight !== "site" && Number(weight) < 700) {
    css += ` :is(b, strong, h1, h2, h3, h4, h5, h6, th)${skip} { font-weight: 700 !important; }`;
  }

  // The bolded word starts. `bolder` means "one step heavier than the text
  // around it" (Regular becomes Bold, Bold becomes Black), so it works with any
  // weight. Our tag plus the same :not() chain out-ranks the rule above.
  css += ` fontswap-b${skip} { font-weight: bolder !important; }`;
  return css;
}

// Add, update, or remove our <style> tag to match the current settings.
function applyStyle(settings) {
  let el = document.getElementById(STYLE_ID);
  if (!settings.enabled) {
    if (el) el.remove();
    return;
  }
  if (!el) {
    el = document.createElement("style");
    el.id = STYLE_ID;
    // At document_start <head> may not exist yet; <html> always does.
    (document.head || document.documentElement).appendChild(el);
  }
  el.textContent = buildCss(settings);
}

// ---------------------------------------------------------------------------
// "Bold word starts" (the reading aid often called bionic reading).
//
// CSS can't style part of a text node, so we have to change the page itself:
// each text node is swapped for a <fontswap-w> wrapper holding the same text,
// with the first letters of each word inside <fontswap-b>. The wrapper keeps
// the original text so switching off puts the exact original node back.
// (Custom tag names with a dash are valid HTML and render inline like <span>.)
//
// Known limit: sites that keep live references to their text nodes (chat apps,
// dashboards built with React and similar) may stop updating that text or show
// glitches while this is on. That's why it's off by default.
// ---------------------------------------------------------------------------

// Text inside these is left alone: code stays exact, form fields and editors
// must not be rewritten, icon fonts would break, and our own wrappers are done.
const TEXT_SKIP = [
  "script", "style", "noscript", "template", "textarea", "input", "select", "option",
  "code", "pre", "kbd", "samp", "math", "[contenteditable]", "fontswap-w",
  ...ICON_SKIP
].join(",");

// Wrapper element -> its original text node, so we can restore it exactly.
// A WeakMap lets the browser forget wrappers the page itself removes.
const originals = new WeakMap();
let boldOn = false;     // wrappers are currently in the page
let wantBold = false;   // the latest setting (may change before the page loads)
let observer = null;

// Swap one text node for its bolded version (if it has any words).
function boldTextNode(node) {
  const text = node.nodeValue;
  const parent = node.parentElement;
  if (!parent || !/\p{L}/u.test(text) || parent.closest(TEXT_SKIP)) return;

  const wrap = document.createElement("fontswap-w");
  let last = 0;
  for (const match of text.matchAll(WORD_RE)) {
    const word = match[0];
    const cut = boldLength(word);
    // Plain text between words (spaces, punctuation, numbers) stays as is.
    wrap.append(text.slice(last, match.index));
    const b = document.createElement("fontswap-b");
    b.textContent = word.slice(0, cut);
    wrap.append(b, word.slice(cut));
    last = match.index + word.length;
  }
  wrap.append(text.slice(last));
  originals.set(wrap, node);
  node.replaceWith(wrap);
}

// Bold every text node under `root`. We collect first, then change, because
// changing the page while a TreeWalker is walking it would skip nodes.
function boldUnder(root) {
  if (root.nodeType === Node.TEXT_NODE) return boldTextNode(root);
  if (root.nodeType !== Node.ELEMENT_NODE) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  nodes.forEach(boldTextNode);
}

function startBold() {
  if (!wantBold || boldOn || !document.body) return;
  boldOn = true;
  boldUnder(document.body);
  // Pages keep adding content (infinite scroll, opened menus, loaded comments).
  // Watch for new nodes and bold them too. Our own wrappers show up here as
  // well; boldTextNode skips them through TEXT_SKIP.
  observer = new MutationObserver((mutations) => {
    for (const m of mutations) m.addedNodes.forEach(boldUnder);
  });
  observer.observe(document.body, { childList: true, subtree: true });
}

function stopBold() {
  if (!boldOn) return;
  boldOn = false;
  observer.disconnect();
  observer = null;
  document.querySelectorAll("fontswap-w").forEach((wrap) => {
    wrap.replaceWith(originals.get(wrap));
  });
}

function applyBold(settings) {
  wantBold = settings.enabled && settings.boldStarts;
  if (!wantBold) return stopBold();
  // At document_start there's no <body> yet: wait for the page to be parsed.
  if (document.body) startBold();
  else document.addEventListener("DOMContentLoaded", startBold, { once: true });
}

function apply(settings) {
  applyStyle(settings);
  applyBold(settings);
}

// Apply once on page load...
chrome.storage.local.get(DEFAULTS, apply);

// ...and again whenever settings change in any tab or the popup.
chrome.storage.onChanged.addListener(() => {
  chrome.storage.local.get(DEFAULTS, apply);
});
