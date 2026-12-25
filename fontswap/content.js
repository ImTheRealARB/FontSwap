// content.js runs inside every page (and iframe) before the page renders
// ("document_start"), so the font is applied with no flash of the old font.
// fonts.js runs just before it (see manifest.json), which gives us DEFAULTS,
// fontFaces(), fillBolded() and HAS_WORD_RE.
//
// How it works: we add one <style> tag that overrides font-family on every
// element. Settings live in chrome.storage.local, and when you change anything
// in the popup, storage.onChanged fires in every open tab, so all tabs update
// instantly without a reload.

const STYLE_ID = "fontswap-style";

// Elements we never touch. Icon fonts first: they draw a picture for a letter or
// a word, so forcing a text font on them shows the word "menu" instead of a
// menu icon. The names are matched as whole words of the class attribute
// ("fa-user", not "family"; "close-icon", not "lexicon"), because a loose match
// also skips ordinary text.
//   [class^='x']  = the attribute starts with x
//   [class*=' x'] = a later class in it starts with x
//   [class$='x']  = the attribute ends with x
//   [class*='x '] = an earlier class in it ends with x
const ICON_SKIP = [
  // An <i> with a class is nearly always an icon; a plain <i> is italic text.
  "i[class]", "svg",
  ".fa", ".fas", ".far", ".fal", ".fab", "[class^='fa-']", "[class*=' fa-']",
  ".icon", "[class^='icon-']", "[class*=' icon-']",
  // "has-icon" and "with-icon" mark a normal button that contains an icon.
  "[class$='-icon']:not(.has-icon, .with-icon)", "[class*='-icon ']:not(.has-icon, .with-icon)",
  "[class*='Icon']", "[class*='glyphicon']", ".codicon", ".mdi",
  "[class*='material-symbols']", "[class*='material-icons']", ".google-symbols"
];

// Boxes whose whole contents are left alone. Drawings, and maths typeset by
// KaTeX, MathJax or the browser: every symbol is placed using the measurements
// of its own font, so another font scrambles the formula.
const SEALED = ["svg", "math", ".katex", ".MathJax", "mjx-container"];

// All of the above as one CSS condition. The browser tests it on every element
// of the page, so its shape matters: "is it inside a sealed box?" means walking
// up all the parents, and asking once for the whole list is far cheaper than
// once per entry. Our own tags go first, as the quickest way out; they take
// everything from the text around them anyway.
const SKIP = `:not(fontswap-w, fontswap-b):not(${ICON_SKIP.join(", ")}, ${SEALED.join(", ")}):not(:is(${SEALED.join(", ")}) *)`;

// Where code is shown. Most sites use the HTML tags for it. GitHub's file pages
// and the common editors inside web pages (CodeMirror, Monaco, Ace) use plain
// <div>s, so those are found by their names. GitHub puts an invisible text box
// over the code for the cursor (#read-only-cursor-text-area): it needs the same
// font, or selecting text would land on the wrong letters.
const CODE = [
  "code", "pre", "kbd", "samp", "tt",
  ".react-code-text", ".blob-code", ".text-mono", "#read-only-cursor-text-area",
  ".CodeMirror", ".cm-editor", ".monaco-editor", ".ace_editor"
].join(", ");

// Build the CSS. `!important` beats the site's own font rules.
function buildCss({ font, weight, italic, ligatures }) {
  // Each optional rule is only added when the setting asks for it, so the
  // default ("site" weight, no italic, ligatures on) leaves those alone.
  const faces = fontFaces(font);
  const rules = [`font-family: ${faces.family}, ${faces.fallback} !important;`];
  if (weight !== "site") rules.push(`font-weight: ${weight} !important;`);
  if (italic) rules.push("font-style: italic !important;");
  // JetBrains Mono's ligatures (=> becomes an arrow, != a crossed equals)
  // come from the font's "calt" feature; `none` switches them off.
  if (!ligatures) rules.push("font-variant-ligatures: none !important;");

  let css = `${faces.css} *${SKIP} { ${rules.join(" ")} }`;

  // Code only lines up in a monospaced font, so with any other font chosen it
  // gets our own. "Code *" is there because the rule above also sets the font
  // directly on the coloured <span>s inside. This rule wins over it by being
  // more specific.
  if (!isMonospaced(font)) {
    const code = fontFaces(CODE_FONT);
    css += ` ${code.css} :is(${CODE}, :is(${CODE}) *)${SKIP} { font-family: ${code.family}, ${code.fallback} !important; }`;
  }

  // A forced weight would flatten bold text, so headings and <b>/<strong> stay
  // Bold (700) to keep the page's emphasis readable. "Strong *" covers what is
  // inside them too: a headline is usually a link, <h2><a>text</a></h2>, and
  // the rule above sets the weight on the <a> directly.
  if (weight !== "site" && Number(weight) < 700) {
    const strong = ":is(b, strong, h1, h2, h3, h4, h5, h6, th)";
    css += ` :is(${strong}, ${strong} *)${SKIP} { font-weight: 700 !important; }`;
  }

  // The bolded word starts. `bolder` means "one step heavier than the text
  // around it" (Regular becomes Bold, Bold becomes Black), so it works with any
  // weight.
  css += " fontswap-b { font-weight: bolder !important; }";
  return css;
}

// Add, update, or remove our <style> tag to match the current settings.
function applyStyle(on, settings) {
  let el = document.getElementById(STYLE_ID);
  if (!on) {
    if (el) el.remove();
    return;
  }
  if (!el) {
    el = document.createElement("style");
    el.id = STYLE_ID;
    // At document_start <head> may not exist yet; <html> always does.
    (document.head || document.documentElement).appendChild(el);
  }
  // Writing the same text again would still make the browser restyle the whole
  // page, so only write when it is really different.
  const css = buildCss(settings);
  if (el.textContent !== css) el.textContent = css;
}

// ---------------------------------------------------------------------------
// "Bold word starts" (a reading aid).
//
// CSS can't style part of a text node, so we have to change the page itself:
// each text node is swapped for a <fontswap-w> wrapper holding the same text,
// with the first letters of each word inside <fontswap-b>. The original node is
// remembered, so switching off puts the exact original back.
// (Custom tag names with a dash are valid HTML and render inline like <span>.)
//
// Known limit: apps built with React and similar keep references to their text
// nodes. We follow the text they change (see textWatcher), but an app that
// removes a node we swapped out can still glitch. That's why it's off by default.
// ---------------------------------------------------------------------------

// Text inside these is left alone: code stays exact, form fields and editors
// must not be rewritten, icon fonts would break, and our own wrappers are done.
const TEXT_SKIP = [
  "head", "script", "style", "noscript", "template", "textarea", "input", "select", "option",
  "code", "pre", "kbd", "samp", "[contenteditable]:not([contenteditable='false'])",
  "fontswap-w", ...SEALED, ...ICON_SKIP
].join(",");

// How long one round of work may take. A screen redraws every 16 ms, so staying
// well under that keeps scrolling smooth however long the page is.
const SLICE_MS = 7;

// Wrapper -> its original text node, and the other way round. WeakMaps let the
// browser forget entries once the page itself removes those nodes.
const originals = new WeakMap();
const wrappers = new WeakMap();

let boldOn = false;       // bolding is running in this page
let queue = [];           // parts of the page still to be bolded
let walker = null;        // our place inside the part being worked on
let scheduled = false;    // a round of work is already booked
let pageWatcher = null;   // sees nodes the page adds
let textWatcher = null;   // sees original text nodes change

// Swap one text node for its bolded version. Returns the wrapper, if any.
function boldTextNode(node) {
  const parent = node.parentElement;
  if (!parent || !HAS_WORD_RE.test(node.nodeValue) || parent.closest(TEXT_SKIP)) return null;

  const wrap = document.createElement("fontswap-w");
  fillBolded(wrap, node.nodeValue, "fontswap-b");
  originals.set(wrap, node);
  wrappers.set(node, wrap);
  node.replaceWith(wrap);
  // The node is out of the page now, but the app that made it may still write
  // to it. Watching it lets us show the new text.
  textWatcher.observe(node, { characterData: true });
  return wrap;
}

// Work through the queue for a few milliseconds, then let the page breathe.
// Doing a long article in one go froze the tab for about a second.
function work() {
  scheduled = false;
  if (!boldOn) return;
  const until = performance.now() + SLICE_MS;
  while (performance.now() < until) {
    if (!walker) {
      const root = queue.shift();
      if (!root) return;
      if (!root.isConnected) continue;
      if (root.nodeType === Node.TEXT_NODE) { boldTextNode(root); continue; }
      if (root.nodeType !== Node.ELEMENT_NODE) continue;
      walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    }
    // Step to the next text node first and swap the previous one after, because
    // a walker loses its place when the node it stands on is taken out.
    const node = walker.currentNode;
    const next = walker.nextNode();
    if (node.nodeType === Node.TEXT_NODE) boldTextNode(node);
    // If the page took out the node we stood on, start that part again: words
    // already done are skipped.
    if (!next) walker = null;
  }
  schedule();
}

function schedule() {
  // Tabs in the background wait until you look at them, so switching this on
  // with thirty tabs open does not make thirty pages work at once.
  if (scheduled || !boldOn || document.hidden) return;
  if (!walker && !queue.length) return;
  scheduled = true;
  setTimeout(work, 0);
}

function boldLater(root) {
  queue.push(root);
  schedule();
}

// Put the original text back in place of every wrapper under `root`.
function unwrap(root) {
  root.querySelectorAll("fontswap-w").forEach((wrap) => {
    // A wrapper we did not make has no original here: the page cloned one of
    // ours, or an older copy of this script made it before an update. Its text
    // is the same text, so build a fresh node from that.
    wrap.replaceWith(originals.get(wrap) ?? document.createTextNode(wrap.textContent));
  });
}

function onPageChange(mutations) {
  for (const m of mutations) {
    if (m.type === "attributes") {
      // Something just became an editor. Our tags must not end up in what the
      // user saves, so take them out of it.
      if (m.target.isContentEditable) unwrap(m.target);
      continue;
    }
    for (const node of m.addedNodes) {
      // Skip our own wrappers; every swap shows up here too.
      if (node.nodeName !== "FONTSWAP-W") boldLater(node);
    }
  }
}

function onTextChange(mutations) {
  for (const { target } of mutations) {
    const wrap = wrappers.get(target);
    if (wrap && wrap.isConnected) fillBolded(wrap, target.nodeValue, "fontswap-b");
  }
}

function startBold() {
  // A page in "designMode" is one big editor (some older mail composers).
  if (boldOn || document.designMode === "on") return;
  boldOn = true;
  pageWatcher = new MutationObserver(onPageChange);
  textWatcher = new MutationObserver(onTextChange);
  // Watch <html>, not <body>: some sites replace the whole <body> when you
  // follow a link, and an observer on the old one would see nothing more.
  pageWatcher.observe(document.documentElement, {
    childList: true, subtree: true, attributes: true, attributeFilter: ["contenteditable"]
  });
  document.addEventListener("visibilitychange", schedule);
  if (document.body) boldLater(document.body);
}

function stopBold() {
  boldOn = false;
  queue = [];
  walker = null;
  pageWatcher?.disconnect();
  textWatcher?.disconnect();
  document.removeEventListener("visibilitychange", schedule);
  // Always look for wrappers, even if this copy never made any: after an update
  // the page can still hold the previous copy's.
  unwrap(document);
}

function applyBold(on) {
  if (!on) return stopBold();
  // At document_start there's no <body> yet: wait for the page to be parsed.
  if (document.readyState !== "loading") return startBold();
  document.addEventListener("DOMContentLoaded", () => { if (wantBold) startBold(); }, { once: true });
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

// The site you see in the address bar. In an iframe that is the page around it,
// not the frame's own address, so an embedded video follows the page it is in.
// (Firefox has no ancestorOrigins, so frames there go by their own address.)
function siteHost() {
  const ancestors = location.ancestorOrigins;
  return ancestors?.length ? new URL(ancestors[ancestors.length - 1]).hostname : location.hostname;
}

let wantBold = false;
let wasPaused = false;

function apply(settings) {
  const paused = settings.offSites.includes(siteHost());
  const on = settings.enabled && !paused;
  applyStyle(on, settings);
  wantBold = on && settings.boldStarts;
  applyBold(wantBold);

  // Tell background.js, which greys the toolbar icon for this tab only.
  if (window === top && paused !== wasPaused) {
    wasPaused = paused;
    chrome.runtime.sendMessage({ paused });
  }
}

function refresh() {
  chrome.storage.local.get(DEFAULTS, apply);
}

// After an update, background.js puts a new copy of this script in the page
// while the old one is still there, cut off from the settings but still
// watching the page. Each new copy announces itself, and older ones stand down.
const TAKEOVER = "fontswap-takeover";
document.dispatchEvent(new CustomEvent(TAKEOVER));
document.addEventListener(TAKEOVER, () => {
  stopBold();
  wantBold = false;
}, { once: true });

// Apply once on page load, and again whenever settings change anywhere.
refresh();
chrome.storage.onChanged.addListener(refresh);
