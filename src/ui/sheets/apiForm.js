import { h, sleep } from "../dom.js";
import { icon } from "../icons.js";
import { avatar } from "../components/avatar.js";
import { field, passwordField, notice } from "../components/fields.js";
import { openSheet, setBusy } from "../components/sheet.js";
import { toast } from "../components/feedback.js";
import { API_PROVIDERS, providersByGroup, findProvider, secretShapeWarning } from "../../data/providers.js";
import { CREDENTIAL_TYPES, ROTATION_CHOICES, LIMITS, toDateInput } from "../../core/entryTypes.js";
import { safeUrl } from "./deleteEntry.js";

/** Step 1 of "add API key": pick a provider template (logo, type and token page prefilled), a custom credential, or a .env file. */
export function openApiPicker(ctx, onChange, { onEnv } = {}) {
  const list = h("div", { class: "pick-list" });
  const q = h("input", { type: "search", placeholder: "Search providers", "aria-label": "Search providers", autofocus: true });
  const choose = (tpl, typed) => { sheet.close(); setTimeout(() => openApiForm(ctx, null, tpl, onChange, typed), 260); };

  const render = () => {
    const term = q.value.trim().toLowerCase();
    const match = (p) => !term || p.name.toLowerCase().includes(term) || (p.aliases || []).some((a) => a.includes(term)) || p.group.toLowerCase().includes(term);
    const nodes = [
      h("button", { class: "pick glass", type: "button", onclick: () => choose(null, q.value.trim()) },
        h("div", { class: "avatar md plus" }, icon("plus", 20)),
        h("span", { class: "meta" }, h("span", { class: "name" }, q.value.trim() ? `Add “${q.value.trim()}”` : "Custom credential"),
          h("span", { class: "sub" }, "Any service — enter the details yourself"))),
      onEnv && !term && h("button", { class: "pick glass", type: "button", onclick: () => { sheet.close(); setTimeout(onEnv, 260); } },
        h("div", { class: "avatar md plus" }, icon("upload", 20)),
        h("span", { class: "meta" }, h("span", { class: "name" }, "Environment file"), h("span", { class: "sub" }, "Upload .env, .env.local, .env.production …")))
    ];
    for (const g of providersByGroup()) {
      const items = g.items.filter(match);
      if (!items.length) continue;
      nodes.push(h("div", { class: "group-label" }, g.group));
      for (const p of items) {
        nodes.push(h("button", { class: "pick glass", type: "button", onclick: () => choose(p) },
          avatar(p.name, "md", { providerId: p.id }),
          h("span", { class: "meta" }, h("span", { class: "name" }, p.name), h("span", { class: "sub" }, p.tokenName || "API credential"))));
      }
    }
    list.replaceChildren(...nodes.filter(Boolean));
  };
  q.addEventListener("input", render);
  const sheet = openSheet({ title: "Add API key", content: [h("div", { class: "search-pill glass" }, icon("search", 18), q), list] });
  render();
}

/**
 * Add / edit one developer credential.
 * @param {object|null} entry   existing record (edit) or null
 * @param {object|null} tpl     provider template chosen in the picker (add)
 * @param {string} [typedName]  provider name typed in the picker for a custom credential
 */
export function openApiForm(ctx, entry, tpl, onChange, typedName = "") {
  const { vault } = ctx;
  const known = (entry && entry.providerId && findProvider(entry.providerId)) || tpl || null;
  const state = {
    credentialType: entry?.credentialType || tpl?.credentialType || "api_key",
    rotationDays: entry?.rotationDays || 0,
    favorite: !!entry?.favorite,
    providerId: entry?.providerId || tpl?.id || "",
    docsUrl: entry?.docsUrl || tpl?.docsUrl || ""
  };
  let autoDash = entry ? "" : (tpl?.dashboardUrl || "");   // dashboard URL we filled in (never overwrite what the user typed)
  let typeTouched = !!entry;

  const provider = field({ label: "Provider", name: "provider", value: entry?.service || tpl?.name || typedName || "", maxlength: LIMITS.service, required: true, autocomplete: "off", list: "kv-providers" });
  const datalist = h("datalist", { id: "kv-providers" }, API_PROVIDERS.map((p) => h("option", { value: p.name })));
  const name = field({ label: "Name", name: "name", value: entry?.name || "", maxlength: LIMITS.name, autocomplete: "off",
    placeholder: tpl ? `e.g. ${tpl.tokenName || "Token"} for my project` : "e.g. Production deploy token" });
  const secret = passwordField({ label: "Secret / token", name: "secret", value: entry?.secret || "", maxlength: LIMITS.secret, required: true, autocomplete: "off", placeholder: "Paste it here" });
  secret.input.setAttribute("autocorrect", "off");
  const warn = h("small", { class: "hint warn-hint", "aria-live": "polite" });
  const project = field({ label: "Project (optional)", name: "project", value: entry?.project || "", maxlength: LIMITS.project, autocomplete: "off", list: "kv-projects", placeholder: "e.g. KeyVEX" });
  const projects = [...new Set(vault.list().map((e) => e.project).filter(Boolean))].sort();
  const projList = h("datalist", { id: "kv-projects" }, projects.map((p) => h("option", { value: p })));
  const dash = field({ label: "Token page (optional)", name: "website", value: entry?.website || tpl?.dashboardUrl || "", maxlength: LIMITS.website, autocomplete: "off", inputmode: "url", placeholder: "Where this token is managed" });
  const docs = field({ label: "Docs link (optional)", name: "docsUrl", value: state.docsUrl, maxlength: LIMITS.docsUrl, autocomplete: "off", inputmode: "url" });
  const expires = field({ label: "Expiration date (optional)", name: "expiresAt", type: "date", value: entry?.expiresAt ? toDateInput(entry.expiresAt) : "" });
  const notes = field({ label: "Notes (optional)", type: "textarea", name: "notes", maxlength: LIMITS.notes });
  notes.input.value = entry?.notes || "";

  const av = h("div", { class: "avatar-slot" });
  let favTimer = null;
  const paintAvatar = (withFavicon) => av.replaceChildren(avatar(provider.input.value, "md", { providerId: state.providerId, website: dash.input.value, favicon: withFavicon }));
  const refreshAvatar = () => { paintAvatar(false); clearTimeout(favTimer); favTimer = setTimeout(() => paintAvatar(true), 600); };
  paintAvatar(true);

  const tpHint = h("p", { class: "small muted api-note" });
  const paintNote = () => {
    const p = (state.providerId && findProvider(state.providerId)) || known;
    tpHint.textContent = p?.note || "";
    tpHint.hidden = !p?.note;
  };
  paintNote();

  const openLink = h("a", { class: "btn glass slim", target: "_blank", rel: "noopener noreferrer", hidden: true }, icon("link", 16), "Open token page");
  const paintLink = () => {
    const u = safeUrl(dash.input.value.trim());
    if (u) { openLink.href = u; openLink.hidden = false; } else { openLink.hidden = true; openLink.removeAttribute("href"); }
  };
  paintLink();

  const typeChips = h("div", { class: "chips-wrap", role: "radiogroup", "aria-label": "Credential type" });
  const drawTypes = () => typeChips.replaceChildren(...CREDENTIAL_TYPES.map((c) => h("button", { type: "button", role: "radio", "aria-checked": String(state.credentialType === c.id),
    class: "chip-toggle" + (state.credentialType === c.id ? " on" : ""), onclick: () => { typeTouched = true; state.credentialType = c.id; drawTypes(); } }, c.label)));
  drawTypes();

  const rotChips = h("div", { class: "chips-wrap", role: "radiogroup", "aria-label": "Rotation reminder" });
  const rotLabel = (d) => (d === 0 ? "None" : d === 365 ? "Every year" : `Every ${d} days`);
  const drawRot = () => rotChips.replaceChildren(...ROTATION_CHOICES.map((d) => h("button", { type: "button", role: "radio", "aria-checked": String(state.rotationDays === d),
    class: "chip-toggle" + (state.rotationDays === d ? " on" : ""), onclick: () => { state.rotationDays = d; drawRot(); } }, rotLabel(d))));
  drawRot();

  const paintWarn = () => { warn.textContent = secretShapeWarning(state.providerId || provider.input.value, secret.input.value); };
  secret.input.addEventListener("input", paintWarn);

  // Typing / picking a known provider fills its type, token page, docs link and logo — never over the user's own values.
  provider.input.addEventListener("input", () => {
    const t = findProvider(provider.input.value);
    if (t) {
      state.providerId = t.id;
      if (!typeTouched) { state.credentialType = t.credentialType; drawTypes(); }
      if (!dash.input.value.trim() || dash.input.value === autoDash) { dash.input.value = t.dashboardUrl; autoDash = t.dashboardUrl; paintLink(); }
      if (!state.docsUrl || state.docsUrl === docs.input.value) { state.docsUrl = t.docsUrl || ""; docs.input.value = state.docsUrl; }
    } else if (!provider.input.value.trim()) {
      state.providerId = "";
    }
    paintNote(); paintWarn(); refreshAvatar();
  });
  dash.input.addEventListener("input", () => { if (dash.input.value !== autoDash) autoDash = ""; paintLink(); refreshAvatar(); });
  docs.input.addEventListener("input", () => { state.docsUrl = docs.input.value; });
  paintWarn();

  const fav = h("label", { class: "switch" }, h("input", { type: "checkbox", checked: state.favorite || null, onchange: (e) => { state.favorite = e.target.checked; } }), h("span", { class: "track" }), "Mark as favorite");
  const msg = h("div");
  const save = h("button", { class: "btn primary", type: "submit" }, entry ? "Save changes" : "Save credential");

  const form = h("form", { novalidate: true, autocomplete: "off", onsubmit: async (ev) => {
    ev.preventDefault(); msg.replaceChildren();
    setBusy(save, true, "Encrypting…");
    try {
      await vault.save({
        id: entry?.id, type: "api",
        service: provider.input.value, name: name.input.value, credentialType: state.credentialType, secret: secret.input.value,
        project: project.input.value, providerId: state.providerId, website: dash.input.value, docsUrl: docs.input.value,
        expiresAt: expires.input.value, rotationDays: state.rotationDays, rotatedAt: entry?.rotatedAt,
        notes: notes.input.value, favorite: state.favorite
      });
      save.replaceChildren(icon("check", 20), "Saved"); save.classList.add("saved");
      await sleep(560); sheet.close(); onChange(); toast(entry ? "Changes saved" : "Credential saved");
    } catch (err) {
      setBusy(save, false);
      msg.replaceChildren(notice("err", err?.message || "Could not save."));   // static messages only — never a value
    }
  } },
    h("div", { class: "service-row" }, av, h("div", { class: "grow" }, provider.root, datalist)),
    tpHint,
    h("div", { class: "label" }, "Credential type"), typeChips,
    name.root, secret.root, warn,
    project.root, projList,
    dash.root, h("div", { class: "form-tools" }, openLink),
    docs.root,
    expires.root,
    h("div", { class: "label" }, "Rotation reminder"), rotChips,
    notes.root, fav, msg, save);

  const sheet = openSheet({ title: entry ? "Edit credential" : (tpl ? `New ${tpl.name} credential` : "New credential"), onClose: () => clearTimeout(favTimer), content: form });
  return sheet;
}

