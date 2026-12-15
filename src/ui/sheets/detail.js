import { h } from "../dom.js";
import { icon } from "../icons.js";
import { entryAvatar } from "../components/avatar.js";
import { openSheet } from "../components/sheet.js";
import { copySecret, flash, toast, strengthMeter } from "../components/feedback.js";
import { strength } from "../../core/strength.js";
import { entryTypeOf } from "../../core/entryTypes.js";
import { openEntryForm } from "./entryForm.js";
import { safeUrl, openDeleteEntrySheet } from "./deleteEntry.js";
import { openApiDetail } from "./apiDetail.js";
import { openEnvEditor } from "./envManager.js";

export { safeUrl, openDeleteEntrySheet };

/** Opens the right detail view for a record: password sheet, API credential sheet or the .env editor. */
export function openDetail(ctx, id, onChange) {
  const e = ctx.vault.get(id);
  if (!e) return;
  const type = entryTypeOf(e);
  if (type === "api") return openApiDetail(ctx, id, onChange);
  if (type === "env") return openEnvEditor(ctx, id, onChange);
  return openPasswordDetail(ctx, id, onChange);
}

function openPasswordDetail(ctx, id, onChange) {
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
      h("div", { class: "detail-top" }, entryAvatar(e, "lg"), h("div", { class: "grow" }, h("div", { class: "detail-name" }, e.service), h("div", { class: "muted small" }, e.category)), star),
      e.website && kv("Website", e.website, url && h("a", { class: "icon-btn", href: url, target: "_blank", rel: "noopener noreferrer", "aria-label": "Open website" }, icon("link", 18)), copyBtn("Copy website", e.website, "Website copied")),
      kv("Username or email", e.username, copyBtn("Copy username", e.username, "Username copied")),
      h("div", { class: "kv glass" }, h("div", { class: "k" }, h("small", null, "Password"), pw), eye, copyBtn("Copy password", e.password, "Password copied", true)),
      meter,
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
