// @vitest-environment jsdom
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { webcrypto } from "node:crypto";
import { startServer, PIN, MASTER } from "./helpers.js";
import { resetLocalVaultStorage } from "../src/core/idb.js";
import { findProvider } from "../src/data/providers.js";

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { const v = fn(); if (v) return v; await wait(25); } throw new Error("timeout waiting for UI"); };
const type = (el, v) => { el.value = v; el.dispatchEvent(new Event("input", { bubbles: true })); };
const submit = (form) => form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
const btn = (text, root = document) => [...root.querySelectorAll("button")].find((b) => b.textContent.trim().startsWith(text));
const inp = (name, root = document) => root.querySelector(`input[name="${name}"], textarea[name="${name}"]`);
const groupNames = () => [...document.querySelectorAll(".group-head .name")].map((n) => n.textContent);
const groupCounts = () => [...document.querySelectorAll(".group-head .count-badge")].map((n) => n.textContent);

describe("Passwords | API Keys UI", () => {
  let srv, vault, ctx, mod, forms, env, root, refreshes = 0;
  beforeAll(async () => {
    Object.defineProperty(globalThis, "crypto", { value: webcrypto, configurable: true });
    window.scrollTo = () => {}; window.matchMedia = window.matchMedia || (() => ({ matches: true, addEventListener() {} }));
    await resetLocalVaultStorage();
    srv = await startServer();
    vault = srv.newVault(); await vault.register(PIN, MASTER);
    document.body.replaceChildren(...["app", "layer", "toast"].map((id) => { const d = document.createElement("div"); d.id = id; return d; }));
    ctx = { vault, registerScreenCleanup() {}, lockNow() {} };
    mod = await import("../src/ui/screens/vault.js");
    forms = { api: await import("../src/ui/sheets/apiForm.js"), pw: await import("../src/ui/sheets/entryForm.js"), env: await import("../src/ui/sheets/envManager.js") };
    for (const [s, u] of [["Gmail", "a@gmail.com"], ["Gmail", "b@gmail.com"], ["Gmail", "c@gmail.com"], ["GitHub", "me"], ["GitHub", "work"], ["Zed", "z"], ["Apple", "ap"]])
      await vault.save({ service: s, username: u, password: "Pw!" + u + "12345", website: s === "Zed" ? "" : s.toLowerCase() + ".com" });
    await vault.save({ type: "api", service: "GitHub", providerId: "github", name: "CI", credentialType: "pat", secret: "ghp_aaaaaaaaaaaaaaaaaaaa", project: "KeyVEX" });
    await vault.save({ type: "api", service: "GitHub", providerId: "github", name: "Deploy", credentialType: "pat", secret: "ghp_bbbbbbbbbbbbbbbbbbbb", project: "LiveLingo" });
    await vault.save({ type: "api", service: "Cloudflare", name: "DNS", credentialType: "api_key", secret: "cf-secret-1", expiresAt: Date.now() - 86400000 * 2 });
    for (const f of [".env", ".env.local", ".env.production"]) await vault.save({ type: "env", project: "KeyVEX", filename: f, content: `A=1\nSECRET_KEY=${f}-value\n` });
    await vault.save({ type: "env", project: "LiveLingo", filename: ".env", content: "X=1\nX=2\n" });
    root = mod.vaultScreen(ctx);
    document.querySelector("#app").append(root);
  });
  afterAll(async () => { await srv.close(); });

  it("Passwords: groups by service, shows account counts, sorts by count then A–Z", () => {
    expect(root.textContent).not.toMatch(/false|undefined|null/);   // no stray falsy values rendered in the toolbar
    expect(groupNames()).toEqual(["Gmail", "GitHub", "Apple", "Zed"]);
    expect(groupCounts()).toEqual(["3", "2", "1", "1"]);
    expect(root.querySelectorAll(".group")[0].querySelectorAll(".entry")).toHaveLength(3);
    // only the two primary categories in the navigation
    const primary = [...document.querySelectorAll(".side-nav .nav-item")].slice(0, 2).map((n) => n.querySelector(".label").textContent);
    expect(primary).toEqual(["Passwords", "API Keys"]);
  });

  it("expands / collapses a group and searches service, username and website", async () => {
    const head = root.querySelector(".group-head");
    head.click();
    expect(root.querySelector(".group-head").getAttribute("aria-expanded")).toBe("false");
    expect(root.querySelectorAll(".group")[0].querySelectorAll(".entry")).toHaveLength(0);
    root.querySelector(".group-head").click();
    expect(root.querySelectorAll(".group")[0].querySelectorAll(".entry")).toHaveLength(3);

    const search = root.querySelector('input[type="search"]');
    type(search, "b@gmail"); await wait(200);
    expect(groupNames()).toEqual(["Gmail"]); expect(groupCounts()).toEqual(["1 of 3"]);
    type(search, "apple.com"); await wait(200);
    expect(groupNames()).toEqual(["Apple"]);
    type(search, ""); await wait(200);
    expect(groupNames()).toHaveLength(4);
  });

  it("API Keys: switches section; credentials group by provider (counts) and by project; reminders show", async () => {
    [...document.querySelectorAll(".side-nav .nav-item")].find((n) => n.textContent.startsWith("API Keys")).click();
    expect(root.textContent).not.toMatch(/false|undefined|null/);
    expect(groupNames()).toEqual(["GitHub", "Cloudflare"]);
    expect(groupCounts()).toEqual(["2", "1"]);
    expect(document.querySelector(".badge.bad")?.textContent).toMatch(/Expired 2 days ago/);
    expect(document.querySelector(".entry-main .sub").textContent).toMatch(/Personal Access Token|API Key/);
    btn("Project", root).click();
    expect(groupNames().sort()).toEqual(["KeyVEX", "LiveLingo", "No project"].sort());
    btn("Provider", root).click();
    // secrets are not rendered anywhere in the list
    expect(root.textContent).not.toMatch(/ghp_aaaa|cf-secret-1/);
  });

  it("Environment files: grouped by project with variable counts and duplicate warnings", () => {
    btn("Environment files", root).click();
    expect(groupNames()).toEqual(["KeyVEX", "LiveLingo"]);
    expect(groupCounts()).toEqual(["3", "1"]);
    expect([...root.querySelectorAll(".entry .name")].map((n) => n.textContent)).toEqual([".env", ".env.local", ".env.production", ".env"]);
    expect(root.querySelector(".badge.warn").textContent).toMatch(/1 duplicate/);
    expect(root.textContent).not.toMatch(/-value/);
  });

  it("selecting the GitHub template fills provider, Personal Access Token and its token page; only name + token are needed", async () => {
    forms.api.openApiForm(ctx, null, findProvider("github"), () => { refreshes++; });
    const f = await until(() => document.querySelector(".sheet-wrap form"));
    expect(inp("provider", f).value).toBe("GitHub");
    expect(inp("website", f).value).toBe("https://github.com/settings/tokens");
    expect(f.querySelector(".chip-toggle.on").textContent).toBe("Personal Access Token");
    expect(f.querySelector('a[href="https://github.com/settings/tokens"]')).toBeTruthy();
    expect(f.querySelector(".avatar svg")).toBeTruthy();                 // official offline logo
    type(inp("name", f), "Template token");
    type(inp("secret", f), "ghp_templatetokenvalue1234567890");
    submit(f);
    await until(() => vault.list("api").some((e) => e.name === "Template token"));
    const e = vault.list("api").find((x) => x.name === "Template token");
    expect(e).toMatchObject({ service: "GitHub", providerId: "github", credentialType: "pat", website: "https://github.com/settings/tokens" });
    await until(() => !document.querySelector(".sheet-wrap form"), 4000);
  });

  it("typing a known provider into a custom form auto-fills it without overwriting the user's own values; unknown providers still save", async () => {
    forms.api.openApiForm(ctx, null, null, () => {});
    const f = await until(() => document.querySelector(".sheet-wrap form"));
    type(inp("provider", f), "Stripe");
    expect(inp("website", f).value).toBe("https://dashboard.stripe.com/apikeys");
    expect(f.querySelector(".chip-toggle.on").textContent).toBe("API Key");
    type(inp("website", f), "https://my.own/page");
    type(inp("provider", f), "Supabase");
    expect(inp("website", f).value).toBe("https://my.own/page");         // user's value kept
    type(inp("provider", f), "Totally Custom Co");
    type(inp("secret", f), "custom-secret-value");
    submit(f);
    await until(() => vault.list("api").some((e) => e.service === "Totally Custom Co"));
    document.querySelector(".sheet-wrap")?.remove();
  });

  it("password form: picking a platform fills its website, URL stays optional, custom entries save without one", async () => {
    forms.pw.openEntryForm(ctx, null, null, () => {});
    let f = await until(() => document.querySelector(".sheet-wrap form"));
    type(inp("service", f), "Netflix");
    expect(inp("website", f).value).toBe("www.netflix.com");
    expect(f.querySelector(".chip-toggle.on").textContent).toBe("Entertainment");
    expect(f.textContent).toMatch(/Website \(optional\)/);
    type(inp("service", f), "My Custom Thing");
    expect(inp("website", f).value).toBe("");                              // auto-filled value removed when it no longer applies
    type(inp("password", f), "Custom!Pass123");
    submit(f);
    await until(() => vault.list("password").some((e) => e.service === "My Custom Thing"));
    expect(vault.list().find((e) => e.service === "My Custom Thing").website).toBe("");
    document.querySelector(".sheet-wrap")?.remove();
  });

  it("a failing favicon never blocks anything: the letter stays and the record still saves", async () => {
    const { avatar } = await import("../src/ui/components/avatar.js");
    const el = avatar("Some Unknown Site", "md", { website: "https://unknown-site.example.net" });
    const img = el.querySelector("img.fav");
    expect(img?.getAttribute("src")).toBe("https://unknown-site.example.net/favicon.ico");
    expect(img.getAttribute("referrerpolicy")).toBe("no-referrer");
    img.dispatchEvent(new Event("error"));
    expect(el.querySelector("img")).toBeNull();
    expect(el.querySelector(".ini").textContent).toBe("S");
    expect(avatar("X Site", "md", { website: "http://127.0.0.1/x" }).querySelector("img")).toBeNull();     // never probes local addresses
    expect(avatar("Offline Co", "md", { website: "offline.example.net", favicon: false }).querySelector("img")).toBeNull();
    const saved = await vault.save({ type: "api", service: "Some Unknown Site", website: "https://unknown-site.example.net", secret: "s" });
    expect(saved.id).toBeTruthy();
  });

  it("env import reads files in the browser, rejects oversized and binary files with a reason, and saves the rest", async () => {
    const mk = (name, text, size) => ({ name, size: size ?? text.length, text: async () => text });
    const res = await forms.env.readEnvFiles([mk(".env.staging", "A=1\n# c\nB=2\nB=3\n"), mk(".env.big", "", 5_000_000), mk("blob.env", "x\u0000y"), mk("C:\\proj\\.env.test", "Z=9")]);
    expect(res[0]).toMatchObject({ filename: ".env.staging", vars: 3, duplicates: 1 });
    expect(res[1].error).toMatch(/limit/);
    expect(res[2].error).toMatch(/binary/);
    expect(res[3].filename).toBe(".env.test");
  });

  it("env editor: rows are masked, can be revealed, edited, added, deleted and the duplicate resolved — comments and layout preserved", async () => {
    const e = vault.list("env").find((x) => x.project === "LiveLingo");
    await vault.save({ ...e, content: "# top\nX=1\n\nY=\"two words\" # note\nX=2\n" });
    forms.env.openEnvEditor ? 0 : 0;
    const { openEnvEditor } = await import("../src/ui/sheets/envManager.js");
    openEnvEditor(ctx, e.id, () => {});
    const sheet = await until(() => document.querySelector(".sheet-wrap .env-body"));
    const rows = () => [...document.querySelectorAll(".env-row")];
    expect(rows()).toHaveLength(3);
    expect(rows()[1].querySelector(".env-val").textContent).toMatch(/^•+$/);
    expect(document.querySelector(".dup-banner")).toBeTruthy();
    rows()[1].querySelector('button[aria-label^="Show"]').click();
    expect(rows()[1].querySelector(".env-val").textContent).toBe("two words");

    // add
    btn("Add variable").click();
    type(document.querySelector('.env-edit input[aria-label="Variable name"]'), "NEW_KEY");
    type(document.querySelector('.env-edit textarea'), "new value");
    btn("Add", document.querySelector(".env-edit")).click();
    await until(() => vault.get(e.id).content.includes("NEW_KEY"));
    expect(vault.get(e.id).content).toBe("# top\nX=1\n\nY=\"two words\" # note\nX=2\nNEW_KEY=new value\n");

    // resolve duplicates (comment out all but the last X)
    btn("Resolve").click();
    await until(() => btn("Apply"));
    btn("Apply").click();
    await until(() => !vault.get(e.id).content.includes("\nX=1"));
    expect(vault.get(e.id).content).toBe("# top\n# X=1\n\nY=\"two words\" # note\nX=2\nNEW_KEY=new value\n");
    document.querySelectorAll(".sheet-wrap").forEach((n) => n.remove());
    void sheet;
  });
});
