"use strict";
const el = id => document.getElementById(id);
const dialog = document.querySelector("dialog");
const MAX_TILES = 8;
// Shown until the browser has history of its own.
const DEFAULTS = [
  ["YouTube", "https://www.youtube.com/"], ["Wikipedia", "https://www.wikipedia.org/"],
  ["News", "https://news.google.com/"], ["Reddit", "https://www.reddit.com/"],
  ["Twitch", "https://www.twitch.tv/"], ["GitHub", "https://github.com/"]
];
// The user's own shortcuts (six slots, "shortcut0".."shortcut5"), shown first; null = slot not used.
const mine = DEFAULTS.map(() => null);
let visited = [];

// The new tab is an extension page. Never accept script or privileged URLs.
function address(raw) {
  const value = raw.trim();
  if (!value || value.includes("\\") || /\s/.test(value)) return null;
  const explicit = /^https?:\/\//i.test(value);
  if (!explicit && /^[a-z][a-z0-9+.-]*:(?![0-9])/i.test(value)) return null;
  try {
    const u = new URL(explicit ? value : "https://" + value);
    if (!["http:", "https:"].includes(u.protocol) || u.username || u.password) return null;
    if (!explicit && !u.hostname.includes(".") && u.hostname !== "localhost") return null;
    return u.href;
  } catch { return null; }
}

// The user's shortcuts, then the most visited sites (Chrome's own list, as on its New Tab page), then the
// defaults. Each address once.
function tiles() {
  const out = [], seen = new Set();
  const add = (label, url, icon) => {
    if (out.length >= MAX_TILES || !url || seen.has(url)) return;
    seen.add(url);
    out.push({label, url, icon});
  };
  mine.forEach(item => item && add(item[0], item[1], false));
  visited.forEach(site => add(site.title || new URL(site.url).hostname, site.url, true));
  if (out.length < DEFAULTS.length) DEFAULTS.forEach(([label, url]) => add(label, url, false));
  return out;
}

function render() {
  const nav = document.querySelector("nav");
  nav.replaceChildren();
  tiles().forEach(({label, url, icon}) => {
    const a = document.createElement("a");
    const mark = document.createElement("span");
    mark.setAttribute("aria-hidden", "true");
    if (icon) {
      // The browser's local icon store; no network request.
      const img = document.createElement("img");
      img.alt = "";
      img.src = "/_favicon/?pageUrl=" + encodeURIComponent(url) + "&size=32";
      mark.append(img);
    } else {
      mark.textContent = Array.from(label)[0].toUpperCase();
    }
    a.href = url;
    a.append(mark, label);
    nav.append(a);
  });
}

el("search").onsubmit = async event => {
  event.preventDefault();
  const text = el("query").value.trim();
  if (!text) return;
  const url = address(text);
  if (url) location.assign(url);
  else {
    try { await chrome.search.query({text, disposition: "CURRENT_TAB"}); }
    catch { el("message").textContent = "Search unavailable. Try the address bar."; }
  }
};

function selectSlot() {
  const i = el("slot").selectedIndex;
  [el("name").value, el("url").value] = mine[i] || ["", ""];
  el("remove").disabled = !mine[i];
  el("url").setCustomValidity("");
}
el("edit").onclick = () => {
  el("slot").replaceChildren(...mine.map((item, i) => new Option(item ? item[0] : "Shortcut " + (i + 1))));
  selectSlot();
  dialog.showModal();
};
el("slot").onchange = selectSlot;
el("url").oninput = () => el("url").setCustomValidity("");
el("cancel").onclick = () => dialog.close();
el("remove").onclick = async () => {
  const i = el("slot").selectedIndex;
  try {
    await chrome.storage.local.remove("shortcut" + i);
    mine[i] = null;
    render();
  } catch { el("message").textContent = "Could not remove shortcut."; }
  dialog.close();
};
el("editor").onsubmit = async event => {
  event.preventDefault();
  const url = address(el("url").value);
  if (!url) {
    el("url").setCustomValidity("Enter an HTTP or HTTPS address.");
    el("url").reportValidity();
    return;
  }
  const i = el("slot").selectedIndex;
  const item = [el("name").value.trim() || new URL(url).hostname, url];
  try {
    await chrome.storage.local.set({["shortcut" + i]: item});
    mine[i] = item;
    render();
    dialog.close();
  } catch {
    dialog.close();
    el("message").textContent = "Could not save shortcut.";
  }
};

render();
const keys = mine.map((_, i) => "shortcut" + i);
Promise.all([
  chrome.storage.local.get(keys.concat(["settings", "profile"])),
  chrome.topSites.get().catch(() => [])
]).then(([saved, top]) => {
  keys.forEach((key, i) => {
    const pair = saved[key];
    if (Array.isArray(pair) && typeof pair[0] === "string" && pair[0].trim() &&
        typeof pair[1] === "string" && address(pair[1])) {
      mine[i] = [pair[0], address(pair[1])];
    }
  });
  visited = (top || []).filter(site => site && typeof site.url === "string" && address(site.url))
    .map(site => ({title: site.title, url: address(site.url)}));
  render();
  // Auto chose this page for the TV's memory: say so, and where Chrome's page is.
  const s = saved.settings || {};
  const manual = ["full", "medium", "saver"].includes(s.memProfile) || s.lite === "on" || s.lite === true ||
                 s.lite === "off";
  if (!manual && (saved.profile === "medium" || saved.profile === "saver")) {
    el("note").textContent = "A lighter New Tab page for this TV's memory. Chrome's own page: TV Tools, " +
                             "Memory profile Full.";
  }
});
