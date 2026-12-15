import { h } from "../dom.js";
import { icon } from "../icons.js";
import { brand } from "../components/brand.js";
import { avatar, entryAvatar } from "../components/avatar.js";
import { copySecret, flash, toast } from "../components/feedback.js";
import { pinField, notice } from "../components/fields.js";
import { openSheet, setBusy } from "../components/sheet.js";
import { openDetail } from "../sheets/detail.js";
import { openPicker } from "../sheets/entryForm.js";
import { openApiPicker } from "../sheets/apiForm.js";
import { openEnvImport, openEnvNew, envSummary, downloadTextFile } from "../sheets/envManager.js";
import { reminderBadge } from "../sheets/apiDetail.js";
import { openGenerator } from "../sheets/generator.js";
import { openSecurityCheck } from "../sheets/audit.js";
import { openSettings } from "../sheets/settings.js";
import { openShortcuts } from "../sheets/shortcuts.js";
import { getSettings, setSetting } from "../settings.js";
import { auditEntries, auditApiEntries } from "../../core/audit.js";
import { isPasswordEntry, isApiEntry, isEnvEntry, groupEntries, groupKey, matchesTerm, credentialLabel, formatBytes } from "../../core/entryTypes.js";
import { errText, logAuthError } from "../errors.js";

const CAT_ICON = { Social: "users", Email: "mail", Banking: "bank", Shopping: "bag", Work: "briefcase", Entertainment: "play", Other: "grid" };
const VIRTUAL_CHUNK_SIZE = 200;

/**
 * Responsive vault home (`src/ui/screens/vault.js`).
 *   - B10: Debounces vault search (120 ms) and virtualizes/chunks lists > 500 entries.
 *   - B25: Uses an `AbortController` registered via `ctx.registerScreenCleanup` so `document` keydown
 *     listeners are deterministically removed on lock/navigation without leaking.
 *   - B26: Entry rows are `<article class="entry glass">` with one primary `<button class="entry-main">`
 *     and separate sibling `.row-actions` buttons (zero interactive-in-interactive nesting).
 */
export function vaultScreen(ctx, props = {}) {
  const { vault } = ctx;
  const prefs = getSettings();
  const st = {
    q: "",
    cat: "All",
    first: true,
    sort: prefs.sort === "az" ? "az" : "recent",
    view: prefs.view === "list" ? "list" : "grid",
    renderLimit: VIRTUAL_CHUNK_SIZE,
    bulkMode: false,
    selectedIds: new Set(),
    mode: prefs.mode === "api" ? "api" : "passwords",   // the two primary categories: Passwords | API Keys
    apiView: "keys",                                     // inside API Keys: credentials | environment files
    apiGroup: prefs.apiGroup === "project" ? "project" : "provider",
    onlyReminders: false,
    collapsed: new Set()                                 // collapsed group ids (in memory only — service names aren't written to storage)
  };

  let searchDebounceTimer = null;
  const keyAbort = new AbortController();

  ctx.registerScreenCleanup?.(() => {
    keyAbort.abort();
    if (searchDebounceTimer) {
      clearTimeout(searchDebounceTimer);
      searchDebounceTimer = null;
    }
  });

  // Background sync finished (e.g. connection came back): redraw so merged entries from other devices appear.
  if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
    window.addEventListener("keyvex:synced", () => render(), { signal: keyAbort.signal });
  }

  const sideNav = h("nav", { class: "side-nav", "aria-label": "Vault" });
  const stats = h("section", { class: "stats", "aria-label": "Overview" });
  const cats = h("div", { class: "cats", role: "tablist", "aria-label": "Categories" });
  const title = h("h2", { class: "section-title" });
  const count = h("span", { class: "muted small" });
  const bulkBarWrap = h("div", { hidden: true });
  const setPref = (k, v) => { st[k] = v; setSetting(k, v); render(); };
  const tools = h("div", { class: "view-tools" });

  const openBulkDeleteSheet = () => {
    const ids = [...st.selectedIds];
    if (!ids.length) return toast("Select at least one password first.");
    const acctPinLen = vault.account?.pinLength || vault.account?.meta?.pinLength || 6;
    const pk = pinField({
      label: "Enter your Passkey",
      name: "bulk-delete-passkey",
      length: acctPinLen,
      autofocus: true
    });
    const msg = h("div", { class: "flow-msg", "aria-live": "polite" });
    const delBtn = h("button", { class: "btn danger", type: "submit" }, `Delete ${ids.length} password${ids.length === 1 ? "" : "s"}`);
    const form = h("form", {
      novalidate: true,
      onsubmit: async (ev) => {
        ev.preventDefault();
        msg.replaceChildren();
        if (!pk.input.value) {
          msg.replaceChildren(notice("err", "Enter your current Passkey to delete selected items."));
          pk.input.focus();
          return;
        }
        setBusy(delBtn, true, "Deleting…");
        try {
          const res = await vault.removeMany(pk.input.value, ids);
          st.selectedIds.clear();
          st.bulkMode = false;
          sheet.close();
          render();
          toast(`Deleted ${res.removedCount} password${res.removedCount === 1 ? "" : "s"}`);
        } catch (err) {
          logAuthError("bulkDelete", err);
          msg.replaceChildren(notice("err", errText(err)));
        } finally {
          setBusy(delBtn, false);
        }
      }
    },
      h("p", { class: "muted" }, `Confirm your Passkey to permanently delete ${ids.length} selected password${ids.length === 1 ? "" : "s"}.`),
      pk.root,
      msg,
      delBtn
    );
    const sheet = openSheet({ title: "Delete selected passwords?", content: form });
  };

  const allGroupIds = () => [...list.querySelectorAll("[data-group]")].map((n) => n.getAttribute("data-group"));
  // Native replaceChildren stringifies false/null into visible "false" text — filter first.
  const drawTools = () => tools.replaceChildren(...[
    st.mode === "passwords" && h("button", {
      type: "button",
      class: "btn glass slim" + (st.bulkMode ? " on" : ""),
      onclick: () => {
        st.bulkMode = !st.bulkMode;
        if (!st.bulkMode) st.selectedIds.clear();
        render();
      }
    }, st.bulkMode ? "Done" : "Select"),
    st.mode === "api" && st.apiView === "keys" && h("div", { class: "seg mini", role: "radiogroup", "aria-label": "Group by" }, [["provider", "Provider"], ["project", "Project"]].map(([k, l]) =>
      h("button", { type: "button", role: "radio", class: st.apiGroup === k ? "on" : "", "aria-checked": String(st.apiGroup === k), onclick: () => setPref("apiGroup", k) }, l))),
    st.mode === "api" && st.apiView === "env" && h("button", { type: "button", class: "btn glass slim", onclick: () => openEnvNew(ctx, refresh) }, icon("plus", 16), "New file"),
    h("button", { type: "button", class: "btn glass slim", "aria-label": "Collapse or expand all groups", onclick: () => {
      const ids = allGroupIds();
      const anyOpen = ids.some((id) => !st.collapsed.has(id));
      ids.forEach((id) => (anyOpen ? st.collapsed.add(id) : st.collapsed.delete(id)));
      render();
    } }, "Collapse"),
    h("div", { class: "seg mini", role: "radiogroup", "aria-label": "Sort" }, [["recent", "Recent"], ["az", "A–Z"]].map(([k, l]) =>
      h("button", { type: "button", role: "radio", class: st.sort === k ? "on" : "", "aria-checked": String(st.sort === k), onclick: () => setPref("sort", k) }, l))),
    h("div", { class: "seg mini icons layout-seg", role: "radiogroup", "aria-label": "Layout" }, [["grid", "Grid view", "grid"], ["list", "List view", "list"]].map(([k, l, i]) =>
      h("button", { type: "button", role: "radio", class: st.view === k ? "on" : "", "aria-checked": String(st.view === k), "aria-label": l, title: l, onclick: () => setPref("view", k) }, icon(i, 16))))].filter(Boolean));

  const list = h("div", { class: "groups" });
  const modeSwitch = h("div", { class: "seg mode-switch m-only", role: "tablist", "aria-label": "Vault section" });
  const addBtnSide = h("button", { class: "btn primary add-btn", type: "button", onclick: () => add() });
  const addBtnTop = h("button", { class: "btn primary slim top-add", type: "button", onclick: () => add() }, icon("plus", 18), "Add");
  const empty = h("div", { class: "empty-wrap" });

  const refresh = () => render();
  const open = (id) => openDetail(ctx, id, refresh);
  const add = () => {
    if (st.mode !== "api") return openPicker(ctx, refresh);
    if (st.apiView === "env") return openEnvImport(ctx, refresh);
    return openApiPicker(ctx, refresh, { onEnv: () => openEnvImport(ctx, refresh) });
  };
  const setMode = (m) => { st.mode = m; st.cat = "All"; st.bulkMode = false; st.selectedIds.clear(); st.renderLimit = VIRTUAL_CHUNK_SIZE; setSetting("mode", m); search.value = ""; st.q = ""; render(); };
  const security = () => openSecurityCheck(ctx, refresh);
  const settings = () => openSettings(ctx, refresh);
  const generator = () => openGenerator({ vault });
  const syncNow = async () => {
    try {
      await vault.sync();
      render();
      toast("Vault synchronized");
    } catch (err) {
      if (err?.code === "PASSKEY_CHANGED_REMOTELY") {
        ctx.lockNow(err.message);
        return;
      }
      toast("Offline — changes saved locally");
    }
  };

  const copyBtn = (iconName, label, text, msg, secret) => h("button", { class: "icon-btn", type: "button", "aria-label": label, title: label,
    onclick: (ev) => { ev.stopPropagation(); if (!text) return toast("Nothing to copy"); flash(ev.currentTarget); copySecret(text, msg, secret ? 25_000 : 0); } }, icon(iconName, 18));

  // B26: <article class="entry glass"> with one primary <button class="entry-main"> and separate sibling action buttons
  const row = (e, i) => {
    const isSelected = st.selectedIds.has(e.id);
    return h("article", { class: "entry glass", style: { "--i": i } },
      st.bulkMode && h("label", { class: "entry-select-box", "aria-label": `Select ${e.service}` },
        h("input", {
          type: "checkbox",
          checked: isSelected ? true : null,
          onchange: (ev) => {
            if (ev.target.checked) st.selectedIds.add(e.id);
            else st.selectedIds.delete(e.id);
            render();
          }
        })
      ),
      h("button", {
        class: "entry-main",
        type: "button",
        "aria-label": `Open ${e.service || "Saved Password"}`,
        onclick: () => {
          if (st.bulkMode) {
            if (st.selectedIds.has(e.id)) st.selectedIds.delete(e.id);
            else st.selectedIds.add(e.id);
            render();
            return;
          }
          open(e.id);
        }
      },
        entryAvatar(e),
        h("span", { class: "meta" },
          h("span", { class: "name" },
            e.service || "Saved Password",
            e.favorite && h("span", { class: "fav", title: "Favorite" }, icon("star", 13))
          ),
          h("span", { class: "sub" }, e.username || e.website || "No username"))
      ),
      h("span", { class: "row-actions" },
        h("button", { class: "icon-btn fav-btn" + (e.favorite ? " on" : ""), type: "button", "aria-label": e.favorite ? `Remove ${e.service} from favorites` : `Add ${e.service} to favorites`, "aria-pressed": String(!!e.favorite), title: "Favorite",
          onclick: async (ev) => { ev.stopPropagation(); await vault.save({ ...e, favorite: !e.favorite }); render(); } }, icon(e.favorite ? "star" : "starOutline", 18)),
        copyBtn("user", `Copy username for ${e.service}`, e.username, "Username copied"),
        copyBtn("key", `Copy password for ${e.service}`, e.password, "Password copied", true)
      )
    );
  };

  const navItem = (key, label, iconName, n, on, fn) => h("button", { class: "nav-item" + (on ? " on" : ""), type: "button", "aria-current": on ? "page" : null,
    onclick: fn }, icon(iconName, 20), h("span", { class: "grow label" }, label), n != null && h("span", { class: "n" }, String(n)));
  const catNav = (key, label, iconName, n) => navItem(key, label, iconName, n, st.mode === "passwords" && st.cat === key, () => { if (st.mode !== "passwords") st.mode = "passwords", setSetting("mode", "passwords"); st.cat = key; st.renderLimit = VIRTUAL_CHUNK_SIZE; render(); });

  const tile = (iconName, value, label, tone, onclick) => h(onclick ? "button" : "div", { class: `tile glass ${tone || ""}`, type: onclick ? "button" : null, onclick },
    h("span", { class: "tile-ico" }, icon(iconName, 20)), h("span", { class: "tile-val" }, value), h("span", { class: "tile-label" }, label));

  const toggleGroup = (id) => { if (st.collapsed.has(id)) st.collapsed.delete(id); else st.collapsed.add(id); render(); };

  /** One collapsible group: header (logo, name, account count) + its rows. */
  function groupBlock(id, { avatarNode, name, total, shown, sub }, rows, forceOpen) {
    const open = forceOpen || !st.collapsed.has(id);
    const countLabel = shown !== total ? `${shown} of ${total}` : String(total);
    return h("section", { class: "group glass" + (open ? " open" : ""), "data-group": id },
      h("button", { class: "group-head", type: "button", "aria-expanded": String(open), "aria-label": `${name}, ${total} ${total === 1 ? "item" : "items"}. ${open ? "Collapse" : "Expand"}`,
        onclick: () => { if (!forceOpen) toggleGroup(id); } },
        avatarNode,
        h("span", { class: "meta" }, h("span", { class: "name" }, name), sub && h("span", { class: "sub" }, sub)),
        h("span", { class: "count-badge", title: `${total} ${total === 1 ? "item" : "items"}` }, countLabel),
        h("span", { class: "chev" + (open ? " open" : "") }, icon("chevron", 18))),
      open && h("div", { class: "entries group-body" + (st.view === "list" ? " list" : "") }, ...rows));
  }

  const apiRow = (e, i) => h("article", { class: "entry glass", style: { "--i": i } },
    h("button", { class: "entry-main", type: "button", "aria-label": `Open ${e.name || e.service}`, onclick: () => open(e.id) },
      entryAvatar(e),
      h("span", { class: "meta" },
        h("span", { class: "name" }, e.name || e.service, e.favorite && h("span", { class: "fav", title: "Favorite" }, icon("star", 13))),
        h("span", { class: "sub" }, [credentialLabel(e.credentialType), st.apiGroup === "project" ? e.service : e.project].filter(Boolean).join(" · ")),
        reminderBadge(e))),
    h("span", { class: "row-actions" },
      h("button", { class: "icon-btn fav-btn" + (e.favorite ? " on" : ""), type: "button", "aria-label": e.favorite ? `Remove ${e.name} from favorites` : `Add ${e.name} to favorites`, "aria-pressed": String(!!e.favorite),
        onclick: async (ev) => { ev.stopPropagation(); await vault.save({ ...e, favorite: !e.favorite }); render(); } }, icon(e.favorite ? "star" : "starOutline", 18)),
      copyBtn("key", `Copy secret for ${e.name}`, e.secret, "Secret copied", true)));

  const envRow = (e, i) => {
    const sum = envSummary(e.content);
    return h("article", { class: "entry glass", style: { "--i": i } },
      h("button", { class: "entry-main", type: "button", "aria-label": `Open ${e.filename}`, onclick: () => open(e.id) },
        h("div", { class: "avatar md env-ico" }, icon("layers", 20)),
        h("span", { class: "meta" }, h("span", { class: "name mono" }, e.filename),
          h("span", { class: "sub" }, `${sum.vars} variable${sum.vars === 1 ? "" : "s"} · ${formatBytes(new TextEncoder().encode(e.content).length)}`),
          sum.duplicates ? h("span", { class: "badge warn" }, icon("alert", 12), `${sum.duplicates} duplicate${sum.duplicates === 1 ? "" : "s"}`) : null)),
      h("span", { class: "row-actions" },
        copyBtn("copy", `Copy ${e.filename}`, e.content, "File copied", true),
        h("button", { class: "icon-btn", type: "button", "aria-label": `Download ${e.filename}`, title: "Download",
          onclick: (ev) => { ev.stopPropagation(); downloadTextFile(e.filename, e.content); toast(`Downloaded ${e.filename}`); } }, icon("download", 18))));
  };

  const within = () => (st.sort === "az"
    ? (a, b) => String(a.name || a.filename || a.username || a.service || "").localeCompare(String(b.name || b.filename || b.username || b.service || ""), undefined, { sensitivity: "base", numeric: true })
    : (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));

  function render() {
    const everything = vault.list();
    const passwords = everything.filter(isPasswordEntry);
    const apis = everything.filter(isApiEntry);
    const envs = everything.filter(isEnvEntry);
    const term = st.q.trim().toLowerCase();
    const isApi = st.mode === "api";
    const byCat = (c) => passwords.filter((e) => (e.category === "Imported" ? "Other" : e.category) === c).length;
    const favs = passwords.filter((e) => e.favorite).length;
    const apiFavs = apis.filter((e) => e.favorite).length;
    const reminders = auditApiEntries(apis);

    // ---- navigation: exactly two primary categories; password categories/favorites stay as filters under Passwords
    sideNav.replaceChildren(
      h("div", { class: "group-label" }, "Vault"),
      navItem("passwords", "Passwords", "key", passwords.length, !isApi, () => setMode("passwords")),
      navItem("api", "API Keys", "layers", apis.length + envs.length, isApi, () => setMode("api")),
      ...(!isApi ? [
        h("div", { class: "group-label" }, "Filter"),
        catNav("All", "All passwords", "layers", passwords.length),
        catNav("Favorites", "Favorites", "star", favs),
        ...vault.categories.map((c) => catNav(c, c, CAT_ICON[c], byCat(c)))
      ] : [
        h("div", { class: "group-label" }, "Show"),
        navItem("keys", "Keys & tokens", "key", apis.length, st.apiView === "keys", () => { st.apiView = "keys"; render(); }),
        navItem("env", "Environment files", "download", envs.length, st.apiView === "env", () => { st.apiView = "env"; render(); })
      ]));

    modeSwitch.replaceChildren(...[["passwords", "Passwords", passwords.length], ["api", "API Keys", apis.length + envs.length]].map(([k, l, n]) =>
      h("button", { type: "button", role: "tab", class: st.mode === k ? "on" : "", "aria-selected": String(st.mode === k), onclick: () => setMode(k) }, l, h("span", { class: "n" }, String(n)))));

    if (!isApi) {
      const tabList = ["All", "Favorites", ...vault.categories];
      cats.replaceChildren(...tabList.map((c) => h("button", { class: "cat" + (st.cat === c ? " on" : ""), type: "button", role: "tab", "aria-selected": String(st.cat === c),
        onclick: () => { st.cat = c; st.renderLimit = VIRTUAL_CHUNK_SIZE; render(); } }, c)));
    } else {
      cats.replaceChildren(...[["keys", `Keys & tokens · ${apis.length}`], ["env", `Environment files · ${envs.length}`]].map(([k, l]) =>
        h("button", { class: "cat" + (st.apiView === k ? " on" : ""), type: "button", role: "tab", "aria-selected": String(st.apiView === k), onclick: () => { st.apiView = k; render(); } }, l)));
    }

    // ---- stats
    stats.dataset.mode = st.mode;
    if (!isApi) {
      const a = auditEntries(passwords);
      const flagged = new Set([...a.weak, ...a.reused, ...a.old].map((e) => e.id)).size;
      const score = passwords.length ? Math.round(100 * (1 - flagged / passwords.length)) : 100;
      stats.replaceChildren(
        tile("key", passwords.length, "Passwords", "", () => { st.cat = "All"; st.renderLimit = VIRTUAL_CHUNK_SIZE; render(); }),
        tile("star", favs, "Favorites", "", () => { st.cat = "Favorites"; st.renderLimit = VIRTUAL_CHUNK_SIZE; render(); }),
        tile("shield", passwords.length ? score + "%" : "—", "Security score", score >= 80 || !passwords.length ? "good" : "warn", security),
        tile("alert", flagged, "Need attention", flagged ? "warn" : "good", security));
    } else {
      stats.replaceChildren(
        tile("key", apis.length, "Credentials", "", () => { st.apiView = "keys"; st.onlyReminders = false; render(); }),
        tile("layers", envs.length, "Environment files", "", () => { st.apiView = "env"; render(); }),
        tile("clock", reminders.total, "Expiring / due", reminders.total ? "warn" : "good", () => { st.apiView = "keys"; st.onlyReminders = !st.onlyReminders; render(); }),
        tile("star", apiFavs, "Favorites", "", null));
    }

    // ---- groups
    let groups = [];
    let totalShown = 0;
    let rowFn = row;
    let groupAvatar = (g) => avatar(g.name);
    let groupSub = () => null;
    if (!isApi) {
      groups = groupEntries(passwords, {
        filter: (e) => {
          const cat = e.category === "Imported" ? "Other" : e.category;
          return (st.cat === "All" || (st.cat === "Favorites" ? e.favorite : cat === st.cat)) && matchesTerm(e, term);
        },
        within: within()
      });
      groupAvatar = (g) => entryAvatar(g.items[0]);
      title.textContent = term ? "Results" : st.cat === "All" ? "All passwords" : st.cat;
    } else if (st.apiView === "keys") {
      const byProject = st.apiGroup === "project";
      groups = groupEntries(apis, {
        nameOf: byProject ? (e) => e.project || "No project" : (e) => e.service,
        filter: (e) => (!st.onlyReminders || reminderBadge(e)) && matchesTerm(e, term, ["service", "name", "project", "website", "credentialType"]),
        within: within()
      });
      rowFn = apiRow;
      groupAvatar = byProject ? (g) => h("div", { class: "avatar md env-ico" }, icon("layers", 20)) : (g) => entryAvatar(g.items[0]);
      title.textContent = term ? "Results" : st.onlyReminders ? "Expiring & due" : byProject ? "By project" : "By provider";
    } else {
      groups = groupEntries(envs, {
        nameOf: (e) => e.project,
        filter: (e) => !term || matchesTerm(e, term, ["project", "filename"]) || envSummary(e.content).keys.some((k) => k.toLowerCase().includes(term)),
        within: (a, b) => String(a.filename).localeCompare(String(b.filename), undefined, { numeric: true })
      });
      rowFn = envRow;
      groupAvatar = (g) => h("div", { class: "avatar md env-ico" }, icon("layers", 20));
      groupSub = (g) => `${g.total} file${g.total === 1 ? "" : "s"}`;
      title.textContent = term ? "Results" : "Environment files";
    }
    totalShown = groups.reduce((n, g) => n + g.items.length, 0);
    count.textContent = `${groups.length} ${groups.length === 1 ? "group" : "groups"} · ${totalShown} ${totalShown === 1 ? "item" : "items"}`;
    list.classList.toggle("list", st.view === "list");
    drawTools();

    bulkBarWrap.replaceChildren();
    bulkBarWrap.hidden = !(st.bulkMode && !isApi);
    if (st.bulkMode && !isApi) {
      const shownItems = groups.flatMap((g) => g.items);
      bulkBarWrap.append(h("div", { class: "bulk-bar glass" },
        h("span", { class: "small" }, `${st.selectedIds.size} selected`),
        h("div", { class: "bulk-bar-actions" },
          h("button", { class: "btn glass slim", type: "button", onclick: () => { shownItems.forEach((it) => st.selectedIds.add(it.id)); render(); } }, "Select all"),
          h("button", { class: "btn danger slim", type: "button", disabled: st.selectedIds.size === 0 ? true : null, onclick: openBulkDeleteSheet }, icon("trash", 16), `Delete selected (${st.selectedIds.size})`))));
    }

    // B10: window very large vaults — rows are budgeted across groups
    let budget = totalShown > 500 ? st.renderLimit : Infinity;
    const nodes = [];
    let idx = 0;
    for (const g of groups) {
      const id = `${st.mode}:${st.apiView}:${st.apiGroup}:${g.key}`;
      const take = g.items.slice(0, Math.max(0, budget));
      budget -= take.length;
      nodes.push(groupBlock(id, { avatarNode: groupAvatar(g), name: g.name, total: g.total, shown: g.items.length, sub: groupSub(g) }, take.map((e) => rowFn(e, idx++)), !!term));
    }
    if (totalShown > 500 && budget <= 0 && totalShown > st.renderLimit) {
      nodes.push(h("button", { class: "btn glass", type: "button", onclick: () => { st.renderLimit += VIRTUAL_CHUNK_SIZE; render(); } }, `Show more (${totalShown - st.renderLimit} remaining)`));
    }
    list.replaceChildren(...nodes);
    list.hidden = nodes.length === 0;
    list.classList.add("groups");
    if (st.first) { list.classList.add("enter"); st.first = false; setTimeout(() => list.classList.remove("enter"), 1200); }

    // ---- empty states
    empty.replaceChildren();
    empty.hidden = groups.length > 0;
    const hasAny = !isApi ? passwords.length : (st.apiView === "env" ? envs.length : apis.length);
    if (!hasAny) {
      if (!isApi) empty.append(h("div", { class: "empty glass" }, h("div", { class: "empty-ico" }, icon("lock", 28)), h("h3", null, "Your vault is empty"), h("p", { class: "muted" }, "Add your first login. It’s encrypted on your device before it’s saved."), h("button", { class: "btn primary", type: "button", onclick: add }, icon("plus", 18), "Add a password")));
      else if (st.apiView === "env") empty.append(h("div", { class: "empty glass" }, h("div", { class: "empty-ico" }, icon("layers", 28)), h("h3", null, "No environment files yet"), h("p", { class: "muted" }, "Upload a .env file — it’s parsed on this device and encrypted before it’s saved."),
        h("div", { class: "row-btns" }, h("button", { class: "btn primary", type: "button", onclick: add }, icon("upload", 18), "Import .env"), h("button", { class: "btn glass", type: "button", onclick: () => openEnvNew(ctx, refresh) }, icon("plus", 18), "New file"))));
      else empty.append(h("div", { class: "empty glass" }, h("div", { class: "empty-ico" }, icon("key", 28)), h("h3", null, "No API keys yet"), h("p", { class: "muted" }, "Keep tokens, API keys and secrets encrypted — grouped by provider and project."), h("button", { class: "btn primary", type: "button", onclick: add }, icon("plus", 18), "Add an API key")));
    } else if (!groups.length) {
      empty.append(h("div", { class: "empty glass" }, h("div", { class: "empty-ico" }, icon("search", 28)), h("h3", null, st.onlyReminders ? "Nothing needs attention" : "Nothing matches"), h("p", { class: "muted" }, st.onlyReminders ? "No credential is expiring or due for rotation." : "Try another word, or add it as new.")));
    }

    // context-dependent labels
    search.placeholder = isApi ? "Search providers, projects, files" : "Search service, username or website";
    search.setAttribute("aria-label", search.placeholder);
    addBtnSide.replaceChildren(icon("plus", 18), isApi ? (st.apiView === "env" ? "Import .env" : "Add API key") : "Add password");
    addBtnTop.setAttribute("aria-label", addBtnSide.textContent);
  }

  // B10: 120 ms debounced search input
  const search = h("input", {
    type: "search",
    placeholder: "Search service, username or website",
    "aria-label": "Search",
    autocomplete: "off",
    oninput: (e) => {
      const nextQ = e.target.value;
      st.q = nextQ;
      st.renderLimit = VIRTUAL_CHUNK_SIZE;
      if (searchDebounceTimer) clearTimeout(searchDebounceTimer);
      searchDebounceTimer = setTimeout(() => {
        searchDebounceTimer = null;
        render();
      }, 120);
    }
  });
  const dock = (name, label, fn, on) => h("button", { class: "dock-btn" + (on ? " on" : ""), type: "button", "aria-label": label, title: label, onclick: fn }, icon(name, 22));
  const sideLink = (name, label, fn) => h("button", { class: "nav-item", type: "button", onclick: fn }, icon(name, 20), h("span", { class: "grow label" }, label));

  const root = h("main", { class: "screen vault shell" },
    h("aside", { class: "sidebar glass" },
      brand({ size: "sm", slogan: false }),
      addBtnSide,
      sideNav,
      h("div", { class: "side-foot" },
        sideLink("refresh", "Sync vault", syncNow),
        sideLink("shield", "Security check", security),
        sideLink("wand", "Password generator", generator),
        sideLink("keyboard", "Keyboard shortcuts", openShortcuts),
        sideLink("gear", "Settings", settings))),
    h("div", { class: "content" },
      h("header", { class: "topbar" },
        h("div", { class: "mobile-brand" }, brand({ size: "sm", slogan: false })),
        h("div", { class: "search-pill glass" }, icon("search", 20), search, h("kbd", { class: "kbd", "aria-hidden": "true" }, "/")),
        h("button", { class: "btn glass slim top-gen", type: "button", onclick: generator }, icon("wand", 18), "Generator"),
        addBtnTop,
        h("button", { class: "round glass m-only", type: "button", "aria-label": "Sync vault", title: "Sync vault", onclick: syncNow }, icon("refresh", 20)),
        h("button", { class: "round glass m-only", type: "button", "aria-label": "Settings", onclick: settings }, icon("gear", 20)),
        h("button", { class: "round glass m-only", type: "button", "aria-label": "Lock vault", title: "Lock vault", onclick: () => ctx.lockNow() }, icon("lock", 20))),
      modeSwitch,
      stats,
      h("button", { class: "promo m-only", type: "button", onclick: generator },
        h("span", { class: "promo-ico" }, icon("wand", 20)),
        h("span", { class: "meta" }, h("span", { class: "name" }, "Make a strong password"), h("span", { class: "sub" }, "Random, unbiased, one tap")), icon("chevron", 18)),
      cats,
      h("div", { class: "section-head" }, h("div", { class: "head-l" }, title, count), tools),
      bulkBarWrap,
      list, empty),
    h("nav", { class: "dock glass", "aria-label": "Main" },
      dock("home", "Top", () => scrollTo({ top: 0, behavior: "smooth" }), true),
      dock("shield", "Security check", security),
      h("button", { class: "dock-add", type: "button", "aria-label": "Add", onclick: () => add() }, icon("plus", 24)),
      dock("wand", "Password generator", generator),
      dock("gear", "Settings", settings)));

  const onKey = (e) => {
    if (keyAbort.signal.aborted || !root.isConnected) {
      document.removeEventListener("keydown", onKey);
      return;
    }
    if (!e.key || e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName || "") || document.querySelector(".sheet-wrap")) return;
    const k = e.key.toLowerCase();
    const run = { "/": () => search.focus(), n: () => add(), g: generator, s: security, ",": settings, l: () => ctx.lockNow(), "?": openShortcuts }[k];
    if (run) { e.preventDefault(); run(); }
  };
  document.addEventListener("keydown", onKey);
  keyAbort.signal.addEventListener("abort", () => {
    document.removeEventListener("keydown", onKey);
  });

  render();
  if (props.skipped) setTimeout(() => toast(`${props.skipped} item(s) couldn’t be decrypted and were skipped.`), 600);
  return root;
}
