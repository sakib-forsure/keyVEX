<div align="center">

<img src="docs/assets/hero.gif" alt="KeyVEX: Keep your life safe" width="100%" />

<br />

**An offline-first password manager. Everything is encrypted on your device before it is saved.**

`AES-256-GCM` &nbsp;·&nbsp; `PBKDF2-SHA256` &nbsp;·&nbsp; `Offline-first PWA` &nbsp;·&nbsp; `Optional cloud sync` &nbsp;·&nbsp; `MIT licensed`

[**Open the live app**](https://vault.keyvex.workers.dev) &nbsp;·&nbsp; [Run it locally](#run-it-locally) &nbsp;·&nbsp; [Security notes](SECURITY.md) &nbsp;·&nbsp; [Changelog](CHANGELOG.md)

</div>

<img src="docs/assets/divider.gif" width="100%" height="4" alt="" />

## What is KeyVEX

KeyVEX keeps your passwords, notes and generated secrets in one encrypted vault that opens in your browser and installs like an app. It works with no connection, and when you turn on sync it keeps your devices up to date without ever sending readable data to a server.

The point of the project is simple: you should not have to trust the server, the database or the developer to keep your passwords private. The code that encrypts your data runs on your device, and all of it is in this repository for you to read.

<img src="docs/assets/features.png" alt="KeyVEX features: on-device encryption, offline mode, cloud sync, security audit, generator, backup and import" width="100%" />

<img src="docs/assets/divider.gif" width="100%" height="4" alt="" />

## Why you can trust it

<div align="center">
<img src="docs/assets/encrypt-flow.gif" alt="A password is typed on the device, encrypted into ciphertext, and only the ciphertext reaches the cloud" width="720" />
</div>

<br />

A password manager earns trust by what it makes impossible, not by what it promises. These are the guarantees KeyVEX is built around:

- **Encryption happens before storage.** Every entry is sealed with AES-256-GCM using the browser's native WebCrypto API. The server and the database only ever receive ciphertext.
- **Your keys are never stored in readable form.** Keys are derived on your device from your credentials (PBKDF2-SHA256 with 600,000 rounds, then HKDF), and the vault key is wrapped with AES-KW. While the app is open the vault key is non-extractable and lives only in memory.
- **Two layers to get in.** You sign in with email and password or Google, then unlock the vault with a 4 or 6-digit Passkey. Wrong Passkey attempts are counted across reloads and lock you out for longer each time (30 seconds up to 1 hour).
- **Sensitive actions ask again.** Exporting a backup, changing credentials, deleting entries and turning on the authenticator lock all require your Passkey.
- **No trackers.** No analytics, ad or tracking scripts are bundled. A strict Content Security Policy only allows connections to the app itself and the Google and Firebase hosts used for sign-in and sync.
- **It is tested.** The repository ships with automated tests for the crypto core, the server, the UI, sync conflicts, offline behaviour and rate limiting, and CI runs them on every push.
- **It tells you its limits.** [SECURITY.md](SECURITY.md) explains the design and the known trade-offs in plain terms, including that your account identity can reset a forgotten Passkey.

<div align="center">
<img src="docs/assets/how-it-works.png" alt="How KeyVEX protects data: unlock, derive keys, seal on device, only ciphertext moves" width="100%" />
</div>

<img src="docs/assets/divider.gif" width="100%" height="4" alt="" />

## What runs KeyVEX

| Part | Technology | What it does |
| :--- | :--- | :--- |
| App | Vanilla JavaScript (ES modules), CSS | The whole interface, with no UI framework |
| Encryption | WebCrypto API | AES-256-GCM, PBKDF2-SHA256, HKDF-SHA256, AES-KW |
| Local storage | IndexedDB | Encrypted vault, offline queue and device state |
| Accounts and sync | Firebase Authentication, Cloud Firestore | Sign-in (email or Google) and the encrypted cloud copy |
| Offline | Service worker, web app manifest | Installable app that starts with no network |
| Build | Vite for development, a custom build script for production | Content-hashed bundles and one shared CSP |
| Optional server | Node.js, SQLite, optional Redis | Self-hosted API with rate limiting |
| Hosting | Cloudflare Workers, Netlify, Render or Docker | Deploy configs are included for each |
| Quality | Vitest, a custom test suite, GitHub Actions | Tests and a production build on every push |

## Features

- **Vault.** Passwords, usernames, notes and brand icons, with search, sorting, grid and list views, and bulk actions.
- **Generator.** Character passwords and multi-word passphrases, with an encrypted history (date, time, length, copy, delete).
- **Security audit.** A live health score that flags weak, reused, compromised and aging passwords.
- **Backup and import.** Export an encrypted `.json` backup or a `.csv` file. Import from Chrome, Bitwarden, 1Password or CSV. Imports stay separate until you promote them into the main vault.
- **Offline-first sync.** Changes are saved locally, queued, and merged automatically when you are online again, with deletion tracking so removed items do not come back.
- **Glass interface.** One sky-to-navy glass theme with a single **Glass effect** slider (Settings, then Appearance). The level you choose is saved on your device and stays exactly as you set it until you move the slider yourself.
- **Auto-lock.** Lock after 1, 5, 15 or 30 minutes of inactivity, or the moment the tab is hidden.
- **Installable.** Add it to your home screen or desktop. It works offline after the first visit.

## Try it

- **Use it now.** Open [vault.keyvex.workers.dev](https://vault.keyvex.workers.dev), create an account and set a Passkey.
- **Install it as an app.** Android: Chrome, then Install app. iPhone: Safari, then Share, then Add to Home Screen. Desktop: use the install icon in the address bar of Chrome or Edge.

## Run it locally

You need Node.js 18 or newer (22 is used in CI).

```bash
npm install
cp .env.example .env     # add your own Firebase keys
npm run dev
```

| Command | What it does |
| :--- | :--- |
| `npm run dev` | Start the app and the local API together |
| `npm run build` | Production build into `dist/` |
| `npm test` | Run the full test suite |

Deployment guides: [Cloudflare and offline notes](docs/OFFLINE.md) · [Firebase console settings](docs/FIREBASE_CONSOLE_SETUP.md)

## Keyboard shortcuts

| Shortcut | Action |
| :--- | :--- |
| `/` or `Ctrl / Cmd + K` | Focus search |
| `Alt + N` | New password |
| `Alt + G` | Open the generator |
| `Alt + L` | Lock the vault |
| `Alt + S` | Open settings |
| `?` | Show all shortcuts |
| `Esc` | Close the open sheet |

## Project layout

```text
keyVEX/
├── src/
│   ├── core/        encryption, vault, sync, backup, audit, generator
│   ├── ui/          screens, sheets and components
│   └── styles/      tokens, theme and glass styles
├── server/          optional self-hosted API (Node.js + SQLite)
├── public/          icons, manifest, service worker, headers
├── scripts/         dev server, production build, CSP, icon generator
├── tests/           unit, server and UI tests
├── docs/            engineering notes, setup guides and README images
└── SECURITY.md      cryptographic design and known limits
```

## Documentation

| File | Contents |
| :--- | :--- |
| [SECURITY.md](SECURITY.md) | Cryptographic design, threat model, known limitations |
| [docs/OFFLINE.md](docs/OFFLINE.md) | How offline mode and sync work, Cloudflare deployment |
| [docs/FIREBASE_CONSOLE_SETUP.md](docs/FIREBASE_CONSOLE_SETUP.md) | One-time Firebase settings |
| [docs/ENGINEERING_AUDIT.md](docs/ENGINEERING_AUDIT.md) | Engineering audit notes |
| [docs/FINAL_REPORT.md](docs/FINAL_REPORT.md) | Root causes, fixes and migration plan for v1.0.0 |
| [CHANGELOG.md](CHANGELOG.md) | What changed in each release |

<img src="docs/assets/divider.gif" width="100%" height="4" alt="" />

<div align="center">

**KeyVEX v1.0.0**, the first official release.
Designed and developed by **Abdullah Sakib** ([@sakib-forsure](https://github.com/sakib-forsure)).

Released under the [MIT License](LICENSE).

<sub>Keep your life safe.</sub>

</div>
