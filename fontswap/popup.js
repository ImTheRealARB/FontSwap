// popup.js drives the panel that opens when you click the toolbar icon
// (also used as the options page). It only reads and writes
// chrome.storage.local; content.js in every tab reacts to the change.
// fonts.js is loaded first and provides FONTS, DEFAULTS, WEIGHT_NAMES,
// weightsFor(), fontFaces(), boldLength() and WORD_RE.

const $ = (id) => document.getElementById(id);
const PREVIEW_TEXT = "Sphinx of black quartz, judge my vow.";

// The current settings, kept in sync with storage.
let settings = { ...DEFAULTS };

// Make every bundled font usable in this popup, so each font row and the
// preview can be drawn in its real font.
const faceStyle = document.createElement("style");
faceStyle.textContent = FONTS.map((f) => fontFaces(f.name).css).join(" ");
document.head.append(faceStyle);

// CSS font-family value for a font name: our bundled copy if there is one,
// otherwise the installed font of that name.
function familyOf(name) {
  return `"${fontFaces(name).family}", "${name}", sans-serif`;
}

// Save a change. Any style change also switches FontSwap on, so you see it.
function save(patch) {
  settings = { ...settings, enabled: true, ...patch };
  chrome.storage.local.set(settings);
  render();
}

// When the font changes, keep the weight if the new font has it; otherwise
// move to the nearest weight it does have (DM Sans 800 -> Inter 700).
function weightForFont(font, weight) {
  if (weight === "site") return weight;
  const available = weightsFor(font);
  if (available.includes(Number(weight))) return weight;
  const nearest = available.reduce((best, w) =>
    Math.abs(w - weight) < Math.abs(best - weight) ? w : best);
  return String(nearest);
}

function pickFont(font) {
  save({ font, weight: weightForFont(font, settings.weight) });
}

// ---- Building the controls ----

// A radio input that's visually hidden but still keyboard-reachable.
function radio(name, value, checked, onPick) {
  const input = document.createElement("input");
  Object.assign(input, { type: "radio", name, value, checked, className: "sr-only" });
  input.addEventListener("change", onPick);
  return input;
}

const CHECK_SVG =
  '<svg class="check" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">' +
  '<path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" stroke-width="2" ' +
  'stroke-linecap="round" stroke-linejoin="round"/></svg>';

function renderFonts() {
  const list = $("fonts");
  list.replaceChildren();
  // A custom font typed into the box gets its own row at the top.
  const names = FONTS.map((f) => f.name);
  if (!names.includes(settings.font)) names.unshift(settings.font);

  for (const name of names) {
    const row = document.createElement("label");
    row.className = "font-row";
    const text = document.createElement("span");
    text.className = "name";
    text.textContent = name;
    text.style.fontFamily = familyOf(name);
    row.append(radio("font", name, name === settings.font, () => pickFont(name)), text);
    row.insertAdjacentHTML("beforeend", CHECK_SVG);
    list.append(row);
  }
}

function renderWeights() {
  const box = $("weights");
  box.replaceChildren();
  // "site" first: leave each site's own weights alone.
  const options = ["site", ...weightsFor(settings.font).map(String)];

  for (const value of options) {
    const chip = document.createElement("label");
    chip.className = "weight";
    chip.title = value === "site" ? "Keep each site's own weights" : `${WEIGHT_NAMES[value]} (${value})`;

    const sample = document.createElement("span");
    sample.className = "sample";
    sample.textContent = "Aa";
    sample.style.fontFamily = familyOf(settings.font);
    sample.style.fontWeight = value === "site" ? "400" : value;

    const num = document.createElement("span");
    num.className = "num";
    num.textContent = value === "site" ? "Site" : value;

    const input = radio("weight", value, value === settings.weight, () => save({ weight: value }));
    input.setAttribute("aria-label", chip.title);
    chip.append(input, sample, num);
    box.append(chip);
  }
}

// The preview sentence, drawn with every current setting, including
// "Bold starts" (same word splitting as content.js uses on pages).
function renderPreview() {
  const p = $("preview");
  p.style.fontFamily = familyOf(settings.font);
  p.style.fontWeight = settings.weight === "site" ? "400" : settings.weight;
  p.style.fontStyle = settings.italic ? "italic" : "normal";
  p.style.fontVariantLigatures = settings.ligatures ? "normal" : "none";

  if (!settings.boldStarts) {
    p.textContent = PREVIEW_TEXT;
    return;
  }
  p.replaceChildren();
  let last = 0;
  for (const match of PREVIEW_TEXT.matchAll(WORD_RE)) {
    const word = match[0];
    const b = document.createElement("b");
    b.textContent = word.slice(0, boldLength(word));
    p.append(PREVIEW_TEXT.slice(last, match.index), b, word.slice(boldLength(word)));
    last = match.index + word.length;
  }
  p.append(PREVIEW_TEXT.slice(last));
}

// Redraw the whole panel from `settings`. It's small, so a full redraw is
// simpler than patching. We put keyboard focus back afterwards, so arrow-key
// browsing through the font or weight list keeps working.
function render() {
  const focused = document.activeElement;
  const refocus = focused && focused.type === "radio" ? [focused.name, focused.value] : null;

  document.body.classList.toggle("off", !settings.enabled);
  $("enabled").checked = settings.enabled;
  for (const id of ["italic", "ligatures", "boldStarts"]) {
    $(id).setAttribute("aria-pressed", String(settings[id]));
  }
  renderFonts();
  renderWeights();
  renderPreview();

  if (refocus) {
    const [name, value] = refocus;
    const again = [...document.getElementsByName(name)].find((el) => el.value === value);
    if (again) again.focus();
  }
}

// ---- Wiring ----

// The master switch is the one control that can turn FontSwap off.
$("enabled").addEventListener("change", () => {
  settings.enabled = $("enabled").checked;
  chrome.storage.local.set({ enabled: settings.enabled });
  render();
});

for (const id of ["italic", "ligatures", "boldStarts"]) {
  $(id).addEventListener("click", () => save({ [id]: !settings[id] }));
}

// Custom font: applied on Enter, then the box clears and the font shows up
// as the top row of the list.
$("custom").addEventListener("keydown", (e) => {
  if (e.key !== "Enter") return;
  const font = e.target.value.trim();
  if (!font) return;
  e.target.value = "";
  pickFont(font);
});

// Load saved settings, and follow changes made elsewhere (e.g. Alt+Shift+F).
chrome.storage.local.get(DEFAULTS, (s) => {
  settings = s;
  render();
});
chrome.storage.onChanged.addListener(() => {
  chrome.storage.local.get(DEFAULTS, (s) => {
    settings = s;
    render();
  });
});
