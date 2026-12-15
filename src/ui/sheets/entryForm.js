import { h, sleep } from "../dom.js";
import { icon } from "../icons.js";
import { avatar } from "../components/avatar.js";
import { field, passwordField, notice } from "../components/fields.js";
import { openSheet, setBusy } from "../components/sheet.js";
import { strengthMeter, toast } from "../components/feedback.js";
import { openGenerator } from "./generator.js";
import { SERVICES } from "../../data/brands.js";
import { strength } from "../../core/strength.js";

/** Step 1 of "add": choose a known service (logo + category prefilled) or a custom entry. */
export function openPicker(ctx, onChange) {
  const list = h("div", { class: "pick-list" });
  const q = h("input", { type: "search", placeholder: "Search services", "aria-label": "Search services", autofocus: true });
  const choose = (preset) => { sheet.close(); setTimeout(() => openEntryForm(ctx, null, preset, onChange), 260); };
  const render = () => {
    const term = q.value.trim().toLowerCase();
    const items = SERVICES.filter((s) => !term || s.name.toLowerCase().includes(term) || s.web.includes(term));
    const exact = SERVICES.find((s) => s.name.toLowerCase() === term);
    list.replaceChildren(
      h("button", { class: "pick glass", type: "button", onclick: () => choose(q.value.trim() ? (exact ? { name: exact.name, web: exact.web, cat: exact.cat } : { name: q.value.trim(), web: "", cat: "Other" }) : null) },
        h("div", { class: "avatar md plus" }, icon("plus", 20)), h("span", { class: "meta" }, h("span", { class: "name" }, q.value.trim() ? `Add “${q.value.trim()}”` : "Custom entry"), h("span", { class: "sub" }, "Any website or app — a link is optional"))),
      ...items.map((s) => h("button", { class: "pick glass", type: "button", onclick: () => choose({ name: s.name, web: s.web, cat: s.cat }) },
        avatar(s.name), h("span", { class: "meta" }, h("span", { class: "name" }, s.name), h("span", { class: "sub" }, s.web)))));
  };
  q.addEventListener("input", render);
  const sheet = openSheet({ title: "Add password", content: [h("div", { class: "search-pill glass" }, icon("search", 18), q), list] });
  render();
}

export function openEntryForm(ctx, entry, preset, onChange) {
  const { vault } = ctx;
  const cats = vault.categories;
  const state = { category: entry?.category || preset?.cat || "Social", favorite: !!entry?.favorite };
  const findPreset = (name) => SERVICES.find((x) => x.name.toLowerCase() === String(name || "").trim().toLowerCase()) || null;
  let autoWeb = entry ? "" : (preset?.web || "");   // last website we filled in for the user (so we never overwrite what they typed)
  let catTouched = !!entry || !!preset?.cat;

  const service = field({ label: "Service", name: "service", value: entry?.service || preset?.name || "", maxlength: 80, required: true, autocomplete: "off", list: "kv-services" });
  const datalist = h("datalist", { id: "kv-services" }, SERVICES.map((x) => h("option", { value: x.name })));
  const website = field({ label: "Website (optional)", name: "website", value: entry?.website || preset?.web || "", maxlength: 200, autocomplete: "off", inputmode: "url", placeholder: "example.com — leave empty if there isn’t one" });
  const username = field({ label: "Username or email", name: "username", value: entry?.username || "", maxlength: 200, autocomplete: "off" });
  const password = passwordField({ label: "Password", name: "password", value: entry?.password || "", maxlength: 1024, required: true, autocomplete: "new-password" });
  const notes = field({ label: "Notes", type: "textarea", name: "notes", maxlength: 2000 });
  notes.input.value = entry?.notes || "";
  const meter = strengthMeter();
  const refreshMeter = () => meter.update(strength(password.input.value));
  password.input.addEventListener("input", refreshMeter); refreshMeter();

  const gen = h("button", { class: "btn glass slim", type: "button", onclick: () => openGenerator({ vault, onUse: (p) => { password.input.value = p; password.input.type = "text"; refreshMeter(); } }) }, icon("wand", 16), "Generate");

  // Logo: offline brand → (favicon of the typed site, once typing pauses) → letter. A favicon problem can never block saving.
  const av = h("div", { class: "avatar-slot" });
  let favTimer = null;
  const paintAvatar = (withFavicon) => av.replaceChildren(avatar(service.input.value, "md", { website: website.input.value, favicon: withFavicon }));
  const refreshAvatar = () => { paintAvatar(false); clearTimeout(favTimer); favTimer = setTimeout(() => paintAvatar(true), 600); };
  paintAvatar(true);

  const chips = h("div", { class: "chips-wrap", role: "radiogroup", "aria-label": "Category" });
  const drawChips = () => chips.replaceChildren(...cats.map((c) => h("button", { type: "button", role: "radio", "aria-checked": String(state.category === c),
    class: "chip-toggle" + (state.category === c ? " on" : ""), onclick: () => { catTouched = true; state.category = c; drawChips(); } }, c)));
  drawChips();

  // Picking / typing a known platform fills its website and category (never overwriting something the user typed).
  service.input.addEventListener("input", () => {
    const p = findPreset(service.input.value);
    if (p) {
      if (!website.input.value.trim() || website.input.value === autoWeb) { website.input.value = p.web; autoWeb = p.web; }
      if (!catTouched) { state.category = p.cat; drawChips(); }
    } else if (autoWeb && website.input.value === autoWeb) {
      website.input.value = ""; autoWeb = "";
    }
    refreshAvatar();
  });
  website.input.addEventListener("input", () => { if (website.input.value !== autoWeb) autoWeb = ""; refreshAvatar(); });

  const fav = h("label", { class: "switch" }, h("input", { type: "checkbox", checked: state.favorite || null, onchange: (e) => { state.favorite = e.target.checked; } }), h("span", { class: "track" }), "Mark as favorite");
  const msg = h("div");
  const save = h("button", { class: "btn primary", type: "submit" }, entry ? "Save changes" : "Save password");

  const form = h("form", { novalidate: true, onsubmit: async (ev) => {
    ev.preventDefault(); msg.replaceChildren();
    setBusy(save, true, "Encrypting…");
    try {
      // `website` is optional: an empty value is saved as-is, and nothing about the logo is consulted here.
      await vault.save({ id: entry?.id, type: "password", service: service.input.value, website: website.input.value, username: username.input.value,
        password: password.input.value, category: state.category, notes: notes.input.value, favorite: state.favorite });
      save.replaceChildren(icon("check", 20), "Saved"); save.classList.add("saved");
      await sleep(560); sheet.close(); onChange(); toast(entry ? "Changes saved" : "Password saved");
    } catch (err) { setBusy(save, false); msg.replaceChildren(notice("err", err.message || "Could not save.")); }
  } },
    h("div", { class: "service-row" }, av, h("div", { class: "grow" }, service.root, datalist)),
    website.root, username.root, password.root, h("div", { class: "form-tools" }, meter, gen),
    h("div", { class: "label" }, "Category"), chips, notes.root, fav, msg, save);

  const sheet = openSheet({ title: entry ? "Edit password" : "New password", onClose: () => clearTimeout(favTimer), content: form });
}
