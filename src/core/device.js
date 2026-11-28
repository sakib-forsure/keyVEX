/**
 * This browser's identity for the "Where you're logged in" list.
 * The id is random and stays in this browser's localStorage; the label ("Chrome on Windows") is built from the user agent.
 */
const ID_KEY = "keyvex_device_id";
const SINCE_KEY = "keyvex_device_since";

const rand = () => {
  const b = new Uint8Array(12);
  (globalThis.crypto || {}).getRandomValues?.(b);
  return [...b].map((x) => x.toString(16).padStart(2, "0")).join("") || String(Date.now()) + Math.random().toString(16).slice(2, 10);
};

let memId = null;
let memSince = null;

export function getDeviceId() {
  try {
    let id = localStorage.getItem(ID_KEY);
    if (!id) { id = rand(); localStorage.setItem(ID_KEY, id); }
    return id;
  } catch {
    return (memId ||= rand());
  }
}

/** When this browser first signed in (used as the record's immutable createdAt). */
export function getDeviceSince() {
  try {
    let v = Number(localStorage.getItem(SINCE_KEY) || 0);
    if (!v) { v = Date.now(); localStorage.setItem(SINCE_KEY, String(v)); }
    return v;
  } catch {
    return (memSince ||= Date.now());
  }
}

export function describeDevice(ua = (typeof navigator !== "undefined" && navigator.userAgent) || "") {
  let os = "Unknown OS";
  if (/iPhone|iPod/.test(ua)) os = "iPhone";
  else if (/iPad/.test(ua) || (typeof navigator !== "undefined" && navigator.platform === "MacIntel" && (navigator.maxTouchPoints || 0) > 1)) os = "iPad";
  else if (/Android/.test(ua)) os = "Android";
  else if (/Windows/.test(ua)) os = "Windows";
  else if (/Mac OS X|Macintosh/.test(ua)) os = "Mac";
  else if (/CrOS/.test(ua)) os = "ChromeOS";
  else if (/Linux/.test(ua)) os = "Linux";

  let browser = "Browser";
  if (/EdgiOS|Edg\//.test(ua)) browser = "Edge";
  else if (/OPR\/|OPiOS/.test(ua)) browser = "Opera";
  else if (/SamsungBrowser/.test(ua)) browser = "Samsung Internet";
  else if (/FxiOS|Firefox/.test(ua)) browser = "Firefox";
  else if (/CriOS|Chrome|Chromium/.test(ua)) browser = "Chrome";
  else if (/Safari/.test(ua)) browser = "Safari";

  const installed = (() => {
    try { return Boolean(navigator.standalone) || matchMedia("(display-mode: standalone)").matches; } catch { return false; }
  })();
  const kind = os === "iPad" ? "tablet" : /iPhone|Android/.test(os) ? (/Mobile/.test(ua) || os === "iPhone" ? "phone" : "tablet") : "desktop";
  return { label: `${installed ? "KeyVEX app" : browser} on ${os}`, kind };
}
