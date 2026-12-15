import { h } from "../dom.js";
import { icon } from "../icons.js";
import { entryAvatar } from "../components/avatar.js";
import { openSheet } from "../components/sheet.js";
import { copySecret, flash, toast } from "../components/feedback.js";
import { credentialLabel, reminderStatus, EXPIRY_WARN_DAYS } from "../../core/entryTypes.js";
import { safeUrl, openDeleteEntrySheet } from "./deleteEntry.js";
import { openApiForm } from "./apiForm.js";

const MASK = "••••••••••••••••";
const fmtDate = (ms) => new Date(ms).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

/** Human text + tone for a reminder state. Dates only; never the secret. */
export function reminderText(e, now = Date.now()) {
  const r = reminderStatus(e, now);
  const days = (n) => `${n} day${n === 1 ? "" : "s"}`;
  if (r.status === "expired") return { tone: "bad", text: `Expired ${days(r.daysOverdue)} ago` };
  if (r.status === "expiring") return { tone: "warn", text: r.daysLeft <= 0 ? "Expires today" : `Expires in ${days(r.daysLeft)}` };
  if (r.status === "rotate") return r.daysLeft != null
    ? { tone: "warn", text: `Rotate in ${days(r.daysLeft)}` }
    : { tone: "warn", text: r.daysOverdue ? `Rotation overdue by ${days(r.daysOverdue)}` : "Time to rotate" };
  return null;
}

export function reminderBadge(e) {
  const r = reminderText(e);
  return r ? h("span", { class: `badge ${r.tone}`, title: "Expiry / rotation reminder" }, icon(r.tone === "bad" ? "alert" : "clock", 12), r.text) : null;
}

export function openApiDetail(ctx, id, onChange) {
  const { vault } = ctx;
  let e = vault.get(id);
  if (!e) return;
  let shown = false, rehide;

  const val = h("div", { class: "v mono secret-v" }, MASK);
  const eye = h("button", { class: "icon-btn", type: "button", "aria-label": "Show secret", onclick: () => setShown(!shown) }, icon("eye", 18));
  const setShown = (v) => {
    shown = v; val.textContent = v ? e.secret : MASK;
    eye.replaceChildren(icon(v ? "eyeOff" : "eye", 18)); eye.setAttribute("aria-label", v ? "Hide secret" : "Show secret");
    clearTimeout(rehide); if (v) rehide = setTimeout(() => setShown(false), 15_000);
  };
  const copyBtn = (label, text, msg, secret) => h("button", { class: "icon-btn", type: "button", "aria-label": label,
    onclick: (ev) => { if (!text) return toast("Nothing to copy"); flash(ev.currentTarget); copySecret(text, msg, secret ? 25_000 : 0); } }, icon("copy", 18));
  const kv = (label, value, ...actions) => h("div", { class: "kv glass" }, h("div", { class: "k" }, h("small", null, label), h("div", { class: "v" }, value || "—")), ...actions);
  const link = (url, label) => url && h("a", { class: "icon-btn", href: url, target: "_blank", rel: "noopener noreferrer", "aria-label": label }, icon("link", 18));

  const star = h("button", { class: "icon-btn star-btn" + (e.favorite ? " on" : ""), type: "button", "aria-label": "Favorite", "aria-pressed": String(!!e.favorite),
    onclick: async (ev) => {
      e = await vault.save({ ...e, favorite: !e.favorite });
      ev.currentTarget.classList.toggle("on", e.favorite); ev.currentTarget.setAttribute("aria-pressed", String(e.favorite));
      ev.currentTarget.replaceChildren(icon(e.favorite ? "star" : "starOutline", 20)); onChange();
    } }, icon(e.favorite ? "star" : "starOutline", 20));

  const dashUrl = safeUrl(e.website);
  const docsUrl = safeUrl(e.docsUrl);
  const remind = reminderText(e);
  const rotated = h("button", { class: "btn glass slim", type: "button", onclick: async () => {
    e = await vault.save({ ...e, rotatedAt: Date.now() });
    toast("Marked as rotated"); sheet.close(); onChange();
  } }, icon("refresh", 16), "Mark as rotated");

  const sheet = openSheet({
    title: e.name || e.service,
    onClose: () => clearTimeout(rehide),
    content: [
      h("div", { class: "detail-top" }, entryAvatar(e, "lg"),
        h("div", { class: "grow" }, h("div", { class: "detail-name" }, e.name || e.service),
          h("div", { class: "muted small" }, [e.service, credentialLabel(e.credentialType), e.project].filter(Boolean).join(" · "))), star),
      remind && h("div", { class: `notice ${remind.tone === "bad" ? "err" : "info"} remind` }, icon(remind.tone === "bad" ? "alert" : "clock", 16), " ", remind.text,
        e.rotationDays || remind.tone ? h("span", { class: "grow" }) : null, remind.tone ? rotated : null),
      h("div", { class: "kv glass" }, h("div", { class: "k" }, h("small", null, credentialLabel(e.credentialType)), val), eye, copyBtn("Copy secret", e.secret, "Secret copied", true)),
      e.project && kv("Project", e.project, copyBtn("Copy project", e.project, "Project copied")),
      e.website && kv("Token page", e.website, link(dashUrl, "Open token page"), copyBtn("Copy link", e.website, "Link copied")),
      e.docsUrl && kv("Documentation", e.docsUrl, link(docsUrl, "Open documentation")),
      e.expiresAt ? kv("Expires", fmtDate(e.expiresAt) + (reminderStatus(e).status === "expiring" ? ` · within ${EXPIRY_WARN_DAYS} days` : "")) : null,
      e.rotationDays ? kv("Rotation reminder", `Every ${e.rotationDays} days · last rotated ${fmtDate(e.rotatedAt || e.createdAt)}`) : null,
      e.notes && kv("Notes", e.notes),
      h("p", { class: "tiny muted" }, "Updated " + fmtDate(e.updatedAt || e.createdAt)),
      h("div", { class: "row-btns" },
        h("button", { class: "btn glass", type: "button", onclick: () => { sheet.close(); setTimeout(() => openApiForm(ctx, e, null, onChange), 260); } }, icon("edit", 18), "Edit"),
        h("button", { class: "btn danger", type: "button", onclick: () => { openDeleteEntrySheet(ctx, e, () => { sheet.close(); onChange(); }); } }, icon("trash", 18), "Delete"))
    ]
  });
  return sheet;
}
