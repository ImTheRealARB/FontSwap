// background.js is the extension's service worker: a script with no page
// that wakes up for events. It handles:
//   - Alt+Shift+F             -> toggle on/off
//   - keeping the toolbar icon and tooltip in sync with the settings
//   - re-injecting content.js into open tabs after an install or update
// Clicking the icon opens popup.html (set as "default_popup" in manifest.json),
// which is where fonts, weights and styles are picked.
// Changing storage is all it takes: content.js in every tab listens for it.

// Load the shared catalog (DEFAULTS, FONTS, ...). importScripts is how a
// classic service worker pulls in another script file. Firefox has no service
// workers for extensions: it runs this file as a background page instead, and
// manifest.json's "scripts" list loads fonts.js before it, so importScripts
// does not exist there and is not needed.
if (typeof importScripts === "function") importScripts("fonts.js");

async function toggle() {
  const { enabled } = await chrome.storage.local.get(DEFAULTS);
  await chrome.storage.local.set({ enabled: !enabled });
}

// Swap the toolbar icon and tooltip to match the current state.
// With a tabId they change for that tab only, without one for every tab.
async function syncIcon({ tabId, paused = false } = {}) {
  const { enabled, font } = await chrome.storage.local.get(DEFAULTS);
  const on = enabled && !paused;
  const state = on ? "on" : "off";
  await chrome.action.setIcon({
    tabId, path: { 16: `icons/${state}-16.png`, 32: `icons/${state}-32.png` }
  });
  const title = on ? `FontSwap: ${font}` : paused ? "FontSwap: off on this site" : "FontSwap: off";
  await chrome.action.setTitle({ tabId, title });
}

// content.js says when its site is one you switched off (or on again). The
// browser forgets a tab's own icon when the tab goes to another page.
chrome.runtime.onMessage.addListener(({ paused }, sender) => {
  syncIcon({ tabId: sender.tab.id, paused });
});

chrome.commands.onCommand.addListener((command) => {
  if (command === "toggle-font") toggle();
});

// Any settings change (from the popup or the shortcut) refreshes the icon.
chrome.storage.onChanged.addListener(() => syncIcon());

// Reloading or updating the extension cuts off the content.js copies already
// running in open tabs: they stop hearing storage changes, so toggling did
// nothing there until the tab was refreshed. Re-inject a fresh copy into
// every open tab so they keep working without a refresh.
async function reinjectIntoOpenTabs() {
  const tabs = await chrome.tabs.query({});
  for (const tab of tabs) {
    chrome.scripting
      .executeScript({ target: { tabId: tab.id, allFrames: true }, files: ["fonts.js", "content.js"] })
      // Browser pages (brave://, chrome://, the Web Store) refuse scripts by
      // design; FontSwap never ran there, so there's nothing to fix.
      .catch(() => {});
  }
}

// Set things up when the extension is installed/updated and when the browser starts,
// because the icon resets to the manifest default on restart.
chrome.runtime.onInstalled.addListener(({ reason }) => {
  syncIcon();
  // This also fires when the browser itself was updated. Tabs are fresh then,
  // so there is nothing to repair.
  if (reason === "install" || reason === "update") reinjectIntoOpenTabs();
});
chrome.runtime.onStartup.addListener(() => syncIcon());
