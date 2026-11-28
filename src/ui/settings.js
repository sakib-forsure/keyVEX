import { logoSvg, themeBg } from "./logo.js";

/** Non-sensitive UI preferences (never secrets). */
const KEY = "keyvex.settings";
/** One theme only (sky-to-navy glass, colours fixed). The glass slider is the only appearance control. */
export const DEFAULT_GLASS = 60;
const DEFAULTS = { autoLockMin: 5, lockOnHide: false, glass: DEFAULT_GLASS, sort: "recent", view: "grid" };

const clamp = (v, def) => { const n = Number(v); return Number.isFinite(n) ? Math.min(100, Math.max(0, Math.round(n))) : def; };
/** Glass strength 0 (solid, flat) … 100 (clear, frosted). Drives --gl, which scales blur, transparency, rim light and shadow everywhere. */
export const normalizeGlass = (g) => clamp(g, DEFAULT_GLASS);

export function getSettings() {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch { /* corrupt / blocked */ }
  delete saved.theme; delete saved.tone; // retired dark / light picker and tone slider
  return { ...DEFAULTS, ...saved, glass: normalizeGlass(saved.glass ?? DEFAULTS.glass) };
}
export function setSetting(name, value) {
  try { localStorage.setItem(KEY, JSON.stringify({ ...getSettings(), [name]: value })); } catch { /* storage blocked */ }
}

export function applyGlass(v = getSettings().glass) {
  const g = normalizeGlass(v);
  const root = document.documentElement;
  root.style.setProperty("--gl", String(g / 100));
  root.dataset.glass = g === 0 ? "off" : "on";
}
export function applyAppearance(s = getSettings()) { applyGlass(s.glass); }
export function resetAppearance() {
  setSetting("glass", DEFAULT_GLASS);
  applyAppearance({ glass: DEFAULT_GLASS });
  return { glass: DEFAULT_GLASS };
}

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
