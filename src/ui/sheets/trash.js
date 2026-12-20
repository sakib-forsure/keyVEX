import { h } from "../dom.js";
import { icon } from "../icons.js";
import { avatar } from "../components/avatar.js";
import { openSheet, confirmSheet } from "../components/sheet.js";
import { toast } from "../components/feedback.js";
import { TRASH_RETENTION_MS } from "../../core/vault.js";

export function openTrash(ctx, onChange) {
  const { vault } = ctx;
  const body = h("div", { class: "flow" });
  const sheet = openSheet({ title: "Recycle Bin", content: body });

  const draw = () => {
    const items = vault.trashList();
    body.replaceChildren(
      h("p", { class: "muted small" }, "Deleted items stay here for 30 days, then they are permanently deleted."),
      ...(items.length ? items.map((e) => {
        const daysLeft = Math.max(0, Math.ceil((TRASH_RETENTION_MS - (Date.now() - e.trashedAt)) / 86400000));
        return h("div", { class: "kv glass" },
          avatar(e.service, "md", e.icon),
          h("div", { class: "k grow" },
            h("div", { class: "v" }, e.service || "Saved Password"),
            h("small", { class: "muted" }, `${e.kind === "api" ? "API key" : e.username || "No username"} · ${daysLeft} day${daysLeft === 1 ? "" : "s"} left`)),
          h("button", { class: "btn glass slim", type: "button", onclick: async () => { await vault.restore(e.id); toast("Restored"); draw(); onChange?.(); } }, "Restore"),
          h("button", { class: "icon-btn", type: "button", "aria-label": `Delete ${e.service} forever`, title: "Delete forever",
            onclick: async () => {
              if (await confirmSheet({ title: "Delete forever?", text: `“${e.service}” will be permanently deleted. This can’t be undone.`, yes: "Delete forever", danger: true })) {
                await vault.purge(e.id); toast("Deleted forever"); draw(); onChange?.();
              }
            } }, icon("trash", 18)));
      }) : [h("p", { class: "muted" }, "Recycle Bin is empty.")]),
      items.length ? h("button", { class: "btn danger", type: "button",
        onclick: async () => {
          if (await confirmSheet({ title: "Empty Recycle Bin?", text: `All ${items.length} item${items.length === 1 ? "" : "s"} in the Recycle Bin will be permanently deleted. This can’t be undone.`, yes: "Empty Recycle Bin", danger: true })) {
            await vault.emptyTrash(); toast("Recycle Bin emptied"); draw(); onChange?.();
          }
        } }, icon("trash", 18), "Empty Recycle Bin") : null
    );
  };
  draw();
  return sheet;
}
