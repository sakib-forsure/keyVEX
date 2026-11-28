# KeyVEX Changelog

## Glass is fixed at full

- **Changed:** the glass level is now permanently 100%. The **Glass effect** slider was removed from Settings (the Appearance group is gone), and any value saved by an older version is ignored.

## Docs, About page, softer logo and a glass setting that never resets

- **Changed:** `README.md` rewritten with a banner, feature cards, an encryption flow animation, a trust section, the technology table and a project map. Images live in `docs/assets/`.
- **Changed:** About KeyVEX is regrouped into Security, Storage and Project, and the "Zero-Knowledge" wording was removed from the app, `index.html` and `package.json`.
- **Changed:** the logo is slightly darker (less white glow, gloss and rim, softer shield) and is now one fixed artwork. It no longer reads the page's colour variables. All icons in `public/` were regenerated.
- **Fixed:** the Glass effect level is saved while you drag the slider, is stored under its own key (`keyvex.glass`) as well as in `keyvex.settings`, and is read from that key before first paint. Nothing else rewrites it.
- **Removed:** the `prefers-reduced-transparency` rule that forced the glass level to 0 regardless of the saved setting.

## One liquid-glass theme (no dark / light split)

- **Changed:** the Dark / Light / System picker is gone. The app now has a single sky-to-navy glass theme built from the logo colours (`src/styles/theme.css` replaces `themes.css` + `liquid.css`). Every panel is frosted, navy-tinted glass with white text; selected items are white glass lenses with navy ink.
- **Added:** Settings → Appearance with one Apple-style slider, **Glass effect** (Solid ↔ Clear: blur, transparency, rim light, shadow, background capsules). It applies live, is stored in `keyvex.settings`, and is applied before first paint by `public/theme-boot.js`. Colours are fixed (no colour control).
- **Changed:** one logo colourway and one icon set (`public/icons/`, one `manifest.webmanifest`); the per-theme icons and manifests were removed.
- **Checked:** text contrast is at least 5:1 at both ends of the glass slider.

## New logo, theme-aware icons & smarter auto-lock

- **Added:** new glass / 3D shield-and-key logo (`src/ui/logo.js`) in every theme colourway (Ocean, Sunset, Violet, Light). It is used on the login/register/vault screens (follows the theme live), as the browser-tab icon, as the iPhone Home-Screen icon, and as the installed-app icon. Installing the app while a theme is active installs that theme's logo (`public/manifest-<theme>.webmanifest`, `public/icons/<theme>/…`, regenerated with `node scripts/gen-icons.mjs`).
- **Changed:** the colour theme is stored under its own key (`keyvex.theme`) and applied before first paint (`public/theme-boot.js`); it only changes when the user picks another colour.
- **Changed (auto-lock):** with *Lock immediately when tab is hidden* OFF, only the inactivity timer (1/5/15/30 min) locks the vault — switching tabs, refreshing, or closing and re-opening the page no longer asks for the Passkey until the timer runs out (time spent away counts as inactivity). With it ON, the vault locks as soon as the tab is hidden or the page is left. Implemented with a short-lived unlock ticket that holds the *non-extractable* vault key in IndexedDB and is deleted on lock / sign-out / timeout.
- **Removed:** the *Remember this device after sign-out* switch from Settings.

## Password-reset page, deletion clean-up & quieter offline mode

- **Added:** dedicated in-app **`/reset-password` page** (KeyVEX theme): *New Password* + *Confirm Password* → Save → back to the Sign-in page in the **same tab** (no Firebase-hosted page, no extra tabs). The link's one-time code is verified on load, removed from the address bar, and never stored in history. Invalid/expired/used links show a clear message with a way back.
- **Removed:** the yellow "You're offline … changes are saved on this device" banner (and the "Back online" banner). Offline mode still works; connectivity is tracked silently and queued changes still auto-sync.
- **Fixed:** deleting an account now deletes tombstones strictly (a failure is retried instead of ignored) and the final verification also checks that no tombstones remain.
- **Fixed:** "Forgot password" for an account that no longer exists (e.g. deleted) now shows a direct *"This account does not exist"* error and sends no link; the confirmation no longer says "If an account exists…".

## Production-readiness pass

- **Fixed (Cloudflare):** the service worker cached `/index.html` as a *redirected* response (Cloudflare redirects `/index.html` to `/`); browsers refuse such responses for navigations, which would break offline start. Responses are now rebuilt without the redirect flag.
- **Added:** in-app Install button (banner + Settings row) using `beforeinstallprompt`; how-to sheet for iOS / other browsers.
- **Fixed:** manifest screenshots were the 512px icon labelled narrow/wide; replaced with real screenshots. Manifest colours aligned with the app theme.

## Offline-first release

- **Fixed:** `public/sw.js` contained `export` statements, which is a syntax error for a classic service worker, so it never registered and the app could not open offline. Rewritten; the build now stamps it with every hashed JS/CSS/font file so the whole shell is cached at install time (cache-first for `/assets/*`, cached shell for navigations).
- Added "You're offline" / "Back online" banner, iPhone Home Screen meta tags + install hint, persistent-storage request.
- All Firebase/Firestore requests time out after 15 s instead of hanging; saves/deletes never wait more than 4 s for the network.
- Flush/sync are serialised (no concurrent double-sends); queued changes now sync even while the vault is locked, every 30 s and on reconnect.
- Offline "Forgot Passkey?" via account password (local digest); Google verification, password reset email and account-password change report a clear offline message and do not count as wrong attempts.
- Passkey reset no longer silently replaces a vault that still has data when the old key cannot be unwrapped (previously it created an empty vault and could overwrite the cloud copy).
- Build writes `dist/.assetsignore`; `docs/OFFLINE.md` documents Cloudflare setup.


## v1.0.0 (First Official Release / v2.4.0 Hardened) — Security Simplification, Step-Up Hardening & Sync Concurrency

### Part 1 & Part 2 — Complete Removal of Email-Link Passkey Reset & Recovery Key
- **Removed Email-Link Passkey Reset (`src/core/vault.js`, `src/core/firebase.js`, `src/ui/screens/passkey.js`, `src/ui/app.js`)**:
  - Deleted `sendPasskeyResetEmail`, `firebaseSendPasskeyResetEmail`, `passkeyResetToken`, `passkeyResetRequestedAt`, `PASSKEY_RESET_TTL_MS`, `emailLinkConfirmed`, and `?mode=resetPasskey` URL handling (eliminating Findings F1 and F2).
  - Kept `?mode=resetPassword` exclusively for Firebase Account Password resets and `?mode=verifyEmail` exclusively for email verification status updates (never touching Passkey reset state).
- **Removed 128-Bit Recovery Key (`src/core/crypto.js`, `src/core/vault.js`, `src/ui/screens/passkey.js`, `src/ui/errors.js`)**:
  - Deleted `generateRecoveryKey`, `deriveRecoveryKek`, `unlockWithRecoveryKey`, `resetPasskeyWithRecovery`, and `RECOVERY_INVALID`.
  - `setupPasskey()` and `resetPasskeyAfterVerification()` now return `{ ok: true }` and automatically strip legacy `recoveryWrapped`, `recoverySalt`, `emailResetWrapped`, and `emailResetSalt` on next metadata write.

### Part 3 — New "Forgot Passkey?" Sheet (Password / Google Verification Only)
- **Rewrote `showForgotPasskeySheet(ctx)` (`src/ui/screens/passkey.js`, `src/core/vault.js`)**:
  - Step 1 shows **Verify with Password** (only when `acct.hasPassword`) and/or **Verify with Google** (only when `acct.providers` includes `google.com`), with the `"or"` divider rendered only when both options are available.
  - Password verification always authenticates against Firebase (`firebaseSignIn`) when configured; Google verification always authenticates via `firebaseSignInWithGoogleToken`, verifies matching `email` and `uid`, and rejects when Firebase is unconfigured (fixing Finding F3).
  - Verification state (`#passkeyResetVerifiedAt`) lives in `src/core/vault.js`, expires after **5 minutes**, is **single-use**, and is cleared on lock, sign-out, or sheet close. Five failed verification attempts lock the sheet for 60 seconds.

### Part 4 — Mandatory Passkey Step-Up (`requirePasskey`)
- **Enforced `requirePasskey(passkey)` in `src/core/vault.js` (`src/ui/sheets/settings.js`, `src/ui/sheets/detail.js`)**:
  - Added `requirePasskey(passkey)` in `Vault` with 5-strike exponential lockout and a 60-second step-up cache (`#stepUpUntil`) cleared on lock/sign-out/auto-lock.
  - Enforced Passkey verification as the first step in `deleteAccount`, `changePasskey`, `changeMasterPassword`, `setAccountPassword`, `enableTotp`, `disableTotp`, `exportBackup`, `importEntries`, and `remove`.

### Part 5 & Part 8 — Deep Security Audit Fixes (F1–F12 & B1–B28)
- **Account Reset Envelope & Honest Security Documentation (F4, B18)**: Renamed `emailResetWrapped`/`Salt` to `accountResetWrapped`/`Salt`, stripped weak envelopes from exported backups, and updated `README.md` and `SECURITY.md` to state the exact client-side `AES-256-GCM` + account-identity recovery model and future "Strict Mode" option.
- **App-Level Lock (UI Only) & TOTP Hardening (F5, B13)**: Relabeled TOTP to `"App-level lock (UI only)"`, stopped persisting `totpSecret` in plaintext IndexedDB, added constant-time verification, replay protection, 5-try lockout, strict Base32 decoding, a local zero-network SVG QR code generator, and 8 one-time hashed backup codes.
- **Non-Extractable Device Entropy Wrapping & Persistent Lockout (B1, B2)**: Wrapped `vaultEntropy` on-device using a non-extractable `AES-256-GCM` `CryptoKey` stored in IndexedDB (`wrappedDeviceEntropy`), cleared on sign-out unless `"Remember this device"` is enabled, expanded `BAD_PINS` in `src/core/strength.js`, and persisted per-UID wrong-Passkey counters with exponential lockouts (`30s` to `1h`).
- **Firestore Tombstone Subcollection, Monotonic `metaRev` & Optimistic Concurrency (B3, B4, B5, B8, F9)**: Moved deletion tombstones to `/users/{uid}/tombstones/{entryId}` with 90-day pruning so `meta` stays `< 20 KB` across thousands of deletes; added monotonic `meta.metaRev` and `currentDocument.updateTime` + `updateMask.fieldPaths` concurrency control; updated `firestore.rules` to require verified email or `google.com` provider and matching `request.auth.token.email`.
- **Production Build, Unified CSP, Service Worker & Rate Limiter Hardening (B6, B7, B9, B16, F10, F11)**: Removed un-hashed `/assets/src/**` output in `scripts/build.mjs`, created single-source `scripts/csp.mjs`, bumped Service Worker cache to `keyvex-shell-v5` while blocking `oobCode`/`token`/`mode` URLs from caching, and fixed `server/rateLimit.js` atomic Redis throttling and `IP_FREE_TRIES = 25` vs `AUTH_FREE_TRIES = 5`.
