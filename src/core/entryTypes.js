/**
 * Entry types, limits and pure helpers shared by the vault service, the UI and the tests.
 *
 * Every vault record is one AES-256-GCM sealed JSON document. Three shapes live in the same encrypted collection:
 *   - "password": the original KeyVEX login (service, website, username, password, category …).  Legacy records have
 *                 NO `type` field and are always read as passwords.
 *   - "api":      a developer credential (API key, token, client secret …). The secret is stored in `secret`,
 *                 never in `password`, so it can never enter password-strength / reuse auditing.
 *   - "env":      one environment file (.env, .env.local …). `content` is the original file text, byte for byte;
 *                 variables are parsed from it on demand (see env.js), so nothing is stored twice.
 *
 * Nothing in this file touches the network, the DOM, or logs a value.
 */

export const ENTRY_TYPES = Object.freeze(["password", "api", "env"]);
export const TYPE_PASSWORD = "password";
export const TYPE_API = "api";
export const TYPE_ENV = "env";

/** Credential kinds an API record can have. `id` is what is stored; `label` is what the UI shows. */
export const CREDENTIAL_TYPES = Object.freeze([
  { id: "api_key", label: "API Key" },
  { id: "pat", label: "Personal Access Token" },
  { id: "access_token", label: "Access Token" },
  { id: "refresh_token", label: "Refresh Token" },
  { id: "client_secret", label: "Client Secret" },
  { id: "webhook_secret", label: "Webhook Secret" },
  { id: "other", label: "Other" }
]);
export const CREDENTIAL_TYPE_IDS = Object.freeze(CREDENTIAL_TYPES.map((c) => c.id));
export const credentialLabel = (id) => CREDENTIAL_TYPES.find((c) => c.id === id)?.label || "Other";

/** Rotation reminder choices, in days (0 = no reminder). */
export const ROTATION_CHOICES = Object.freeze([0, 30, 60, 90, 180, 365]);
export const EXPIRY_WARN_DAYS = 14;

export const LIMITS = Object.freeze({
  service: 80,
  website: 200,
  username: 200,
  password: 1024,
  notes: 2000,
  // API records
  name: 120,
  project: 80,
  secret: 16_384,
  docsUrl: 300,
  // Env records
  filename: 120
});

/**
 * Server-side ceiling for one sealed record (`server/validate.js` → LIMITS.entryData = 128 KiB of base64url).
 * Firestore allows more, but a record must fit the strictest backend so it can sync everywhere.
 */
export const MAX_SEALED_B64 = 128 * 1024;
const GCM_TAG_BYTES = 16;
const utf8 = new TextEncoder();

/** Exact length of the base64url ciphertext that `seal()` will produce for this plaintext JSON byte length. */
export const sealedB64Length = (plainBytes) => Math.ceil(((plainBytes + GCM_TAG_BYTES) * 4) / 3);
/** Largest plaintext JSON (bytes) that still fits one server record. */
export const MAX_PLAINTEXT_BYTES = Math.floor((MAX_SEALED_B64 * 3) / 4) - GCM_TAG_BYTES;

export function entrySizeBytes(entry) {
  return utf8.encode(JSON.stringify(entry)).length;
}

/** { ok, bytes, max } — `bytes` is the size of the whole JSON record that would be encrypted. */
export function checkEntryFits(entry) {
  const bytes = entrySizeBytes(entry);
  return { ok: sealedB64Length(bytes) <= MAX_SEALED_B64, bytes, max: MAX_PLAINTEXT_BYTES };
}

export const formatBytes = (n) => {
  const v = Number(n) || 0;
  if (v < 1024) return `${v} B`;
  if (v < 1024 * 1024) return `${(v / 1024).toFixed(v < 10 * 1024 ? 1 : 0)} KB`;
  return `${(v / 1024 / 1024).toFixed(1)} MB`;
};

/** Legacy records (no `type`) and anything unknown are passwords. */
export function entryTypeOf(e) {
  return e && ENTRY_TYPES.includes(e.type) ? e.type : TYPE_PASSWORD;
}
export const isPasswordEntry = (e) => entryTypeOf(e) === TYPE_PASSWORD;
export const isApiEntry = (e) => entryTypeOf(e) === TYPE_API;
export const isEnvEntry = (e) => entryTypeOf(e) === TYPE_ENV;

/* ------------------------------------------------------------------------------------------------ websites */

/**
 * Optional website normaliser. Returns "" for empty input, never throws, never rejects a record.
 * Strips control characters and whitespace; keeps whatever the user typed otherwise (e.g. "github.com").
 * Dangerous schemes are dropped here too (they are also refused again wherever a link is opened).
 */
export function cleanWebsite(v, max = LIMITS.website) {
  // eslint-disable-next-line no-control-regex
  const s = String(v ?? "").replace(/[\u0000-\u001f\u007f\s]+/g, "").slice(0, max);
  if (!s) return "";
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(s);
  if (scheme && !/^https?$/i.test(scheme[1]) && !/^[a-z0-9.-]+:\d+/i.test(s)) return "";
  return s;
}

/** Parses a user supplied website into a URL, or null. Only http(s). */
export function parseWebsite(site) {
  const s = String(site || "").trim();
  if (!s) return null;
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(s) ? s : "https://" + s);
    return u.protocol === "https:" || u.protocol === "http:" ? u : null;
  } catch { return null; }
}

/**
 * Host that is safe to request a favicon from: a public-looking DNS name. Refuses IP literals, localhost, single-label
 * and intranet-style names so the app can never be used to probe a local network.
 */
export function faviconHost(site) {
  const u = parseWebsite(site);
  if (!u) return null;
  const host = u.hostname.toLowerCase().replace(/\.$/, "");
  if (!host.includes(".")) return null;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host) || host.includes(":") || host.startsWith("[")) return null;
  if (/(^|\.)(localhost|local|internal|intranet|lan|home|corp|test|invalid|example)$/.test(host)) return null;
  if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(host)) return null;
  return host;
}

/* ------------------------------------------------------------------------------------------------ dates */

/** "YYYY-MM-DD" (from <input type=date>) or a timestamp → ms at local noon, or 0 when empty/invalid. */
export function parseExpiry(v) {
  if (v == null || v === "") return 0;
  if (typeof v === "number") return Number.isFinite(v) && v > 0 ? Math.round(v) : 0;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v).trim());
  if (m) {
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0, 0);
    return Number.isNaN(d.getTime()) || d.getMonth() !== Number(m[2]) - 1 ? 0 : d.getTime();
  }
  const t = Date.parse(String(v));
  return Number.isFinite(t) && t > 0 ? t : 0;
}
export function toDateInput(ms) {
  if (!ms) return "";
  const d = new Date(ms);
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

const DAY = 24 * 3600 * 1000;

/**
 * Reminder state for one API record. Looks only at dates — never at the secret.
 * @returns {{ status: "expired"|"expiring"|"rotate"|"ok", daysLeft?: number, daysOverdue?: number }}
 */
export function reminderStatus(e, now = Date.now()) {
  const exp = Number(e?.expiresAt) || 0;
  if (exp) {
    const endOfDay = new Date(exp); endOfDay.setHours(23, 59, 59, 999);
    if (endOfDay.getTime() < now) return { status: "expired", daysOverdue: Math.max(1, Math.ceil((now - endOfDay.getTime()) / DAY)) };
    const left = Math.ceil((endOfDay.getTime() - now) / DAY);
    if (left <= EXPIRY_WARN_DAYS) return { status: "expiring", daysLeft: left };
  }
  const every = Number(e?.rotationDays) || 0;
  if (every > 0) {
    const base = Number(e?.rotatedAt) || Number(e?.createdAt) || now;
    const due = base + every * DAY;
    if (due <= now) return { status: "rotate", daysOverdue: Math.max(0, Math.floor((now - due) / DAY)) };
    const left = Math.ceil((due - now) / DAY);
    if (left <= EXPIRY_WARN_DAYS) return { status: "rotate", daysLeft: left };
  }
  return { status: "ok" };
}

/* ------------------------------------------------------------------------------------------------ grouping */

const collator = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });
export const groupKey = (name) => String(name || "").trim().replace(/\s+/g, " ").toLowerCase() || "(unnamed)";

/**
 * Groups entries by service/provider/project name.
 *   - group order: total account count (all `entries` that share the key), highest first; ties alphabetical;
 *   - `filter` only decides which accounts are *shown*; `total` always counts every account in the group.
 *   - groups with nothing to show are omitted.
 * @param {object[]} entries
 * @param {{ nameOf?: (e)=>string, filter?: (e)=>boolean, within?: (a,b)=>number }} [opts]
 */
export function groupEntries(entries, { nameOf = (e) => e.service, filter = () => true, within } = {}) {
  const map = new Map();
  for (const e of entries) {
    const display = String(nameOf(e) || "").trim() || "Untitled";
    const key = groupKey(display);
    let g = map.get(key);
    if (!g) { g = { key, name: display, total: 0, items: [] }; map.set(key, g); }
    g.total++;
    if (filter(e)) g.items.push(e);
  }
  const groups = [...map.values()].filter((g) => g.items.length > 0);
  if (within) groups.forEach((g) => g.items.sort(within));
  groups.sort((a, b) => (b.total - a.total) || collator.compare(a.name, b.name));
  return groups;
}

/** Search across service, username and website (passwords) — case-insensitive, any word order not required. */
export function matchesTerm(e, term, fields = ["service", "username", "website"]) {
  const t = String(term || "").trim().toLowerCase();
  if (!t) return true;
  return fields.some((f) => String(e?.[f] || "").toLowerCase().includes(t));
}
