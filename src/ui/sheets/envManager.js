import { h, sleep } from "../dom.js";
import { icon } from "../icons.js";
import { field, notice } from "../components/fields.js";
import { openSheet, confirmSheet, setBusy } from "../components/sheet.js";
import { copySecret, flash, toast } from "../components/feedback.js";
import {
  parseEnv, varsOf, findDuplicates, setVar, addVar, deleteVar, resolveDuplicates, cleanFilename, isValidEnvKey, maskValue, EnvError
} from "../../core/env.js";
import { LIMITS, MAX_PLAINTEXT_BYTES, formatBytes, entryTypeOf } from "../../core/entryTypes.js";
import { openDeleteEntrySheet } from "./deleteEntry.js";

/* All parsing happens here, in the browser. Nothing in this file sends, logs or stores a value anywhere but vault.save(). */

const projectsOf = (vault) => [...new Set(vault.list("env").map((e) => e.project).filter(Boolean))].sort((a, b) => a.localeCompare(b));
const sameCI = (a, b) => String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();

/** Download text as a file with its original name. Uses a short-lived blob URL (no network). */
export function downloadTextFile(filename, text) {
  const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = h("a", { href: url, download: filename || ".env" });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/** Summary used by the list view: counts only, never values. */
export function envSummary(content) {
  try {
    const p = parseEnv(content);
    const vars = varsOf(p);
    return { vars: vars.length, duplicates: findDuplicates(vars).length, invalid: p.invalid, keys: vars.map((v) => v.key) };
  } catch { return { vars: 0, duplicates: 0, invalid: 0, keys: [] }; }
}

/* ============================================================================================ import / new */

/** Reads chosen files in the browser. Oversized or binary files are reported, never truncated or silently skipped. */
export async function readEnvFiles(fileList) {
  const out = [];
  for (const file of fileList) {
    const filename = cleanFilename(file.name) || ".env";
    if (file.size > MAX_PLAINTEXT_BYTES) {
      out.push({ filename, error: `${formatBytes(file.size)} is over the ${formatBytes(MAX_PLAINTEXT_BYTES)} limit for one encrypted, synced file. Nothing was cut off — split it into smaller files.` });
      continue;
    }
    try {
      const content = await file.text();
      const sum = envSummary(content);
      parseEnv(content); // throws EnvError for binary data
      out.push({ filename, content, size: file.size, ...sum });
    } catch (err) {
      out.push({ filename, error: err instanceof EnvError ? err.message : "Couldn’t read this file as text." });
    }
  }
  return out;
}

/** Upload one or more env files into a project. */
export function openEnvImport(ctx, onChange, { project = "" } = {}) {
  const { vault } = ctx;
  let files = [];   // { filename, content?, error?, replace }
  const proj = field({ label: "Project", name: "project", value: project, maxlength: LIMITS.project, required: true, autocomplete: "off", list: "kv-env-projects", placeholder: "e.g. KeyVEX" });
  const projList = h("datalist", { id: "kv-env-projects" }, projectsOf(vault).map((p) => h("option", { value: p })));
  const list = h("div", { class: "pick-list" });
  const msg = h("div");
  const input = h("input", { type: "file", multiple: true, hidden: true, "aria-label": "Choose environment files",
    onchange: async (ev) => {
      const picked = await readEnvFiles([...ev.target.files]);
      files = files.concat(picked.map((f) => ({ ...f, replace: false })));
      ev.target.value = "";
      paint();
    } });
  const save = h("button", { class: "btn primary", type: "button", disabled: true }, "Save files");

  const existing = (name) => vault.list("env").find((e) => sameCI(e.project, proj.input.value) && sameCI(e.filename, name));
  function paint() {
    list.replaceChildren(...files.map((f, i) => {
      const clash = !f.error && existing(f.filename);
      const nameInput = h("input", { class: "mono", value: f.filename, maxlength: LIMITS.filename, "aria-label": "File name", disabled: !!f.error,
        oninput: (e) => { f.filename = e.target.value; paint(); } });
      return h("div", { class: "kv glass env-file-row" + (f.error ? " bad" : "") },
        h("div", { class: "k" }, f.error ? h("small", null, "Can’t import") : nameInput,
          f.error ? h("div", { class: "v" }, f.filename, h("div", { class: "small err-text" }, f.error))
            : h("div", { class: "small muted" }, `${f.vars} variable${f.vars === 1 ? "" : "s"} · ${formatBytes(f.size)}`
              + (f.duplicates ? ` · ${f.duplicates} duplicate name${f.duplicates === 1 ? "" : "s"}` : "")
              + (f.invalid ? ` · ${f.invalid} line${f.invalid === 1 ? "" : "s"} not KEY=value (kept as-is)` : "")),
          clash && h("label", { class: "switch" }, h("input", { type: "checkbox", checked: f.replace || null, onchange: (e) => { f.replace = e.target.checked; paint(); } }),
            h("span", { class: "track" }), "Already in this project — replace it")),
        h("button", { class: "icon-btn", type: "button", "aria-label": "Remove from list", onclick: () => { files.splice(i, 1); paint(); } }, icon("close", 16)));
    }));
    const usable = files.filter((f) => !f.error);
    save.disabled = !usable.length;
    save.textContent = usable.length > 1 ? `Save ${usable.length} files` : "Save file";
  }
  proj.input.addEventListener("input", paint);

  save.addEventListener("click", async () => {
    msg.replaceChildren();
    if (!proj.input.value.trim()) return msg.replaceChildren(notice("err", "Project name is required."));
    setBusy(save, true, "Encrypting…");
    let ok = 0; const failed = [];
    for (const f of files.filter((x) => !x.error)) {
      const clash = existing(f.filename);
      try {
        if (clash && !f.replace) throw new Error("A file with this name already exists in the project — tick “replace” or rename it.");
        await vault.save({ id: clash && f.replace ? clash.id : undefined, type: "env", project: proj.input.value, filename: f.filename, content: f.content });
        ok++; f.done = true;
      } catch (err) { f.error = err?.message || "Could not save this file."; failed.push(f); }
    }
    setBusy(save, false);
    files = files.filter((f) => !f.done);
    paint();
    if (ok) { onChange(); toast(`${ok} file${ok === 1 ? "" : "s"} saved`); }
    if (!failed.length) { sheet.close(); return; }
    msg.replaceChildren(notice("err", `${failed.length} file${failed.length === 1 ? "" : "s"} could not be saved — see the list. Nothing was cut off or discarded.`));
  });

  const sheet = openSheet({ title: "Import environment files", content: [
    proj.root, projList,
    h("button", { class: "btn glass", type: "button", onclick: () => input.click() }, icon("upload", 18), "Choose .env files"),
    input,
    h("p", { class: "small muted" }, "Files are read and parsed on this device only. Comments, quotes, blank lines and multiline values are kept exactly as they are."),
    list, msg, save
  ] });
  paint();
  return sheet;
}

/** Create an empty environment file (then edit it). */
export function openEnvNew(ctx, onChange, { project = "" } = {}) {
  const { vault } = ctx;
  const proj = field({ label: "Project", name: "project", value: project, maxlength: LIMITS.project, required: true, autocomplete: "off", list: "kv-env-projects2" });
  const projList = h("datalist", { id: "kv-env-projects2" }, projectsOf(vault).map((p) => h("option", { value: p })));
  const fname = field({ label: "File name", name: "filename", value: ".env", maxlength: LIMITS.filename, required: true, autocomplete: "off", placeholder: ".env.local" });
  const msg = h("div");
  const save = h("button", { class: "btn primary", type: "submit" }, "Create file");
  const form = h("form", { novalidate: true, onsubmit: async (ev) => {
    ev.preventDefault(); msg.replaceChildren(); setBusy(save, true, "Creating…");
    try {
      const e = await vault.save({ type: "env", project: proj.input.value, filename: fname.input.value, content: "" });
      sheet.close(); onChange(); setTimeout(() => openEnvEditor(ctx, e.id, onChange), 260);
    } catch (err) { setBusy(save, false); msg.replaceChildren(notice("err", err?.message || "Could not create the file.")); }
  } }, proj.root, projList, fname.root, msg, save);
  const sheet = openSheet({ title: "New environment file", content: form });
  return sheet;
}

/* ============================================================================================ editor */

export function openEnvEditor(ctx, id, onChange) {
  const { vault } = ctx;
  let e = vault.get(id);
  if (!e || entryTypeOf(e) !== "env") return;
  let tab = "vars";
  let shownAll = false;
  const revealed = new Set();
  let editing = null;      // variable index being edited, "new" for the add row
  const timers = new Set();

  const body = h("div", { class: "env-body" });
  const banner = h("div");
  const msg = h("div");
  const head = h("div", { class: "env-head muted small" });

  /** Persist new content. Size / validation errors from the vault are shown as-is (they carry no values). */
  async function persist(next, okMsg = "Saved") {
    msg.replaceChildren();
    try {
      e = await vault.save({ ...e, content: next });
      onChange(); paint(); if (okMsg) toast(okMsg);
      return true;
    } catch (err) {
      msg.replaceChildren(notice("err", err?.message || "Could not save."));
      return false;
    }
  }
  const guard = (fn) => async (...a) => { try { return await fn(...a); } catch (err) { msg.replaceChildren(notice("err", err?.message || "That change couldn’t be applied.")); return false; } };

  const varRow = (v) => {
    if (editing === v.index) return editRow(v);
    const isShown = shownAll || revealed.has(v.index);
    const val = h("div", { class: "v mono env-val" + (v.multiline || v.value.includes("\n") ? " multi" : "") }, isShown ? (v.value === "" ? "(empty)" : v.value) : (v.value === "" ? "(empty)" : maskValue(v.value)));
    return h("div", { class: "kv glass env-row" + (v.duplicate ? " dup" : "") },
      h("div", { class: "k" }, h("small", { class: "mono" }, v.key, v.duplicate && h("span", { class: "badge warn" }, "duplicate"), v.comment && h("span", { class: "muted" }, "  # " + v.comment)), val),
      h("button", { class: "icon-btn", type: "button", "aria-label": isShown ? `Hide ${v.key}` : `Show ${v.key}`, onclick: () => {
        if (revealed.has(v.index)) revealed.delete(v.index); else { revealed.add(v.index); const t = setTimeout(() => { revealed.delete(v.index); if (tab === "vars") paint(); }, 15_000); timers.add(t); }
        paint();
      } }, icon(isShown ? "eyeOff" : "eye", 18)),
      h("button", { class: "icon-btn", type: "button", "aria-label": `Copy ${v.key}`, onclick: (ev) => { flash(ev.currentTarget); copySecret(v.value, `${v.key} copied`, 25_000); } }, icon("copy", 18)),
      h("button", { class: "icon-btn", type: "button", "aria-label": `Edit ${v.key}`, onclick: () => { editing = v.index; paint(); } }, icon("edit", 18)),
      h("button", { class: "icon-btn", type: "button", "aria-label": `Delete ${v.key}`, onclick: guard(async () => {
        if (!(await confirmSheet({ title: "Delete variable?", text: `${v.key} will be removed from ${e.filename}. Other lines are left untouched.`, yes: "Delete", danger: true }))) return;
        editing = null; await persist(deleteVar(e.content, v.index), "Variable deleted");
      }) }, icon("trash", 18)));
  };

  const editRow = (v) => {
    const isNew = v === "new";
    const k = h("input", { class: "mono", value: isNew ? "" : v.key, placeholder: "KEY", "aria-label": "Variable name", maxlength: 256, autocapitalize: "off", spellcheck: false });
    const val = h("textarea", { class: "mono", rows: 2, placeholder: "value", "aria-label": "Variable value", spellcheck: false });
    val.value = isNew ? "" : v.value;
    const err = h("div");
    const go = h("button", { class: "btn primary slim", type: "button", onclick: guard(async () => {
      err.replaceChildren();
      const key = k.value.trim();
      if (!isValidEnvKey(key)) return err.replaceChildren(notice("err", "Use letters, digits, “_”, “.” or “-” for the name (not starting with a digit)."));
      if (isNew && varsOf(parseEnv(e.content)).some((x) => x.key === key) && !(await confirmSheet({ title: "Name already exists", text: `${key} is already defined in this file. Adding it again creates a duplicate (you can resolve duplicates afterwards). Add anyway?`, yes: "Add anyway" }))) return;
      const next = isNew ? addVar(e.content, key, val.value) : setVar(e.content, v.index, { key, value: val.value });
      editing = null;
      await persist(next, isNew ? "Variable added" : "Variable updated");
    }) }, icon("check", 16), isNew ? "Add" : "Save");
    const cancel = h("button", { class: "btn glass slim", type: "button", onclick: () => { editing = null; paint(); } }, "Cancel");
    setTimeout(() => k.focus(), 0);
    return h("div", { class: "kv glass env-edit" }, h("div", { class: "k" }, k, val, err, h("div", { class: "row-btns tight" }, go, cancel)));
  };

  function paintBanner(dups) {
    if (!dups.length) return banner.replaceChildren();
    banner.replaceChildren(h("div", { class: "notice info dup-banner" }, icon("alert", 16), " ",
      `${dups.length} variable name${dups.length === 1 ? " is" : "s are"} defined more than once: ${dups.slice(0, 4).map((d) => d.key).join(", ")}${dups.length > 4 ? "…" : ""}`,
      h("span", { class: "grow" }), h("button", { class: "btn glass slim", type: "button", onclick: () => openDupResolver() }, "Resolve")));
  }

  function openDupResolver() {
    const parsed = parseEnv(e.content);
    const vars = varsOf(parsed);
    const dups = findDuplicates(vars);
    if (!dups.length) return;
    const choice = new Map(dups.map((d) => [d.key, vars[d.indices[d.indices.length - 1]].line]));   // default: keep the last (what dotenv uses)
    let mode = "comment";
    const groups = dups.map((d) => h("div", { class: "dup-group" }, h("div", { class: "label mono" }, d.key),
      ...d.indices.map((ix) => h("label", { class: "choice-row" }, h("input", { type: "radio", name: "dup-" + d.key, checked: choice.get(d.key) === vars[ix].line || null, onchange: () => choice.set(d.key, vars[ix].line) }),
        h("span", { class: "mono" }, `line ${vars[ix].line} · ${maskValue(vars[ix].value) || "(empty)"}`)))));
    const modeSeg = h("div", { class: "seg", role: "radiogroup", "aria-label": "How to resolve" },
      [["comment", "Comment out the others"], ["remove", "Remove the others"]].map(([m, l]) => h("button", { type: "button", role: "radio", class: mode === m ? "on" : "", "aria-checked": String(mode === m),
        onclick: (ev) => { mode = m; [...modeSeg.children].forEach((c) => { c.classList.remove("on"); c.setAttribute("aria-checked", "false"); }); ev.currentTarget.classList.add("on"); ev.currentTarget.setAttribute("aria-checked", "true"); } }, l)));
    const apply = h("button", { class: "btn primary", type: "button", onclick: guard(async () => {
      let next = e.content;
      // keyed by line number, so resolving one name never shifts another
      next = resolveDuplicates(next, dups.map((d) => ({ key: d.key, keep: { line: choice.get(d.key) } })), mode);
      dsheet.close(); await persist(next, "Duplicates resolved");
    }) }, "Apply");
    const dsheet = openSheet({ title: "Resolve duplicates", content: [
      h("p", { class: "small muted" }, "Pick the definition to keep. “Comment out” is the safe default: the other lines stay in the file as comments, so nothing is lost."),
      ...groups, modeSeg, apply] });
  }

  function paint() {
    const parsed = parseEnv(e.content);
    const vars = varsOf(parsed);
    const dups = findDuplicates(vars);
    head.textContent = `${e.project} · ${vars.length} variable${vars.length === 1 ? "" : "s"} · ${formatBytes(new TextEncoder().encode(e.content).length)}`
      + (parsed.invalid ? ` · ${parsed.invalid} other line${parsed.invalid === 1 ? "" : "s"} kept as-is` : "");
    paintBanner(dups);
    if (tab === "raw") { body.replaceChildren(rawView()); return; }
    const rows = vars.map(varRow);
    body.replaceChildren(
      editing === "new" ? editRow("new") : h("button", { class: "btn glass slim", type: "button", onclick: () => { editing = "new"; paint(); } }, icon("plus", 16), "Add variable"),
      ...(rows.length ? rows : [h("p", { class: "muted small" }, "No variables yet.")]));
  }

  function rawView() {
    if (!shownAll && !rawOpen) {
      return h("div", { class: "empty-note" }, h("p", { class: "muted small" }, "The raw file contains every value in plain text."),
        h("button", { class: "btn glass", type: "button", onclick: () => { rawOpen = true; paint(); } }, icon("eye", 18), "Show file contents"));
    }
    const ta = h("textarea", { class: "mono env-raw", rows: 14, spellcheck: false, "aria-label": "Raw file contents" });
    ta.value = e.content;
    const save = h("button", { class: "btn primary", type: "button", onclick: guard(async () => {
      if (ta.value === e.content) return toast("No changes");
      parseEnv(ta.value);
      await persist(ta.value, "File saved");
    }) }, "Save file");
    return h("div", { class: "grid-gap" }, ta, save);
  }
  let rawOpen = false;

  const tabs = h("div", { class: "seg mini", role: "tablist" },
    [["vars", "Variables"], ["raw", "Raw"]].map(([t, l]) => h("button", { type: "button", role: "tab", class: tab === t ? "on" : "", "aria-selected": String(tab === t),
      onclick: (ev) => { tab = t; editing = null; rawOpen = false; [...tabs.children].forEach((c) => { c.classList.remove("on"); c.setAttribute("aria-selected", "false"); }); ev.currentTarget.classList.add("on"); ev.currentTarget.setAttribute("aria-selected", "true"); paint(); } }, l)));

  const revealAll = h("button", { class: "btn glass slim", type: "button", onclick: (ev) => {
    shownAll = !shownAll; ev.currentTarget.replaceChildren(icon(shownAll ? "eyeOff" : "eye", 16), shownAll ? "Hide all" : "Reveal all");
    if (shownAll) { const t = setTimeout(() => { shownAll = false; revealAll.replaceChildren(icon("eye", 16), "Reveal all"); paint(); }, 30_000); timers.add(t); }
    paint();
  } }, icon("eye", 16), "Reveal all");

  const sheet = openSheet({
    title: e.filename, wide: true,
    onClose: () => timers.forEach(clearTimeout),
    content: [
      head, banner, h("div", { class: "env-tools" }, tabs, revealAll), msg, body,
      h("div", { class: "row-btns wrap" },
        h("button", { class: "btn glass", type: "button", onclick: (ev) => { flash(ev.currentTarget); copySecret(e.content, "File copied", 25_000); } }, icon("copy", 18), "Copy file"),
        h("button", { class: "btn glass", type: "button", onclick: () => { downloadTextFile(e.filename, e.content); toast(`Downloaded ${e.filename}`); } }, icon("download", 18), "Download"),
        h("button", { class: "btn glass", type: "button", onclick: () => { sheet.close(); setTimeout(() => openEnvRename(ctx, e, onChange, () => openEnvEditor(ctx, id, onChange)), 260); } }, icon("edit", 18), "Rename / move"),
        h("button", { class: "btn danger", type: "button", onclick: () => openDeleteEntrySheet(ctx, e, () => { sheet.close(); onChange(); }) }, icon("trash", 18), "Delete"))
    ]
  });
  paint();
  return sheet;
}

function openEnvRename(ctx, e, onChange, back) {
  const { vault } = ctx;
  const proj = field({ label: "Project", name: "project", value: e.project, maxlength: LIMITS.project, required: true, autocomplete: "off", list: "kv-env-projects3" });
  const projList = h("datalist", { id: "kv-env-projects3" }, projectsOf(vault).map((p) => h("option", { value: p })));
  const fname = field({ label: "File name", name: "filename", value: e.filename, maxlength: LIMITS.filename, required: true, autocomplete: "off" });
  const msg = h("div");
  const save = h("button", { class: "btn primary", type: "submit" }, "Save");
  const sheet = openSheet({ title: "Rename / move file", content: h("form", { novalidate: true, onsubmit: async (ev) => {
    ev.preventDefault(); msg.replaceChildren(); setBusy(save, true, "Saving…");
    try { await vault.save({ ...e, project: proj.input.value, filename: fname.input.value }); await sleep(120); sheet.close(); onChange(); setTimeout(back, 260); }
    catch (err) { setBusy(save, false); msg.replaceChildren(notice("err", err?.message || "Could not save.")); }
  } }, proj.root, projList, fname.root, msg, save) });
}
