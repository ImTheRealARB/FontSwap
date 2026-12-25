// popup.js drives the panel that opens when you click the toolbar icon
// (also used as the options page). It only reads and writes
// chrome.storage.local; content.js in every tab reacts to the change.
// fonts.js is loaded first and provides FONTS, DEFAULTS, WEIGHT_NAMES, findFont(),
// weightsFor(), fontFaces(), cssString() and fillBolded().

const $ = (id) => document.getElementById(id);

// Shown when the page has no title we may read. It has every letter of the
// alphabet, and an arrow that only joins up in fonts with ligatures.
const PANGRAM = "Sphinx of black quartz, judge my vow => 1984";

// The current settings, kept in sync with storage.
let settings = { ...DEFAULTS };

// The tab the popup was opened on: its title is the sample text, its host goes
// with the "on this site" switch. `host` stays "" where extensions can't run.
let page = { id: null, host: "", title: "" };

// Declare every bundled font in this popup, so each name and the sample can be
// drawn in the real font.
const faceStyle = document.createElement("style");
faceStyle.textContent = FONTS.map((f) => fontFaces(f.name).css).join(" ");
document.head.append(faceStyle);

function familyOf(name) {
  const { family, fallback } = fontFaces(name);
  return `${family}, ${fallback}`;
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

// ---- Is a font really there? ----

// Asking for a font that isn't installed gives no error: the browser quietly
// draws the fallback. So we measure. Text set in "that font, or else monospace"
// is compared with plain monospace, and the same for serif. A missing font
// matches both fallbacks exactly; an installed one differs from at least one.
// (This function is also sent into the web page, so it must not use anything
// from outside itself.)
function fontIsHere(quotedName) {
  const probe = document.createElement("span");
  probe.textContent = "mmmMMMwwwiiilll 0123456789 &@#";
  const width = (family) => {
    probe.style.cssText = "position:absolute;visibility:hidden;white-space:nowrap;font-size:72px";
    // "important" because the page has FontSwap's own !important rule.
    probe.style.setProperty("font-family", family, "important");
    return probe.getBoundingClientRect().width;
  };
  document.documentElement.append(probe);
  const here = ["monospace", "serif"].some((generic) =>
    width(`${quotedName}, ${generic}`) !== width(generic));
  probe.remove();
  return here;
}

// Brave hides unusual installed fonts from websites (it stops them recognising
// your computer by its fonts). The popup is not a website, so it has to ask the
// page itself.
async function fontWorksOnPage(name) {
  if (!page.host) return true; // no website open to ask
  const [answer] = await chrome.scripting.executeScript({
    target: { tabId: page.id }, func: fontIsHere, args: [cssString(name)]
  });
  return answer.result;
}

async function addFont(typed) {
  const preset = findFont(typed);
  if (!preset && !fontIsHere(cssString(typed))) {
    $("note").textContent = `No font called "${typed}" is installed on this computer.`;
    return;
  }
  $("custom").value = "";
  if (preset) return pickFont(preset.name);

  const known = settings.customFonts.find((name) => name.toLowerCase() === typed.toLowerCase());
  if (!known) settings.customFonts = [...settings.customFonts, typed];
  pickFont(known ?? typed);
  if (!(await fontWorksOnPage(typed))) {
    $("note").textContent = `${typed} is installed, but this browser hides it from websites. They will show a standard font instead.`;
  }
}

function removeFont(name) {
  const customFonts = settings.customFonts.filter((other) => other !== name);
  if (settings.font === name) {
    // The font in use is going away, so go back to the default one.
    settings.customFonts = customFonts;
    pickFont(DEFAULTS.font);
  } else {
    settings.customFonts = customFonts;
    chrome.storage.local.set({ customFonts });
    render();
  }
}

// ---- Building the controls ----

// A group where one choice is on. It is rebuilt only when the choices change.
// When just the chosen one changes, the inputs that are already there are
// updated, so keyboard focus and scroll position are never lost.
function radioGroup(box, name, choices, chosen, build, onPick) {
  const key = JSON.stringify(choices);
  if (box.dataset.key !== key) {
    box.dataset.key = key;
    box.replaceChildren(...choices.map((value) => {
      const label = document.createElement("label");
      const input = document.createElement("input");
      Object.assign(input, { type: "radio", name, value, className: "sr-only" });
      input.addEventListener("change", () => onPick(value));
      label.append(input);
      build(label, value, input);
      return label;
    }));
  }
  for (const input of box.querySelectorAll("input")) input.checked = input.value === chosen;
}

function buildFont(label, name) {
  label.className = "font";
  label.title = name;
  const text = document.createElement("span");
  text.className = "name";
  text.textContent = name;
  text.style.fontFamily = familyOf(name);
  label.append(text);
  if (!settings.customFonts.includes(name)) return;
  const remove = document.createElement("button");
  Object.assign(remove, { type: "button", className: "remove", textContent: "\u00d7", title: `Remove ${name}` });
  remove.setAttribute("aria-label", `Remove ${name}`);
  remove.addEventListener("click", () => removeFont(name));
  label.append(remove);
}

// Presets whose files are not in this download. Offering one would only show a
// standard font under its name.
const missing = new Set();
async function findMissing() {
  for (const font of FONTS.filter((f) => f.optional)) {
    // Asking for a file the extension doesn't have is refused, not "404".
    const [file] = font.files[0];
    await fetch(chrome.runtime.getURL(`fonts/${file}`)).catch(() => missing.add(font.name));
  }
}

function renderFonts() {
  const names = [...FONTS.map((f) => f.name).filter((name) => !missing.has(name)), ...settings.customFonts];
  // The font in use is always listed, also one typed in before version 2, when
  // added fonts were not kept.
  if (!names.includes(settings.font)) names.push(settings.font);
  radioGroup($("fonts"), "font", names, settings.font, buildFont, (name) => {
    $("note").textContent = "";
    pickFont(name);
  });
}

function buildWeight(label, value, input) {
  label.className = "weight";
  label.title = value === "site" ? "Keep each site's own weights" : `${WEIGHT_NAMES[value]} (${value})`;
  input.setAttribute("aria-label", label.title);
  const letter = document.createElement("span");
  letter.className = "letter";
  letter.textContent = "a";
  letter.style.fontWeight = value === "site" ? "400" : value;
  const number = document.createElement("span");
  number.className = "value";
  number.textContent = value === "site" ? "Site" : value;
  label.append(letter, number);
}

function renderWeights() {
  // "site" first: leave each site's own weights alone.
  const choices = ["site", ...weightsFor(settings.font).map(String)];
  radioGroup($("weights"), "weight", choices, settings.weight, buildWeight, (weight) => save({ weight }));
  for (const letter of $("weights").querySelectorAll(".letter")) letter.style.fontFamily = familyOf(settings.font);
}

// The big letter and the sample text, drawn with every current setting. When
// FontSwap is off, or off for this site, they show plain site lettering.
function renderSpecimen(on) {
  const sample = $("sample");
  for (const el of [sample, $("after")]) {
    el.style.fontFamily = on ? familyOf(settings.font) : "Georgia, serif";
    el.style.fontStyle = on && settings.italic ? "italic" : "normal";
    el.style.fontVariantLigatures = settings.ligatures ? "normal" : "none";
  }
  const forced = on && settings.weight !== "site" ? settings.weight : null;
  sample.style.fontWeight = forced ?? "400";
  $("after").style.fontWeight = forced ?? "700"; // bold beside the bold capital

  const text = page.title || PANGRAM;
  if (on && settings.boldStarts) fillBolded(sample, text, "b");
  else sample.textContent = text;
}

function renderSite() {
  $("siteRow").classList.toggle("blocked", !page.host);
  $("siteText").textContent = page.host ? `On ${page.host}` : "Can't run on this page";
  $("siteRow").title = page.host ? "" : "Browsers keep extensions out of their own pages and the extension store.";
  $("siteOn").checked = !settings.offSites.includes(page.host);
}

function render() {
  const on = settings.enabled && !settings.offSites.includes(page.host);
  document.body.classList.toggle("off", !on);
  $("enabled").checked = settings.enabled;
  for (const id of ["italic", "ligatures", "boldStarts"]) {
    $(id).setAttribute("aria-pressed", String(settings[id]));
  }
  $("ligatureSample").style.fontFamily = familyOf(settings.font);
  $("ligatureSample").style.fontVariantLigatures = settings.ligatures ? "normal" : "none";
  renderFonts();
  renderWeights();
  renderSpecimen(on);
  renderSite();
}

// ---- Wiring ----

// The master switch is the one control that can turn FontSwap off everywhere.
$("enabled").addEventListener("change", () => {
  settings.enabled = $("enabled").checked;
  chrome.storage.local.set({ enabled: settings.enabled });
  render();
});

$("siteOn").addEventListener("change", () => {
  const others = settings.offSites.filter((host) => host !== page.host);
  settings.offSites = $("siteOn").checked ? others : [...others, page.host];
  chrome.storage.local.set({ offSites: settings.offSites });
  render();
});

for (const id of ["italic", "ligatures", "boldStarts"]) {
  $(id).addEventListener("click", () => save({ [id]: !settings[id] }));
}

$("add").addEventListener("submit", (e) => {
  e.preventDefault(); // a form would otherwise reload the popup
  const typed = $("custom").value.trim();
  if (typed) addFont(typed);
});
$("custom").addEventListener("input", () => { $("note").textContent = ""; });

// Suggest the fonts that are really on this computer. Chrome and Brave can list
// them; Firefox has no such list, so there you type the name.
$("custom").addEventListener("focus", async () => {
  if (!chrome.fontSettings) return;
  const fonts = await chrome.fontSettings.getFontList();
  $("installed").append(...fonts.map(({ displayName }) => new Option(displayName, displayName)));
}, { once: true });

// The shortcut as it really is set: you can change it, and it is empty when
// another extension already had it.
async function showShortcut() {
  const command = (await chrome.commands.getAll()).find(({ name }) => name === "toggle-font");
  $("shortcut").textContent = command.shortcut || "Set a shortcut";
}
$("shortcut").addEventListener("click", () => {
  // Firefox opens its own shortcuts page; Chrome and Brave have an address.
  if (chrome.commands.openShortcutSettings) chrome.commands.openShortcutSettings();
  else chrome.tabs.create({ url: "chrome://extensions/shortcuts" });
});

async function readPage() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  // `url` is only filled in for pages FontSwap may run on.
  if (!tab?.url || !/^https?:/.test(tab.url)) return;
  // The extension stores refuse every extension, even one allowed everywhere.
  const host = new URL(tab.url).hostname;
  if (["chromewebstore.google.com", "addons.mozilla.org"].includes(host)) return;
  page = { id: tab.id, host, title: tab.title ?? "" };
}

async function load() {
  settings = await chrome.storage.local.get(DEFAULTS);
  render();
}

// Read the page first, so the popup is drawn once and complete.
Promise.all([readPage(), findMissing()]).then(load);
showShortcut();
// Follow changes made elsewhere (for example with the shortcut).
chrome.storage.onChanged.addListener(load);
