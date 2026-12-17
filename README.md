# Budget Analyzer

A desktop app (Tauri 2) for tracking transactions, categories and monthly budgets.

All data lives in **one SQLCipher-encrypted SQLite file** that you pick. Copy
that file to back it up or to move it to another device; it can't be opened
without its password.

## Layout

- `apps/frontend` – React SPA (TanStack Router + Query, shadcn/ui, Paraglide i18n)
- `apps/frontend/src-tauri` – Rust core: encrypted database, keychain, CSV
  import, analytics, category suggestions. The frontend talks to it through
  Tauri commands (`src/lib/api-client.ts` → `src-tauri/src/commands.rs`).

## Development

Prerequisites: Node 24+, Rust (stable), and the
[Tauri system dependencies](https://tauri.app/start/prerequisites/) for your OS.

```sh
npm install
npm run app          # starts Vite on :1420 and the desktop window
npm run app:build    # release bundles in apps/frontend/src-tauri/target/release/bundle
npm run test:rust -w frontend
```

Building for Windows or Linux has to happen on that OS (or in CI). SQLCipher
and OpenSSL are compiled from source, so no system libraries are needed.

## Releases

Publishing a GitHub release builds the app in CI
(`.github/workflows/release.yml`) and attaches the installers to the release:

- macOS: one `.dmg` for Apple Silicon and Intel
- Windows: `.msi` and `-setup.exe`
- Linux: `.AppImage`, `.deb` and `.rpm`

The release tag sets the app version: tag `v1.2.0` builds version 1.2.0, so
there is no version to bump by hand. Windows `.msi` installers only accept
numeric pre-release versions (`v1.2.0-1`, not `v1.2.0-beta`).

The builds take 15–30 minutes. To try them without releasing, run
**Release builds** from the Actions tab; the installers are then attached to
the workflow run instead.

The installers are not code-signed, so macOS and Windows warn on first
launch. On macOS, if it says the app is damaged, run
`xattr -cr "/Applications/Budget Analyzer.app"` once.

### In-app updates

The app checks the newest release's `latest.json` at launch and once a day,
offers the new version, and installs it and restarts when you click
**Update now**. **Settings → Updates** turns the automatic check off (per
device) and has a **Check for updates** button. Only that request goes to
GitHub; development builds never check on their own.

Updates are signed, and the app installs only updates signed with the
updater key. Its public half is `plugins.updater.pubkey` in
`apps/frontend/src-tauri/tauri.conf.json`; the private half is the
`TAURI_SIGNING_PRIVATE_KEY` repository secret, and its master copy is
`~/.tauri/budget-analyzer-updater.key` on the machine that created it.
Keep a backup of that file (e.g. in a password manager): without it, no
installed copy of the app can be updated again, and everyone would have to
reinstall by hand after switching to a new key.

Version 0.1.0 has no updater, so moving from it to a later version is a
one-time manual install.

## Database and password

- On first start, choose **Create new database…** and set a password (min. 8
  characters). **A forgotten password cannot be recovered.**
- **Remember on this device** stores the password in the OS keychain (macOS
  Keychain, Windows Credential Manager, Linux Secret Service) and unlocks the
  last file automatically. Without it, the app asks every time it starts.
- The database locks when the app quits, or when you click **Lock**.
- **Database** page: change the password (re-encrypts the file), turn the saved
  password on or off, and import data from the old server version.
- Lock the database before copying the file, so every change has been written.
  When you're not using the app the file is self-contained (no `-wal`/`-shm` side files).

## Migrating from the old Postgres version

1. Start the old database: `docker compose up -d` (uses `compose.yaml` and the
   existing `postgres-data` volume).
2. In the app, create a **new** database file, open **Database → Import from
   PostgreSQL** and import (defaults match `compose.yaml`).
3. Once you've checked the data, delete `compose.yaml` and, if you like, the
   Docker volume.
