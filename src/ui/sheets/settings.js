import { h } from "../dom.js";
import { icon } from "../icons.js";
import { field, passwordField, pinField, pinLengthSelector, notice } from "../components/fields.js";
import { openSheet, confirmSheet, setBusy, closeAllSheets } from "../components/sheet.js";
import { masterPasswordSetup } from "../components/masterfield.js";
import { toast, copySecret } from "../components/feedback.js";
import { getSettings, setSetting } from "../settings.js";
import { checkPin } from "../../core/strength.js";
import { readBackup, MAX_IMPORT_FILE_BYTES } from "../../core/backup.js";
import { errText, logAuthError } from "../errors.js";
import { csvToEntries } from "../../core/csv.js";
import { isInstalled, canPromptInstall, startInstallFlow } from "../components/install.js";
import { generateTotpSecret, verifyTotpCode, getTotpUri, generateQrSvg } from "../../core/totp.js";

/** One-line description of an importable record for the preview list. Never shows a secret. */
const previewLine = (r) => {
  if (r?.type === "api") return `${r.service || "API key"} · ${r.name || "credential"}`;
  if (r?.type === "env") return `${r.project || "Project"} / ${r.filename || ".env"}`;
  return `${r?.service || "Saved Password"} (${r?.username || "no username"})`;
};

/** Nothing is dropped silently: records that could not be imported (too large, invalid) are listed with the reason. */
function showRejectedImports(rejected) {
  const why = (c) => (c === "ENTRY_TOO_LARGE" ? "too large to sync (over the single-record limit)" : "missing required data");
  openSheet({
    title: `${rejected.length} item${rejected.length === 1 ? "" : "s"} not imported`,
    content: [
      h("p", { class: "muted" }, "These were left out so nothing is cut off or corrupted. Everything else was imported."),
      ...rejected.slice(0, 50).map((r) => h("div", { class: "kv glass" }, h("div", { class: "k" }, h("small", null, why(r.code)), h("div", { class: "v" }, r.label || "(no name)"))))
    ]
  });
}

const download = (name, text, type = "application/json") => {
  const a = h("a", { href: URL.createObjectURL(new Blob([text], { type })), download: name });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
};

const masterField = (label = "Master Password", extra = {}) =>
  passwordField({ label, name: "master-password", autocomplete: "current-password", maxlength: "128", ...extra });

function row(iconName, title, sub, onclick, danger) {
  return h("button", { class: "setting glass" + (danger ? " danger" : ""), type: "button", onclick },
    h("span", { class: "s-ico" }, icon(iconName, 20)), h("span", { class: "meta" }, h("span", { class: "name" }, title), h("span", { class: "sub" }, sub)), icon("chevron", 16));
}

function formSheet({ title, text, nodes, action, danger = false, run }) {
  const msg = h("div", { class: "flow-msg", "aria-live": "polite" });
  const btn = h("button", { class: "btn " + (danger ? "danger" : "primary"), type: "submit" }, action);
  const form = h("form", { novalidate: true, onsubmit: async (e) => {
    e.preventDefault(); msg.replaceChildren(); setBusy(btn, true, "Checking…");
    try { await run(sheet, msg); }
    catch (err) { logAuthError("settingsForm", err); msg.replaceChildren(notice("err", errText(err))); }
    finally { setBusy(btn, false); }
  } }, text && h("p", { class: "muted" }, text), ...nodes, msg, btn);
  const sheet = openSheet({ title, content: form });
  return sheet;
}

/**
 * About KeyVEX — what the app is, how it protects your data, and who built it.
 * Three short groups: Overview, Security, Project.
 */
export function openAbout(ctx) {
  const vault = ctx?.vault;
  const row = (label, value) =>
    h("div", { class: "about-spec-row" }, h("span", { class: "muted" }, label), h("strong", null, value));
  const group = (title, ...rows) =>
    h("section", { class: "about-group" }, h("h3", { class: "about-group-title" }, title), h("div", { class: "about-specs" }, ...rows));
  return openSheet({
    title: "About KeyVEX",
    content: [
      h("div", { class: "about-card glass" },
        h("div", { class: "about-header" },
          h("strong", { class: "about-title" }, "KeyVEX"),
          h("span", { class: "about-version" }, "Version 1.0.0 · First Official Release")
        ),
        h("p", { class: "muted small about-lead" },
          "KeyVEX is a password manager that works offline and syncs across your devices. Your passwords, notes and generator history are encrypted on your device before they are saved or synced, so only you can read them."
        ),
        group("Security",
          row("Vault encryption", "AES-256-GCM"),
          row("Key derivation", "PBKDF2-SHA256 (600,000 rounds) + HKDF"),
          row("Key wrapping", "AES-KW (RFC 3394)"),
          row("Sign-in", "Account + 4 or 6-digit Passkey")
        ),
        group("Storage",
          row("This device", "Encrypted IndexedDB"),
          row("Cloud sync", vault?.syncStatus === "cloud" ? "Cloud Firestore (encrypted)" : "Off (local only)")
        ),
        group("Project",
          row("Developer", "Abdullah Sakib"),
          row("Release", "v1.0.0")
        )
      )
    ]
  });
}

export function openSettings(ctx, onChange) {
  const { vault } = ctx;
  const acct = vault.account;
  const isTwoLayer = !!acct?.email;
  const isGoogleAccount = acct?.provider === "google.com";
  const acctPinLen = (acct?.pinLength === 4 || acct?.meta?.pinLength === 4) ? 4 : 6;
  const s = getSettings();

  const lockSeg = h("div", { class: "seg", role: "radiogroup", "aria-label": "Auto-lock" },
    [1, 5, 15, 30].map((m) => h("button", { type: "button", role: "radio", class: s.autoLockMin === m ? "on" : "", "aria-checked": String(s.autoLockMin === m),
      onclick: (e) => { setSetting("autoLockMin", m); [...lockSeg.children].forEach((c) => { c.classList.remove("on"); c.setAttribute("aria-checked", "false"); }); e.currentTarget.classList.add("on"); e.currentTarget.setAttribute("aria-checked", "true"); } }, `${m} min`)));

  const lockOnHideToggle = h("label", { class: "switch" },
    h("input", {
      type: "checkbox",
      checked: s.lockOnHide ? true : null,
      onchange: (e) => { setSetting("lockOnHide", Boolean(e.target.checked)); }
    }),
    h("span", { class: "track" }),
    "Lock immediately when tab is hidden"
  );

  // Site icons: fetched straight from the site you typed (https://<that-site>/favicon.ico), never through a third party,
  // never with any vault data. Off → every logo comes from the offline marks or a letter.
  const faviconToggle = h("label", { class: "switch" },
    h("input", {
      type: "checkbox",
      checked: s.favicons !== false ? true : null,
      onchange: (e) => { setSetting("favicons", Boolean(e.target.checked)); }
    }),
    h("span", { class: "track" }),
    "Show website icons"
  );

  const currentPair = (autofocus = true) => ({
    passkey: pinField({ label: "Enter your Passkey", name: "current-passkey", length: acctPinLen, autofocus }),
    master: masterField("Current Master Password")
  });

  const changePasskey = () => {
    let userPickedLen = false;
    let googleVerified = false;
    const cur = currentPair(!isGoogleAccount);
    const n1 = pinField({ label: "New Passkey", length: 6, placeholder: "6 digits (0–9)" });
    const n2 = pinField({ label: "Repeat new Passkey", length: 6, placeholder: "Repeat 6 digits" });
    const lenPicker = pinLengthSelector({
      initial: 6,
      onChange: (len) => {
        userPickedLen = true;
        n1.setLength(len, true);
        n2.setLength(len, false);
        n2.input.placeholder = `Repeat ${len} digits`;
        n1.input.focus();
      }
    });

    const googleVerifyStatus = h("div");
    const googleVerifyBtn = isGoogleAccount
      ? h("button", {
          class: "btn glass",
          type: "button",
          onclick: async () => {
            setBusy(googleVerifyBtn, true, "Verifying with Google…");
            try {
              await vault.verifyPasskeyResetIdentity({ googleSession: true });
              googleVerified = true;
              cur.passkey.root.hidden = true;
              googleVerifyBtn.hidden = true;
              googleVerifyStatus.replaceChildren(notice("info", `Verified with Google (${acct.email}). Enter your new Passkey below.`));
              n1.input.focus();
            } catch (err) {
              toast(errText(err));
            } finally {
              setBusy(googleVerifyBtn, false);
            }
          }
        }, icon("user", 16), "Verify with Google instead of Passkey")
      : null;

    const nodes = isTwoLayer
      ? [
          ...(isGoogleAccount ? [googleVerifyBtn, googleVerifyStatus] : []),
          cur.passkey.root,
          lenPicker.root,
          n1.root,
          n2.root
        ]
      : [cur.passkey.root, cur.master.root, lenPicker.root, n1.root, n2.root];

    formSheet({
      title: "Change Passkey",
      action: "Save new Passkey",
      text: isGoogleAccount
        ? "Verify with Google or enter your current Passkey, then choose a 4-digit or 6-digit Passkey."
        : "Confirm your current Passkey first. Your passwords stay exactly as they are.",
      nodes,
      run: async (sh) => {
        const targetLen = userPickedLen ? lenPicker.value : (n1.input.value.length === 4 ? 4 : lenPicker.value);
        const c = checkPin(n1.input.value, targetLen);
        if (!c.ok) throw new Error(c.hint);
        if (n1.input.value !== n2.input.value) throw new Error("The new Passkeys don’t match.");
        if (isGoogleAccount && (googleVerified || !cur.passkey.input.value)) {
          if (!vault.passkeyResetVerified) {
            await vault.verifyPasskeyResetIdentity({ googleSession: true });
          }
          await vault.resetPasskeyAfterVerification(n1.input.value);
        } else {
          await vault.changePasskey(cur.passkey.input.value, isTwoLayer ? "" : cur.master.input.value, n1.input.value);
        }
        sh.close();
        toast(vault.syncStatus === "pending" ? "Passkey changed locally — cloud sync pending" : "Passkey changed");
      }
    });
  };

  const changeMaster = () => {
    const cur = currentPair();
    const next = masterPasswordSetup({ label: "New Master Password", name: "new-master-password", autofocus: false, getPin: () => cur.passkey.input.value });
    formSheet({
      title: "Change Master Password", action: "Save new Master Password",
      text: "Confirm who you are first. Your passwords stay exactly as they are; other devices will need to sign in again.",
      nodes: [cur.passkey.root, cur.master.root, next.root],
      run: async (sh) => {
        const c = next.validate();
        if (!c.ok) throw new Error(c.hint);
        await vault.changeMasterPassword(cur.passkey.input.value, cur.master.input.value, next.value);
        sh.close(); onChange(); toast("Master Password changed");
      }
    });
  };

  // PART 4: Change Account Password (shown ONLY for manual Email/Password accounts, never for Google accounts)
  const changeAccountPassword = () => {
    const curPasskey = pinField({
      label: "Enter your Passkey",
      name: "current-passkey",
      length: acctPinLen,
      autofocus: true
    });
    const next = masterPasswordSetup({
      label: "New Account Password",
      name: "new-account-password",
      autofocus: false,
      getPin: () => curPasskey.input.value
    });
    formSheet({
      title: "Change Account Password",
      action: "Save Password",
      text: "Enter your current Passkey and choose a new account password.",
      nodes: [curPasskey.root, next.root],
      run: async (sh) => {
        if (!curPasskey.input.value) throw new Error("Enter your current Passkey to continue.");
        const c = next.validate();
        if (!c.ok) throw new Error(c.hint);
        await vault.setAccountPassword(curPasskey.input.value, next.value);
        sh.close();
        toast("Account password saved");
      }
    });
  };

  // "Where you're logged in": every device/browser signed in to this account, with history.
  // Pick one or more → log them out (needs the Passkey) or remove already-logged-out ones from the history.
  const manageSessions = () => {
    const selected = new Set();
    const listEl = h("div", { class: "device-list", role: "list" }, h("p", { class: "muted small" }, "Loading your devices…"));
    const msg = h("div", { class: "flow-msg", "aria-live": "polite" });
    const cur = currentPair(false);
    const logoutBtn = h("button", { class: "btn danger", type: "button", disabled: true }, "Log out selected");
    const removeBtn = h("button", { class: "btn glass", type: "button", disabled: true }, icon("trash", 16), "Remove from history");
    const selectAllBtn = h("button", { class: "link small", type: "button" }, "Select all other devices");
    let devices = [];
    let cloud = true;

    const ago = (t) => {
      if (!t) return "never";
      const m = Math.round((Date.now() - t) / 60000);
      if (m < 1) return "just now";
      if (m < 60) return `${m} min ago`;
      const hr = Math.round(m / 60);
      if (hr < 24) return `${hr} hour${hr === 1 ? "" : "s"} ago`;
      const d = Math.round(hr / 24);
      return d < 30 ? `${d} day${d === 1 ? "" : "s"} ago` : new Date(t).toLocaleDateString();
    };
    const stateOf = (d) => d.current ? "current" : d.revoked ? (d.signedOutAt ? "out" : "pending") : "active";

    const sync = () => {
      const picked = devices.filter((d) => selected.has(d.id));
      const activePicked = picked.filter((d) => stateOf(d) === "active");
      const outPicked = picked.filter((d) => stateOf(d) === "out");
      logoutBtn.disabled = !activePicked.length;
      logoutBtn.textContent = activePicked.length ? `Log out selected (${activePicked.length})` : "Log out selected";
      removeBtn.disabled = !outPicked.length;
      cur.passkey.root.hidden = !activePicked.length;
      selectAllBtn.hidden = !devices.some((d) => stateOf(d) === "active");
    };

    const paint = () => {
      if (!devices.length) { listEl.replaceChildren(h("p", { class: "muted small" }, "No devices found.")); sync(); return; }
      listEl.replaceChildren(...devices.map((d) => {
        const st = stateOf(d);
        const selectable = st === "active" || st === "out";
        const detail = st === "out" ? `Logged out ${ago(d.revokedAt || d.signedOutAt)}`
          : st === "pending" ? "Will log out the next time it connects"
          : st === "current" ? "Active now"
          : `Last active ${ago(d.lastActiveAt)}`;
        const box = h("input", { type: "checkbox", "aria-label": `Select ${d.label}`, disabled: selectable ? null : true,
          checked: selected.has(d.id) ? true : null,
          onchange: (e) => { if (e.target.checked) selected.add(d.id); else selected.delete(d.id); sync(); } });
        return h("label", { class: "device-row glass" + (st === "out" || st === "pending" ? " is-out" : ""), role: "listitem" },
          box,
          h("span", { class: "device-ico" }, icon(d.kind === "phone" ? "phone" : d.kind === "tablet" ? "tablet" : "desktop", 34)),
          h("span", { class: "meta" },
            h("span", { class: "name" }, d.label, st === "current" && h("span", { class: "pill" }, "This device")),
            h("span", { class: "sub" }, `${detail} · First signed in ${new Date(d.createdAt || d.lastActiveAt).toLocaleDateString()}`)));
      }));
      sync();
    };

    selectAllBtn.onclick = () => {
      devices.filter((d) => stateOf(d) === "active").forEach((d) => selected.add(d.id));
      paint();
    };

    const load = async () => {
      try {
        const res = await vault.listDevices();
        devices = res.devices; cloud = res.cloud;
        [...selected].forEach((id) => { if (!devices.some((d) => d.id === id)) selected.delete(id); });
        paint();
        if (res.limited === "rules") msg.replaceChildren(notice("warn", "Other devices can’t be listed yet: the updated Firestore security rules (firestore.rules) still need to be published in the Firebase Console. Until then only this device is shown."));
        else if (res.limited === "network") msg.replaceChildren(notice("warn", "Couldn’t load your other devices right now. Check your connection and reopen this page."));
        else if (!cloud) msg.replaceChildren(notice("info", "This vault is local-only, so only this device is listed. Sign in with an account to see all your devices."));
      } catch (err) {
        listEl.replaceChildren(notice("err", errText(err)));
      }
    };

    logoutBtn.onclick = async () => {
      msg.replaceChildren();
      const ids = devices.filter((d) => selected.has(d.id) && stateOf(d) === "active").map((d) => d.id);
      if (!cur.passkey.input.value) { msg.replaceChildren(notice("err", "Enter your Passkey to log devices out.")); return; }
      setBusy(logoutBtn, true, "Logging out…");
      try {
        const res = await vault.logoutDevices(ids, cur.passkey.input.value, "");
        cur.passkey.input.value = "";
        selected.clear();
        toast(`${res.loggedOut} device${res.loggedOut === 1 ? "" : "s"} will be logged out`);
        await load();
      } catch (err) {
        logAuthError("logoutDevices", err);
        msg.replaceChildren(notice("err", errText(err)));
      } finally { setBusy(logoutBtn, false); sync(); }
    };

    removeBtn.onclick = async () => {
      msg.replaceChildren();
      const ids = devices.filter((d) => selected.has(d.id) && stateOf(d) === "out").map((d) => d.id);
      setBusy(removeBtn, true, "Removing…");
      try {
        const res = await vault.removeDeviceHistory(ids);
        selected.clear();
        toast(`Removed ${res.removed} from history`);
        await load();
      } catch (err) {
        msg.replaceChildren(notice("err", errText(err)));
      } finally { setBusy(removeBtn, false); sync(); }
    };

    openSheet({
      title: "Where you’re logged in",
      content: h("div", { class: "flow" },
        h("p", { class: "muted" }, "Phones, computers and browsers signed in to your account. Select any device to log it out. A logged-out device is signed out the next time it is online, and your vault stays locked behind your Passkey."),
        selectAllBtn,
        listEl,
        cur.passkey.root,
        msg,
        h("div", { class: "row-btns" }, removeBtn, logoutBtn))
    });
    cur.passkey.root.hidden = true;
    load();
  };

  // PART 4, F5, B13: App-level lock (UI only) with Passkey step-up, auto-clearing copySecret, local QR code, and 8 backup codes
  const manageTotp = () => {
    if (acct?.totpEnabled) {
      const curPasskey = pinField({
        label: "Enter your Passkey",
        name: "disable-totp-passkey",
        length: acctPinLen,
        autofocus: true
      });
      formSheet({
        title: "Disable App-level lock (UI only)?",
        action: "Disable Authenticator",
        danger: true,
        text: "Confirm your current Passkey to disable the app-level Authenticator prompt.",
        nodes: [curPasskey.root],
        run: async (sh) => {
          if (!curPasskey.input.value) throw new Error("Enter your Passkey to continue.");
          await vault.disableTotp(curPasskey.input.value);
          sh.close();
          closeAllSheets();
          toast("App-level lock (UI only) disabled");
        }
      });
      return;
    }

    const secret = generateTotpSecret(20);
    const otpUri = getTotpUri(acct?.email || "user@keyvex", secret, "KeyVEX");
    const qrSvgMarkup = generateQrSvg(otpUri);
    const qrWrap = h("div", {
      class: "qr-box glass",
      style: { width: "176px", height: "176px", padding: "10px", borderRadius: "18px", margin: "4px auto", background: "#fff" },
      html: qrSvgMarkup
    });

    const curPasskey = pinField({
      label: "Enter your Passkey",
      name: "enable-totp-passkey",
      length: acctPinLen,
      autofocus: true
    });
    const codeIn = pinField({ label: "6-Digit Authenticator Code", name: "totp-verify", length: 6, placeholder: "000000" });
    const copySecretBtn = h("button", {
      class: "btn glass",
      type: "button",
      onclick: () => {
        copySecret(secret, "Secret key copied", 25_000);
      }
    }, icon("copy", 16), " Copy Secret Key");

    formSheet({
      title: "Set up App-level lock (UI only)",
      action: "Verify & Enable Authenticator",
      text: "Scan the QR code or enter the secret key in Google Authenticator, Microsoft Authenticator, or 1Password, then confirm your Passkey and the 6-digit code below.",
      nodes: [
        notice("info", "App-level lock (UI only): prompts for a 6-digit TOTP code after sign-in and syncs inside your encrypted vault metadata."),
        qrWrap,
        h("div", {
          class: "code-block glass",
          style: {
            padding: "12px",
            fontFamily: "monospace",
            fontSize: "1.05rem",
            letterSpacing: "2px",
            textAlign: "center",
            wordBreak: "break-all",
            margin: "4px 0"
          }
        }, secret),
        copySecretBtn,
        curPasskey.root,
        codeIn.root
      ],
      run: async (sh) => {
        if (!curPasskey.input.value) throw new Error("Enter your current Passkey to continue.");
        const valid = await verifyTotpCode(secret, codeIn.input.value, 1, { checkReplay: false });
        if (!valid) throw new Error("Invalid authenticator code. Check the time on your device and try again.");
        const res = await vault.enableTotp(curPasskey.input.value, secret);
        sh.close();
        if (res?.backupCodes?.length) {
          showTotpBackupCodesSheet(res.backupCodes);
        } else {
          toast("App-level lock (UI only) enabled!");
        }
      }
    });
  };

  function showTotpBackupCodesSheet(codes = []) {
    const codesText = codes.join("\n");
    const sheet = openSheet({
      title: "Save your backup codes",
      content: [
        notice("info", "Save these 8 one-time backup codes in a safe place. Each code can be used once if you lose your phone."),
        h("pre", {
          class: "code-block glass mono",
          style: { padding: "14px", borderRadius: "16px", textAlign: "center", fontSize: "15px", lineHeight: "1.6", margin: "8px 0" }
        }, codesText),
        h("div", { class: "row-btns" },
          h("button", {
            class: "btn glass",
            type: "button",
            onclick: () => copySecret(codesText, "Backup codes copied", 25_000)
          }, icon("copy", 16), "Copy codes"),
          h("button", {
            class: "btn primary",
            type: "button",
            onclick: () => {
              sheet.close();
              toast("App-level lock (UI only) enabled!");
            }
          }, "I saved these codes")
        )
      ]
    });
  }

  // PART 4: Export backup requires current Passkey first
  const exportBackup = () => {
    const curPasskey = pinField({
      label: "Enter your Passkey",
      name: "export-backup-passkey",
      length: acctPinLen,
      autofocus: true
    });
    formSheet({
      title: "Export encrypted backup?",
      action: "Export Backup",
      text: "Enter your current Passkey to export an encrypted .json backup file. Keep it somewhere private.",
      nodes: [curPasskey.root],
      run: async (sh) => {
        if (!curPasskey.input.value) throw new Error("Enter your current Passkey to export a backup.");
        const json = await vault.exportBackup(curPasskey.input.value);
        sh.close();
        download(`keyvex-backup-${new Date().toISOString().slice(0, 10)}.json`, json);
        toast("Encrypted backup downloaded");
      }
    });
  };

  /**
   * Simplified Zero-Prompt Restore & Import:
   *   - No "Old KeyVEX" option.
   *   - No Backup Passkey, Backup Master Password, or Confirmation Passkey fields.
   *   - Simply choose a KeyVEX `.json` backup file or `.csv` export file and click "Import Passwords".
   *   - Imported passwords appear directly in the main vault (`All passwords`) with no extra badge or separate section.
   */
  const restoreImport = () => {
    let file = null;
    const warn = notice(
      "info",
      "Choose a KeyVEX backup (.json) or CSV password file to restore directly into your vault. Exact duplicates are automatically skipped."
    );
    const previewWrap = h("div", { class: "import-preview-wrap" });
    const fileBtn = h("button", { class: "btn glass", type: "button", onclick: () => picker.click() });
    const picker = h("input", {
      type: "file",
      accept: "application/json,.json,.csv,text/csv",
      hidden: true,
      onchange: async () => {
        file = picker.files[0] || null;
        previewWrap.replaceChildren();
        if (file && file.size > MAX_IMPORT_FILE_BYTES) {
          toast("File exceeds the 10 MB safety limit.");
          file = null;
          picker.value = "";
        } else if (file) {
          try {
            const text = await file.text();
            const isCsv = file.name.toLowerCase().endsWith(".csv") || !text.trim().startsWith("{");
            if (isCsv) {
              const parsed = csvToEntries(text);
              if (parsed.preview?.length) {
                previewWrap.replaceChildren(
                  h("div", { class: "notice info", style: { display: "grid", gap: "6px" } },
                    h("strong", null, `Ready to import: ${parsed.items.length} item${parsed.items.length === 1 ? "" : "s"} found`),
                    ...parsed.preview.map((r) => h("div", { class: "small muted" }, `• ${r.service} (${r.username})`))
                  )
                );
              }
            } else {
              const items = typeof vault.readBackupAuto === "function"
                ? await vault.readBackupAuto(text)
                : await readBackup(text, { autoRestore: true, email: acct?.email || "" });
              if (items?.length) {
                previewWrap.replaceChildren(
                  h("div", { class: "notice info", style: { display: "grid", gap: "6px" } },
                    h("strong", null, `Ready to restore: ${items.length} item${items.length === 1 ? "" : "s"} found`),
                    ...items.slice(0, 5).map((r) => h("div", { class: "small muted" }, `• ${previewLine(r)}`))
                  )
                );
              }
            }
          } catch { /* preview optional */ }
        }
        paint();
      }
    });

    const paint = () => {
      fileBtn.replaceChildren(icon("upload", 18), file ? file.name : "Choose KeyVEX (.json) or CSV file");
    };

    paint();

    formSheet({
      title: "Restore & Import",
      action: "Import",
      nodes: [warn, fileBtn, picker, previewWrap],
      run: async (sh) => {
        if (!file) throw new Error("Choose a KeyVEX (.json) or CSV file first.");
        if (file.size > MAX_IMPORT_FILE_BYTES) throw new Error("File exceeds the 10 MB safety limit.");
        const text = await file.text();
        if (text.length > MAX_IMPORT_FILE_BYTES) throw new Error("File exceeds the 10 MB safety limit.");

        const isCsv = file.name.toLowerCase().endsWith(".csv") || !text.trim().startsWith("{");
        let items = [];
        if (isCsv) {
          const parsed = csvToEntries(text);
          if (!parsed.items.length) throw new Error("No usable rows found in that file.");
          items = parsed.items;
        } else {
          items = typeof vault.readBackupAuto === "function"
            ? await vault.readBackupAuto(text)
            : await readBackup(text, { autoRestore: true, email: acct?.email || "" });
          if (!items.length) throw new Error("That backup file has no items in it.");
        }

        const added = await vault.importEntries(items, "", {
          skipAuth: true
        });
        const rep = vault.lastImportReport || { duplicates: 0, rejected: [] };
        const skippedDups = rep.duplicates ?? Math.max(0, items.length - added - (rep.rejected?.length || 0));
        sh.close();
        onChange();
        toast(`Imported ${added} of ${items.length} item${items.length === 1 ? "" : "s"}${skippedDups ? ` (${skippedDups} duplicate${skippedDups === 1 ? "" : "s"} skipped)` : ""}${rep.rejected?.length ? ` — ${rep.rejected.length} NOT imported` : ""}`);
        if (rep.rejected?.length) showRejectedImports(rep.rejected);
      }
    });
  };

  const erase = () => {
    let googleVerified = false;
    const cur = currentPair(!isGoogleAccount);
    const reauthPw = isTwoLayer && !isGoogleAccount && acct?.hasPassword
      ? passwordField({
          label: "Account Password (for fresh session confirmation)",
          name: "delete-account-password",
          autocomplete: "current-password",
          placeholder: "Optional unless session expired"
        })
      : null;

    const googleVerifyStatus = h("div");
    const googleVerifyBtn = isGoogleAccount
      ? h("button", {
          class: "btn glass",
          type: "button",
          onclick: async () => {
            setBusy(googleVerifyBtn, true, "Verifying with Google…");
            try {
              await vault.verifyPasskeyResetIdentity({ googleSession: true });
              googleVerified = true;
              cur.passkey.root.hidden = true;
              googleVerifyBtn.hidden = true;
              googleVerifyStatus.replaceChildren(notice("info", `Google account (${acct.email}) verified. Click 'Delete everything' below to permanently delete your account.`));
            } catch (err) {
              toast(errText(err));
            } finally {
              setBusy(googleVerifyBtn, false);
            }
          }
        }, icon("user", 16), "Verify with Google")
      : null;

    // Type-to-confirm (like Render): click the phrase to copy it, then paste/type it to unlock deletion.
    const DELETE_PHRASE = "delete my account";
    const phraseBtn = h("button", {
      class: "confirm-phrase", type: "button", title: "Click to copy", "aria-label": `Copy “${DELETE_PHRASE}”`,
      onclick: async () => {
        try { await navigator.clipboard.writeText(DELETE_PHRASE); } catch {
          const ta = h("textarea", { style: { position: "fixed", opacity: "0" } }, DELETE_PHRASE);
          document.body.append(ta); ta.select(); try { document.execCommand("copy"); } catch { /* ignore */ } ta.remove();
        }
        toast("Copied");
      }
    }, DELETE_PHRASE, icon("copy", 15));
    const confirmField = field({
      label: "Type the phrase to confirm", name: "delete-confirm", autocomplete: "off", placeholder: DELETE_PHRASE
    });
    const confirmBox = h("div", { class: "confirm-box" },
      h("p", { class: "small" }, "To delete your account, type ", phraseBtn, " below."),
      confirmField.root);

    const progressEl = h("div", { class: "small muted", "aria-live": "polite" });
    const nodes = isTwoLayer
      ? [
          ...(isGoogleAccount ? [googleVerifyBtn, googleVerifyStatus] : []),
          cur.passkey.root,
          ...(reauthPw ? [reauthPw.root] : []),
          confirmBox,
          progressEl
        ]
      : [cur.passkey.root, cur.master.root, confirmBox, progressEl];

    formSheet({
      title: "Delete account",
      action: "Delete everything",
      danger: true,
      text: isGoogleAccount
        ? "Verify with Google or enter your Passkey to permanently delete your account and all passwords."
        : "Your account and every password in it are deleted for good. Export a backup first if you might need it.",
      nodes,
      run: async () => {
        if (confirmField.input.value.trim().toLowerCase() !== DELETE_PHRASE) {
          throw new Error(`Type “${DELETE_PHRASE}” in the box to confirm.`);
        }
        if (isGoogleAccount && (googleVerified || !cur.passkey.input.value)) {
          if (!vault.passkeyResetVerified) {
            await vault.verifyPasskeyResetIdentity({ googleSession: true });
          }
          googleVerified = true;
        } else if (!cur.passkey.input.value || (!isTwoLayer && !cur.master.input.value)) {
          throw new Error(isTwoLayer ? "Enter your Passkey to continue." : "Enter your Passkey and Master Password to continue.");
        }
        if (!(await confirmSheet({ title: "Delete your account?", text: "This is permanent. Your passwords will be gone from all your devices and can’t be recovered.", yes: "Yes, delete", danger: true }))) return;
        const res = await vault.deleteAccount(
          googleVerified ? "" : cur.passkey.input.value,
          isTwoLayer ? "" : cur.master.input.value,
          {
            googleVerified,
            accountPassword: reauthPw?.input?.value || null,
            onProgress: ({ deletedCount }) => {
              progressEl.textContent = `Deleted ${deletedCount} cloud records…`;
            }
          }
        );
        if (res?.state === "completed") {
          closeAllSheets();
          ctx.go("login", { notice: "Your account was deleted." });
        }
      }
    });
  };

  const deletionBannerWrap = h("div", { class: "deletion-recovery-wrap" });
  if (isTwoLayer && acct?.uid) {
    vault.getDeletionJobStatus(acct.uid).then((job) => {
      if (!job || job.state === "completed") return;
      const retryBtn = h("button", {
        class: "btn danger",
        type: "button",
        onclick: async () => {
          setBusy(retryBtn, true, "Resuming deletion…");
          try {
            const res = await vault.resumeAccountDeletion(acct.uid);
            if (res?.state === "completed") {
              closeAllSheets();
              ctx.go("login", { notice: "Your account deletion has been completed." });
            }
          } catch (err) {
            toast(errText(err));
          } finally {
            setBusy(retryBtn, false);
          }
        }
      }, icon("refresh", 16), "Retry Account Deletion");
      deletionBannerWrap.replaceChildren(
        h("div", { class: "notice err", style: { display: "grid", gap: "8px", marginBottom: "12px" } },
          h("strong", null, `Pending Account Deletion (${job.state})`),
          h("span", null, job.lastError?.message || "A previous account deletion was interrupted before completion."),
          retryBtn
        )
      );
    }).catch(() => {});
  }

  const syncTone = vault.syncStatus === "cloud" ? "info" : "warn";
  const syncLabel = vault.syncStatus === "cloud"
    ? `Synced with Cloud Firestore (${acct?.email})`
    : (vault.syncStatus === "pending"
        ? `Cloud sync pending (${vault.pendingOutboxCount || 1} queued change${vault.pendingOutboxCount === 1 ? "" : "s"}) — will retry when online`
        : "Local mode (changes saved in this browser)");

  openSheet({
    title: "Settings",
    content: [
      deletionBannerWrap,
      acct?.email && h("div", { class: "user-pill glass" },
        icon("user", 18),
        h("span", { class: "user-pill-text" },
          h("strong", null, acct.name || acct.email.split("@")[0]),
          h("small", { class: "muted" }, acct.email)
        )
      ),
      isTwoLayer && h("div", {
        class: "notice " + syncTone,
        style: { margin: "8px 0 16px 0", display: "flex", alignItems: "center", gap: "8px" }
      },
        icon(vault.syncStatus === "cloud" ? "check" : "alert", 16),
        syncLabel
      ),
      h("div", { class: "group-label" }, "General"),
      h("div", { class: "set-block" }, h("span", { class: "set-label" }, "Auto-lock after inactivity"), lockSeg),
      h("div", { class: "set-block" }, lockOnHideToggle, h("small", { class: "muted", style: { display: "block", marginTop: "6px" } }, "Off: the vault stays open until the auto-lock timer ends — even after a refresh. On: it locks as soon as you leave the tab.")),
      h("div", { class: "set-block" }, faviconToggle, h("small", { class: "muted", style: { display: "block", marginTop: "6px" } }, "Loads each site’s own icon directly from that site (it sees your IP, nothing from your vault). Off: only offline logos and initials are used.")),
      h("div", { class: "group-label" }, "App"),
      !isInstalled() && row("download", "Add to Home Screen / Install app", canPromptInstall() ? "One tap — installs KeyVEX like a normal app" : "Open KeyVEX like a normal app and keep it available offline", () => { startInstallFlow(); }),
      row("info", "About KeyVEX", "Version 1.0.0 · Created by Abdullah Sakib", () => openAbout(ctx)),
      h("div", { class: "group-label" }, "Security"),
      row("key", "Change Passkey", "4-digit or 6-digit PIN for opening your vault", changePasskey),
      isTwoLayer && !isGoogleAccount && row("shield", "Change Account Password", "Update your Email & Password login credential", changeAccountPassword),
      !isTwoLayer && row("shield", "Change Master Password", "Guards every important action · needs both credentials", changeMaster),
      isTwoLayer && row("shield", "App-level lock (UI only)", acct?.totpEnabled ? "Enabled · Prompts for 6-digit Authenticator code after sign-in" : "Disabled · Add an app-level Authenticator code check on sign-in", manageTotp),
      row("users", "Where you’re logged in", "See your devices and log out any of them", manageSessions),
      h("div", { class: "group-label" }, "Backup"),
      row("download", "Backup & Export", "Save an encrypted copy of your vault", exportBackup),
      row("upload", "Restore & Import", "Restore a KeyVEX backup (.json) or CSV into your vault", restoreImport),
      h("div", { class: "group-label" }, "Danger zone"),
      row("trash", "Delete account", "Erases your account and everything saved in it", erase, true),
      h("div", { class: "row-btns" },
        h("button", { class: "btn glass", type: "button", onclick: () => { closeAllSheets(); ctx.lockNow(); } }, icon("lock", 18), "Lock vault"),
        isTwoLayer && h("button", {
          class: "btn danger",
          type: "button",
          onclick: async () => {
            const ok = await confirmSheet({
              title: "Sign out of KeyVEX?",
              text: "Your vault will be locked and your active session on this browser will be closed.",
              yes: "Sign out",
              danger: true
            });
            if (!ok) return;
            closeAllSheets();
            await ctx.logoutAccount("Signed out of your account.");
          }
        }, icon("user", 18), "Log out")
      )
    ]
  });
}
