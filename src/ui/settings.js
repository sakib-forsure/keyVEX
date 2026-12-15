import { logoSvg, themeBg } from "./logo.js";

/** Non-sensitive UI preferences (never secrets). */
const KEY = "keyvex.settings";
/** One theme, one fixed glass level: full glass (100). There is no slider; nothing can change this value. */
export const GLASS = 100;
const DEFAULTS = { autoLockMin: 5, lockOnHide: false, glass: GLASS, sort: "recent", view: "grid", favicons: true, mode: "passwords", apiGroup: "provider" };

/** Always full glass, whatever was stored before (older versions had a Solid ↔ Clear slider). */
export const normalizeGlass = () => GLASS;

export function getSettings() {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch { /* corrupt / blocked */ }
  delete saved.theme; delete saved.tone; // retired dark / light picker and tone slider
  return { ...DEFAULTS, ...saved, glass: GLASS };
}
export function setSetting(name, value) {
  if (name === "glass") return; // fixed
  try { localStorage.setItem(KEY, JSON.stringify({ ...getSettings(), [name]: value, glass: GLASS })); } catch { /* storage blocked */ }
}

/** Drives --gl (0…1) which scales blur, transparency, rim light and shadow everywhere. */
export function applyGlass() {
  const root = document.documentElement;
  root.style.setProperty("--gl", "1");
  root.dataset.glass = "on";
}
export function applyAppearance() { applyGlass(); }

export { logoSvg };

/** Sets (or creates) a <link>/<meta> in <head> and returns it. */
function headEl(tag, selector, attrs) {
  let el = document.head.querySelector(selector);
  if (!el) { el = document.createElement(tag); document.head.append(el); }
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
}

/** Marks <html> with the single KeyVEX theme and sets the browser-tab icon + theme-color to match the logo. */
export function applyTheme() {
  document.documentElement.dataset.theme = "keyvex";
  try {
    const iconHref = "data:image/svg+xml," + encodeURIComponent(logoSvg({ id: "tab" }));
    const tab = document.head.querySelector('link[rel="icon"]');
    if (!tab || tab.getAttribute("href") !== iconHref) {
      document.querySelectorAll('link[rel="icon"]').forEach((l) => l.remove());
      const link = document.createElement("link");
      link.rel = "icon"; link.type = "image/svg+xml"; link.href = iconHref;
      document.head.append(link);
    }
    headEl("link", 'link[rel="alternate icon"]', { rel: "alternate icon", href: "/icons/icon.svg", type: "image/svg+xml" });
    headEl("link", 'link[rel="apple-touch-icon"]', { rel: "apple-touch-icon", href: "/icons/apple-touch-icon.png" });
    headEl("meta", 'meta[name="theme-color"]', { name: "theme-color", content: themeBg() });
  } catch { /* no document head (tests) */ }
}
