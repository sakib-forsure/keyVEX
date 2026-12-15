import { isWeak } from "./strength.js";
import { isPasswordEntry, isApiEntry, reminderStatus } from "./entryTypes.js";

const OLD_MS = 180 * 24 * 3600 * 1000;

/**
 * Scans decrypted PASSWORD entries for weak, reused and stale passwords.
 * API credentials and .env files are deliberately excluded: a token's "strength" or "reuse" is meaningless here and
 * must never be compared with, or mixed into, password hygiene scores (their values are never read at all).
 */
export function auditEntries(entries, now = Date.now()) {
  const pw = entries.filter(isPasswordEntry);
  const byPw = new Map();
  for (const e of pw) {
    if (!e.password) continue;
    if (!byPw.has(e.password)) byPw.set(e.password, []);
    byPw.get(e.password).push(e);
  }
  return {
    weak: pw.filter((e) => e.password && isWeak(e.password)),
    reused: [...byPw.values()].filter((g) => g.length > 1).flat(),
    old: pw.filter((e) => e.password && now - (e.updatedAt || e.createdAt || now) > OLD_MS)
  };
}

/**
 * Expiry / rotation reminders for API credentials. Looks at dates only (never at `secret`).
 * @returns {{ expired: object[], expiring: object[], rotate: object[], total: number }}
 */
export function auditApiEntries(entries, now = Date.now()) {
  const out = { expired: [], expiring: [], rotate: [], total: 0 };
  for (const e of entries) {
    if (!isApiEntry(e)) continue;
    const r = reminderStatus(e, now);
    if (r.status === "expired") out.expired.push(e);
    else if (r.status === "expiring") out.expiring.push(e);
    else if (r.status === "rotate") out.rotate.push(e);
  }
  out.total = out.expired.length + out.expiring.length + out.rotate.length;
  return out;
}
