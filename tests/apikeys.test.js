import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { startServer, PIN, MASTER, sample } from "./helpers.js";
import { VaultError, normalizeEntry } from "../src/core/vault.js";
import { readBackup } from "../src/core/backup.js";
import { auditEntries, auditApiEntries } from "../src/core/audit.js";
import {
  groupEntries, matchesTerm, reminderStatus, parseExpiry, toDateInput, faviconHost, cleanWebsite, entryTypeOf, MAX_PLAINTEXT_BYTES, CREDENTIAL_TYPES
} from "../src/core/entryTypes.js";
import { API_PROVIDERS, findProvider, secretShapeWarning } from "../src/data/providers.js";
import { resolveBrand, BRAND_SVG, SERVICES } from "../src/data/brands.js";
import { PROVIDER_LOGOS } from "../src/data/provider-logos.js";

const GH = { type: "api", service: "GitHub", providerId: "github", name: "CI token", credentialType: "pat", secret: "ghp_SECRETtoken1234567890abcdef", project: "KeyVEX" };

describe("type-aware records", () => {
  let srv, v;
  beforeEach(async () => { srv = await startServer(); v = srv.newVault(); await v.register(PIN, MASTER); });
  afterEach(async () => { await srv.close(); });

  describe("existing password records stay compatible", () => {
    it("legacy records (no type) load as passwords with all metadata; saved passwords keep their shape", async () => {
      const saved = await v.save({ ...sample, notes: "n", favorite: true });
      expect(saved.type).toBe("password");
      expect(saved).toMatchObject({ service: "GitHub", website: "github.com", username: "me@x.com", password: "S3cret!pass", category: "Work", notes: "n", favorite: true });
      expect(entryTypeOf({ service: "x", password: "y" })).toBe("password");
      expect(entryTypeOf({ type: "something-new" })).toBe("password");
      expect(v.list("password")).toHaveLength(1);
      expect(v.list("api")).toHaveLength(0);
    });

    it("a legacy backup item with no type restores as a password, then edits normally", async () => {
      const w = srv.newVault(); await w.register(PIN, "Green Tea Mountain 77?");
      await w.importEntries([{ service: "Old", username: "me", password: "OldPass!1", category: "Social", favorite: true, createdAt: 1000 }], PIN, { skipAuth: true });
      const e = w.list()[0];
      expect(e).toMatchObject({ type: "password", service: "Old", category: "Social", favorite: true, createdAt: 1000 });
      const edited = await w.save({ ...e, password: "NewPass!2" });
      expect(edited.password).toBe("NewPass!2");
      expect(edited.id).toBe(e.id);
    });

    it("website is optional: custom entries save without a URL (and with odd text)", async () => {
      const a = await v.save({ service: "My local bank", username: "me", password: "Pw!12345" });
      expect(a.website).toBe("");
      const b = await v.save({ service: "Router", website: "", password: "Pw!12345" });
      expect(b.website).toBe("");
      const c = await v.save({ service: "Door", website: "  front door app  ", password: "Pw!12345" });
      expect(c.website).toBe("front door app");
      expect(v.list()).toHaveLength(3);
    });

    it("password rules are unchanged", async () => {
      await expect(v.save({ service: "", password: "x" })).rejects.toMatchObject({ code: "INVALID_ENTRY" });
      await expect(v.save({ service: "X", password: "" })).rejects.toMatchObject({ code: "INVALID_ENTRY" });
    });
  });

  describe("API credentials", () => {
    it("create / read / edit / delete", async () => {
      const a = await v.save(GH);
      expect(a).toMatchObject({ type: "api", service: "GitHub", name: "CI token", credentialType: "pat", project: "KeyVEX", providerId: "github", category: "Other" });
      expect(a.secret).toBe(GH.secret);
      expect(a.password).toBeUndefined();
      const e = await v.save({ ...a, name: "Deploy token", notes: "hi", expiresAt: "2030-01-31", rotationDays: 90, secret: "ghp_NEWER1234567890abcdef" });
      expect(e).toMatchObject({ id: a.id, name: "Deploy token", notes: "hi", rotationDays: 90 });
      expect(toDateInput(e.expiresAt)).toBe("2030-01-31");
      expect(e.rotatedAt).toBeGreaterThan(0);                         // changing the secret counts as a rotation
      const same = await v.save({ ...e, notes: "again" });
      expect(same.rotatedAt).toBe(e.rotatedAt);                        // other edits don't
      await v.remove(PIN, a.id);
      expect(v.list()).toHaveLength(0);
    });

    it("supports every credential type, custom providers and manual entry", async () => {
      for (const t of CREDENTIAL_TYPES) {
        const e = await v.save({ type: "api", service: "Custom Cloud", name: t.label, credentialType: t.id, secret: "s-" + t.id });
        expect(e.credentialType).toBe(t.id);
        expect(e.providerId).toBe("");
      }
      expect(v.list("api")).toHaveLength(7);
      const bad = await v.save({ type: "api", service: "X", credentialType: "nonsense", secret: "s" });
      expect(bad.credentialType).toBe("api_key");
    });

    it("allows several secrets under the same provider and project", async () => {
      await v.save({ ...GH, name: "one" }); await v.save({ ...GH, name: "two", secret: "ghp_2" }); await v.save({ ...GH, name: "two", secret: "ghp_3" });
      expect(v.list("api").filter((e) => e.service === "GitHub" && e.project === "KeyVEX")).toHaveLength(3);
    });

    it("validates by type without requiring a password (and without echoing the secret)", async () => {
      await expect(v.save({ type: "api", service: "", secret: "s" })).rejects.toMatchObject({ code: "INVALID_ENTRY" });
      const err = await v.save({ type: "api", service: "GitHub", secret: "   " }).catch((e) => e);
      expect(err).toBeInstanceOf(VaultError);
      await expect(v.save({ type: "api", service: "G", secret: "x".repeat(20_000) })).rejects.toMatchObject({ code: "INVALID_ENTRY" });
      const dateErr = await v.save({ ...GH, secret: "SUPERSECRETVALUE123", expiresAt: "2030-02-31" }).catch((e) => e);
      expect(dateErr.code).toBe("INVALID_ENTRY");
      expect(dateErr.message).not.toContain("SUPERSECRETVALUE123");
      // optional things really are optional; name defaults sensibly
      const min = await v.save({ type: "api", service: "OpenAI", secret: "sk-abc" });
      expect(min).toMatchObject({ name: "OpenAI API Key", project: "", expiresAt: 0, rotationDays: 0, website: "", notes: "" });
      expect(min.password).toBeUndefined();
    });

    it("an existing record keeps its type even if the input claims another", async () => {
      const a = await v.save(GH);
      const again = await v.save({ ...a, type: "password", password: "nope" });
      expect(again.type).toBe("api");
    });

    it("API secrets never enter password auditing; reminders look at dates only", async () => {
      await v.save({ type: "api", service: "A", secret: "123" });
      await v.save({ type: "api", service: "B", secret: "123" });
      await v.save({ type: "env", project: "P", filename: ".env", content: "X=123\n" });
      const a = auditEntries(v.list());
      expect(a.weak).toHaveLength(0); expect(a.reused).toHaveLength(0); expect(a.old).toHaveLength(0);
      await v.save({ ...sample, password: "123" });
      expect(auditEntries(v.list()).weak).toHaveLength(1);

      const DAY = 86400000, now = Date.now();
      const mk = (o) => ({ type: "api", service: "S", secret: "x", createdAt: now, ...o });
      expect(reminderStatus(mk({ expiresAt: now - 3 * DAY })).status).toBe("expired");
      expect(reminderStatus(mk({ expiresAt: now + 5 * DAY })).status).toBe("expiring");
      expect(reminderStatus(mk({ expiresAt: now + 90 * DAY })).status).toBe("ok");
      expect(reminderStatus(mk({ rotationDays: 30, createdAt: now - 31 * DAY })).status).toBe("rotate");
      expect(reminderStatus(mk({ rotationDays: 30, rotatedAt: now - DAY })).status).toBe("ok");
      const r = auditApiEntries([mk({ expiresAt: now - DAY }), mk({ expiresAt: now + 2 * DAY }), mk({ rotationDays: 7, createdAt: now - 9 * DAY }), mk({}), { service: "pw", password: "x" }]);
      expect([r.expired.length, r.expiring.length, r.rotate.length, r.total]).toEqual([1, 1, 1, 3]);
    });
  });

  describe("environment files", () => {
    const CONTENT = "# prod\nA=1\n\nB=\"x y\" # c\nKEY='multi\nline'\n";
    it("stores the file byte for byte, keeps its name and project, allows several files per project", async () => {
      const a = await v.save({ type: "env", project: "KeyVEX", filename: ".env", content: CONTENT });
      await v.save({ type: "env", project: "KeyVEX", filename: ".env.local", content: "X=1" });
      await v.save({ type: "env", project: "KeyVEX", filename: ".env.production", content: "" });
      await v.save({ type: "env", project: "LiveLingo", filename: ".env", content: "Y=2\r\n" });
      expect(a).toMatchObject({ type: "env", project: "KeyVEX", filename: ".env", service: "KeyVEX" });
      expect(a.content).toBe(CONTENT);
      const groups = groupEntries(v.list("env"), { nameOf: (e) => e.project });
      expect(groups.map((g) => [g.name, g.total])).toEqual([["KeyVEX", 3], ["LiveLingo", 1]]);
      expect(v.list("env").find((e) => e.project === "LiveLingo").content).toBe("Y=2\r\n");
    });

    it("refuses a second file with the same name in a project (case-insensitive), but allows it in another project", async () => {
      await v.save({ type: "env", project: "KeyVEX", filename: ".env", content: "A=1" });
      await expect(v.save({ type: "env", project: "keyvex", filename: ".ENV", content: "A=2" })).rejects.toMatchObject({ code: "DUPLICATE_ENV" });
      await v.save({ type: "env", project: "Other", filename: ".env", content: "A=2" });
    });

    it("validates required fields and rejects binary content", async () => {
      await expect(v.save({ type: "env", project: "", filename: ".env", content: "" })).rejects.toMatchObject({ code: "INVALID_ENTRY" });
      await expect(v.save({ type: "env", project: "P", filename: "", content: "" })).rejects.toMatchObject({ code: "INVALID_ENTRY" });
      await expect(v.save({ type: "env", project: "P", filename: ".env", content: "a\u0000b" })).rejects.toMatchObject({ code: "INVALID_ENTRY" });
      expect((await v.save({ type: "env", project: "P", filename: "..\\..\\.env.local", content: "" })).filename).toBe(".env.local");
    });

    it("rejects an oversized file with a clear error and saves nothing (no silent truncation)", async () => {
      const big = "K=" + "x".repeat(MAX_PLAINTEXT_BYTES) + "\n";
      const err = await v.save({ type: "env", project: "P", filename: ".env", content: big }).catch((e) => e);
      expect(err.code).toBe("ENTRY_TOO_LARGE");
      expect(err.message).toMatch(/KB/);
      expect(err.message).not.toContain("xxxxxxxx");
      expect(v.list()).toHaveLength(0);
      // just under the limit is accepted and comes back intact
      const ok = "K=" + "y".repeat(60_000) + "\n";
      const saved = await v.save({ type: "env", project: "P", filename: ".env", content: ok });
      expect(saved.content).toBe(ok);
      // editing an existing file past the limit is refused and leaves the old content in place
      await expect(v.save({ ...saved, content: big })).rejects.toMatchObject({ code: "ENTRY_TOO_LARGE" });
      expect(v.get(saved.id).content).toBe(ok);
    });
  });

  describe("encryption, persistence and backup", () => {
    it("the server sees only ciphertext for API and env records", async () => {
      await v.save({ ...GH, notes: "private note", website: "https://github.com/settings/tokens" });
      await v.save({ type: "env", project: "SecretProject", filename: ".env.production", content: "DB_PASSWORD=hunter2-hunter2\n" });
      const dump = JSON.stringify(srv.db.prepare("SELECT * FROM entries").all());
      for (const s of [GH.secret, "GitHub", "CI token", "KeyVEX", "private note", "settings/tokens", "SecretProject", ".env.production", "DB_PASSWORD", "hunter2"]) expect(dump).not.toContain(s);
    });

    it("records survive lock → unlock with every field intact", async () => {
      const a = await v.save({ ...GH, expiresAt: "2031-05-06", rotationDays: 60, docsUrl: "https://docs.github.com/x" });
      const e = await v.save({ type: "env", project: "P", filename: ".env.local", content: "# c\nA=1\n" });
      await v.save(sample);
      v.lock();
      const w = srv.newVault(); await w.signIn(PIN, MASTER);
      expect(w.get(a.id)).toMatchObject({ ...a });
      expect(w.get(e.id)).toMatchObject({ type: "env", content: "# c\nA=1\n", filename: ".env.local" });
      expect(w.list("password")).toHaveLength(1);
    });

    it("backup → restore round-trips all three record types into another account; duplicates are skipped", async () => {
      const a = await v.save(GH); const e = await v.save({ type: "env", project: "P", filename: ".env", content: "A=\"1 2\"\n# end" }); await v.save(sample);
      const file = await v.exportBackup(PIN);
      for (const s of [GH.secret, "A=\"1 2\"", "CI token"]) expect(file).not.toContain(s);
      const items = await readBackup(file, { passkey: PIN, master: MASTER });
      expect(items.find((i) => i.id === a.id)).toMatchObject({ type: "api", secret: GH.secret, project: "KeyVEX" });
      const w = srv.newVault(); await w.register(PIN, "Green Tea Mountain 77?");
      expect(await w.importEntries(items, "", { skipAuth: true })).toBe(3);
      expect(w.lastImportReport).toMatchObject({ added: 3, duplicates: 0, rejected: [] });
      expect(w.get(a.id).secret).toBe(GH.secret);
      expect(w.get(e.id).content).toBe("A=\"1 2\"\n# end");
      expect(w.get(e.id).filename).toBe(".env");
      expect(await w.importEntries(items, "", { skipAuth: true })).toBe(0);
      expect(w.lastImportReport.duplicates).toBe(3);
    });

    it("an oversized record in a backup is reported, never silently dropped, and the rest still imports", async () => {
      const w = srv.newVault(); await w.register(PIN, "Green Tea Mountain 77?");
      const n = await w.importEntries([
        { type: "env", project: "Huge", filename: ".env", content: "K=" + "z".repeat(MAX_PLAINTEXT_BYTES) },
        { type: "api", service: "OK", secret: "s" }
      ], "", { skipAuth: true });
      expect(n).toBe(1);
      expect(w.lastImportReport.rejected).toEqual([{ code: "ENTRY_TOO_LARGE", type: "env", label: "Huge" }]);
      expect(JSON.stringify(w.lastImportReport)).not.toContain("zzzz");
    });

    it("importing the same API secret twice dedupes, but a different value under the same label is kept", async () => {
      const w = srv.newVault(); await w.register(PIN, "Green Tea Mountain 77?");
      await w.importEntries([{ ...GH }, { ...GH }, { ...GH, secret: "other-value" }], "", { skipAuth: true });
      expect(w.list("api")).toHaveLength(2);
    });
  });

  describe("secret leakage", () => {
    it("no console output and no error message ever contains a secret, even on failures", async () => {
      const SECRET = "LEAKCHECK-9f3a1c-secret-value";
      const spies = ["log", "info", "warn", "error", "debug"].map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
      const msgs = [];
      const attempt = async (fn) => { try { await fn(); } catch (e) { msgs.push(String(e?.message), String(e?.code)); } };
      await attempt(() => v.save({ type: "api", service: "", secret: SECRET }));
      await attempt(() => v.save({ type: "api", service: "S", secret: SECRET, expiresAt: "bogus-date" }));
      await attempt(() => v.save({ type: "env", project: "", filename: ".env", content: `A=${SECRET}` }));
      await attempt(() => v.save({ type: "env", project: "P", filename: ".env", content: `A=${SECRET}\u0000` }));
      await attempt(() => v.save({ type: "env", project: "P", filename: ".env", content: `A=${SECRET}${"x".repeat(MAX_PLAINTEXT_BYTES)}` }));
      const ok = await v.save({ type: "api", service: "S", secret: SECRET });
      await attempt(() => v.save({ type: "env", project: "P", filename: ".env", content: "A=1" }).then(() => v.save({ type: "env", project: "P", filename: ".env", content: `A=${SECRET}` })));
      await attempt(() => v.remove("000000", ok.id));
      await v.exportBackup(PIN);
      spies.forEach((s) => s.mockRestore());
      const out = [...msgs, ...spies.flatMap((s) => s.mock.calls.flat().map(String))].join("\n");
      expect(out).not.toContain(SECRET);
      expect(msgs.length).toBeGreaterThan(4);
    });

    it("new modules never log and never use VITE_ variables; nothing private is baked into the bundle config", () => {
      const files = ["src/core/entryTypes.js", "src/core/env.js", "src/data/providers.js", "src/ui/sheets/apiForm.js", "src/ui/sheets/apiDetail.js", "src/ui/sheets/envManager.js", "src/ui/sheets/deleteEntry.js", "src/ui/components/avatar.js"];
      for (const f of files) {
        const src = readFileSync(new URL("../" + f, import.meta.url), "utf8");
        expect(src, f).not.toMatch(/console\.(log|info|warn|error|debug)/);
        expect(src, f).not.toMatch(/VITE_|import\.meta\.env/);
        expect(src, f).not.toMatch(/\bfetch\(|XMLHttpRequest|sendBeacon/);   // nothing here talks to a server
      }
    });
  });
});

describe("grouping, sorting and search", () => {
  const mk = (service, username, extra = {}) => ({ id: `${service}-${username}`, service, username, website: "", ...extra });
  const data = [
    mk("Gmail", "a@gmail.com"), mk("Gmail", "b@gmail.com"), mk("gmail ", "c@gmail.com"),
    mk("GitHub", "me", { website: "github.com" }), mk("GitHub", "work"),
    mk("Facebook", "fb1"), mk("Facebook", "fb2"),
    mk("Zed", "z"), mk("Apple", "ap"), mk("Netflix", "n", { website: "netflix.com" })
  ];

  it("groups by service (case/space-insensitive), counts accounts, sorts by count desc then alphabetically", () => {
    const g = groupEntries(data);
    expect(g.map((x) => [x.name, x.total])).toEqual([["Gmail", 3], ["Facebook", 2], ["GitHub", 2], ["Apple", 1], ["Netflix", 1], ["Zed", 1]]);
    expect(g[0].items).toHaveLength(3);
  });

  it("filtering decides what is shown, but the total (and the order) still reflect all accounts", () => {
    const g = groupEntries(data, { filter: (e) => matchesTerm(e, "github") });
    expect(g.map((x) => [x.name, x.total, x.items.length])).toEqual([["GitHub", 2, 2]]);
    const byUser = groupEntries(data, { filter: (e) => matchesTerm(e, "c@gmail") });
    expect(byUser.map((x) => [x.name, x.total, x.items.length])).toEqual([["Gmail", 3, 1]]);
    expect(groupEntries(data, { filter: (e) => matchesTerm(e, "NETFLIX.com") }).map((x) => x.name)).toEqual(["Netflix"]);   // website, case-insensitive
    expect(groupEntries(data, { filter: () => false })).toEqual([]);
  });

  it("accounts stay independently addressable inside a group and can be sorted", () => {
    const g = groupEntries(data, { within: (a, b) => b.username.localeCompare(a.username) });
    expect(g[0].items.map((e) => e.username)).toEqual(["c@gmail.com", "b@gmail.com", "a@gmail.com"]);
    expect(new Set(g.flatMap((x) => x.items.map((e) => e.id))).size).toBe(data.length);
  });

  it("many accounts on one service stay together (e.g. 12 GitHub accounts)", () => {
    const many = Array.from({ length: 12 }, (_, i) => mk("GitHub", "u" + i));
    const g = groupEntries([...many, mk("Other", "x")]);
    expect(g[0]).toMatchObject({ name: "GitHub", total: 12 });
  });
});

describe("provider templates and logos", () => {
  it("every template has name, type, https token page, optional docs URL and a resolvable logo", () => {
    expect(API_PROVIDERS.length).toBeGreaterThanOrEqual(25);
    const ids = new Set();
    for (const p of API_PROVIDERS) {
      expect(ids.has(p.id), p.id).toBe(false); ids.add(p.id);
      expect(p.name).toBeTruthy();
      expect(CREDENTIAL_TYPES.some((c) => c.id === p.credentialType), p.id).toBe(true);
      for (const u of [p.dashboardUrl, p.docsUrl].filter(Boolean)) {
        const url = new URL(u);
        expect(url.protocol, p.id).toBe("https:");
        expect(url.search, p.id).toBe("");
        expect(url.username, p.id).toBe("");
      }
      expect(resolveBrand(p.name, p.id), p.id).toBeTruthy();
      expect(BRAND_SVG[p.logo] || PROVIDER_LOGOS[p.logo], p.id).toBeTruthy();
      if (p.pattern) expect(() => new RegExp(p.pattern)).not.toThrow();
    }
  });

  it("all the providers named in the brief exist", () => {
    for (const n of ["GitHub", "OpenAI", "Google Gemini", "GitLab", "Cloudflare", "Supabase", "Firebase", "Discord", "Anthropic", "Vercel", "Netlify", "Render", "Stripe"]) expect(findProvider(n), n).toBeTruthy();
  });

  it("selecting GitHub gives a Personal Access Token and its official token page", () => {
    const g = findProvider("github");
    expect(g.credentialType).toBe("pat");
    expect(g.dashboardUrl).toBe("https://github.com/settings/tokens");
    expect(findProvider("Gemini").id).toBe("gemini");
    expect(findProvider("aws").name).toBe("Amazon Web Services");
    expect(findProvider("does-not-exist")).toBeNull();
  });

  it("OpenAI API keys are not confused with ChatGPT logins", () => {
    expect(findProvider("openai").note).toMatch(/ChatGPT/);
    expect(findProvider("chatgpt")).toBeNull();                       // not an API template
    expect(SERVICES.some((s) => s.name === "ChatGPT")).toBe(true);    // it is a password preset
    expect(resolveBrand("ChatGPT")).toEqual(resolveBrand("OpenAI"));  // same mark, separate entries
  });

  it("soft secret-shape hints are non-blocking and never echo the secret", () => {
    expect(secretShapeWarning("github", "ghp_abcdef")).toBe("");
    const w = secretShapeWarning("github", "totally-wrong-SECRET123");
    expect(w).toMatch(/GitHub/);
    expect(w).not.toContain("SECRET123");
    expect(secretShapeWarning("nope", "x")).toBe("");
  });

  it("logo priority: offline brand → provider logo → (UI) favicon → initial", () => {
    expect(resolveBrand("GitHub")).toBe(BRAND_SVG.github);
    expect(resolveBrand("Hugging Face")).toBe(PROVIDER_LOGOS.huggingface);
    expect(resolveBrand("some custom thing")).toBeNull();
    expect(resolveBrand("Acme Cloud", "supabase")).toBe(PROVIDER_LOGOS.supabase);     // template id wins for custom-named records
    expect(readFileSync(new URL("../src/data/brands.js", import.meta.url), "utf8")).toBe(readFileSync(new URL("../src/ui/brands-catalog.js", import.meta.url), "utf8"));
  });

  it("favicon hosts: only public https-style names; never IPs, localhost or intranet names", () => {
    expect(faviconHost("github.com")).toBe("github.com");
    expect(faviconHost("https://Accounts.Example.org/login?x=1")).toBe("accounts.example.org");
    for (const bad of ["", "localhost", "http://127.0.0.1:3000", "192.168.1.1", "router.local", "nas.lan", "intranet", "[::1]", "javascript:alert(1)", "ftp://x.com", "not a url at all", "my.corp", "x.internal"]) expect(faviconHost(bad), bad).toBeNull();
    expect(cleanWebsite("javascript:alert(1)")).toBe("");
    expect(cleanWebsite(" github.com/settings ")).toBe("github.com/settings");
    expect(parseExpiry("2030-02-31")).toBe(0);
  });
});

describe("normalizeEntry (pure)", () => {
  it("is type-aware and never throws for a legacy password shape", () => {
    expect(normalizeEntry({ service: "S", password: "p" }).type).toBe("password");
    expect(() => normalizeEntry({ type: "api", service: "S" })).toThrow(/secret/i);
    expect(() => normalizeEntry({ type: "env", project: "P" })).toThrow(/File name/);
    expect(normalizeEntry({ type: "api", service: "S", secret: "  padded\n" }).secret).toBe("padded");
  });
  it("source directory has the new files wired in (smoke)", () => {
    expect(readdirSync(new URL("../src/ui/sheets/", import.meta.url))).toEqual(expect.arrayContaining(["apiForm.js", "apiDetail.js", "envManager.js"]));
  });
});
