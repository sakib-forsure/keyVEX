import { h } from "../dom.js";
import { openSheet, setBusy } from "../components/sheet.js";
import { pinField, notice } from "../components/fields.js";
import { toast } from "../components/feedback.js";
import { errText, logAuthError } from "../errors.js";
import { entryTypeOf } from "../../core/entryTypes.js";

/** Only http(s) links are ever opened. */
export function safeUrl(site) {
  if (!site) return null;
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(site) ? site : "https://" + site);
    return u.protocol === "https:" || u.protocol === "http:" ? u.href : null;
  } catch { return null; }
}

/**
 * PART 4 & B12: Deleting a saved password prompts for the user's current Passkey inside the confirmation sheet,
 * passes it to `vault.remove(passkey, id)`, and states "removed from all your devices" (B12).
 */
export function openDeleteEntrySheet(ctx, entry, onDeleted) {
  const { vault } = ctx;
  const type = entryTypeOf(entry);
  const noun = type === "api" ? "credential" : type === "env" ? "environment file" : "password";
  const label = type === "api" ? `${entry.service} · ${entry.name}` : type === "env" ? `${entry.project} / ${entry.filename}` : entry.service;
  const acct = vault.account;
  const pinLen = acct?.pinLength || acct?.meta?.pinLength || 6;
  const pkField = pinField({
    label: "Enter your Passkey",
    name: "delete-entry-passkey",
    length: pinLen,
    autofocus: true,
    placeholder: pinLen === "strong" ? "Enter your Passkey" : `${pinLen} digits (0–9)`
  });
  const msg = h("div", { class: "flow-msg", "aria-live": "polite" });
  const delBtn = h("button", { class: "btn danger", type: "submit" }, "Delete");
  const cancelBtn = h("button", { class: "btn glass", type: "button", onclick: () => sheet.close() }, "Cancel");

  const form = h("form", {
    novalidate: true,
    class: "flow",
    onsubmit: async (ev) => {
      ev.preventDefault();
      msg.replaceChildren();
      const pk = pkField.input.value.trim();
      if (!pk) {
        msg.replaceChildren(notice("err", `Enter your Passkey to delete this ${noun}.`));
        pkField.input.focus();
        return;
      }
      setBusy(delBtn, true, "Deleting…");
      try {
        await vault.remove(pk, entry.id);
        sheet.close();
        onDeleted?.();
        toast("Deleted");
      } catch (err) {
        logAuthError("deleteEntry", err);
        msg.replaceChildren(notice("err", errText(err)));
        pkField.input.value = "";
        pkField.input.focus();
      } finally {
        setBusy(delBtn, false);
      }
    }
  },
    h("p", { class: "muted" }, `“${label}” will be removed from all your devices. This can’t be undone.`),
    pkField.root,
    msg,
    h("div", { class: "row-btns" }, cancelBtn, delBtn)
  );

  const sheet = openSheet({
    title: `Delete this ${noun}?`,
    content: form
  });
  return sheet;
}

