import { h } from "../dom.js";
import { icon } from "../icons.js";
import { avatar } from "../components/avatar.js";
import { openSheet, confirmSheet, setBusy } from "../components/sheet.js";
import { pinField, notice } from "../components/fields.js";
import { copySecret, flash, toast, strengthMeter } from "../components/feedback.js";
import { errText, logAuthError } from "../errors.js";
import { strength } from "../../core/strength.js";
import { openEntryForm } from "./entryForm.js";

/** Only http(s) links are ever opened. */
export function safeUrl(site) {
  if (!site) return null;
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(site) ? site : "https://" + site);
    return u.protocol === "https:" || u.protocol === "http:" ? u.href : null;
  } catch { return null; }
}

/** Delete = one confirmation, then Move to Recycle Bin (30 days). No passkey. */
export async function openDeleteEntrySheet(ctx, entry, onDeleted) {
  const ok = await confirmSheet({
    title: "Delete this password?",
    text: `Move “${entry.service}” to Recycle Bin? It stays there for 30 days, then it is permanently deleted.`,
    yes: "Delete",
    danger: true
  });
  if (!ok) return;
  await ctx.vault.remove(entry.id);
  toast("Moved to Recycle Bin");
  onDeleted?.();
}

export function openDetail(ctx, id, onChange) {
  const { vault } = ctx;
  let e = vault.get(id);
  if (!e) return;
  let shown = false, rehide;

  const pw = h("div", { class: "v mono" }, "••••••••••••");
  const eye = h("button", { class: "icon-btn", type: "button", "aria-label": "Show password", onclick: () => setShown(!shown) }, icon("eye", 18));
  const setShown = (v) => {
    shown = v; pw.textContent = v ? e.password : "••••••••••••";
    eye.replaceChildren(icon(v ? "eyeOff" : "eye", 18)); eye.setAttribute("aria-label", v ? "Hide password" : "Show password");
    clearTimeout(rehide); if (v) rehide = setTimeout(() => setShown(false), 15_000);
  };
  const copyBtn = (label, text, msg, secret) => h("button", { class: "icon-btn", type: "button", "aria-label": label,
    onclick: (ev) => { if (!text) return toast("Nothing to copy"); flash(ev.currentTarget); copySecret(text, msg, secret ? 25_000 : 0); } }, icon("copy", 18));
  const kv = (label, value, ...actions) => h("div", { class: "kv glass" }, h("div", { class: "k" }, h("small", null, label), h("div", { class: "v" }, value || "—")), ...actions);

  const meter = strengthMeter(); meter.update(strength(e.password));
  const url = safeUrl(e.website);
  const star = h("button", { class: "icon-btn star-btn" + (e.favorite ? " on" : ""), type: "button", "aria-label": "Favorite", "aria-pressed": String(!!e.favorite),
    onclick: async (ev) => {
      e = await vault.save({ ...e, favorite: !e.favorite });
      ev.currentTarget.classList.toggle("on", e.favorite); ev.currentTarget.setAttribute("aria-pressed", String(e.favorite));
      ev.currentTarget.replaceChildren(icon(e.favorite ? "star" : "starOutline", 20)); onChange();
    } }, icon(e.favorite ? "star" : "starOutline", 20));

  const sheet = openSheet({
    title: e.service,
    onClose: () => clearTimeout(rehide),
    content: [
      h("div", { class: "detail-top" }, avatar(e.service, "lg", e.icon), h("div", { class: "grow" }, h("div", { class: "detail-name" }, e.service), h("div", { class: "muted small" }, e.kind === "api" ? "API key" : e.category)), star),
      e.website && kv("Website", e.website, url && h("a", { class: "icon-btn", href: url, target: "_blank", rel: "noopener noreferrer", "aria-label": "Open website" }, icon("link", 18)), copyBtn("Copy website", e.website, "Website copied")),
      e.kind !== "api" && kv("Username or email", e.username, copyBtn("Copy username", e.username, "Username copied")),
      h("div", { class: "kv glass" }, h("div", { class: "k" }, h("small", null, e.kind === "api" ? "API key" : "Password"), pw), eye, copyBtn("Copy password", e.password, "Password copied", true)),
      e.kind !== "api" && meter,
      e.notes && kv("Notes", e.notes),
      h("p", { class: "tiny muted" }, "Updated " + new Date(e.updatedAt || e.createdAt).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })),
      h("div", { class: "row-btns" },
        h("button", { class: "btn glass", type: "button", onclick: () => { sheet.close(); setTimeout(() => openEntryForm(ctx, e, null, onChange), 260); } }, icon("edit", 18), "Edit"),
        h("button", { class: "btn danger", type: "button", onclick: () => {
          openDeleteEntrySheet(ctx, e, () => {
            sheet.close();
            onChange();
          });
        } }, icon("trash", 18), "Delete"))
    ]
  });
}
